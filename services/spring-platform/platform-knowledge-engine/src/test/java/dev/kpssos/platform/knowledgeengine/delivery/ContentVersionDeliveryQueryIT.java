package dev.kpssos.platform.knowledgeengine.delivery;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.core.JsonParser;
import com.fasterxml.jackson.databind.BeanDescription;
import com.fasterxml.jackson.databind.DeserializationConfig;
import com.fasterxml.jackson.databind.DeserializationContext;
import com.fasterxml.jackson.databind.DeserializationFeature;
import com.fasterxml.jackson.databind.JavaType;
import com.fasterxml.jackson.databind.JsonDeserializer;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.deser.BeanDeserializerModifier;
import com.fasterxml.jackson.databind.module.SimpleModule;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import dev.kpssos.contracts.generated.KeGetContentVersionDeliveryResponse;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.knowledgeengine.KnowledgeEngineProvisioning;
import dev.kpssos.platform.knowledgeengine.canonical.KeCanonicalJson;
import dev.kpssos.platform.knowledgeengine.canonical.KeContentHash;
import dev.kpssos.platform.knowledgeengine.canonical.KePublishedBodies;
import dev.kpssos.platform.knowledgeengine.delivery.ContentVersionDeliveryQueryService.Delivered;
import dev.kpssos.platform.knowledgeengine.delivery.ContentVersionDeliveryQueryService.Held;
import dev.kpssos.platform.knowledgeengine.delivery.ContentVersionDeliveryQueryService.IntegrityFailure;
import dev.kpssos.platform.knowledgeengine.delivery.ContentVersionDeliveryQueryService.NotFound;
import dev.kpssos.platform.knowledgeengine.delivery.ContentVersionDeliveryQueryService.Result;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.lang.reflect.InvocationTargetException;
import java.lang.reflect.Method;
import java.lang.reflect.Modifier;
import java.lang.reflect.Proxy;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.UUID;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import javax.sql.DataSource;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * W6-S exit evidence (WAVE6_EXECUTION_BRIEF §4 W6-S) on real PostgreSQL 17 with the REAL committed migrations: the owner
 * query {@link ContentVersionDeliveryQueryService} over {@link PostgresContentVersionDeliveryReader} as the RUNTIME role
 * ({@code kpss_knowledge_engine_app}, SELECT on {@code content_version} per V016:668).
 *
 * <ul>
 *   <li>every storable vector of W6-K's golden ({@code knowledge-engine.delivery-projection.v1.golden.json}: the 28
 *       ratified types, the plane cases, the kinds, the sentinel / forbidden-key cases, the unknown types) stored as a
 *       {@code MIGRATION_BASELINE} or {@code LEGACY_SHADOW} ContentVersion answers exactly the golden outcome — a
 *       Deliverable as a contract-valid response (validated against the W6-C JSON Schema in Java: strict Jackson into the
 *       generated type + a structural Draft 2020-12 walk of {@code contracts/schema/**}) whose {@code deliveryBody} /
 *       {@code deliveryHash} equal the golden, a NotDeliverable as a HOLD with the golden reason;
 *   <li>an assessment response carries no answer key, correctness marker or rationale under a recursive key scan and no
 *       leak canary, and its {@code edges} is {@code []};
 *   <li>every storable page vector resolves against the stored block ContentVersions exactly as {@link
 *       PageBlockResolver} does on the same rows ({@code resolvedBlocks} = {@code deliveryBody.blocks});
 *   <li>a tampered body (stored body ≠ {@code content_hash}), a body naming another artifact than its row and an
 *       unparseable stored body are refused ({@code INTEGRITY_FAILURE}); an unknown id is {@code NOT_FOUND};
 *   <li>the reader issues SELECTs on {@code knowledge_engine.content_version} ONLY — never an {@code edge} row (C7);
 *   <li>two answers with no intervening publish are byte-identical.
 * </ul>
 *
 * <p>Fails, never skips, without Docker. Every id and value is synthetic (the K golden).
 */
class ContentVersionDeliveryQueryIT {

  private static final ObjectMapper JSON = new ObjectMapper();
  private static final String GOLDEN = "contracts/conformance/knowledge-engine.delivery-projection.v1.golden.json";
  private static final String RESPONSE_SCHEMA = "contracts/schema/queries/knowledge-engine.get-content-version-delivery.v1.json";
  private static final String RESPONSE_DEF = "#/$defs/KeGetContentVersionDeliveryResponse";

  /** The TS {@code QUESTION_DELIVERY_FORBIDDEN_LEARNER_KEY}, restated here independently of {@code DeliveryScan}. */
  private static final Pattern FORBIDDEN_KEY =
      Pattern.compile(
          "^(answer.*|correct.*|is_?correct|rubric.*|unreleased.*|rationale_?unreleased|answer_?rationale|solution.*|grading.*"
              + "|explanation.*|why_?wrong|distractors?|misconception.*|scoring.*)$",
          Pattern.CASE_INSENSITIVE);

  private static final Pattern ANY_UUID = Pattern.compile("[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}");

  /** Page vectors whose rows violate a V016 constraint (they cannot exist in the store; the resolver covers them purely). */
  private static final Set<String> UNSTORABLE_PAGE_VECTORS =
      Set.of(
          "page-tracking-sequence-tie-ambiguous", // two rows of one block share a publish_sequence: uq_content_version_sequence
          "page-row-repeated-cv-id-invalid"); // one content_version id twice: primary key

  private static KnowledgeEngineProvisioning provisioning;
  private static ContextBoundDataSource runtime;
  private static JdbcClient owner;
  private static JsonNode golden;
  private static final Map<String, Integer> sequences = new HashMap<>();
  private static int stored;

  @BeforeAll
  static void provision() throws IOException {
    provisioning = KnowledgeEngineProvisioning.migrated();
    runtime = provisioning.newRuntimeDataSource();
    owner = JdbcClient.create(provisioning.ownerConnection());
    golden = JSON.readTree(Files.readString(Contract.repoRoot().resolve(GOLDEN), StandardCharsets.UTF_8));
  }

  @AfterAll
  static void close() {
    if (runtime != null) runtime.close();
    if (provisioning != null) provisioning.close();
  }

  private static ContentVersionDeliveryQueryService service() {
    return new ContentVersionDeliveryQueryService(new PostgresContentVersionDeliveryReader(runtime.dataSource()));
  }

  // ---- every storable golden vector (non-page) ------------------------------------------------------------------------

  @Test
  void everyStorableGoldenVectorAnswersTheGoldenOutcome_bothOrigins() throws Exception {
    ContentVersionDeliveryQueryService service = service();
    Set<String> covered = new TreeSet<>();
    Set<String> origins = new TreeSet<>();
    int delivered = 0;
    int held = 0;
    for (JsonNode vector : golden.get("vectors")) {
      JsonNode body = vector.get("input").get("body");
      if (vector.get("input").get("blockCvRows").size() > 0) continue; // rows for a non-page body: a pure INVALID_INPUT case
      if (!KePublishedBodies.isPublishedArtifactBody(body)) continue; // not storable: no content_hash exists for it
      if ("page".equals(body.get("kind").asText())) continue; // pages: see the page test
      String origin = (stored % 2 == 0) ? "MIGRATION_BASELINE" : "LEGACY_SHADOW";
      String cvId = store(body, origin, KeContentHash.contentHash(body));
      origins.add(origin);
      covered.add(vector.get("name").asText());

      JsonNode expected = vector.get("expected");
      Result result = service.deliver(cvId);
      if ("DELIVERABLE".equals(expected.get("outcome").asText())) {
        assertThat(result).as(vector.get("name").asText()).isInstanceOf(Delivered.class);
        ObjectNode response = ((Delivered) result).response();
        assertContractValid(response);
        assertThat(response.get("contentVersionId").asText()).isEqualTo(cvId);
        assertThat(response.get("artifactKind").asText()).isEqualTo(body.get("kind").asText());
        assertThat(response.get("artifactId").asText()).isEqualTo(body.get("artifactId").asText());
        assertThat(response.get("contentHash").asText()).isEqualTo(KeContentHash.contentHash(body));
        assertThat(response.get("deliveryProjectionVersion").asText()).isEqualTo("ke-delivery-v1");
        assertSameJson(response.get("deliveryBody"), expected.get("deliveryBody"), vector.get("name").asText());
        assertThat(response.get("deliveryHash").asText()).isEqualTo(expected.get("deliveryHash").asText());
        assertThat(response.get("deliveryHash").asText()).isEqualTo(KeContentHash.sha256Hex(KeCanonicalJson.canonicalize(response.get("deliveryBody"))));
        assertThat(response.get("resolvedBlocks")).isEmpty();
        assertThat(forbiddenKeys(response)).as(vector.get("name").asText()).isEmpty();
        assertThat(response.toString()).doesNotContain(golden.get("sentinelMarker").asText());
        delivered++;
      } else {
        assertThat(result).as(vector.get("name").asText()).isInstanceOf(Held.class);
        assertThat(((Held) result).reason().name()).as(vector.get("name").asText()).isEqualTo(expected.get("reason").asText());
        held++;
      }
    }
    assertThat(origins).containsExactly("LEGACY_SHADOW", "MIGRATION_BASELINE");
    // the 28 ratified types, both plane cases and both non-page kinds are all storable and covered
    for (JsonNode row : golden.get("typeTable")) assertThat(covered).contains(row.get("vector").asText());
    assertThat(covered).contains("plane-definition-on-meta-content", "plane-quiz-on-knowledge", "kind-concept", "kind-fact-node");
    assertThat(delivered).isGreaterThanOrEqualTo(25);
    assertThat(held).isGreaterThanOrEqualTo(5);
  }

  @Test
  void anAssessmentResponseCarriesNoAnswerKeyAndNoEdges() throws Exception {
    JsonNode vector = vector("type-assessment");
    JsonNode body = vector.get("input").get("body");
    assertThat(body.toString()).contains("correct_answer").contains("answer_rationale").contains("is_correct"); // the source does
    String cvId = store(body, "LEGACY_SHADOW", KeContentHash.contentHash(body));

    Result result = service().deliver(cvId);
    assertThat(result).isInstanceOf(Delivered.class);
    ObjectNode response = ((Delivered) result).response();
    assertContractValid(response);
    assertThat(forbiddenKeys(response)).isEmpty();
    assertThat(response.toString()).doesNotContain("LEAK-CANARY").doesNotContain("correct_answer").doesNotContain("answer_rationale");
    assertThat(response.get("deliveryBody").get("type").asText()).isEqualTo("assessment");
    JsonNode edges = response.get("deliveryBody").get("body").get("edges");
    assertThat(edges).isNotNull();
    assertThat(edges.isArray()).isTrue();
    assertThat(edges).isEmpty();
  }

  // ---- pages --------------------------------------------------------------------------------------------------------

  @Test
  void everyStorablePageVectorResolvesAgainstTheStoredBlockVersionsExactlyAsTheResolver() throws Exception {
    ContentVersionDeliveryQueryService service = service();
    JsonNode template = vector("type-definition").get("input").get("body");
    Set<String> run = new TreeSet<>();
    Set<String> skipped = new TreeSet<>();
    for (JsonNode original : golden.get("vectors")) {
      JsonNode body0 = original.get("input").get("body");
      if (body0 == null || !body0.isObject() || !"page".equals(body0.path("kind").asText())) continue;
      String name = original.get("name").asText();
      if (UNSTORABLE_PAGE_VECTORS.contains(name)) {
        skipped.add(name);
        continue;
      }
      JsonNode vector = remapIds(original, name); // fresh ids per vector: page vectors share block / CV ids
      JsonNode page = vector.get("input").get("body");
      List<PageBlockResolver.BlockCvRow> rows = new ArrayList<>();
      for (JsonNode r : vector.get("input").get("blockCvRows")) {
        String semver = r.get("legacySemver").isNull() ? null : r.get("legacySemver").asText();
        ObjectNode block = template.deepCopy();
        block.put("artifactId", r.get("blockId").asText());
        block.put("version", semver == null ? "9.9.9" : semver);
        insert(r.get("contentVersionId").asText(), "block", r.get("blockId").asText(), r.get("publishSequence").asInt(), semver, block, "LEGACY_SHADOW", KeContentHash.contentHash(block));
        rows.add(new PageBlockResolver.BlockCvRow(r.get("contentVersionId").asText(), r.get("blockId").asText(), r.get("publishSequence").asLong(), semver));
      }
      String pageCv = store(page, "MIGRATION_BASELINE", KeContentHash.contentHash(page));
      run.add(name);

      Result result = service.deliver(pageCv);
      JsonNode expected = vector.get("expected");
      PageBlockResolver.Resolution pure = PageBlockResolver.resolve(PageBlockResolver.pinsOf(page), rows);
      if ("DELIVERABLE".equals(expected.get("outcome").asText())) {
        assertThat(result).as(name).isInstanceOf(Delivered.class);
        assertThat(pure).isInstanceOf(PageBlockResolver.Resolved.class);
        ObjectNode response = ((Delivered) result).response();
        assertContractValid(response);
        ArrayNode fromResolver = JSON.createArrayNode();
        for (PageBlockResolver.ResolvedBlock b : ((PageBlockResolver.Resolved) pure).blocks()) fromResolver.add(b.toJson());
        assertSameJson(response.get("resolvedBlocks"), fromResolver, name);
        assertSameJson(response.get("resolvedBlocks"), expected.get("resolvedBlocks"), name);
        assertSameJson(response.get("deliveryBody").get("blocks"), response.get("resolvedBlocks"), name);
        assertSameJson(response.get("deliveryBody"), expected.get("deliveryBody"), name);
        assertThat(response.get("deliveryHash").asText()).isEqualTo(KeContentHash.sha256Hex(KeCanonicalJson.canonicalize(expected.get("deliveryBody"))));
      } else {
        assertThat(result).as(name).isInstanceOf(Held.class);
        assertThat(((Held) result).reason().name()).as(name).isEqualTo(expected.get("reason").asText());
        assertThat(pure).isInstanceOf(PageBlockResolver.Unresolved.class);
        assertThat(((PageBlockResolver.Unresolved) pure).reason()).isEqualTo(((Held) result).reason());
      }
    }
    assertThat(skipped).isEqualTo(UNSTORABLE_PAGE_VECTORS);
    assertThat(run).contains("page-pinned-and-tracking-resolved", "page-empty", "page-pinned-duplicate-semver-ambiguous", "page-row-without-semver-invalid");
    assertThat(run).hasSize(8);
  }

  // ---- integrity, not found ------------------------------------------------------------------------------------------

  @Test
  void aTamperedBodyIsRefused() throws Exception {
    JsonNode body = vector("type-rule").get("input").get("body");
    ObjectNode tampered = body.deepCopy();
    ((ObjectNode) tampered.get("body")).put("statement", "sentetik değiştirilmiş kural");
    assertThat(KePublishedBodies.isPublishedArtifactBody(tampered)).isTrue();
    // the stored body was changed after publication: it no longer hashes to its content_hash
    String cvId = store(tampered, "LEGACY_SHADOW", KeContentHash.contentHash(body));
    Result result = service().deliver(cvId);
    assertThat(result).isInstanceOf(IntegrityFailure.class);
    assertThat(((IntegrityFailure) result).detail()).doesNotContain("sentetik");
  }

  @Test
  void aBodyNamingAnotherArtifactThanItsRowIsRefused() throws Exception {
    JsonNode body = vector("type-summary").get("input").get("body");
    String cvId = UUID.randomUUID().toString();
    insert(cvId, "block", UUID.randomUUID().toString(), 1, "1.0.0", body, "MIGRATION_BASELINE", KeContentHash.contentHash(body));
    assertThat(service().deliver(cvId)).isInstanceOf(IntegrityFailure.class);

    String conceptRow = UUID.randomUUID().toString();
    insert(conceptRow, "concept", body.get("artifactId").asText(), 1, null, body, "MIGRATION_BASELINE", KeContentHash.contentHash(body));
    assertThat(service().deliver(conceptRow)).isInstanceOf(IntegrityFailure.class);
  }

  @Test
  void aStoredBodyThatIsNotAPublishedBodyIsRefused() {
    String cvId = UUID.randomUUID().toString();
    ObjectNode notABody = JSON.createObjectNode().put("kind", "block").put("artifactId", UUID.randomUUID().toString());
    insert(cvId, "block", notABody.get("artifactId").asText(), 1, null, notABody, "MIGRATION_BASELINE", KeContentHash.canonicalSha256(notABody));
    assertThat(service().deliver(cvId)).isInstanceOf(IntegrityFailure.class);
  }

  @Test
  void anUnknownIdIsNotFoundAndAMalformedIdIsRejectedBeforeAnyRead() {
    assertThat(service().deliver(UUID.randomUUID().toString())).isInstanceOf(NotFound.class);
    assertThatThrownBy(() -> service().deliver("NOT-A-UUID")).isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> service().deliver(UUID.randomUUID().toString().toUpperCase())).isInstanceOf(IllegalArgumentException.class);
  }

  // ---- reads nothing but content_version; byte-identical -------------------------------------------------------------

  @Test
  void theReaderSelectsOnlyFromContentVersion_neverAnEdgeRow() throws Exception {
    JsonNode assessment = vector("type-assessment").get("input").get("body");
    String assessmentCv = store(assessment, "MIGRATION_BASELINE", KeContentHash.contentHash(assessment));
    JsonNode pageVector = remapIds(vector("page-pinned-and-tracking-resolved"), "sql-recording");
    JsonNode template = vector("type-definition").get("input").get("body");
    for (JsonNode r : pageVector.get("input").get("blockCvRows")) {
      ObjectNode block = template.deepCopy();
      block.put("artifactId", r.get("blockId").asText());
      block.put("version", r.get("legacySemver").asText());
      insert(r.get("contentVersionId").asText(), "block", r.get("blockId").asText(), r.get("publishSequence").asInt(), r.get("legacySemver").asText(), block, "LEGACY_SHADOW", KeContentHash.contentHash(block));
    }
    JsonNode page = pageVector.get("input").get("body");
    String pageCv = store(page, "MIGRATION_BASELINE", KeContentHash.contentHash(page));

    List<String> statements = new CopyOnWriteArrayList<>();
    ContentVersionDeliveryQueryService recorded =
        new ContentVersionDeliveryQueryService(new PostgresContentVersionDeliveryReader(recording(runtime.dataSource(), statements)));
    assertThat(recorded.deliver(assessmentCv)).isInstanceOf(Delivered.class);
    assertThat(recorded.deliver(pageCv)).isInstanceOf(Delivered.class);
    assertThat(recorded.deliver(UUID.randomUUID().toString())).isInstanceOf(NotFound.class);

    assertThat(statements).isNotEmpty();
    for (String sql : statements) {
      String lower = sql.toLowerCase(java.util.Locale.ROOT);
      assertThat(lower).as(sql).startsWith("select").contains("from knowledge_engine.content_version").doesNotContainPattern("\\bedge\\b").doesNotContain(" join ");
      Matcher tables = Pattern.compile("knowledge_engine\\.([a-z_]+)").matcher(lower);
      while (tables.find()) assertThat(tables.group(1)).as(sql).isEqualTo("content_version");
    }
  }

  @Test
  void twoAnswersWithNoInterveningPublishAreByteIdentical() throws Exception {
    JsonNode body = vector("type-timeline").get("input").get("body");
    String cvId = store(body, "LEGACY_SHADOW", KeContentHash.contentHash(body));
    String first = JSON.writeValueAsString(((Delivered) service().deliver(cvId)).response());
    String second = JSON.writeValueAsString(((Delivered) service().deliver(cvId)).response());
    assertThat(second).isEqualTo(first);
  }

  // ---- helpers ------------------------------------------------------------------------------------------------------

  private static JsonNode vector(String name) {
    for (JsonNode v : golden.get("vectors")) if (v.get("name").asText().equals(name)) return v;
    throw new AssertionError("no golden vector " + name);
  }

  /** Stores a body as a new ContentVersion of its own artifact (next free sequence; baseline only at sequence 1). */
  private static String store(JsonNode body, String origin, String contentHash) {
    String kind = body.get("kind").asText();
    String artifactId = body.get("artifactId").asText();
    int sequence = sequences.merge(kind + "/" + artifactId, 1, Integer::sum);
    String effectiveOrigin = sequence == 1 ? origin : "LEGACY_SHADOW";
    String semver = body.has("version") && KePublishedBodies.isSemver(body.get("version")) ? body.get("version").asText() : null;
    String cvId = UUID.randomUUID().toString();
    insert(cvId, kind, artifactId, sequence, semver, body, effectiveOrigin, contentHash);
    stored++;
    return cvId;
  }

  private static void insert(String id, String kind, String artifactId, int sequence, String semver, JsonNode body, String origin, String contentHash) {
    sequences.merge(kind + "/" + artifactId, sequence, Math::max);
    owner.sql(
            "INSERT INTO knowledge_engine.content_version (id, artifact_kind, artifact_id, publish_sequence, legacy_semver, body,"
                + " content_hash, origin, published_at, published_at_source) VALUES (?::uuid, ?, ?::uuid, ?, ?, ?::jsonb, ?, ?, now(), ?)")
        .params(id, kind, artifactId, sequence, semver, body.toString(), contentHash, origin, "MIGRATION_BASELINE".equals(origin) ? "MIGRATION_TIME" : "LEGACY_FACT")
        .update();
  }

  /** The vector with every UUID replaced by a fresh, vector-specific (deterministic, lowercase) one. */
  private static JsonNode remapIds(JsonNode vector, String salt) throws IOException {
    String text = JSON.writeValueAsString(vector);
    Matcher m = ANY_UUID.matcher(text);
    Map<String, String> map = new LinkedHashMap<>();
    StringBuilder out = new StringBuilder();
    while (m.find()) {
      String replacement =
          map.computeIfAbsent(m.group(), old -> UUID.nameUUIDFromBytes((salt + ":" + old).getBytes(StandardCharsets.UTF_8)).toString());
      m.appendReplacement(out, replacement);
    }
    m.appendTail(out);
    return JSON.readTree(out.toString());
  }

  /** JSON value equality independent of Jackson node subtypes (compared as RFC 8785 canonical text). */
  private static void assertSameJson(JsonNode actual, JsonNode expected, String label) {
    assertThat(actual).as(label + " present").isNotNull();
    assertThat(KeCanonicalJson.canonicalize(actual)).as(label).isEqualTo(KeCanonicalJson.canonicalize(expected));
  }

  private static List<String> forbiddenKeys(JsonNode node) {
    List<String> hits = new ArrayList<>();
    walk(node, "$", hits);
    return hits;
  }

  private static void walk(JsonNode node, String where, List<String> hits) {
    if (node.isObject()) {
      for (Iterator<Map.Entry<String, JsonNode>> it = node.fields(); it.hasNext(); ) {
        Map.Entry<String, JsonNode> e = it.next();
        if (FORBIDDEN_KEY.matcher(e.getKey()).matches()) hits.add(where + "." + e.getKey());
        walk(e.getValue(), where + "." + e.getKey(), hits);
      }
    } else if (node.isArray()) {
      for (int i = 0; i < node.size(); i++) walk(node.get(i), where + "[" + i + "]", hits);
    }
  }

  private static void assertContractValid(JsonNode response) {
    assertThat(Contract.violations(response, RESPONSE_SCHEMA, RESPONSE_DEF)).as("schema violations").isEmpty();
    KeGetContentVersionDeliveryResponse typed = Contract.deserializeStrict(response, KeGetContentVersionDeliveryResponse.class);
    assertThat(typed.getContentVersionId()).isNotNull();
    assertThat(typed.getArtifactKind()).isNotNull();
    assertThat(typed.getArtifactId()).isNotNull();
    assertThat(typed.getContentHash()).isNotNull();
    assertThat(typed.getDeliveryProjectionVersion()).isNotNull();
    assertThat(typed.getDeliveryBody()).isNotNull();
    assertThat(typed.getDeliveryHash()).isNotNull();
    assertThat(typed.getResolvedBlocks()).isNotNull();
    assertThat(typed.getPublishSequence()).isGreaterThanOrEqualTo(1);
  }

  /** A DataSource whose connections record every SQL text they prepare or execute. */
  private static DataSource recording(DataSource target, List<String> statements) {
    return (DataSource)
        Proxy.newProxyInstance(
            ContentVersionDeliveryQueryIT.class.getClassLoader(),
            new Class<?>[] {DataSource.class},
            (proxy, method, args) -> {
              Object result = invoke(target, method, args);
              if (result instanceof Connection connection) {
                return Proxy.newProxyInstance(
                    ContentVersionDeliveryQueryIT.class.getClassLoader(),
                    new Class<?>[] {Connection.class},
                    (p, m, a) -> {
                      if ((m.getName().equals("prepareStatement") || m.getName().equals("prepareCall")) && a != null && a[0] instanceof String sql) {
                        statements.add(sql);
                      }
                      if (m.getName().equals("createStatement")) {
                        throw new AssertionError("the reader must use prepared statements only");
                      }
                      return invoke(connection, m, a);
                    });
              }
              return result;
            });
  }

  private static Object invoke(Object target, Method method, Object[] args) throws Throwable {
    try {
      return method.invoke(target, args);
    } catch (InvocationTargetException e) {
      throw e.getCause();
    }
  }

  /**
   * The W6-C contract as a check (WAVE6_EXECUTION_BRIEF §4 W6-S "schema validation in Java"): (1) strict Jackson into the
   * generated type ({@code FAIL_ON_UNKNOWN_PROPERTIES}, wire-value enums); (2) a structural Draft 2020-12 walk of the
   * schema source read from {@code contracts/schema/**} by repo-relative path ({@code $ref} across files, {@code allOf} /
   * {@code anyOf} / {@code oneOf} / {@code not} / {@code if}, {@code required}, {@code properties}, {@code
   * additionalProperties}, {@code type}, {@code const}, {@code enum}, {@code pattern}, length / item / numeric bounds,
   * {@code uniqueItems}, {@code format}). An unknown assertion keyword fails the check instead of being ignored. No new
   * library, no Node call (the {@code AccountEventContract} precedent).
   */
  static final class Contract {
    private static final ObjectMapper MAPPER = new ObjectMapper();
    private static final ObjectMapper STRICT =
        new ObjectMapper()
            .enable(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES)
            .enable(DeserializationFeature.FAIL_ON_NULL_FOR_PRIMITIVES)
            .registerModule(wireEnums());
    private static final String ID_PREFIX = "https://contracts.kpss-os.dev/schema/";
    private static final Set<String> ANNOTATIONS =
        Set.of("$schema", "$id", "$defs", "$comment", "title", "description", "tsType", "examples", "default", "deprecated", "readOnly", "writeOnly");
    private static final Map<String, JsonNode> CACHE = new HashMap<>();

    private Contract() {}

    static Path repoRoot() {
      Path dir = Path.of("").toAbsolutePath();
      while (dir != null && !Files.isDirectory(dir.resolve("contracts/schema/queries"))) dir = dir.getParent();
      assertThat(dir).as("located the repo root").isNotNull();
      return dir;
    }

    static synchronized JsonNode schema(String relative) {
      return CACHE.computeIfAbsent(
          relative,
          r -> {
            try {
              return MAPPER.readTree(Files.readString(repoRoot().resolve(r), StandardCharsets.UTF_8));
            } catch (IOException e) {
              throw new UncheckedIOException(e);
            }
          });
    }

    static <T> T deserializeStrict(JsonNode value, Class<T> type) {
      try {
        return STRICT.treeToValue(value, type);
      } catch (IOException e) {
        throw new AssertionError("does not deserialize strictly into " + type.getSimpleName() + ": " + e.getMessage(), e);
      }
    }

    /** Every violation of {@code instance} against {@code schemaFile#fragment} (empty = valid). */
    static List<String> violations(JsonNode instance, String schemaFile, String fragment) {
      List<String> out = new ArrayList<>();
      validate(instance, pointer(schema(schemaFile), fragment.startsWith("#") ? fragment.substring(1) : fragment), schemaFile, "$", out);
      return out;
    }

    private static void validate(JsonNode value, JsonNode schema, String file, String path, List<String> out) {
      if (schema.isBoolean()) {
        if (!schema.asBoolean()) out.add(path + ": schema false");
        return;
      }
      for (Iterator<String> it = schema.fieldNames(); it.hasNext(); ) {
        String keyword = it.next();
        JsonNode arg = schema.get(keyword);
        if (ANNOTATIONS.contains(keyword) || keyword.startsWith("x-")) continue;
        switch (keyword) {
          case "$ref" -> {
            String[] target = resolve(file, arg.asText());
            validate(value, pointer(schema(target[0]), target[1]), target[0], path, out);
          }
          case "allOf" -> arg.forEach(sub -> validate(value, sub, file, path, out));
          case "anyOf", "oneOf" -> {
            int matched = 0;
            for (JsonNode sub : arg) {
              List<String> local = new ArrayList<>();
              validate(value, sub, file, path, local);
              if (local.isEmpty()) matched++;
            }
            if (keyword.equals("anyOf") ? matched == 0 : matched != 1) out.add(path + ": " + keyword + " matched " + matched);
          }
          case "not" -> {
            List<String> local = new ArrayList<>();
            validate(value, arg, file, path, local);
            if (local.isEmpty()) out.add(path + ": not");
          }
          case "if" -> {
            List<String> local = new ArrayList<>();
            validate(value, arg, file, path, local);
            JsonNode branch = local.isEmpty() ? schema.get("then") : schema.get("else");
            if (branch != null) validate(value, branch, file, path, out);
          }
          case "then", "else" -> {}
          case "type" -> {
            boolean ok = false;
            for (JsonNode t : arg.isArray() ? arg : MAPPER.createArrayNode().add(arg)) ok |= hasType(value, t.asText());
            if (!ok) out.add(path + ": type " + arg + " but was " + value.getNodeType());
          }
          case "const" -> {
            if (!equalJson(value, arg)) out.add(path + ": const " + arg);
          }
          case "enum" -> {
            boolean ok = false;
            for (JsonNode option : arg) ok |= equalJson(value, option);
            if (!ok) out.add(path + ": not in enum " + arg);
          }
          case "pattern" -> {
            if (value.isTextual() && !Pattern.compile(arg.asText()).matcher(value.asText()).find()) out.add(path + ": pattern " + arg.asText());
          }
          case "format" -> {
            if (value.isTextual()) checkFormat(arg.asText(), value.asText(), path, out);
          }
          case "minLength" -> {
            if (value.isTextual() && value.asText().codePointCount(0, value.asText().length()) < arg.asInt()) out.add(path + ": minLength " + arg);
          }
          case "maxLength" -> {
            if (value.isTextual() && value.asText().codePointCount(0, value.asText().length()) > arg.asInt()) out.add(path + ": maxLength " + arg);
          }
          case "minimum" -> {
            if (value.isNumber() && value.decimalValue().compareTo(arg.decimalValue()) < 0) out.add(path + ": minimum " + arg);
          }
          case "maximum" -> {
            if (value.isNumber() && value.decimalValue().compareTo(arg.decimalValue()) > 0) out.add(path + ": maximum " + arg);
          }
          case "required" -> {
            if (value.isObject()) {
              arg.forEach(r -> {
                if (!value.has(r.asText())) out.add(path + ": missing required " + r.asText());
              });
            }
          }
          case "properties" -> {
            if (value.isObject()) {
              arg.fieldNames().forEachRemaining(name -> {
                if (value.has(name)) validate(value.get(name), arg.get(name), file, path + "." + name, out);
              });
            }
          }
          case "additionalProperties" -> {
            if (value.isObject()) {
              JsonNode declared = schema.get("properties");
              value.fieldNames().forEachRemaining(name -> {
                if (declared == null || !declared.has(name)) validate(value.get(name), arg, file, path + "." + name, out);
              });
            }
          }
          case "items" -> {
            if (value.isArray()) for (int i = 0; i < value.size(); i++) validate(value.get(i), arg, file, path + "[" + i + "]", out);
          }
          case "minItems" -> {
            if (value.isArray() && value.size() < arg.asInt()) out.add(path + ": minItems " + arg);
          }
          case "maxItems" -> {
            if (value.isArray() && value.size() > arg.asInt()) out.add(path + ": maxItems " + arg);
          }
          case "uniqueItems" -> {
            if (value.isArray() && arg.asBoolean()) {
              Set<JsonNode> seen = new HashSet<>();
              value.forEach(item -> {
                if (!seen.add(item)) out.add(path + ": duplicate item");
              });
            }
          }
          default -> throw new AssertionError("unsupported JSON Schema keyword '" + keyword + "' in " + file + " at " + path);
        }
      }
    }

    private static void checkFormat(String format, String text, String path, List<String> out) {
      switch (format) {
        case "date-time" -> {
          try {
            OffsetDateTime.parse(text);
          } catch (RuntimeException e) {
            out.add(path + ": not a date-time");
          }
        }
        case "uuid" -> {
          try {
            UUID.fromString(text);
          } catch (RuntimeException e) {
            out.add(path + ": not a uuid");
          }
        }
        default -> {} // other formats are annotations in Draft 2020-12
      }
    }

    private static boolean hasType(JsonNode value, String type) {
      return switch (type) {
        case "string" -> value.isTextual();
        case "integer" -> value.isIntegralNumber() || (value.isNumber() && value.decimalValue().stripTrailingZeros().scale() <= 0);
        case "number" -> value.isNumber();
        case "boolean" -> value.isBoolean();
        case "null" -> value.isNull();
        case "object" -> value.isObject();
        case "array" -> value.isArray();
        default -> throw new AssertionError("unknown JSON Schema type " + type);
      };
    }

    private static boolean equalJson(JsonNode a, JsonNode b) {
      if (a.isNumber() && b.isNumber()) return a.decimalValue().compareTo(b.decimalValue()) == 0;
      return a.equals(b);
    }

    /** {@code [file, jsonPointer]} of a {@code $ref}. */
    private static String[] resolve(String currentFile, String ref) {
      int hash = ref.indexOf('#');
      String base = hash < 0 ? ref : ref.substring(0, hash);
      String fragment = hash < 0 ? "" : ref.substring(hash + 1);
      String file;
      if (base.isEmpty()) {
        file = currentFile;
      } else if (base.startsWith(ID_PREFIX)) {
        file = "contracts/schema/" + base.substring(ID_PREFIX.length());
      } else {
        throw new AssertionError("unsupported $ref base " + base + " in " + currentFile);
      }
      return new String[] {file, fragment};
    }

    private static JsonNode pointer(JsonNode doc, String fragment) {
      JsonNode node = fragment.isEmpty() ? doc : doc.at(fragment);
      if (node == null || node.isMissingNode()) throw new AssertionError("unresolvable $ref fragment " + fragment);
      return node;
    }

    /** Generated contract enums carry their wire value and a static {@code fromWire(String)}; Jackson uses it. */
    private static SimpleModule wireEnums() {
      SimpleModule module = new SimpleModule("w6s-wire-enums");
      module.setDeserializerModifier(
          new BeanDeserializerModifier() {
            @Override
            public JsonDeserializer<?> modifyEnumDeserializer(
                DeserializationConfig config, JavaType type, BeanDescription beanDesc, JsonDeserializer<?> deserializer) {
              Class<?> raw = type.getRawClass();
              try {
                Method fromWire = raw.getMethod("fromWire", String.class);
                if (!Modifier.isStatic(fromWire.getModifiers())) return deserializer;
                return new JsonDeserializer<Object>() {
                  @Override
                  public Object deserialize(JsonParser p, DeserializationContext ctxt) throws IOException {
                    String wire = p.getValueAsString();
                    try {
                      return fromWire.invoke(null, wire);
                    } catch (ReflectiveOperationException e) {
                      throw new IOException("unknown " + raw.getSimpleName() + " wire value " + wire, e);
                    }
                  }
                };
              } catch (NoSuchMethodException notWireEnum) {
                return deserializer;
              }
            }
          });
      return module;
    }
  }
}

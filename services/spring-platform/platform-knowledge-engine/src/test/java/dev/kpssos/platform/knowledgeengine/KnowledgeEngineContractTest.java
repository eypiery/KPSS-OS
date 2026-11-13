package dev.kpssos.platform.knowledgeengine;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.JsonNodeFactory;
import com.fasterxml.jackson.databind.node.ObjectNode;
import dev.kpssos.contracts.generated.KeArtifactKind;
import dev.kpssos.contracts.generated.KeAuthoringOp;
import dev.kpssos.contracts.generated.KeAuthoringSnapshotFailureCode;
import dev.kpssos.contracts.generated.KeAuthoringTable;
import dev.kpssos.contracts.generated.KeConceptUsabilityVerdict;
import dev.kpssos.contracts.generated.KeContentVersionPublishedEvent;
import dev.kpssos.contracts.generated.KeGetAuthoringSnapshotRequest;
import dev.kpssos.contracts.generated.KeGetAuthoringSnapshotResponse;
import dev.kpssos.contracts.generated.KeGetConceptUsabilityRequest;
import dev.kpssos.contracts.generated.KeGetConceptUsabilityResponse;
import dev.kpssos.contracts.generated.KeLegacyFactFailureCode;
import dev.kpssos.contracts.generated.KeLegacyMutationRecordedEvent;
import dev.kpssos.contracts.generated.KePublishedArtifactBody;
import dev.kpssos.contracts.generated.KePublishedBlockBody;
import dev.kpssos.contracts.generated.KePublishedConceptBody;
import dev.kpssos.contracts.generated.KePublishedFactNodeBody;
import dev.kpssos.contracts.generated.KePublishedPageBody;
import dev.kpssos.platform.knowledgeengine.canonical.KeCanonicalJson;
import dev.kpssos.platform.knowledgeengine.canonical.KeContentHash;
import dev.kpssos.platform.knowledgeengine.canonical.KeContentVersionIdentity;
import java.io.IOException;
import java.lang.reflect.Field;
import java.lang.reflect.Method;
import java.lang.reflect.Modifier;
import java.lang.reflect.ParameterizedType;
import java.lang.reflect.Type;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.regex.Pattern;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;

/**
 * W5-C — the five Knowledge Engine neutral contracts conform on the Spring side (WAVE5_EXECUTION_BRIEF §4 "W5-C").
 *
 * <p>The golden vectors are the SAME language-neutral files the TypeScript suite reads
 * ({@code contracts/conformance/knowledge-engine.*.golden.json}); the schemas are the canonical
 * {@code contracts/schema/**} sources; the Java types are the GENERATED ones ({@code dev.kpssos.contracts.generated},
 * DO NOT EDIT). Pinned here, following the earlier Spring {@code *ContractTest} pattern:
 *
 * <ul>
 *   <li>every KE schema enum is EXACTLY the generated Java enum, in order; the operation enum is the closed 28;
 *   <li>every generated KE type has EXACTLY the fields its schema declares (allOf branches included);
 *   <li>every golden vector is accepted by the JSON Schema (a strict Draft 2020-12 subset evaluator over exactly the
 *       keywords these schemas use), every rejected vector is refused by it exactly when {@code schemaValid} is false;
 *   <li>every golden vector binds into the generated Java types (enums through {@code fromWire}, unknown members
 *       refused) and wires back LOSSLESSLY;
 *   <li>every hash / key / id in the goldens is reproduced by the Spring {@link KeCanonicalJson}, {@link KeContentHash}
 *       and {@link KeContentVersionIdentity}: effect keys + post-state hashes, snapshot row keys + row hashes, the
 *       deterministic ContentVersion id and the content hash an event points at.
 * </ul>
 *
 * <p>Hermetic: no network, no DB, no Node→Spring call; synthetic identifiers only.
 */
class KnowledgeEngineContractTest {

  private static final ObjectMapper JSON = new ObjectMapper();
  private static final JsonNodeFactory NODES = JsonNodeFactory.instance;
  private static final String BASE = "https://contracts.kpss-os.dev/schema/";
  private static final String SHARED = "shared/knowledge-engine.v1.json";
  private static final String FACT = "events/knowledge-engine-legacy-mutation-recorded.v1.json";
  private static final String PUBLISHED = "events/knowledge-engine-content-version-published.v1.json";
  private static final String SNAPSHOT = "queries/knowledge-engine.get-authoring-snapshot.v1.json";
  private static final String USABILITY = "queries/knowledge-engine.get-concept-usability.v1.json";
  private static final List<String> MODULES = List.of(SHARED, FACT, PUBLISHED, SNAPSHOT, USABILITY);
  private static final String SYNTHETIC_UUID_PREFIX = "00000000-0000-4000-8000-0000000";

  private static final Path REPO = repoRoot();
  private static final Schemas SCHEMAS = Schemas.load(REPO.resolve("contracts/schema"));
  private static final JsonNode HASH = golden("knowledge-engine.content-hash.v1.golden.json");
  private static final JsonNode FACTS = golden("knowledge-engine.legacy-mutation-recorded.v1.golden.json");
  private static final JsonNode EVENTS = golden("knowledge-engine.content-version-published.v1.golden.json");
  private static final JsonNode PAGES = golden("knowledge-engine.get-authoring-snapshot.v1.golden.json");
  private static final JsonNode USABLE = golden("knowledge-engine.get-concept-usability.v1.golden.json");

  private static Path repoRoot() {
    Path dir = Path.of("").toAbsolutePath();
    while (dir != null) {
      if (Files.isRegularFile(dir.resolve("contracts/conformance/knowledge-engine.content-hash.v1.golden.json"))) {
        return dir;
      }
      dir = dir.getParent();
    }
    throw new IllegalStateException("could not locate the repository root (contracts/conformance) from " + Path.of("").toAbsolutePath());
  }

  private static JsonNode readJson(Path file) {
    try {
      return JSON.readTree(Files.readString(file, StandardCharsets.UTF_8));
    } catch (IOException e) {
      throw new IllegalStateException(file.toString(), e);
    }
  }

  private static JsonNode golden(String name) {
    return readJson(REPO.resolve("contracts/conformance").resolve(name));
  }

  private static JsonNode doc(String module) {
    return SCHEMAS.doc(BASE + module);
  }

  private static JsonNode def(String module, String name) {
    JsonNode d = doc(module).get("$defs").get(name);
    assertThat(d).as(module + "#/$defs/" + name).isNotNull();
    return d;
  }

  private static boolean schemaAccepts(String module, String defName, JsonNode instance) {
    return SCHEMAS.validate(def(module, defName), BASE + module, instance);
  }

  private static List<JsonNode> each(JsonNode array) {
    List<JsonNode> out = new ArrayList<>();
    array.forEach(out::add);
    return out;
  }

  private static String name(JsonNode vector) {
    return vector.get("name").asText();
  }

  private static List<String> texts(JsonNode array) {
    List<String> out = new ArrayList<>();
    array.forEach(n -> out.add(n.asText()));
    return out;
  }

  // ===================================================================================================================
  // the contract artefacts
  // ===================================================================================================================

  @Test
  void theFiveModulesExistWithTheirContractIdentity() {
    Map<String, String[]> expected = new LinkedHashMap<>();
    expected.put(SHARED, new String[] {"shared", "knowledgeEngine.publishedArtifact"});
    expected.put(FACT, new String[] {"event", "knowledge_engine.legacy.mutation_recorded"});
    expected.put(PUBLISHED, new String[] {"event", "knowledge_engine.content_version.published"});
    expected.put(SNAPSHOT, new String[] {"query", "knowledgeEngine.getAuthoringSnapshot"});
    expected.put(USABILITY, new String[] {"query", "knowledgeEngine.getConceptUsability"});
    for (Map.Entry<String, String[]> e : expected.entrySet()) {
      JsonNode xc = doc(e.getKey()).get("x-contract");
      assertThat(doc(e.getKey()).get("$id").asText()).isEqualTo(BASE + e.getKey());
      assertThat(xc.get("kind").asText()).as(e.getKey()).isEqualTo(e.getValue()[0]);
      assertThat(xc.get("name").asText()).as(e.getKey()).isEqualTo(e.getValue()[1]);
      assertThat(xc.get("version").asInt()).as(e.getKey()).isEqualTo(1);
    }
    // the two queries are NOT BOUND to any transport in Wave 5
    assertThat(doc(SNAPSHOT).get("x-contract").get("transport").asText()).startsWith("NOT BOUND");
    assertThat(doc(USABILITY).get("x-contract").get("transport").asText()).startsWith("NOT BOUND");
    // producers + aggregate types are the brief's
    assertThat(doc(FACT).get("x-contract").get("producer").asText()).isEqualTo("kpss-core");
    assertThat(doc(FACT).get("x-contract").get("aggregateType").asText()).isEqualTo("knowledge_engine_authoring");
    assertThat(doc(PUBLISHED).get("x-contract").get("producer").asText()).isEqualTo("platform-knowledge-engine");
    assertThat(doc(PUBLISHED).get("x-contract").get("aggregateType").asText()).isEqualTo("knowledge_engine_artifact");
    assertThat(def(FACT, "KeLegacyMutationAggregateId").get("const").asText()).isEqualTo("global");
    // each event pins its envelope MAJOR to its contract version
    assertThat(def(FACT, "KeLegacyMutationRecordedEnvelopeVersion").get("pattern").asText()).isEqualTo("^1\\.\\d+\\.\\d+$");
    assertThat(def(PUBLISHED, "KeContentVersionPublishedEnvelopeVersion").get("pattern").asText()).isEqualTo("^1\\.\\d+\\.\\d+$");
  }

  @Test
  void noKeSchemaTextCarriesTheSpringForbiddenRoleColumnTokens() throws IOException {
    String snake = "ke" + "_role";
    String camel = "ke" + "Role";
    for (String module : MODULES) {
      String text = Files.readString(REPO.resolve("contracts/schema").resolve(module), StandardCharsets.UTF_8);
      assertThat(text).as(module).doesNotContain(snake).doesNotContain(camel);
    }
  }

  @Test
  void exactlyTheContentHashedBodiesTheirCompositionRowsAndTheContentVersionPayloadAreClosed() {
    Map<String, List<String>> expected = new LinkedHashMap<>();
    expected.put(
        SHARED,
        List.of("KePublishedBlockBody", "KePublishedBlockFactRef", "KePublishedConceptBody", "KePublishedFactNodeBody", "KePublishedPageBlock", "KePublishedPageBody"));
    expected.put(PUBLISHED, List.of("KeContentVersionPublishedPayload"));
    expected.put(FACT, List.of());
    expected.put(SNAPSHOT, List.of());
    expected.put(USABILITY, List.of());
    for (Map.Entry<String, List<String>> e : expected.entrySet()) {
      TreeSet<String> closed = new TreeSet<>();
      doc(e.getKey()).get("$defs").fields().forEachRemaining(d -> {
        if (d.getValue().has("additionalProperties")) {
          assertThat(d.getValue().get("additionalProperties").isBoolean() && !d.getValue().get("additionalProperties").booleanValue()).as(d.getKey()).isTrue();
          closed.add(d.getKey());
        }
      });
      assertThat(closed).as(e.getKey()).containsExactlyElementsOf(new TreeSet<>(e.getValue()));
    }
  }

  // ===================================================================================================================
  // vocabulary: schema enum = generated Java enum
  // ===================================================================================================================

  @Test
  void everyKeSchemaEnumIsExactlyTheGeneratedJavaEnumInOrder() throws Exception {
    int compared = 0;
    for (String module : MODULES) {
      for (Iterator<Map.Entry<String, JsonNode>> it = doc(module).get("$defs").fields(); it.hasNext(); ) {
        Map.Entry<String, JsonNode> d = it.next();
        List<String> schemaValues;
        if (d.getValue().has("enum")) {
          schemaValues = texts(d.getValue().get("enum"));
        } else if (d.getValue().has("const") && d.getValue().get("const").isTextual()) {
          schemaValues = List.of(d.getValue().get("const").asText());
        } else {
          continue;
        }
        Class<?> generated = generatedClass(d.getKey());
        if (generated == null || !generated.isEnum()) {
          continue;
        }
        assertThat(wireValues(generated)).as(module + "#" + d.getKey()).isEqualTo(schemaValues);
        compared++;
      }
    }
    assertThat(compared).as("KE enums compared").isGreaterThanOrEqualTo(20);
    assertThat(wireValues(KeLegacyFactFailureCode.class)).contains("ENVELOPE_OVERSIZE");
    assertThat(wireValues(KeConceptUsabilityVerdict.class)).containsExactly("USABLE", "NOT_USABLE", "UNKNOWN");
    assertThat(wireValues(KeAuthoringSnapshotFailureCode.class)).containsExactly("SNAPSHOT_STALE", "INVALID_CURSOR");
    assertThat(wireValues(KeArtifactKind.class)).containsExactly("concept", "fact_node", "block", "page");
  }

  @Test
  void keAuthoringOpIsTheClosed28WritePaths() throws Exception {
    List<String> expected = new ArrayList<>();
    for (String o : List.of("create", "add_alias", "rename", "merge", "split", "deprecate", "redirect")) expected.add("concept." + o);
    for (String o : List.of("create", "create_version", "approve_version", "promote_version")) expected.add("fact_node." + o);
    for (String o : List.of("create", "create_version", "promote_update_version")) expected.add("block." + o);
    expected.addAll(List.of("lifecycle.transition", "page.compose", "page.append_block", "edge.propose", "review.submit_outcome", "review.assert_exit", "validation.run"));
    for (String o : List.of("propose_rfc", "advance_rfc_stage", "record_adr", "grant_exception", "grant_override", "transfer_ownership", "record_audit_log")) {
      expected.add("governance." + o);
    }
    assertThat(expected).hasSize(28);
    assertThat(wireValues(KeAuthoringOp.class)).isEqualTo(expected);
    assertThat(texts(def(SHARED, "KeAuthoringOp").get("enum"))).isEqualTo(expected);
    for (String op : expected) {
      assertThat(op).doesNotContain("submit_for_review").doesNotContain("escalat").doesNotStartWith("ai.");
    }
    assertThatThrownBy(() -> KeAuthoringOp.fromWire("concept.submit_for_review")).isInstanceOf(IllegalArgumentException.class);
  }

  @Test
  void theAuthoringTableOrderIsTheGoldenOneTheSchemaEnumAndTheGeneratedEnum() throws Exception {
    List<String> golden = new ArrayList<>();
    PAGES.get("tables").forEach(t -> golden.add(t.get("table").asText()));
    assertThat(golden).hasSize(32).endsWith("profile_role_assignment").startsWith("concept");
    assertThat(texts(def(SHARED, "KeAuthoringTable").get("enum"))).isEqualTo(golden);
    assertThat(wireValues(KeAuthoringTable.class)).isEqualTo(golden);
    // the role mirror carries exactly {user_id, role}
    JsonNode roleMirror = each(PAGES.get("pages")).stream().filter(p -> "last-page-role-mirror".equals(name(p))).findFirst().orElseThrow().get("page");
    for (JsonNode row : roleMirror.get("rows")) {
      TreeSet<String> keys = new TreeSet<>();
      row.fieldNames().forEachRemaining(keys::add);
      assertThat(keys).containsExactly("role", "user_id");
    }
  }

  // ===================================================================================================================
  // generated Java types = schema shapes
  // ===================================================================================================================

  @Test
  void everyGeneratedKeTypeHasExactlyTheFieldsItsSchemaDeclares() {
    int compared = 0;
    for (String module : MODULES) {
      for (Iterator<Map.Entry<String, JsonNode>> it = doc(module).get("$defs").fields(); it.hasNext(); ) {
        Map.Entry<String, JsonNode> d = it.next();
        Set<String> properties = SCHEMAS.propertiesOf(d.getValue(), BASE + module);
        if (properties.isEmpty()) {
          continue;
        }
        Class<?> generated = generatedClass(d.getKey());
        assertThat(generated).as("generated Java type for " + module + "#" + d.getKey()).isNotNull();
        assertThat(fieldNames(generated)).as(d.getKey()).isEqualTo(new TreeSet<>(properties));
        compared++;
      }
    }
    assertThat(compared).as("KE object types compared").isGreaterThanOrEqualTo(15);
  }

  @Test
  void everyBodyFieldIsRequiredAndTheUnionListsExactlyTheFourKinds() {
    List<String> kinds = List.of("KePublishedConceptBody", "KePublishedFactNodeBody", "KePublishedBlockBody", "KePublishedPageBody");
    Set<String> branchKeys = new TreeSet<>();
    for (String kind : kinds) {
      JsonNode d = def(SHARED, kind);
      TreeSet<String> props = new TreeSet<>();
      d.get("properties").fieldNames().forEachRemaining(props::add);
      assertThat(new TreeSet<>(texts(d.get("required")))).as(kind).isEqualTo(props);
      branchKeys.addAll(props);
      for (String key : props) {
        assertThat(Pattern.compile("At$|_at$|[Oo]wner|[Ss]tatus|createdBy|position|seq").matcher(key).find()).as(kind + "." + key).isFalse();
      }
    }
    JsonNode union = def(SHARED, "KePublishedArtifactBody");
    List<String> refs = new ArrayList<>();
    union.get("oneOf").forEach(b -> refs.add(b.get("$ref").asText()));
    assertThat(refs).isEqualTo(kinds.stream().map(k -> "#/$defs/" + k).toList());
    TreeSet<String> unionKeys = new TreeSet<>();
    union.get("properties").fieldNames().forEachRemaining(unionKeys::add);
    assertThat(unionKeys).isEqualTo(branchKeys);
  }

  // ===================================================================================================================
  // published bodies (content-hash golden)
  // ===================================================================================================================

  private static Class<?> bodyClassOf(String kind) {
    return switch (kind) {
      case "concept" -> KePublishedConceptBody.class;
      case "fact_node" -> KePublishedFactNodeBody.class;
      case "block" -> KePublishedBlockBody.class;
      case "page" -> KePublishedPageBody.class;
      default -> throw new IllegalArgumentException(kind);
    };
  }

  @Test
  void everyGoldenBodyIsSchemaValidBindsIntoItsGeneratedTypeLosslesslyAndHashesExactly() {
    for (JsonNode v : each(HASH.get("bodies"))) {
      JsonNode body = v.get("body");
      assertThat(schemaAccepts(SHARED, "KePublishedArtifactBody", body)).as(name(v)).isTrue();
      Class<?> type = bodyClassOf(body.get("kind").asText());
      assertThat(Binder.roundTrip(body, type)).as(name(v)).isEqualTo(Json.normalized(body));
      KePublishedArtifactBody union = (KePublishedArtifactBody) Binder.bind(body, KePublishedArtifactBody.class);
      assertThat(union.getKind().wireValue()).isEqualTo(body.get("kind").asText());
      assertThat(KeContentHash.contentHash(body)).as(name(v)).isEqualTo(v.get("contentHash").asText());
      assertThat(KeCanonicalJson.canonicalize(body)).as(name(v)).isEqualTo(v.get("canonical").asText());
    }
  }

  @Test
  void everyRejectedBodyIsRefusedBySchemaExactlyWhenSchemaValidIsFalse_andAlwaysByTheSpringPredicate() {
    for (JsonNode r : each(HASH.get("rejectedBodies"))) {
      assertThat(schemaAccepts(SHARED, "KePublishedArtifactBody", r.get("body"))).as(name(r)).isEqualTo(r.get("schemaValid").asBoolean());
      assertThatThrownBy(() -> KeContentHash.contentHash(r.get("body"))).as(name(r)).isInstanceOf(IllegalArgumentException.class);
    }
  }

  // ===================================================================================================================
  // knowledge_engine.legacy.mutation_recorded
  // ===================================================================================================================

  @Test
  void everyGoldenFactIsSchemaValidAndBindsIntoTheGeneratedEventLosslessly() {
    List<Long> sequences = new ArrayList<>();
    for (JsonNode v : each(FACTS.get("vectors"))) {
      JsonNode event = v.get("event");
      assertThat(event.get("eventId").asText()).startsWith(SYNTHETIC_UUID_PREFIX);
      assertThat(schemaAccepts(FACT, "KeLegacyMutationRecordedEvent", event)).as(name(v)).isTrue();
      assertThat(Binder.roundTrip(event, KeLegacyMutationRecordedEvent.class)).as(name(v)).isEqualTo(Json.normalized(event));
      KeLegacyMutationRecordedEvent bound = (KeLegacyMutationRecordedEvent) Binder.bind(event, KeLegacyMutationRecordedEvent.class);
      sequences.add(bound.getAggregateVersion());
      assertThat(bound.getAggregateId().wireValue()).isEqualTo("global");
      assertThat(bound.getProducer().wireValue()).isEqualTo("kpss-core");
      assertThat(KeCanonicalJson.isCanonicalizable(event)).as(name(v)).isTrue();
      assertThat(utf8Length(event)).as(name(v)).isLessThanOrEqualTo(FACTS.get("maxEnvelopeBytes").asInt());
    }
    assertThat(sequences).containsExactly(1L, 2L, 3L, 4L);
  }

  @Test
  void everyEffectKeyAndPostStateHashIsReproducedBySpringCanonicalJson() {
    Map<String, List<String>> keyColumns = keyColumns();
    List<String> tableOrder = new ArrayList<>(keyColumns.keySet());
    int effects = 0;
    for (JsonNode v : each(FACTS.get("vectors"))) {
      List<JsonNode> list = each(v.get("event").get("payload").get("effects"));
      List<JsonNode> rows = each(v.get("postStateRows"));
      assertThat(rows).as(name(v)).hasSameSizeAs(list);
      for (int i = 0; i < list.size(); i++) {
        JsonNode effect = list.get(i);
        JsonNode row = rows.get(i);
        String table = effect.get("table").asText();
        assertThat(row.get("table").asText()).isEqualTo(table);
        assertThat(row.get("key").asText()).isEqualTo(effect.get("key").asText());
        // the key is canonical JSON over exactly the table's key columns
        JsonNode parsedKey = KeCanonicalJson.parseStrict(effect.get("key").asText());
        assertThat(fieldNames(parsedKey)).as(name(v) + " " + table).isEqualTo(new TreeSet<>(keyColumns.get(table)));
        assertThat(KeCanonicalJson.canonicalize(parsedKey)).isEqualTo(effect.get("key").asText());
        if (row.get("row").isNull()) {
          assertThat(effect.get("postStateHash").isNull()).as(name(v) + " deleted row").isTrue();
        } else {
          assertThat(rowKey(table, row.get("row"), keyColumns)).as(name(v) + " " + table).isEqualTo(effect.get("key").asText());
          assertThat(KeContentHash.authoringRowHash(row.get("row"))).as(name(v) + " " + table).isEqualTo(effect.get("postStateHash").asText());
        }
        if (i > 0) {
          JsonNode prev = list.get(i - 1);
          int byTable = tableOrder.indexOf(prev.get("table").asText()) - tableOrder.indexOf(table);
          boolean ascending = byTable < 0 || (byTable == 0 && prev.get("key").asText().compareTo(effect.get("key").asText()) < 0);
          assertThat(ascending).as(name(v) + " effects sorted by (table order, UTF-16 key)").isTrue();
        }
        effects++;
      }
    }
    assertThat(effects).isGreaterThan(4);
  }

  @Test
  void everyRejectedFactIsRefusedByTheSchemaExactlyWhenSchemaValidIsFalse() {
    for (JsonNode r : each(FACTS.get("rejected"))) {
      assertThat(schemaAccepts(FACT, "KeLegacyMutationRecordedEvent", r.get("event"))).as(name(r)).isEqualTo(r.get("schemaValid").asBoolean());
      assertThat(wireValues(KeLegacyFactFailureCode.class)).contains(r.get("expected").asText());
    }
  }

  @Test
  void theOversizeFactIsSchemaValidButAboveTheProducerByteLimit() {
    JsonNode oversize = FACTS.get("oversize");
    JsonNode base = each(FACTS.get("vectors")).stream().filter(v -> name(v).equals(oversize.get("base").asText())).findFirst().orElseThrow().get("event");
    ObjectNode big = base.deepCopy();
    JsonNode pad = oversize.get("pad");
    List<String> path = texts(pad.get("path"));
    ObjectNode target = big;
    for (int i = 0; i < path.size() - 1; i++) {
      target = (ObjectNode) target.get(path.get(i));
    }
    target.put(path.get(path.size() - 1), pad.get("char").asText().repeat(pad.get("length").asInt()));
    assertThat(schemaAccepts(FACT, "KeLegacyMutationRecordedEvent", big)).isEqualTo(oversize.get("schemaValid").asBoolean());
    assertThat(utf8Length(big)).isGreaterThan(FACTS.get("maxEnvelopeBytes").asInt());
    assertThat(FACTS.get("maxEnvelopeBytes").asInt()).isEqualTo(262_144);
    assertThat(KeLegacyFactFailureCode.fromWire(oversize.get("expected").asText()).wireValue()).isEqualTo("ENVELOPE_OVERSIZE");
  }

  // ===================================================================================================================
  // knowledge_engine.content_version.published
  // ===================================================================================================================

  @Test
  void everyGoldenPublicationEventIsSchemaValidBindsLosslesslyAndCarriesTheDerivedIdAndAGoldenHash() {
    Set<String> goldenHashes = new HashSet<>();
    HASH.get("bodies").forEach(b -> goldenHashes.add(b.get("contentHash").asText()));
    for (JsonNode v : each(EVENTS.get("vectors"))) {
      JsonNode event = v.get("event");
      assertThat(schemaAccepts(PUBLISHED, "KeContentVersionPublishedEvent", event)).as(name(v)).isTrue();
      assertThat(Binder.roundTrip(event, KeContentVersionPublishedEvent.class)).as(name(v)).isEqualTo(Json.normalized(event));
      KeContentVersionPublishedEvent bound = (KeContentVersionPublishedEvent) Binder.bind(event, KeContentVersionPublishedEvent.class);
      var payload = bound.getPayload();
      assertThat(KeContentVersionIdentity.id(payload.getArtifactKind(), payload.getArtifactId(), payload.getPublishSequence()).toString())
          .as(name(v))
          .isEqualTo(payload.getContentVersionId());
      assertThat(goldenHashes).as(name(v)).contains(payload.getContentHash());
      assertThat(bound.getAggregateId()).isEqualTo(payload.getArtifactId());
      assertThat(bound.getAggregateVersion()).isEqualTo(payload.getPublishSequence());
      assertThat(fieldNames(event.get("payload"))).doesNotContain("body");
      assertThat(utf8Length(event)).isLessThan(16_384 / 4);
    }
  }

  @Test
  void everyRejectedPublicationEventIsRefusedBySchemaExactlyWhenSchemaValidIsFalse_andTheIdentityMismatchFailsOnlyTheIdCheck() {
    for (JsonNode r : each(EVENTS.get("rejected"))) {
      assertThat(schemaAccepts(PUBLISHED, "KeContentVersionPublishedEvent", r.get("event"))).as(name(r)).isEqualTo(r.get("schemaValid").asBoolean());
    }
    JsonNode mismatch = EVENTS.get("identityMismatch");
    assertThat(schemaAccepts(PUBLISHED, "KeContentVersionPublishedEvent", mismatch.get("event"))).isEqualTo(mismatch.get("schemaValid").asBoolean()).isTrue();
    JsonNode p = mismatch.get("event").get("payload");
    assertThat(KeContentVersionIdentity.isIdFor(p.get("contentVersionId").asText(), KeArtifactKind.fromWire(p.get("artifactKind").asText()), p.get("artifactId").asText(), p.get("publishSequence").asLong()))
        .isEqualTo(mismatch.get("identityValid").asBoolean())
        .isFalse();
  }

  // ===================================================================================================================
  // knowledgeEngine.getAuthoringSnapshot
  // ===================================================================================================================

  @Test
  void everyGoldenSnapshotPageIsSchemaValidBindsLosslesslyAndItsRowKeysAndHashesAreReproduced() {
    Map<String, List<String>> keyColumns = keyColumns();
    List<JsonNode> pages = each(PAGES.get("pages"));
    for (JsonNode p : pages) {
      JsonNode page = p.get("page");
      assertThat(schemaAccepts(SNAPSHOT, "KeGetAuthoringSnapshotResponse", page)).as(name(p)).isTrue();
      assertThat(Binder.roundTrip(page, KeGetAuthoringSnapshotResponse.class)).as(name(p)).isEqualTo(Json.normalized(page));
      String table = page.get("table").asText();
      List<String> keys = new ArrayList<>();
      List<String> hashes = new ArrayList<>();
      for (JsonNode row : page.get("rows")) {
        keys.add(rowKey(table, row, keyColumns));
        hashes.add(KeContentHash.authoringRowHash(row));
      }
      assertThat(keys).as(name(p)).isEqualTo(texts(p.get("rowKeys")));
      assertThat(hashes).as(name(p)).isEqualTo(texts(p.get("rowHashes")));
    }
    JsonNode last = pages.get(pages.size() - 1).get("page");
    assertThat(last.get("nextCursor").isNull()).isTrue();
    assertThat(last.get("table").asText()).isEqualTo(KeAuthoringTable.values()[KeAuthoringTable.values().length - 1].wireValue());
  }

  @Test
  void everySnapshotRequestVectorIsJudgedLikeTheTypeScriptSuite() {
    for (JsonNode r : each(PAGES.get("requests"))) {
      assertThat(schemaAccepts(SNAPSHOT, "KeGetAuthoringSnapshotRequest", r.get("request"))).as(name(r)).isTrue();
      assertThat(Binder.roundTrip(r.get("request"), KeGetAuthoringSnapshotRequest.class)).as(name(r)).isEqualTo(Json.normalized(r.get("request")));
    }
    for (JsonNode r : each(PAGES.get("rejectedRequests"))) {
      assertThat(schemaAccepts(SNAPSHOT, "KeGetAuthoringSnapshotRequest", r.get("request"))).as(name(r)).isFalse();
    }
    for (JsonNode r : each(PAGES.get("rejectedResponses"))) {
      assertThat(schemaAccepts(SNAPSHOT, "KeGetAuthoringSnapshotResponse", r.get("response"))).as(name(r)).isEqualTo(r.get("schemaValid").asBoolean());
    }
    for (JsonNode f : each(PAGES.get("failureForRequest"))) {
      JsonNode request = f.get("request");
      assertThat(schemaAccepts(SNAPSHOT, "KeGetAuthoringSnapshotRequest", request)).as(name(f)).isTrue();
      KeGetAuthoringSnapshotRequest bound = (KeGetAuthoringSnapshotRequest) Binder.bind(request, KeGetAuthoringSnapshotRequest.class);
      // the typed failure a well-formed request earns before any read: a cursor without a watermark
      String failure = bound.getCursor() != null && bound.getWatermark() == null ? KeAuthoringSnapshotFailureCode.fromWire("INVALID_CURSOR").wireValue() : null;
      assertThat(failure).as(name(f)).isEqualTo(f.get("failure").isNull() ? null : f.get("failure").asText());
    }
  }

  // ===================================================================================================================
  // knowledgeEngine.getConceptUsability
  // ===================================================================================================================

  @Test
  void theGoldenUsabilityVectorIsSchemaValidBindsLosslesslyAndCoversEveryVerdict() {
    for (JsonNode v : each(USABLE.get("vectors"))) {
      assertThat(schemaAccepts(USABILITY, "KeGetConceptUsabilityRequest", v.get("request"))).isTrue();
      assertThat(schemaAccepts(USABILITY, "KeGetConceptUsabilityResponse", v.get("response"))).isTrue();
      assertThat(Binder.roundTrip(v.get("request"), KeGetConceptUsabilityRequest.class)).isEqualTo(Json.normalized(v.get("request")));
      assertThat(Binder.roundTrip(v.get("response"), KeGetConceptUsabilityResponse.class)).isEqualTo(Json.normalized(v.get("response")));
      KeGetConceptUsabilityResponse response = (KeGetConceptUsabilityResponse) Binder.bind(v.get("response"), KeGetConceptUsabilityResponse.class);
      assertThat(response.getConcepts().stream().map(c -> c.getUsability()).distinct().sorted().toList()).containsExactlyInAnyOrder(KeConceptUsabilityVerdict.values());
      List<String> asked = new ArrayList<>(texts(v.get("request").get("conceptIds")));
      asked.sort(KeCanonicalJson::compareUtf16);
      assertThat(response.getConcepts().stream().map(c -> c.getConceptId()).toList()).isEqualTo(asked);
    }
    for (JsonNode r : each(USABLE.get("rejectedRequests"))) {
      assertThat(schemaAccepts(USABILITY, "KeGetConceptUsabilityRequest", r.get("request"))).as(name(r)).isFalse();
    }
    for (JsonNode r : each(USABLE.get("rejectedResponses"))) {
      assertThat(schemaAccepts(USABILITY, "KeGetConceptUsabilityResponse", r.get("response"))).as(name(r)).isEqualTo(r.get("schemaValid").asBoolean());
    }
  }

  // ===================================================================================================================
  // the harness itself (so a vacuous evaluator / binder cannot pass the suite)
  // ===================================================================================================================

  @Test
  void theSchemaEvaluatorAndTheBinderAreNotVacuous() {
    JsonNode body = HASH.get("bodies").get(0).get("body");
    ObjectNode extra = body.deepCopy();
    extra.put("publishedAt", "2026-11-12T00:00:00Z");
    assertThat(schemaAccepts(SHARED, "KePublishedArtifactBody", extra)).isFalse();
    assertThatThrownBy(() -> Binder.bind(extra, bodyClassOf("concept"))).isInstanceOf(AssertionError.class);
    ObjectNode badEnum = body.deepCopy();
    badEnum.put("subject", "biyoloji");
    assertThat(schemaAccepts(SHARED, "KePublishedArtifactBody", badEnum)).isFalse();
    assertThatThrownBy(() -> Binder.bind(badEnum, bodyClassOf("concept"))).isInstanceOf(IllegalArgumentException.class);
    ObjectNode missing = body.deepCopy();
    missing.remove("aliases");
    assertThat(schemaAccepts(SHARED, "KePublishedArtifactBody", missing)).isFalse();
    assertThat(Binder.roundTrip(missing, bodyClassOf("concept"))).isNotEqualTo(Json.normalized(missing));
    ArrayNode dup = NODES.arrayNode().add("00000000-0000-4000-8000-0000000c0001").add("00000000-0000-4000-8000-0000000c0001");
    assertThat(schemaAccepts(USABILITY, "KeGetConceptUsabilityRequest", NODES.objectNode().set("conceptIds", dup))).isFalse();
    assertThat(SCHEMAS.validate(JSON.valueToTree(Map.of("format", "date-time")), BASE, NODES.textNode("2026-02-30T00:00:00Z"))).isFalse();
    assertThat(SCHEMAS.validate(JSON.valueToTree(Map.of("format", "date-time")), BASE, NODES.textNode("2026-02-28T23:59:59.123+03:00"))).isTrue();
    assertThat(SCHEMAS.validate(JSON.valueToTree(Map.of("type", "integer", "minimum", 1)), BASE, NODES.numberNode(1.0))).isTrue();
    assertThat(SCHEMAS.validate(JSON.valueToTree(Map.of("type", "integer")), BASE, NODES.numberNode(1.5))).isFalse();
    assertThat(SCHEMAS.validate(JSON.valueToTree(Map.of("pattern", "^a$")), BASE, NODES.textNode("a\n"))).isFalse();
  }

  // ===================================================================================================================
  // helpers
  // ===================================================================================================================

  private static Map<String, List<String>> keyColumns() {
    Map<String, List<String>> out = new LinkedHashMap<>();
    PAGES.get("tables").forEach(t -> out.put(t.get("table").asText(), texts(t.get("keyColumns"))));
    return out;
  }

  /** {@code keAuthoringRowKey}: canonical JSON of {@code {<key column>: <value>}}; a missing / null key column fails. */
  private static String rowKey(String table, JsonNode row, Map<String, List<String>> keyColumns) {
    Map<String, Object> identity = new LinkedHashMap<>();
    for (String column : keyColumns.get(table)) {
      JsonNode value = row.get(column);
      assertThat(value != null && !value.isNull()).as(table + " row has a value for key column " + column).isTrue();
      identity.put(column, value);
    }
    return KeCanonicalJson.canonicalize(identity);
  }

  private static int utf8Length(JsonNode value) {
    try {
      return JSON.writeValueAsString(value).getBytes(StandardCharsets.UTF_8).length;
    } catch (IOException e) {
      throw new IllegalStateException(e);
    }
  }

  private static TreeSet<String> fieldNames(JsonNode object) {
    TreeSet<String> out = new TreeSet<>();
    object.fieldNames().forEachRemaining(out::add);
    return out;
  }

  private static Class<?> generatedClass(String simpleName) {
    try {
      return Class.forName("dev.kpssos.contracts.generated." + simpleName);
    } catch (ClassNotFoundException e) {
      return null;
    }
  }

  private static List<String> wireValues(Class<?> enumType) {
    try {
      Method wire = enumType.getMethod("wireValue");
      List<String> out = new ArrayList<>();
      for (Object constant : enumType.getEnumConstants()) {
        out.add((String) wire.invoke(constant));
      }
      return out;
    } catch (ReflectiveOperationException e) {
      throw new IllegalStateException(e);
    }
  }

  private static TreeSet<String> fieldNames(Class<?> type) {
    TreeSet<String> out = new TreeSet<>();
    for (Field f : type.getDeclaredFields()) {
      if (!Modifier.isStatic(f.getModifiers()) && !f.isSynthetic()) {
        out.add(f.getName());
      }
    }
    return out;
  }

  /** JSON value comparison with numbers compared by value (an {@code IntNode 1} equals a {@code LongNode 1}). */
  static final class Json {
    private Json() {}

    /** A copy with every integral number as a {@code LongNode}-comparable decimal, so equality is by JSON value. */
    static JsonNode normalized(JsonNode node) {
      if (node.isNumber()) {
        return NODES.numberNode(node.decimalValue().stripTrailingZeros());
      }
      if (node.isObject()) {
        ObjectNode out = NODES.objectNode();
        node.fields().forEachRemaining(e -> out.set(e.getKey(), normalized(e.getValue())));
        return out;
      }
      if (node.isArray()) {
        ArrayNode out = NODES.arrayNode();
        node.forEach(e -> out.add(normalized(e)));
        return out;
      }
      return node;
    }

    static boolean equal(JsonNode a, JsonNode b) {
      return normalized(a).equals(normalized(b));
    }
  }

  // ===================================================================================================================
  // generated-type binder: JSON -> generated bean (strict) -> JSON
  // ===================================================================================================================

  static final class Binder {
    private Binder() {}

    /** Bind then wire back, normalized for value comparison. */
    static JsonNode roundTrip(JsonNode json, Class<?> type) {
      return Json.normalized(wire(bind(json, type), type));
    }

    static Object bind(JsonNode json, Type type) {
      if (type instanceof ParameterizedType pt && pt.getRawType() == List.class) {
        if (!json.isArray()) {
          throw new AssertionError("expected an array for " + type + ", got " + json.getNodeType());
        }
        List<Object> out = new ArrayList<>();
        for (JsonNode element : json) {
          out.add(element.isNull() ? null : bind(element, pt.getActualTypeArguments()[0]));
        }
        return out;
      }
      Class<?> c = (Class<?>) type;
      if (c == Object.class) {
        return json;
      }
      if (c == String.class) {
        require(json.isTextual(), json, c);
        return json.textValue();
      }
      if (c == long.class || c == Long.class) {
        require(json.isIntegralNumber() && json.canConvertToLong(), json, c);
        return json.longValue();
      }
      if (c == int.class || c == Integer.class) {
        require(json.isIntegralNumber() && json.canConvertToInt(), json, c);
        return json.intValue();
      }
      if (c == boolean.class || c == Boolean.class) {
        require(json.isBoolean(), json, c);
        return json.booleanValue();
      }
      if (c == double.class || c == Double.class) {
        require(json.isNumber(), json, c);
        return json.doubleValue();
      }
      if (c.isEnum()) {
        require(json.isTextual(), json, c);
        try {
          return c.getMethod("fromWire", String.class).invoke(null, json.textValue());
        } catch (java.lang.reflect.InvocationTargetException e) {
          throw (RuntimeException) e.getCause();
        } catch (ReflectiveOperationException e) {
          throw new IllegalStateException(e);
        }
      }
      require(json.isObject(), json, c);
      try {
        Object bean = c.getDeclaredConstructor().newInstance();
        for (Iterator<Map.Entry<String, JsonNode>> it = json.fields(); it.hasNext(); ) {
          Map.Entry<String, JsonNode> member = it.next();
          Field field;
          try {
            field = c.getDeclaredField(member.getKey());
          } catch (NoSuchFieldException e) {
            throw new AssertionError(c.getSimpleName() + " has no contract field " + member.getKey());
          }
          field.setAccessible(true);
          if (member.getValue().isNull()) {
            if (field.getType().isPrimitive()) {
              throw new AssertionError(c.getSimpleName() + "." + member.getKey() + " is not nullable");
            }
            field.set(bean, null);
          } else {
            field.set(bean, bind(member.getValue(), field.getGenericType()));
          }
        }
        return bean;
      } catch (ReflectiveOperationException e) {
        throw new IllegalStateException(e);
      }
    }

    private static void require(boolean ok, JsonNode json, Class<?> c) {
      if (!ok) {
        throw new AssertionError("cannot bind a JSON " + json.getNodeType() + " to " + c.getSimpleName());
      }
    }

    /** The wire form: required fields always (null as null), optional fields only when set. */
    static JsonNode wire(Object value, Type type) {
      if (value == null) {
        return NODES.nullNode();
      }
      if (value instanceof JsonNode node) {
        return node;
      }
      if (value instanceof String s) {
        return NODES.textNode(s);
      }
      if (value instanceof Long l) {
        return NODES.numberNode(l);
      }
      if (value instanceof Integer i) {
        return NODES.numberNode(i);
      }
      if (value instanceof Boolean b) {
        return NODES.booleanNode(b);
      }
      if (value instanceof Double d) {
        return NODES.numberNode(d);
      }
      if (value instanceof Enum<?> e) {
        try {
          return NODES.textNode((String) e.getClass().getMethod("wireValue").invoke(e));
        } catch (ReflectiveOperationException ex) {
          throw new IllegalStateException(ex);
        }
      }
      if (value instanceof List<?> list) {
        Type element = type instanceof ParameterizedType pt ? pt.getActualTypeArguments()[0] : Object.class;
        ArrayNode out = NODES.arrayNode();
        for (Object o : list) {
          out.add(wire(o, element));
        }
        return out;
      }
      Class<?> c = value.getClass();
      Set<String> required = SCHEMAS.requiredOfGenerated(c.getSimpleName());
      ObjectNode out = NODES.objectNode();
      try {
        for (Field field : c.getDeclaredFields()) {
          if (Modifier.isStatic(field.getModifiers()) || field.isSynthetic()) {
            continue;
          }
          field.setAccessible(true);
          Object v = field.get(value);
          if (v == null && !required.contains(field.getName())) {
            continue;
          }
          out.set(field.getName(), wire(v, field.getGenericType()));
        }
      } catch (IllegalAccessException e) {
        throw new IllegalStateException(e);
      }
      return out;
    }
  }

  // ===================================================================================================================
  // a strict JSON Schema Draft 2020-12 subset evaluator
  // ===================================================================================================================

  /**
   * Evaluates exactly the keywords the KE schemas (and the envelope / scalar schemas they reference) use: {@code $ref}
   * (in-document and absolute, by {@code $id}), {@code allOf}, {@code anyOf}, {@code oneOf}, {@code not}, {@code type}
   * (incl. arrays and {@code integer}), {@code const}, {@code enum}, {@code properties}, {@code required},
   * {@code additionalProperties}, {@code items}, {@code minItems}, {@code maxItems}, {@code uniqueItems},
   * {@code minLength} / {@code maxLength} (code points), {@code pattern} (ECMAScript {@code $} = end of input),
   * {@code minimum} / {@code maximum} and the {@code date-time} / {@code date} / {@code uuid} formats (Ajv-formats
   * semantics). An unknown keyword fails loudly, so a future schema change cannot be silently ignored here.
   */
  static final class Schemas {
    private static final Set<String> ANNOTATIONS =
        Set.of("$schema", "$id", "$comment", "title", "description", "x-contract", "tsType", "$defs", "examples", "default", "deprecated", "readOnly", "writeOnly");
    private static final Set<String> KNOWN =
        Set.of(
            "$ref", "allOf", "anyOf", "oneOf", "not", "type", "const", "enum", "properties", "required", "additionalProperties", "items", "minItems",
            "maxItems", "uniqueItems", "minLength", "maxLength", "pattern", "minimum", "maximum", "format");
    private static final Pattern DATE_TIME =
        Pattern.compile("^(\\d{4})-(\\d{2})-(\\d{2})[Tt ](\\d{2}):(\\d{2}):(\\d{2})(\\.\\d+)?([Zz]|[+-]\\d{2}(:?\\d{2})?)$");
    private static final Pattern DATE = Pattern.compile("^(\\d{4})-(\\d{2})-(\\d{2})$");
    private static final Pattern UUID_FORMAT = Pattern.compile("^(?:urn:uuid:)?[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$", Pattern.CASE_INSENSITIVE);

    private final Map<String, JsonNode> docs;
    private final Map<String, Pattern> patterns = new HashMap<>();

    private Schemas(Map<String, JsonNode> docs) {
      this.docs = docs;
    }

    static Schemas load(Path root) {
      Map<String, JsonNode> docs = new HashMap<>();
      try (Stream<Path> files = Files.walk(root)) {
        for (Path file : (Iterable<Path>) files.filter(f -> f.toString().toLowerCase(Locale.ROOT).endsWith(".json"))::iterator) {
          JsonNode doc = readJson(file);
          if (doc.has("$id")) {
            docs.put(doc.get("$id").asText(), doc);
          }
        }
      } catch (IOException e) {
        throw new IllegalStateException(e);
      }
      return new Schemas(docs);
    }

    JsonNode doc(String id) {
      JsonNode d = docs.get(id);
      assertThat(d).as("schema document " + id).isNotNull();
      return d;
    }

    private record Resolved(JsonNode schema, String base) {}

    private Resolved resolve(String ref, String base) {
      String docId;
      String fragment;
      int hash = ref.indexOf('#');
      if (hash == 0) {
        docId = base;
        fragment = ref.substring(1);
      } else if (hash > 0) {
        docId = ref.substring(0, hash);
        fragment = ref.substring(hash + 1);
      } else {
        docId = ref;
        fragment = "";
      }
      JsonNode target = doc(docId);
      if (!fragment.isEmpty()) {
        target = target.at(fragment);
        assertThat(target.isMissingNode()).as("unresolvable $ref " + ref + " from " + base).isFalse();
      }
      return new Resolved(target, docId);
    }

    /** Union of {@code properties} of a def, through {@code $ref} and {@code allOf}. */
    Set<String> propertiesOf(JsonNode schema, String base) {
      Set<String> out = new LinkedHashSet<>();
      if (schema.has("properties")) {
        schema.get("properties").fieldNames().forEachRemaining(out::add);
      }
      if (schema.has("$ref")) {
        Resolved r = resolve(schema.get("$ref").asText(), base);
        out.addAll(propertiesOf(r.schema(), r.base()));
      }
      if (schema.has("allOf")) {
        for (JsonNode branch : schema.get("allOf")) {
          out.addAll(propertiesOf(branch, base));
        }
      }
      return out;
    }

    /** Union of {@code required} of a def, through {@code $ref} and {@code allOf}. */
    Set<String> requiredOf(JsonNode schema, String base) {
      Set<String> out = new LinkedHashSet<>();
      if (schema.has("required")) {
        schema.get("required").forEach(n -> out.add(n.asText()));
      }
      if (schema.has("$ref")) {
        Resolved r = resolve(schema.get("$ref").asText(), base);
        out.addAll(requiredOf(r.schema(), r.base()));
      }
      if (schema.has("allOf")) {
        for (JsonNode branch : schema.get("allOf")) {
          out.addAll(requiredOf(branch, base));
        }
      }
      return out;
    }

    /** The required fields of the KE def a generated class is named after (empty when none is found). */
    Set<String> requiredOfGenerated(String simpleName) {
      for (String module : MODULES) {
        JsonNode d = doc(BASE + module).get("$defs").get(simpleName);
        if (d != null) {
          return requiredOf(d, BASE + module);
        }
      }
      return Set.of();
    }

    boolean validate(JsonNode schema, String base, JsonNode instance) {
      if (schema.isBoolean()) {
        return schema.booleanValue();
      }
      for (Iterator<String> it = schema.fieldNames(); it.hasNext(); ) {
        String keyword = it.next();
        if (!KNOWN.contains(keyword) && !ANNOTATIONS.contains(keyword)) {
          throw new AssertionError("the schema evaluator does not implement keyword '" + keyword + "' (extend it before trusting the result)");
        }
      }
      if (schema.has("$ref")) {
        Resolved r = resolve(schema.get("$ref").asText(), base);
        if (!validate(r.schema(), r.base(), instance)) {
          return false;
        }
      }
      if (schema.has("allOf")) {
        for (JsonNode branch : schema.get("allOf")) {
          if (!validate(branch, base, instance)) {
            return false;
          }
        }
      }
      if (schema.has("anyOf")) {
        boolean any = false;
        for (JsonNode branch : schema.get("anyOf")) {
          any |= validate(branch, base, instance);
        }
        if (!any) {
          return false;
        }
      }
      if (schema.has("oneOf")) {
        int passing = 0;
        for (JsonNode branch : schema.get("oneOf")) {
          if (validate(branch, base, instance)) {
            passing++;
          }
        }
        if (passing != 1) {
          return false;
        }
      }
      if (schema.has("not") && validate(schema.get("not"), base, instance)) {
        return false;
      }
      if (schema.has("type") && !typeMatches(schema.get("type"), instance)) {
        return false;
      }
      if (schema.has("const") && !Json.equal(schema.get("const"), instance)) {
        return false;
      }
      if (schema.has("enum")) {
        boolean member = false;
        for (JsonNode candidate : schema.get("enum")) {
          member |= Json.equal(candidate, instance);
        }
        if (!member) {
          return false;
        }
      }
      if (instance.isTextual() && !validateString(schema, instance.textValue())) {
        return false;
      }
      if (instance.isNumber() && !validateNumber(schema, instance.decimalValue())) {
        return false;
      }
      if (instance.isObject() && !validateObject(schema, base, instance)) {
        return false;
      }
      return !instance.isArray() || validateArray(schema, base, instance);
    }

    private static boolean typeMatches(JsonNode type, JsonNode instance) {
      if (type.isArray()) {
        for (JsonNode t : type) {
          if (typeMatches(t, instance)) {
            return true;
          }
        }
        return false;
      }
      return switch (type.asText()) {
        case "null" -> instance.isNull();
        case "boolean" -> instance.isBoolean();
        case "string" -> instance.isTextual();
        case "object" -> instance.isObject();
        case "array" -> instance.isArray();
        case "number" -> instance.isNumber();
        case "integer" -> instance.isNumber() && instance.decimalValue().stripTrailingZeros().scale() <= 0;
        default -> throw new AssertionError("unknown JSON Schema type " + type);
      };
    }

    private boolean validateString(JsonNode schema, String value) {
      int length = value.codePointCount(0, value.length());
      if (schema.has("minLength") && length < schema.get("minLength").asInt()) {
        return false;
      }
      if (schema.has("maxLength") && length > schema.get("maxLength").asInt()) {
        return false;
      }
      if (schema.has("pattern") && !pattern(schema.get("pattern").asText()).matcher(value).find()) {
        return false;
      }
      return !schema.has("format") || formatOk(schema.get("format").asText(), value);
    }

    private Pattern pattern(String ecma) {
      return patterns.computeIfAbsent(
          ecma,
          p -> {
            // ECMAScript `$` (no multiline flag) matches only at the end of input; Java's also before a final newline.
            String java = p.endsWith("$") && !p.endsWith("\\$") ? p.substring(0, p.length() - 1) + "\\z" : p;
            return Pattern.compile(java);
          });
    }

    private static boolean formatOk(String format, String value) {
      switch (format) {
        case "date-time" -> {
          var m = DATE_TIME.matcher(value);
          if (!m.matches() || !validDate(m.group(1), m.group(2), m.group(3))) {
            return false;
          }
          int hour = Integer.parseInt(m.group(4));
          int minute = Integer.parseInt(m.group(5));
          int second = Integer.parseInt(m.group(6));
          return hour <= 23 && minute <= 59 && (second <= 59 || (second == 60 && hour == 23 && minute == 59));
        }
        case "date" -> {
          var m = DATE.matcher(value);
          return m.matches() && validDate(m.group(1), m.group(2), m.group(3));
        }
        case "uuid" -> {
          return UUID_FORMAT.matcher(value).matches();
        }
        default -> {
          return true; // an unknown format is an annotation (Ajv strict:false)
        }
      }
    }

    private static boolean validDate(String y, String m, String d) {
      try {
        LocalDate.of(Integer.parseInt(y), Integer.parseInt(m), Integer.parseInt(d));
        return true;
      } catch (java.time.DateTimeException | NumberFormatException e) {
        return false;
      }
    }

    private static boolean validateNumber(JsonNode schema, BigDecimal value) {
      if (schema.has("minimum") && value.compareTo(schema.get("minimum").decimalValue()) < 0) {
        return false;
      }
      return !schema.has("maximum") || value.compareTo(schema.get("maximum").decimalValue()) <= 0;
    }

    private boolean validateObject(JsonNode schema, String base, JsonNode instance) {
      if (schema.has("required")) {
        for (JsonNode key : schema.get("required")) {
          if (!instance.has(key.asText())) {
            return false;
          }
        }
      }
      JsonNode properties = schema.get("properties");
      for (Iterator<Map.Entry<String, JsonNode>> it = instance.fields(); it.hasNext(); ) {
        Map.Entry<String, JsonNode> member = it.next();
        if (properties != null && properties.has(member.getKey())) {
          if (!validate(properties.get(member.getKey()), base, member.getValue())) {
            return false;
          }
        } else if (schema.has("additionalProperties") && !validate(schema.get("additionalProperties"), base, member.getValue())) {
          return false;
        }
      }
      return true;
    }

    private boolean validateArray(JsonNode schema, String base, JsonNode instance) {
      if (schema.has("minItems") && instance.size() < schema.get("minItems").asInt()) {
        return false;
      }
      if (schema.has("maxItems") && instance.size() > schema.get("maxItems").asInt()) {
        return false;
      }
      if (schema.has("items")) {
        for (JsonNode element : instance) {
          if (!validate(schema.get("items"), base, element)) {
            return false;
          }
        }
      }
      if (schema.has("uniqueItems") && schema.get("uniqueItems").asBoolean()) {
        Set<JsonNode> seen = new HashSet<>();
        for (JsonNode element : instance) {
          if (!seen.add(Json.normalized(element))) {
            return false;
          }
        }
      }
      return true;
    }
  }
}

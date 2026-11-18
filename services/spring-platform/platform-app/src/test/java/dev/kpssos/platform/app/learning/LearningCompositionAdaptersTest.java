package dev.kpssos.platform.app.learning;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.sun.net.httpserver.HttpServer;
import dev.kpssos.contracts.generated.AccountStandingState;
import dev.kpssos.platform.account.AccountStanding;
import dev.kpssos.platform.account.AccountStandingRepository;
import dev.kpssos.platform.account.MaterializationEligibilityPolicy;
import dev.kpssos.platform.account.MaterializationEligibilityQuery;
import dev.kpssos.platform.curriculum.ConceptRef;
import dev.kpssos.platform.curriculum.CurriculumIdentity;
import dev.kpssos.platform.curriculum.CurriculumRegistryRepository;
import dev.kpssos.platform.curriculum.CurriculumVersion;
import dev.kpssos.platform.curriculum.EffectiveMapping;
import dev.kpssos.platform.curriculum.MappingDisposition;
import dev.kpssos.platform.curriculum.MappingReview;
import dev.kpssos.platform.curriculum.TopicConceptMapping;
import dev.kpssos.platform.curriculum.TopicConceptMappingRepository;
import dev.kpssos.platform.curriculum.TopicConceptResolution;
import dev.kpssos.platform.curriculum.TopicMappingEntry;
import dev.kpssos.platform.curriculum.conceptcatalog.SpringKeShadowConceptCatalog;
import dev.kpssos.platform.curriculum.learningmap.CanonicalTopicKeyIndex;
import dev.kpssos.platform.curriculum.learningmap.EffectiveMappingSnapshotReader;
import dev.kpssos.platform.curriculum.learningmap.LearningMappingReadiness;
import dev.kpssos.platform.curriculum.learningmap.LegacyTopicReferenceResolver;
import dev.kpssos.platform.curriculum.learningmap.ReadOnlyCurriculumRegistry;
import dev.kpssos.platform.foundation.error.ErrorCategory;
import dev.kpssos.platform.foundation.error.PlatformException;
import dev.kpssos.platform.foundation.outbox.OutboxEnvelope;
import dev.kpssos.platform.learning.port.ConceptFanInResult;
import dev.kpssos.platform.learning.port.ConceptResolution;
import dev.kpssos.platform.learning.port.LearnerBaseline;
import dev.kpssos.platform.learning.port.LearnerBaselinePage;
import dev.kpssos.platform.learning.port.LearnerEligibility;
import dev.kpssos.platform.learning.port.LegacyTags;
import dev.kpssos.platform.learning.port.PreparationScope;
import dev.kpssos.platform.learning.port.ResolutionOutcome;
import dev.kpssos.platform.learning.port.TopicRefResolution;
import dev.kpssos.platform.preparation.BaselineTarget;
import dev.kpssos.platform.preparation.MigratedBaselinePreparationQuery;
import dev.kpssos.platform.preparation.PreparationRepository;
import dev.kpssos.platform.preparation.PreparationRepository.BaselineEvidence;
import dev.kpssos.platform.preparation.PreparationRepository.MapRecord;
import dev.kpssos.platform.preparation.PreparationRepository.PreparationRecord;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.URI;
import java.net.http.HttpClient;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.Test;

/**
 * W7-H — the four composition adapters, built with the exact T12 / §4 constructors and NO Spring context
 * (WAVE7_EXECUTION_BRIEF §2 T3 / T8 / T12, §4 W7-H "LearningCompositionAdaptersTest").
 */
class LearningCompositionAdaptersTest {

  private static final ObjectMapper JSON = new ObjectMapper();
  private static final BaselineTarget TARGET = BaselineTarget.KPSS_V1;
  private static final Instant WHEN = Instant.parse("2026-11-18T09:00:00Z");
  private static final UUID USER = UUID.fromString("00000000-0000-4000-8000-0000007e0001");
  private static final UUID USER_NO_BASELINE = UUID.fromString("00000000-0000-4000-8000-0000007e0002");
  private static final UUID USER_CORRUPT = UUID.fromString("00000000-0000-4000-8000-0000007e0003");
  private static final UUID USER_BROKEN = UUID.fromString("00000000-0000-4000-8000-0000007e0004");

  // ---- MigratedPreparationAdapter (T8) --------------------------------------------------------------------------

  private static PreparationRecord baseline(UUID id, UUID user) {
    return new PreparationRecord(id, user, TARGET.examVersionId(), TARGET.curriculumVersionId(), "migration_baseline", WHEN, TARGET.migratedFrom());
  }

  private static MigratedPreparationAdapter preparationAdapter() {
    PreparationRepository repo = mock(PreparationRepository.class);
    UUID id = TARGET.baselinePreparationId(USER);
    when(repo.findBaselineEvidence(USER))
        .thenReturn(new BaselineEvidence(Optional.of(new MapRecord(USER, id, "migration_baseline", TARGET.migratedFrom())), List.of(baseline(id, USER)), Optional.of(baseline(id, USER))));
    when(repo.findBaselineEvidence(USER_NO_BASELINE)).thenReturn(new BaselineEvidence(Optional.empty(), List.of(), Optional.empty()));
    UUID orphan = TARGET.baselinePreparationId(USER_CORRUPT);
    when(repo.findBaselineEvidence(USER_CORRUPT)).thenReturn(new BaselineEvidence(Optional.empty(), List.of(baseline(orphan, USER_CORRUPT)), Optional.empty()));
    when(repo.findBaselineEvidence(USER_BROKEN)).thenThrow(new IllegalStateException("database down"));
    return new MigratedPreparationAdapter(new MigratedBaselinePreparationQuery(repo, TARGET), TARGET);
  }

  @Test
  void a_resolved_baseline_is_attributed_with_the_kpss_v1_pins() {
    PreparationScope scope = preparationAdapter().scopeOf(USER);
    assertThat(scope).isEqualTo(new PreparationScope.Attributed(TARGET.baselinePreparationId(USER), TARGET.curriculumVersionId(), TARGET.examVersionId()));
    assertThat(((PreparationScope.Attributed) scope).curriculumVersionId()).isEqualTo(CurriculumIdentity.versionId("1.0"));
  }

  @Test
  void no_baseline_is_parked_an_integrity_violation_is_quarantined_and_anything_else_propagates() {
    MigratedPreparationAdapter adapter = preparationAdapter();
    assertThat(adapter.scopeOf(USER_NO_BASELINE)).isEqualTo(new PreparationScope.NoBaseline());
    assertThat(adapter.scopeOf(USER_CORRUPT)).isEqualTo(new PreparationScope.IntegrityViolation("MIGRATION_BASELINE_INTEGRITY_VIOLATION"));
    assertThatThrownBy(() -> adapter.scopeOf(USER_BROKEN)).isInstanceOf(IllegalStateException.class).hasMessage("database down");
    PlatformException other = new PlatformException(ErrorCategory.CONFLICT, "SOMETHING_ELSE", "x");
    assertThatThrownBy(() -> MigratedPreparationAdapter.classify(other)).isSameAs(other);
    assertThatThrownBy(() -> new MigratedPreparationAdapter(null, TARGET)).isInstanceOf(NullPointerException.class);
  }

  // ---- AccountEligibilityAdapter (T3) -----------------------------------------------------------------------------

  private static AccountEligibilityAdapter eligibilityAdapter() {
    AccountStandingRepository repo = mock(AccountStandingRepository.class);
    when(repo.findByUserId(USER)).thenReturn(Optional.of(new AccountStanding(USER, AccountStandingState.Active, 1, WHEN, WHEN)));
    when(repo.findByUserId(USER_CORRUPT)).thenReturn(Optional.of(new AccountStanding(USER_CORRUPT, AccountStandingState.PendingDeletion, 2, WHEN, WHEN)));
    when(repo.findByUserId(USER_BROKEN)).thenReturn(Optional.of(new AccountStanding(USER_BROKEN, AccountStandingState.Terminated, 3, WHEN, WHEN)));
    when(repo.findByUserId(USER_NO_BASELINE)).thenReturn(Optional.empty());
    UUID down = UUID.fromString("00000000-0000-4000-8000-0000007e0009");
    when(repo.findByUserId(down)).thenThrow(new IllegalStateException("account db down"));
    return new AccountEligibilityAdapter(new MaterializationEligibilityQuery(repo, MaterializationEligibilityPolicy.standard()));
  }

  @Test
  void eligibility_maps_exactly_the_three_outcomes_and_propagates_anything_else() {
    AccountEligibilityAdapter adapter = eligibilityAdapter();
    assertThat(adapter.eligibilityOf(USER)).isEqualTo(LearnerEligibility.ELIGIBLE);
    assertThat(adapter.eligibilityOf(USER_CORRUPT)).as("pending deletion").isEqualTo(LearnerEligibility.INELIGIBLE);
    assertThat(adapter.eligibilityOf(USER_BROKEN)).as("terminated").isEqualTo(LearnerEligibility.INELIGIBLE);
    assertThat(adapter.eligibilityOf(USER_NO_BASELINE)).isEqualTo(LearnerEligibility.NOT_ESTABLISHED);
    assertThatThrownBy(() -> adapter.eligibilityOf(UUID.fromString("00000000-0000-4000-8000-0000007e0009"))).isInstanceOf(IllegalStateException.class);
  }

  // ---- HttpProgressBaselineClient (T6 / T12 / T22) ------------------------------------------------------------------

  private static HttpProgressBaselineClient client(URI base) {
    return new HttpProgressBaselineClient(base, "platform-learning", "synthetic-w7h-credential", 20, HttpClient.newHttpClient(), JSON);
  }

  @Test
  void the_client_is_built_by_the_exact_t12_constructor_and_refuses_bad_arguments() {
    URI base = URI.create("http://127.0.0.1:1");
    HttpClient http = HttpClient.newHttpClient();
    assertThat(client(base).pageSize()).isEqualTo(20);
    assertThat(client(base).toString()).doesNotContain("synthetic-w7h-credential");
    assertThatThrownBy(() -> new HttpProgressBaselineClient(base, "platform-learning", "  ", 20, http, JSON)).isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> new HttpProgressBaselineClient(base, "platform-learning", "", 20, http, JSON)).isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> new HttpProgressBaselineClient(base, "platform-learning", "c", 0, http, JSON)).isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> new HttpProgressBaselineClient(base, "platform-learning", "c", 21, http, JSON)).isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> new HttpProgressBaselineClient(null, "platform-learning", "c", 20, http, JSON)).isInstanceOf(NullPointerException.class);
    assertThatThrownBy(() -> new HttpProgressBaselineClient(base, null, "c", 20, http, JSON)).isInstanceOf(NullPointerException.class);
    assertThatThrownBy(() -> new HttpProgressBaselineClient(base, "platform-learning", null, 20, http, JSON)).isInstanceOf(NullPointerException.class);
    assertThatThrownBy(() -> new HttpProgressBaselineClient(base, "platform-learning", "c", 20, null, JSON)).isInstanceOf(NullPointerException.class);
    assertThatThrownBy(() -> new HttpProgressBaselineClient(base, "platform-learning", "c", 20, http, null)).isInstanceOf(NullPointerException.class);
    assertThatThrownBy(() -> new HttpProgressBaselineClient(URI.create("ftp://h"), "platform-learning", "c", 20, http, JSON)).isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> new HttpProgressBaselineClient(URI.create("http://u:p@h"), "platform-learning", "c", 20, http, JSON)).isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> new HttpProgressBaselineClient(base, "Bad Caller", "c", 20, http, JSON)).isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> client(base).fetchPage(null, 21)).isInstanceOf(IllegalArgumentException.class);
  }

  private static int limitOf(JsonNode vector) {
    if (vector.has("limit")) return vector.get("limit").asInt();
    JsonNode response = vector.get("response");
    JsonNode learners = response.path("learners");
    boolean hasCursor = response.has("nextAfterUserId") && !response.get("nextAfterUserId").isNull();
    return hasCursor && learners.isArray() && !learners.isEmpty() ? learners.size() : 20;
  }

  @Test
  void every_golden_valid_page_parses_exactly_with_nested_tags_carried_losslessly() throws Exception {
    JsonNode golden = JSON.readTree(W7hRepoFiles.read(W7hRepoFiles.BASELINE_GOLDEN));
    HttpProgressBaselineClient client = client(URI.create("http://127.0.0.1:1"));

    JsonNode full = golden.get("validResponses").get(0);
    // the golden UNCHANGED (WAVE7 §7 D-SW4-TAGS): its multi-dimensional tags value is valid and is carried exactly
    LearnerBaselinePage page = client.parse(JSON.writeValueAsString(full.get("response")), null, full.get("limit").asInt());
    assertThat(page.learners()).hasSize(2);
    assertThat(page.nextAfterUserId()).isEqualTo(UUID.fromString("00000000-0000-4000-8000-0000007c0002"));
    LearnerBaseline first = page.learners().get(0);
    assertThat(first.watermark().learningFactStream()).isEqualTo(31);
    assertThat(first.studySessions().get(1).date()).isEqualTo("UNREPRESENTABLE");
    assertThat(first.studySessions().get(1).durationMin()).isNull();
    LearnerBaseline.WrongAnswerRow wa = first.wrongAnswers().get(0);
    assertThat(wa.tags()).containsExactly("paragraf", null, "NULL");
    LearnerBaseline.WrongAnswerRow nested = first.wrongAnswers().get(1);
    assertThat(nested.tags()).isEqualTo(List.of(List.of("a", "b"), Arrays.asList("c", null)));
    assertThat(LegacyTags.dimensions(nested.tags())).containsExactly(2, 2);
    assertThat(LegacyTags.cardinality(nested.tags())).isEqualTo(4);
    assertThat(wa.difficulty()).isEmpty();
    assertThat(wa.status()).isEqualTo("bilinmeyen-durum");
    assertThat(wa.consecutiveCorrect()).isEqualTo(-5);
    assertThat(wa.hasPhoto()).isTrue();
    assertThat(first.srItems().get(1).refType()).isEmpty();
    assertThat(first.srItems().get(1).lapseCount()).isEqualTo(-5);
    assertThat(first.srReviews().get(1).stepAfter()).isEqualTo(-1);
    assertThat(first.topicProgress().get(0).masteryComponentsText()).isEqualTo("{\"srScore\": 60, \"accuracy\": 0.9}");
    assertThat(first.topicProgress().get(1).masteryCalculatedAt()).isNull();

    for (int i = 1; i < golden.get("validResponses").size(); i++) {
      JsonNode v = golden.get("validResponses").get(i);
      LearnerBaselinePage p = client.parse(JSON.writeValueAsString(v.get("response")), null, limitOf(v));
      assertThat(p.hasNext()).as(v.get("name").asText()).isFalse();
    }
  }

  @Test
  void a_tags_shape_no_text_array_can_have_is_refused_never_flattened() throws Exception {
    JsonNode golden = JSON.readTree(W7hRepoFiles.read(W7hRepoFiles.BASELINE_GOLDEN));
    HttpProgressBaselineClient client = client(URI.create("http://127.0.0.1:1"));
    JsonNode full = golden.get("validResponses").get(0);
    for (String bad : List.of("[[\"a\",\"b\"],[\"c\"]]", "[\"a\",[\"b\"]]", "[[]]", "[[[[[[[\"deep\"]]]]]]]", "[[\"a\",1]]")) {
      JsonNode response = full.get("response").deepCopy();
      ((ObjectNode) response.get("learners").get(0).get("wrongAnswers").get(1)).set("tags", JSON.readTree(bad));
      String body = JSON.writeValueAsString(response);
      assertThatThrownBy(() -> client.parse(body, null, full.get("limit").asInt())).as(bad).isInstanceOf(ProgressBaselineContractException.class);
    }
    // the deepest legal shape (6 dimensions) is carried
    JsonNode response = full.get("response").deepCopy();
    ((ObjectNode) response.get("learners").get(0).get("wrongAnswers").get(1)).set("tags", JSON.readTree("[[[[[[\"six\",null]]]]]]"));
    LearnerBaselinePage page = client.parse(JSON.writeValueAsString(response), null, full.get("limit").asInt());
    assertThat(LegacyTags.dimensions(page.learners().get(0).wrongAnswers().get(1).tags())).containsExactly(1, 1, 1, 1, 1, 2);
  }

  @Test
  void every_golden_rejected_page_is_refused_for_its_own_defect() throws Exception {
    JsonNode golden = JSON.readTree(W7hRepoFiles.read(W7hRepoFiles.BASELINE_GOLDEN));
    HttpProgressBaselineClient client = client(URI.create("http://127.0.0.1:1"));
    int checked = 0;
    for (JsonNode v : golden.get("rejectedResponses")) {
      String body = JSON.writeValueAsString(v.get("response"));
      int limit = limitOf(v);
      assertThatThrownBy(() -> client.parse(body, null, limit)).as(v.get("name").asText()).isInstanceOf(ProgressBaselineContractException.class);
      checked++;
    }
    assertThat(checked).isEqualTo(golden.get("rejectedResponses").size()).isGreaterThan(10);
  }

  @Test
  void the_cursor_rules_hold_against_the_requested_cursor() throws Exception {
    HttpProgressBaselineClient client = client(URI.create("http://127.0.0.1:1"));
    String one = "{\"learners\":[" + emptyLearner("00000000-0000-4000-8000-0000007c0003") + "],\"nextAfterUserId\":null}";
    assertThat(client.parse(one, null, 1).learners()).hasSize(1);
    assertThatThrownBy(() -> client.parse(one, UUID.fromString("00000000-0000-4000-8000-0000007c0003"), 5))
        .as("a learner not after the cursor")
        .isInstanceOf(ProgressBaselineContractException.class);
    String cursorOnShortPage = "{\"learners\":[" + emptyLearner("00000000-0000-4000-8000-0000007c0003") + "],\"nextAfterUserId\":\"00000000-0000-4000-8000-0000007c0003\"}";
    assertThatThrownBy(() -> client.parse(cursorOnShortPage, null, 5)).isInstanceOf(ProgressBaselineContractException.class);
    assertThat(client.parse(cursorOnShortPage, null, 1).nextAfterUserId()).isNotNull();
    assertThatThrownBy(() -> client.parse("not json", null, 5)).isInstanceOf(ProgressBaselineContractException.class);
  }

  private static String emptyLearner(String id) {
    return "{\"userId\":\"" + id + "\",\"watermark\":{\"studySessionStream\":0,\"reviewItemStream\":0,\"learningFactStream\":0},"
        + "\"studySessions\":[],\"wrongAnswers\":[],\"srItems\":[],\"srReviews\":[],\"topicProgress\":[]}";
  }

  @Test
  void the_client_calls_the_route_with_the_stage1_headers_and_fails_closed_on_non_200() throws Exception {
    HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
    AtomicReference<String> seenQuery = new AtomicReference<>();
    AtomicReference<String> seenCaller = new AtomicReference<>();
    AtomicReference<String> seenCredential = new AtomicReference<>();
    AtomicReference<Integer> status = new AtomicReference<>(200);
    server.createContext(
        "/prefix" + HttpProgressBaselineClient.PATH,
        exchange -> {
          seenQuery.set(exchange.getRequestURI().getRawQuery());
          seenCaller.set(exchange.getRequestHeaders().getFirst("x-service-caller"));
          seenCredential.set(exchange.getRequestHeaders().getFirst("x-service-auth"));
          byte[] body = "{\"learners\":[],\"nextAfterUserId\":null}".getBytes(StandardCharsets.UTF_8);
          exchange.sendResponseHeaders(status.get(), body.length);
          try (OutputStream out = exchange.getResponseBody()) {
            out.write(body);
          }
        });
    server.start();
    try {
      URI base = URI.create("http://127.0.0.1:" + server.getAddress().getPort() + "/prefix/");
      HttpProgressBaselineClient client = client(base);
      UUID after = UUID.fromString("00000000-0000-4000-8000-0000007c0002");
      assertThat(client.fetchPage(after, 3).learners()).isEmpty();
      assertThat(seenQuery.get()).isEqualTo("limit=3&afterUserId=" + after);
      assertThat(seenCaller.get()).isEqualTo("platform-learning");
      assertThat(seenCredential.get()).isEqualTo("synthetic-w7h-credential");
      client.fetchPage(null);
      assertThat(seenQuery.get()).isEqualTo("limit=20");

      status.set(403);
      assertThatThrownBy(() -> client.fetchPage(null, 1))
          .isInstanceOf(ProgressBaselineUnavailableException.class)
          .hasMessageContaining("403")
          .satisfies(e -> assertThat(e.getMessage()).doesNotContain("synthetic-w7h-credential"));
    } finally {
      server.stop(0);
    }
    assertThatThrownBy(() -> client(URI.create("http://127.0.0.1:1")).fetchPage(null, 1)).isInstanceOf(ProgressBaselineUnavailableException.class);
  }

  // ---- CurriculumConceptResolutionAdapter (T3 / T9 / T12) -----------------------------------------------------------

  /** In-memory mapping repository (same rules as the Postgres adapter for resolve). */
  static final class InMemoryMappings implements TopicConceptMappingRepository {
    final Map<UUID, TopicConceptMapping> mappings = new HashMap<>();
    final Map<UUID, EffectiveMapping> seals = new HashMap<>();

    UUID seal(UUID versionId, String label, List<TopicMappingEntry> entries) {
      TopicConceptMapping m = TopicConceptMapping.of(versionId, "w7h-test", WHEN, entries);
      mappings.put(m.id(), m);
      int mapped = (int) entries.stream().filter(e -> e.disposition() == MappingDisposition.MAPPED).count();
      int links = entries.stream().mapToInt(e -> e.concepts().size()).sum();
      seals.put(versionId, new EffectiveMapping(m.id(), versionId, WHEN, USER, label, entries.size(), mapped, entries.size() - mapped, links));
      return m.id();
    }

    UUID draft(UUID versionId, List<TopicMappingEntry> entries) {
      TopicConceptMapping m = TopicConceptMapping.of(versionId, "w7h-draft", WHEN, entries);
      mappings.put(m.id(), m);
      return m.id();
    }

    @Override
    public Optional<TopicConceptMapping> findMapping(UUID mappingId) {
      return Optional.ofNullable(mappings.get(mappingId));
    }

    @Override
    public List<MappingReview> findReviews(UUID mappingId) {
      return List.of();
    }

    @Override
    public Optional<EffectiveMapping> findEffective(UUID curriculumVersionId) {
      return Optional.ofNullable(seals.get(curriculumVersionId));
    }

    @Override
    public TopicConceptResolution resolve(UUID versionId, UUID topicId) {
      EffectiveMapping seal = seals.get(versionId);
      if (seal == null) return TopicConceptResolution.of(TopicConceptResolution.Outcome.NO_EFFECTIVE_MAPPING);
      for (TopicMappingEntry e : mappings.get(seal.mappingId()).entries()) {
        if (e.curriculumTopicId().equals(topicId)) {
          return e.disposition() == MappingDisposition.MAPPED
              ? TopicConceptResolution.mapped(e.concepts().stream().map(ConceptRef::id).toList())
              : TopicConceptResolution.of(TopicConceptResolution.Outcome.NEEDS_CONCEPT);
        }
      }
      return TopicConceptResolution.of(TopicConceptResolution.Outcome.TOPIC_NOT_IN_EFFECTIVE_MAPPING);
    }

    @Override
    public void submit(TopicConceptMapping mapping) {}

    @Override
    public void appendReview(MappingReview review) {}

    @Override
    public void seal(EffectiveMapping seal) {}
  }

  private static final CanonicalTopicKeyIndex INDEX = CanonicalTopicKeyIndex.fromBundledJson(JSON);
  private static final UUID C1 = UUID.fromString("00000000-0000-4000-8000-0000007cc001");
  private static final UUID C2 = UUID.fromString("00000000-0000-4000-8000-0000007cc002");

  private static CurriculumVersion v1() {
    CurriculumRegistryRepository none = new CurriculumRegistryRepository() {
      @Override
      public Optional<CurriculumVersion> findById(UUID id) {
        return Optional.empty();
      }

      @Override
      public void publish(CurriculumVersion version, OutboxEnvelope e) {}
    };
    return new dev.kpssos.platform.curriculum.CurriculumPublicationService(none, new dev.kpssos.platform.curriculum.CanonicalJsonCurriculumSource(JSON))
        .buildFromLegacySource();
  }

  /** Every bundled topic mapped (paragraf -> C1, C2; every other topic -> C1), optionally one topic needs_concept. */
  private static List<TopicMappingEntry> allTopics(boolean oneNeedsConcept) {
    List<TopicMappingEntry> entries = new ArrayList<>();
    for (String key : INDEX.topicKeys()) {
      UUID topic = INDEX.topicId(key).orElseThrow();
      if (key.equals("paragraf")) entries.add(TopicMappingEntry.mapped(topic, new ConceptRef(C1), new ConceptRef(C2)));
      else if (oneNeedsConcept && key.equals("islam-tarihi")) entries.add(TopicMappingEntry.needsConcept(topic));
      else entries.add(TopicMappingEntry.mapped(topic, new ConceptRef(C1)));
    }
    return entries;
  }

  private static final class Shadow implements SpringKeShadowConceptCatalog.UsabilityQuery {
    final Map<String, dev.kpssos.contracts.generated.KeStatus> statuses = new HashMap<>();
    int queries;

    @Override
    public dev.kpssos.contracts.generated.KeGetConceptUsabilityResponse query(dev.kpssos.contracts.generated.KeGetConceptUsabilityRequest request) {
      queries++;
      List<String> ids = new ArrayList<>(request.getConceptIds());
      ids.sort(String::compareTo);
      List<dev.kpssos.contracts.generated.KeConceptUsability> out = new ArrayList<>();
      for (String id : ids) {
        var c = new dev.kpssos.contracts.generated.KeConceptUsability();
        c.setConceptId(id);
        var s = statuses.get(id);
        c.setLifecycleStatus(s);
        c.setUsability(
            s == null
                ? dev.kpssos.contracts.generated.KeConceptUsabilityVerdict.UNKNOWN
                : s == dev.kpssos.contracts.generated.KeStatus.Published
                    ? dev.kpssos.contracts.generated.KeConceptUsabilityVerdict.USABLE
                    : dev.kpssos.contracts.generated.KeConceptUsabilityVerdict.NOTUSABLE);
        out.add(c);
      }
      var r = new dev.kpssos.contracts.generated.KeGetConceptUsabilityResponse();
      r.setAppliedSequence(3);
      r.setConcepts(out);
      return r;
    }
  }

  private record Stack(CurriculumConceptResolutionAdapter adapter, InMemoryMappings mappings, Shadow shadow, CurriculumVersion v1) {}

  private static Stack stack(String label, boolean oneNeedsConcept, boolean seal, boolean testProfile) {
    CurriculumVersion v1 = v1();
    InMemoryMappings mappings = new InMemoryMappings();
    if (seal) mappings.seal(v1.id(), label, allTopics(oneNeedsConcept));
    Shadow shadow = new Shadow();
    shadow.statuses.put(C1.toString(), dev.kpssos.contracts.generated.KeStatus.Published);
    shadow.statuses.put(C2.toString(), dev.kpssos.contracts.generated.KeStatus.Published);
    Map<UUID, CurriculumVersion> versions = Map.of(v1.id(), v1);
    CurriculumRegistryRepository registry = new CurriculumRegistryRepository() {
      @Override
      public Optional<CurriculumVersion> findById(UUID id) {
        return Optional.ofNullable(versions.get(id));
      }

      @Override
      public void publish(CurriculumVersion version, OutboxEnvelope e) {}
    };
    EffectiveMappingSnapshotReader reader = new EffectiveMappingSnapshotReader(mappings);
    CurriculumConceptResolutionAdapter adapter =
        new CurriculumConceptResolutionAdapter(
            new LegacyTopicReferenceResolver(INDEX, new ReadOnlyCurriculumRegistry(registry)),
            (version, topic) -> {
              if (version == null || topic == null) throw new IllegalArgumentException("ids required");
              return mappings.resolve(version, topic);
            },
            new LearningMappingReadiness(reader, () -> new SpringKeShadowConceptCatalog(shadow), testProfile),
            reader);
    return new Stack(adapter, mappings, shadow, v1);
  }

  @Test
  void topic_ids_need_no_mapping_and_unresolvable_references_are_typed() {
    Stack s = stack(SpringKeShadowConceptCatalog.LABEL, false, false, false);
    UUID v = s.v1().id();
    assertThat(s.adapter().curriculumTopicId(v, "paragraf")).isEqualTo(new TopicRefResolution(TopicRefResolution.Outcome.RESOLVED_CANONICAL_KEY, INDEX.topicId("paragraf").orElseThrow()));
    assertThat(s.adapter().curriculumTopicId(v, "nope").outcome()).isEqualTo(TopicRefResolution.Outcome.UNKNOWN_REFERENCE);
    assertThat(s.adapter().curriculumTopicId(v, null).outcome()).isEqualTo(TopicRefResolution.Outcome.UNKNOWN_REFERENCE);
    assertThat(s.adapter().curriculumTopicId(v, UUID.randomUUID().toString()).outcome()).isEqualTo(TopicRefResolution.Outcome.UNKNOWN_REFERENCE);
    assertThat(s.adapter().resolve(v, "nope").outcome()).isEqualTo(ResolutionOutcome.UNKNOWN_TOPIC_KEY);
    assertThat(s.adapter().resolve(v, "paragraf")).as("unsealed").isEqualTo(ConceptResolution.unmapped(ResolutionOutcome.NO_EFFECTIVE_MAPPING, null, null));
  }

  @Test
  void a_ready_mapping_resolves_concepts_and_answers_the_whole_fan_in() {
    Stack s = stack(SpringKeShadowConceptCatalog.LABEL, false, true, false);
    UUID v = s.v1().id();
    UUID mappingId = s.mappings().seals.get(v).mappingId();
    ConceptResolution r = s.adapter().resolve(v, "paragraf");
    assertThat(r).isEqualTo(new ConceptResolution(ResolutionOutcome.MAPPED, List.of(C1, C2), mappingId, "spring-ke-shadow"));

    ConceptFanInResult fanIn = s.adapter().conceptFanIn(mappingId);
    assertThat(fanIn).isInstanceOf(ConceptFanInResult.Available.class);
    var available = ((ConceptFanInResult.Available) fanIn).fanIn();
    assertThat(available.curriculumVersionId()).isEqualTo(v);
    assertThat(available.topicsOf(C1)).hasSize(104).isSortedAccordingTo(ConceptResolution.CONCEPT_ORDER);
    assertThat(available.topicsOf(C2)).containsExactly(INDEX.topicId("paragraf").orElseThrow());

    assertThat(s.adapter().conceptFanIn(UUID.randomUUID())).isEqualTo(new ConceptFanInResult.Unavailable(ResolutionOutcome.NO_EFFECTIVE_MAPPING));
    UUID draft = s.mappings().draft(UUID.randomUUID(), allTopics(false));
    assertThat(s.adapter().conceptFanIn(draft)).as("not the effective mapping").isEqualTo(new ConceptFanInResult.Unavailable(ResolutionOutcome.NO_EFFECTIVE_MAPPING));
  }

  @Test
  void a_not_ready_mapping_writes_zero_concept_rows_needs_concept_synthetic_label_and_unusable_concepts() {
    Stack needs = stack(SpringKeShadowConceptCatalog.LABEL, true, true, false);
    UUID v = needs.v1().id();
    UUID mappingId = needs.mappings().seals.get(v).mappingId();
    assertThat(needs.adapter().resolve(v, "paragraf")).isEqualTo(ConceptResolution.unmapped(ResolutionOutcome.NOT_READY, mappingId, "spring-ke-shadow"));
    assertThat(needs.adapter().conceptFanIn(mappingId)).isEqualTo(new ConceptFanInResult.Unavailable(ResolutionOutcome.NOT_READY));

    Stack synthetic = stack("w7-synthetic-fixture", false, true, false);
    assertThat(synthetic.adapter().resolve(synthetic.v1().id(), "paragraf").outcome()).isEqualTo(ResolutionOutcome.NOT_READY);
    Stack syntheticUnderTest = stack("w7-synthetic-fixture", false, true, true);
    assertThat(syntheticUnderTest.adapter().resolve(syntheticUnderTest.v1().id(), "paragraf").outcome()).isEqualTo(ResolutionOutcome.MAPPED);

    Stack unusable = stack(SpringKeShadowConceptCatalog.LABEL, false, true, false);
    unusable.shadow().statuses.put(C2.toString(), dev.kpssos.contracts.generated.KeStatus.Deprecated);
    assertThat(unusable.adapter().resolve(unusable.v1().id(), "paragraf").outcome()).isEqualTo(ResolutionOutcome.NOT_READY);
  }

  @Test
  void readiness_is_memoized_per_version_for_a_bounded_age() {
    Stack s = stack(SpringKeShadowConceptCatalog.LABEL, false, true, false);
    UUID v = s.v1().id();
    s.adapter().resolve(v, "paragraf");
    s.adapter().resolve(v, "islam-tarihi");
    assertThat(s.shadow().queries).as("one catalog query for many topics within the max age").isEqualTo(1);

    AtomicReference<Instant> now = new AtomicReference<>(WHEN);
    Clock clock =
        new Clock() {
          @Override
          public ZoneOffset getZone() {
            return ZoneOffset.UTC;
          }

          @Override
          public Clock withZone(java.time.ZoneId zone) {
            return this;
          }

          @Override
          public Instant instant() {
            return now.get();
          }
        };
    InMemoryMappings mappings = s.mappings();
    EffectiveMappingSnapshotReader reader = new EffectiveMappingSnapshotReader(mappings);
    Shadow shadow = s.shadow();
    CurriculumConceptResolutionAdapter timed =
        new CurriculumConceptResolutionAdapter(
            new LegacyTopicReferenceResolver(INDEX, new ReadOnlyCurriculumRegistry(new CurriculumRegistryRepository() {
              @Override
              public Optional<CurriculumVersion> findById(UUID id) {
                return Optional.of(s.v1());
              }

              @Override
              public void publish(CurriculumVersion version, OutboxEnvelope e) {}
            })),
            mappings::resolve,
            new LearningMappingReadiness(reader, () -> new SpringKeShadowConceptCatalog(shadow), false),
            reader,
            clock,
            Duration.ofSeconds(30));
    assertThat(timed.resolve(v, "paragraf").outcome()).isEqualTo(ResolutionOutcome.MAPPED);
    shadow.statuses.put(C1.toString(), dev.kpssos.contracts.generated.KeStatus.Deprecated);
    assertThat(timed.resolve(v, "paragraf").outcome()).as("within the max age").isEqualTo(ResolutionOutcome.MAPPED);
    now.set(WHEN.plusSeconds(31));
    assertThat(timed.resolve(v, "paragraf").outcome()).as("re-evaluated after the max age").isEqualTo(ResolutionOutcome.NOT_READY);
  }

  @Test
  void fan_in_is_unavailable_for_a_draft_of_the_sealed_version_and_for_a_mapping_the_memoized_verdict_does_not_name() {
    Stack s = stack(SpringKeShadowConceptCatalog.LABEL, false, true, false);
    UUID v = s.v1().id();
    InMemoryMappings mappings = s.mappings();
    UUID first = mappings.seals.get(v).mappingId();

    // a stored draft of the SAME, sealed version is never the effective mapping
    UUID draft = mappings.draft(v, allTopics(true));
    assertThat(draft).isNotEqualTo(first);
    assertThat(mappings.findMapping(draft)).isPresent();
    assertThat(s.adapter().conceptFanIn(draft)).isEqualTo(new ConceptFanInResult.Unavailable(ResolutionOutcome.NO_EFFECTIVE_MAPPING));

    // the adapter's own guard: the reader names a mapping the (memoized) readiness verdict does not
    AtomicReference<Instant> now = new AtomicReference<>(WHEN);
    Clock clock =
        new Clock() {
          @Override
          public ZoneOffset getZone() {
            return ZoneOffset.UTC;
          }

          @Override
          public Clock withZone(java.time.ZoneId zone) {
            return this;
          }

          @Override
          public Instant instant() {
            return now.get();
          }
        };
    EffectiveMappingSnapshotReader reader = new EffectiveMappingSnapshotReader(mappings);
    Shadow shadow = s.shadow();
    CurriculumConceptResolutionAdapter timed =
        new CurriculumConceptResolutionAdapter(
            new LegacyTopicReferenceResolver(INDEX, new ReadOnlyCurriculumRegistry(new CurriculumRegistryRepository() {
              @Override
              public Optional<CurriculumVersion> findById(UUID id) {
                return Optional.of(s.v1());
              }

              @Override
              public void publish(CurriculumVersion version, OutboxEnvelope e) {}
            })),
            mappings::resolve,
            new LearningMappingReadiness(reader, () -> new SpringKeShadowConceptCatalog(shadow), false),
            reader,
            clock,
            Duration.ofSeconds(30));
    assertThat(timed.conceptFanIn(first)).isInstanceOf(ConceptFanInResult.Available.class); // memoizes READY on `first`

    List<TopicMappingEntry> other = new ArrayList<>();
    for (String key : INDEX.topicKeys()) other.add(TopicMappingEntry.mapped(INDEX.topicId(key).orElseThrow(), new ConceptRef(C2)));
    UUID second = mappings.seal(v, SpringKeShadowConceptCatalog.LABEL, other); // the in-memory seal is replaced
    assertThat(second).isNotEqualTo(first);
    assertThat(timed.conceptFanIn(first)).as("superseded").isEqualTo(new ConceptFanInResult.Unavailable(ResolutionOutcome.NO_EFFECTIVE_MAPPING));
    assertThat(timed.conceptFanIn(second)).as("effective, but the memoized verdict names `first`").isEqualTo(new ConceptFanInResult.Unavailable(ResolutionOutcome.NOT_READY));
    now.set(WHEN.plusSeconds(31));
    ConceptFanInResult refreshed = timed.conceptFanIn(second);
    assertThat(refreshed).as("re-evaluated after the max age").isInstanceOf(ConceptFanInResult.Available.class);
    assertThat(((ConceptFanInResult.Available) refreshed).fanIn().mappingId()).isEqualTo(second);
  }
}

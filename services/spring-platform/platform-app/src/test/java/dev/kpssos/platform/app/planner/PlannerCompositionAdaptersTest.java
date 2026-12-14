package dev.kpssos.platform.app.planner;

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
import dev.kpssos.platform.curriculum.CanonicalJsonCurriculumSource;
import dev.kpssos.platform.curriculum.CurriculumPublicationService;
import dev.kpssos.platform.curriculum.CurriculumRegistryRepository;
import dev.kpssos.platform.curriculum.CurriculumVersion;
import dev.kpssos.platform.curriculum.learningmap.CanonicalTopicKeyIndex;
import dev.kpssos.platform.curriculum.learningmap.LegacyTopicReference;
import dev.kpssos.platform.curriculum.learningmap.LegacyTopicReferenceResolver;
import dev.kpssos.platform.curriculum.learningmap.ReadOnlyCurriculumRegistry;
import dev.kpssos.platform.foundation.error.ErrorCategory;
import dev.kpssos.platform.foundation.error.PlatformException;
import dev.kpssos.platform.foundation.outbox.OutboxEnvelope;
import dev.kpssos.platform.foundation.persistence.PlatformConfigurationException;
import dev.kpssos.platform.planner.PlannerProperties;
import dev.kpssos.platform.planner.port.LearnerPlannerBaseline;
import dev.kpssos.platform.planner.port.PlannerBaselinePage;
import dev.kpssos.platform.planner.port.PlannerDayRow;
import dev.kpssos.platform.planner.port.PlannerEligibility;
import dev.kpssos.platform.planner.port.PlannerPreparationScope;
import dev.kpssos.platform.planner.port.PlannerTaskRow;
import dev.kpssos.platform.planner.port.PlannerTopicResolution;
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
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.ConditionContext;
import org.springframework.mock.env.MockEnvironment;

/**
 * W8-H — the composition adapters, the baseline client and the assembly / configuration guards, built by constructor
 * with NO Spring context (WAVE8_EXECUTION_BRIEF §2 T3 / T6 / T8 / T9 / T12, §4 W8-H "adapter mapping tests").
 */
class PlannerCompositionAdaptersTest {

  private static final ObjectMapper JSON = new ObjectMapper();
  private static final BaselineTarget TARGET = BaselineTarget.KPSS_V1;
  private static final Instant WHEN = Instant.parse("2026-11-20T09:00:00Z");
  private static final UUID USER = UUID.fromString("00000000-0000-4000-8000-0000008e0001");
  private static final UUID USER_NO_BASELINE = UUID.fromString("00000000-0000-4000-8000-0000008e0002");
  private static final UUID USER_CORRUPT = UUID.fromString("00000000-0000-4000-8000-0000008e0003");
  private static final UUID USER_BROKEN = UUID.fromString("00000000-0000-4000-8000-0000008e0004");
  private static final String CREDENTIAL = "synthetic-w8h-unit-credential";

  // ---- MigratedPreparationPlannerAdapter (T8) ---------------------------------------------------------------------

  private static PreparationRecord baseline(UUID id, UUID user) {
    return new PreparationRecord(id, user, TARGET.examVersionId(), TARGET.curriculumVersionId(), "migration_baseline", WHEN, TARGET.migratedFrom());
  }

  private static MigratedBaselinePreparationQuery preparationQuery() {
    PreparationRepository repo = mock(PreparationRepository.class);
    UUID id = TARGET.baselinePreparationId(USER);
    when(repo.findBaselineEvidence(USER))
        .thenReturn(new BaselineEvidence(Optional.of(new MapRecord(USER, id, "migration_baseline", TARGET.migratedFrom())), List.of(baseline(id, USER)), Optional.of(baseline(id, USER))));
    when(repo.findBaselineEvidence(USER_NO_BASELINE)).thenReturn(new BaselineEvidence(Optional.empty(), List.of(), Optional.empty()));
    UUID orphan = TARGET.baselinePreparationId(USER_CORRUPT);
    when(repo.findBaselineEvidence(USER_CORRUPT)).thenReturn(new BaselineEvidence(Optional.empty(), List.of(baseline(orphan, USER_CORRUPT)), Optional.empty()));
    when(repo.findBaselineEvidence(USER_BROKEN)).thenThrow(new IllegalStateException("database down"));
    return new MigratedBaselinePreparationQuery(repo, TARGET);
  }

  @Test
  void a_resolved_baseline_is_attributed_with_the_kpss_v1_pins() {
    MigratedPreparationPlannerAdapter adapter = new MigratedPreparationPlannerAdapter(preparationQuery(), TARGET);
    assertThat(adapter.scopeOf(USER)).isEqualTo(new PlannerPreparationScope.Attributed(TARGET.baselinePreparationId(USER), TARGET.curriculumVersionId(), TARGET.examVersionId()));
  }

  @Test
  void no_baseline_is_rejected_an_integrity_violation_is_quarantined_and_anything_else_propagates() {
    MigratedPreparationPlannerAdapter adapter = new MigratedPreparationPlannerAdapter(preparationQuery(), TARGET);
    assertThat(adapter.scopeOf(USER_NO_BASELINE)).isEqualTo(new PlannerPreparationScope.NoBaseline());
    assertThat(adapter.scopeOf(USER_CORRUPT)).isEqualTo(new PlannerPreparationScope.IntegrityViolation("MIGRATION_BASELINE_INTEGRITY_VIOLATION"));
    assertThatThrownBy(() -> adapter.scopeOf(USER_BROKEN)).isInstanceOf(IllegalStateException.class).hasMessage("database down");
    PlatformException other = new PlatformException(ErrorCategory.CONFLICT, "SOMETHING_ELSE", "x");
    assertThatThrownBy(() -> MigratedPreparationPlannerAdapter.classify(other)).isSameAs(other);
    assertThatThrownBy(() -> adapter.scopeOf(null)).isInstanceOf(NullPointerException.class);
    assertThatThrownBy(() -> new MigratedPreparationPlannerAdapter(null, TARGET)).isInstanceOf(NullPointerException.class);
    assertThatThrownBy(() -> new MigratedPreparationPlannerAdapter(preparationQuery(), null)).isInstanceOf(NullPointerException.class);
  }

  @Test
  void the_assembly_refuses_any_baseline_target_but_kpss_v1() {
    assertThat(PlannerCompositionAssembly.preparation(preparationQuery(), TARGET).scopeOf(USER)).isInstanceOf(PlannerPreparationScope.Attributed.class);
    BaselineTarget other = new BaselineTarget("kpss", "v2", UUID.fromString("00000000-0000-4000-8000-0000008ea001"), UUID.fromString("00000000-0000-4000-8000-0000008ea002"), "w8h-other");
    assertThatThrownBy(() -> PlannerCompositionAssembly.preparation(preparationQuery(), other)).isInstanceOf(PlatformConfigurationException.class).hasMessageContaining("KPSS v1");
    assertThatThrownBy(() -> PlannerCompositionAssembly.preparation(preparationQuery(), null)).isInstanceOf(PlatformConfigurationException.class);
  }

  // ---- AccountEligibilityPlannerAdapter (T3) ----------------------------------------------------------------------

  @Test
  void eligibility_maps_exactly_the_three_outcomes_and_propagates_anything_else() {
    AccountStandingRepository repo = mock(AccountStandingRepository.class);
    when(repo.findByUserId(USER)).thenReturn(Optional.of(new AccountStanding(USER, AccountStandingState.Active, 1, WHEN, WHEN)));
    when(repo.findByUserId(USER_CORRUPT)).thenReturn(Optional.of(new AccountStanding(USER_CORRUPT, AccountStandingState.PendingDeletion, 2, WHEN, WHEN)));
    when(repo.findByUserId(USER_BROKEN)).thenReturn(Optional.of(new AccountStanding(USER_BROKEN, AccountStandingState.Terminated, 3, WHEN, WHEN)));
    when(repo.findByUserId(USER_NO_BASELINE)).thenReturn(Optional.empty());
    UUID down = UUID.fromString("00000000-0000-4000-8000-0000008e0009");
    when(repo.findByUserId(down)).thenThrow(new IllegalStateException("account db down"));
    AccountEligibilityPlannerAdapter adapter = PlannerCompositionAssembly.eligibility(new MaterializationEligibilityQuery(repo, MaterializationEligibilityPolicy.standard()));
    assertThat(adapter.eligibilityOf(USER)).isEqualTo(PlannerEligibility.ELIGIBLE);
    assertThat(adapter.eligibilityOf(USER_CORRUPT)).as("pending deletion").isEqualTo(PlannerEligibility.INELIGIBLE);
    assertThat(adapter.eligibilityOf(USER_BROKEN)).as("terminated").isEqualTo(PlannerEligibility.INELIGIBLE);
    assertThat(adapter.eligibilityOf(USER_NO_BASELINE)).isEqualTo(PlannerEligibility.NOT_ESTABLISHED);
    assertThatThrownBy(() -> adapter.eligibilityOf(down)).isInstanceOf(IllegalStateException.class);
    assertThatThrownBy(() -> new AccountEligibilityPlannerAdapter(null)).isInstanceOf(NullPointerException.class);
  }

  // ---- CurriculumTopicResolutionAdapter (T9) ----------------------------------------------------------------------

  private static final CanonicalTopicKeyIndex BUNDLED = CanonicalTopicKeyIndex.fromBundledJson(JSON);
  private static final String NOT_IN_V1 = "w8h-topic-not-in-v1";

  private static CurriculumVersion v1() {
    CurriculumRegistryRepository none = registry(Map.of());
    return new CurriculumPublicationService(none, new CanonicalJsonCurriculumSource(JSON)).buildFromLegacySource();
  }

  private static CurriculumRegistryRepository registry(Map<UUID, CurriculumVersion> versions) {
    return new CurriculumRegistryRepository() {
      @Override
      public Optional<CurriculumVersion> findById(UUID id) {
        return Optional.ofNullable(versions.get(id));
      }

      @Override
      public void publish(CurriculumVersion version, OutboxEnvelope e) {}
    };
  }

  /** The bundled index plus one extra canonical key (under "turkce") whose derived topic is not part of v1. */
  private static CanonicalTopicKeyIndex indexWithKeyOutsideV1() {
    Map<String, List<String>> bySubject = new LinkedHashMap<>();
    for (String key : BUNDLED.topicKeys()) {
      bySubject.computeIfAbsent(BUNDLED.subjectOf(key).orElseThrow(), s -> new ArrayList<>()).add(key);
    }
    bySubject.get("turkce").add(NOT_IN_V1);
    return CanonicalTopicKeyIndex.of(BUNDLED.curriculumVersionMarker(), bySubject);
  }

  private static CurriculumTopicResolutionAdapter topicAdapter(CurriculumVersion v1) {
    return new CurriculumTopicResolutionAdapter(
        new LegacyTopicReferenceResolver(indexWithKeyOutsideV1(), new ReadOnlyCurriculumRegistry(registry(Map.of(v1.id(), v1)))));
  }

  @Test
  void topic_resolution_runs_the_c12_chain_at_the_pin_and_never_guesses() {
    CurriculumVersion v1 = v1();
    assertThat(v1.id()).isEqualTo(TARGET.curriculumVersionId());
    CurriculumTopicResolutionAdapter adapter = topicAdapter(v1);
    UUID pin = v1.id();
    String key = "sozcukte-anlam";
    assertThat(BUNDLED.subjectOf(key)).contains("turkce");
    UUID topicId = BUNDLED.topicId(key).orElseThrow();

    assertThat(adapter.resolve(pin, "turkce", key)).isEqualTo(PlannerTopicResolution.resolved(topicId));
    assertThat(adapter.resolve(pin, null, key)).as("a SQL-NULL subject resolves by the unambiguous key alone").isEqualTo(PlannerTopicResolution.resolved(topicId));
    assertThat(adapter.resolve(pin, "matematik", key)).as("subject mismatch").isEqualTo(PlannerTopicResolution.unresolved(PlannerTopicResolution.Outcome.AMBIGUOUS));
    assertThat(adapter.resolve(pin, "", key)).as("an empty subject is a mismatch, not a guess").isEqualTo(PlannerTopicResolution.unresolved(PlannerTopicResolution.Outcome.AMBIGUOUS));
    assertThat(adapter.resolve(pin, "turkce", "bilinmeyen-konu")).isEqualTo(PlannerTopicResolution.unresolved(PlannerTopicResolution.Outcome.UNKNOWN_KEY));
    assertThat(adapter.resolve(pin, "", "")).isEqualTo(PlannerTopicResolution.unresolved(PlannerTopicResolution.Outcome.UNKNOWN_KEY));
    assertThat(adapter.resolve(pin, "turkce", "00000000-0000-4000-8000-0000008eeeee")).as("an unknown legacy uuid").isEqualTo(PlannerTopicResolution.unresolved(PlannerTopicResolution.Outcome.UNKNOWN_KEY));
    assertThat(adapter.resolve(pin, "turkce", NOT_IN_V1)).isEqualTo(PlannerTopicResolution.unresolved(PlannerTopicResolution.Outcome.NOT_IN_VERSION));

    assertThatThrownBy(() -> adapter.resolve(null, "turkce", key)).isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> adapter.resolve(pin, "turkce", null)).isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> adapter.resolve(UUID.fromString("00000000-0000-4000-8000-0000008e7777"), "turkce", key))
        .as("an unpublished pin fails closed").isInstanceOf(IllegalStateException.class);
    assertThatThrownBy(() -> new CurriculumTopicResolutionAdapter(null)).isInstanceOf(NullPointerException.class);
  }

  @Test
  void every_resolver_outcome_has_exactly_one_planner_outcome() {
    UUID id = UUID.fromString("00000000-0000-4000-8000-0000008e5555");
    assertThat(CurriculumTopicResolutionAdapter.map(new LegacyTopicReference(LegacyTopicReference.Outcome.RESOLVED_CANONICAL_KEY, id))).isEqualTo(PlannerTopicResolution.resolved(id));
    assertThat(CurriculumTopicResolutionAdapter.map(new LegacyTopicReference(LegacyTopicReference.Outcome.RESOLVED_LEGACY_UUID, id))).isEqualTo(PlannerTopicResolution.resolved(id));
    Map<LegacyTopicReference.Outcome, PlannerTopicResolution.Outcome> unresolved =
        Map.of(
            LegacyTopicReference.Outcome.NOT_IN_VERSION, PlannerTopicResolution.Outcome.NOT_IN_VERSION,
            LegacyTopicReference.Outcome.UNKNOWN_REFERENCE, PlannerTopicResolution.Outcome.UNKNOWN_KEY,
            LegacyTopicReference.Outcome.NULL_REFERENCE, PlannerTopicResolution.Outcome.UNKNOWN_KEY,
            LegacyTopicReference.Outcome.SUBJECT_MISMATCH, PlannerTopicResolution.Outcome.AMBIGUOUS);
    unresolved.forEach((from, to) -> assertThat(CurriculumTopicResolutionAdapter.map(new LegacyTopicReference(from, null))).as(from.name()).isEqualTo(PlannerTopicResolution.unresolved(to)));
    assertThat(unresolved.size() + 2).as("every resolver outcome is mapped").isEqualTo(LegacyTopicReference.Outcome.values().length);
  }

  // ---- HttpPlannerBaselineClient (T6 / T12 / T22) -----------------------------------------------------------------

  private static HttpPlannerBaselineClient client(URI base) {
    return new HttpPlannerBaselineClient(base, "platform-planner", CREDENTIAL, 10, HttpClient.newHttpClient(), JSON);
  }

  @Test
  void the_client_refuses_an_empty_credential_and_every_bad_argument() {
    URI base = URI.create("http://127.0.0.1:1");
    HttpClient http = HttpClient.newHttpClient();
    assertThat(client(base).pageSize()).isEqualTo(10);
    assertThat(client(base).toString()).doesNotContain(CREDENTIAL);
    assertThatThrownBy(() -> new HttpPlannerBaselineClient(base, "platform-planner", "", 10, http, JSON)).isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> new HttpPlannerBaselineClient(base, "platform-planner", "  ", 10, http, JSON)).isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> new HttpPlannerBaselineClient(base, "platform-planner", null, 10, http, JSON)).isInstanceOf(NullPointerException.class);
    assertThatThrownBy(() -> new HttpPlannerBaselineClient(base, "platform-planner", "c", 0, http, JSON)).isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> new HttpPlannerBaselineClient(base, "platform-planner", "c", 11, http, JSON)).isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> new HttpPlannerBaselineClient(null, "platform-planner", "c", 10, http, JSON)).isInstanceOf(NullPointerException.class);
    assertThatThrownBy(() -> new HttpPlannerBaselineClient(base, null, "c", 10, http, JSON)).isInstanceOf(NullPointerException.class);
    assertThatThrownBy(() -> new HttpPlannerBaselineClient(base, "platform-planner", "c", 10, null, JSON)).isInstanceOf(NullPointerException.class);
    assertThatThrownBy(() -> new HttpPlannerBaselineClient(base, "platform-planner", "c", 10, http, null)).isInstanceOf(NullPointerException.class);
    assertThatThrownBy(() -> new HttpPlannerBaselineClient(URI.create("ftp://h"), "platform-planner", "c", 10, http, JSON)).isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> new HttpPlannerBaselineClient(URI.create("http://u:p@h"), "platform-planner", "c", 10, http, JSON)).isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> new HttpPlannerBaselineClient(URI.create("http://h/?q=1"), "platform-planner", "c", 10, http, JSON)).isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> new HttpPlannerBaselineClient(base, "Bad Caller", "c", 10, http, JSON)).isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> client(base).fetchPage(null, 11)).isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> client(base).fetchPage(null, 0)).isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> PlannerCompositionAssembly.baselineClient(base, "platform-planner", "", 10, JSON)).isInstanceOf(IllegalArgumentException.class);
    assertThat(PlannerCompositionAssembly.baselineClient(base, "platform-planner", "c", 3, JSON).pageSize()).isEqualTo(3);
  }

  @Test
  void the_closed_key_sets_are_exactly_w8c_contract_types() {
    assertThat(HttpPlannerBaselineClient.PAGE_KEYS).containsExactlyInAnyOrder("learners", "nextAfterUserId");
    assertThat(HttpPlannerBaselineClient.LEARNER_KEYS).containsExactlyInAnyOrder("userId", "plannerStreamPosition", "plannerFactStreamPosition", "days", "tasks");
    assertThat(HttpPlannerBaselineClient.DAY_KEYS)
        .containsExactlyInAnyOrder(
            "programDayId", "dayDate", "dayNumber", "phase", "isBuffer", "isExamDay", "isRestDay", "note", "noteDigest", "editNote",
            "editNoteDigest", "editedAt", "closedAt", "createdAt", "updatedAt", "rowSha256");
    assertThat(HttpPlannerBaselineClient.TASK_KEYS)
        .containsExactlyInAnyOrder(
            "taskId", "programDayId", "subjectKey", "topicKey", "topicKeyOversize", "type", "title", "titleDigest", "targetQuestions",
            "status", "carriedFromTaskId", "carryCount", "sortOrder", "completedAt", "cancelNote", "cancelNoteDigest", "createdAt",
            "updatedAt", "rowSha256");
    assertThat(HttpPlannerBaselineClient.DIGEST_KEYS).containsExactlyInAnyOrder("sha256", "length");
    // the schema's required lists agree with the generated types
    JsonNode schema = readTree(W8hPlatformStack.readRepoFile("contracts/schema/queries/planner.get-planner-baseline.v1.json")).get("$defs");
    assertThat(required(schema, "GetPlannerBaselineResponse")).isEqualTo(HttpPlannerBaselineClient.PAGE_KEYS);
    assertThat(required(schema, "PlannerBaselineLearner")).isEqualTo(HttpPlannerBaselineClient.LEARNER_KEYS);
    assertThat(required(schema, "PlannerBaselineProgramDay")).isEqualTo(HttpPlannerBaselineClient.DAY_KEYS);
    assertThat(required(schema, "PlannerBaselineTask")).isEqualTo(HttpPlannerBaselineClient.TASK_KEYS);
  }

  private static Set<String> required(JsonNode defs, String def) {
    Set<String> out = new java.util.HashSet<>();
    defs.get(def).get("required").forEach(n -> out.add(n.asText()));
    return out;
  }

  private static JsonNode readTree(String text) {
    try {
      return JSON.readTree(text);
    } catch (Exception e) {
      throw new IllegalStateException(e);
    }
  }

  private static String body(JsonNode response) {
    try {
      return JSON.writeValueAsString(response);
    } catch (Exception e) {
      throw new IllegalStateException(e);
    }
  }

  /**
   * The request limit a golden vector was answered under. A vector that names no {@code limit} is a one-defect mutation
   * of the full valid page, so it inherits that page's limit: then its page order holds and only its own defect can
   * refuse it (defaulting to MAX_LEARNERS would let the page-order rule refuse every such vector whatever its defect).
   */
  private static int limitOf(JsonNode vector) {
    if (vector.has("limit")) return vector.get("limit").asInt();
    JsonNode full = W8hPlatformStack.validResponse("full-page-with-t22-oversize-and-raw-text-rows");
    return full.get("limit").asInt();
  }

  private static final List<String> PAGE_ORDER_MESSAGES = List.of(
      "the page holds more learners than the limit",
      "learners must be strictly ascending and after the cursor",
      "nextAfterUserId must be the last learner of a full page");

  private static final List<String> ROW_INTEGRITY_MESSAGES = List.of(
      "noteDigest is not the digest of its note",
      "editNoteDigest is not the digest of its editNote",
      "rowSha256 does not match its row state",
      "titleDigest is not the digest of its title",
      "cancelNoteDigest is not the digest of its cancelNote",
      "topic key is not in its T2 form");

  /**
   * The refusal each golden integrity-only vector must produce, keyed by vector name. Two of them break a rule that
   * A's {@code PlannerTaskRow} constructor already owns (an inline topic key next to an oversize digest; a cancel-note
   * digest with no raw cancel note), so they are refused while the row is built, before the client's own row-integrity
   * pass runs, and their refusal is the built-type message.
   */
  private static final Map<String, String> INTEGRITY_VECTOR_MESSAGES = Map.of(
      "note-digest-of-other-text", "a program day noteDigest is not the digest of its note",
      "edit-note-digest-of-other-text", "a program day editNoteDigest is not the digest of its editNote",
      "day-row-sha-stale-after-day-number-change", "a program day rowSha256 does not match its row state",
      "title-digest-of-other-text", "a task titleDigest is not the digest of its title",
      "cancel-note-digest-of-other-text", "a task cancelNoteDigest is not the digest of its cancelNote",
      "row-sha-stale-after-status-change", "a task rowSha256 does not match its row state",
      "inline-topic-key-with-oversize-digest", "a task breaks a T22 / nullability rule",
      "cancel-note-digest-without-raw-note", "a task breaks a T22 / nullability rule");

  private static boolean mentionsAny(String message, List<String> fragments) {
    return fragments.stream().anyMatch(message::contains);
  }

  @Test
  void every_golden_valid_page_parses_losslessly() {
    JsonNode golden = W8hPlatformStack.golden();
    HttpPlannerBaselineClient client = client(URI.create("http://127.0.0.1:1"));
    JsonNode full = W8hPlatformStack.validResponse("full-page-with-t22-oversize-and-raw-text-rows");
    PlannerBaselinePage page = client.parse(body(full.get("response")), null, limitOf(full));
    assertThat(page.learners()).hasSize(2);
    assertThat(page.nextAfterUserId()).isEqualTo(W8hPlatformStack.U2);
    assertThat(page.afterUserId()).isNull();
    LearnerPlannerBaseline first = page.learners().get(0);
    JsonNode goldenFirst = full.get("response").get("learners").get(0);
    assertThat(first.userId()).isEqualTo(W8hPlatformStack.U1);
    assertThat(first.plannerStreamPosition()).isEqualTo(goldenFirst.get("plannerStreamPosition").asLong());
    assertThat(first.plannerFactStreamPosition()).isEqualTo(goldenFirst.get("plannerFactStreamPosition").asLong());
    assertThat(first.days()).hasSize(goldenFirst.get("days").size());
    assertThat(first.tasks()).hasSize(goldenFirst.get("tasks").size());
    for (int i = 0; i < first.days().size(); i++) {
      PlannerDayRow d = first.days().get(i);
      JsonNode g = goldenFirst.get("days").get(i);
      assertThat(d.programDayId().toString()).isEqualTo(g.get("programDayId").asText());
      assertThat(d.dayDate()).isEqualTo(g.get("dayDate").asText());
      assertThat(d.dayNumber()).isEqualTo(g.get("dayNumber").asInt());
      assertThat(d.phase()).isEqualTo(g.get("phase").asText());
      assertThat(d.note()).isEqualTo(g.get("note").isNull() ? null : g.get("note").asText());
      assertThat(d.closedAt()).isEqualTo(g.get("closedAt").isNull() ? null : g.get("closedAt").asText());
      assertThat(d.rowSha256()).isEqualTo(g.get("rowSha256").asText());
    }
    for (int i = 0; i < first.tasks().size(); i++) {
      PlannerTaskRow t = first.tasks().get(i);
      JsonNode g = goldenFirst.get("tasks").get(i);
      assertThat(t.taskId().toString()).isEqualTo(g.get("taskId").asText());
      assertThat(t.title()).isEqualTo(g.get("title").asText());
      assertThat(t.titleDigest().sha256()).isEqualTo(g.get("titleDigest").get("sha256").asText());
      assertThat(t.titleDigest().length()).isEqualTo(g.get("titleDigest").get("length").asInt());
      assertThat(t.topicKey()).isEqualTo(g.get("topicKey").isNull() ? null : g.get("topicKey").asText());
      assertThat(t.topicKeyOversize() != null).isEqualTo(!g.get("topicKeyOversize").isNull());
      assertThat(t.carryCount()).isEqualTo(g.get("carryCount").asInt());
      assertThat(t.sortOrder()).isEqualTo(g.get("sortOrder").asInt());
      assertThat(t.rowSha256()).isEqualTo(g.get("rowSha256").asText());
    }
    // the T22 extremes survive: SMALLINT edges, an UNREPRESENTABLE date token, an empty phase, an oversize topic key
    assertThat(first.days()).anySatisfy(d -> assertThat(d.dayNumber()).isEqualTo(-32768));
    assertThat(first.days()).anySatisfy(d -> assertThat(d.dayDate()).isEqualTo("UNREPRESENTABLE"));
    assertThat(first.days()).anySatisfy(d -> assertThat(d.phase()).isEmpty());
    assertThat(first.tasks()).anySatisfy(t -> assertThat(t.topicKeyOversize()).isNotNull());
    assertThat(first.tasks()).anySatisfy(t -> assertThat(t.sortOrder()).isEqualTo(32767));

    int parsed = 0;
    for (JsonNode v : golden.get("validResponses")) {
      PlannerBaselinePage p = client.parse(body(v.get("response")), null, limitOf(v));
      assertThat(p.learners()).as(v.get("name").asText()).hasSize(v.get("response").get("learners").size());
      parsed++;
    }
    assertThat(parsed).isEqualTo(golden.get("validResponses").size()).isGreaterThanOrEqualTo(3);
  }

  @Test
  void every_golden_rejected_page_is_refused_including_order_only_and_integrity_only_vectors() {
    JsonNode golden = W8hPlatformStack.golden();
    HttpPlannerBaselineClient client = client(URI.create("http://127.0.0.1:1"));
    int checked = 0;
    int orderOnly = 0;
    int integrityOnly = 0;
    int schemaOnly = 0;
    for (JsonNode v : golden.get("rejectedResponses")) {
      String name = v.get("name").asText();
      String body = body(v.get("response"));
      int limit = limitOf(v);
      boolean isOrder = v.path("orderOnly").asBoolean(false);
      boolean isIntegrity = v.path("integrityOnly").asBoolean(false);
      // each vector must be refused by the rule family it exercises, not by whichever rule happens to run first
      assertThatThrownBy(() -> client.parse(body, null, limit))
          .as(name)
          .isInstanceOf(PlannerBaselineContractException.class)
          .satisfies(e -> {
            String message = e.getMessage();
            if (isOrder) {
              assertThat(mentionsAny(message, PAGE_ORDER_MESSAGES)).as(name + " -> page order: " + message).isTrue();
            } else if (isIntegrity) {
              assertThat(INTEGRITY_VECTOR_MESSAGES).as(name + " is a known integrity-only vector").containsKey(name);
              assertThat(message).as(name + " -> " + v.get("integrityClause").asText()).contains(INTEGRITY_VECTOR_MESSAGES.get(name));
            } else {
              assertThat(mentionsAny(message, PAGE_ORDER_MESSAGES)).as(name + " must not hit page order: " + message).isFalse();
              assertThat(mentionsAny(message, ROW_INTEGRITY_MESSAGES)).as(name + " must not hit row integrity: " + message).isFalse();
            }
          });
      if (isOrder) orderOnly++;
      else if (isIntegrity) integrityOnly++;
      else schemaOnly++;
      checked++;
    }
    assertThat(checked).isEqualTo(golden.get("rejectedResponses").size()).isGreaterThan(20);
    assertThat(orderOnly).isEqualTo(3);
    assertThat(integrityOnly).isEqualTo(8);
    assertThat(schemaOnly).isEqualTo(checked - 11).isGreaterThanOrEqualTo(15);
  }

  @Test
  void a_changed_byte_in_a_served_row_or_an_extra_preparation_key_is_refused() {
    JsonNode full = W8hPlatformStack.validResponse("full-page-with-t22-oversize-and-raw-text-rows");
    HttpPlannerBaselineClient client = client(URI.create("http://127.0.0.1:1"));
    // a stale rowSha256 (the status changed, the digest did not)
    JsonNode stale = full.get("response").deepCopy();
    ((ObjectNode) stale.get("learners").get(0).get("tasks").get(0)).put("status", "tamamlandi");
    assertThatThrownBy(() -> client.parse(body(stale), null, 2)).isInstanceOf(PlannerBaselineContractException.class).hasMessageContaining("rowSha256");
    // a Preparation key on a learner (T8: never accepted)
    JsonNode prep = full.get("response").deepCopy();
    ((ObjectNode) prep.get("learners").get(0)).put("preparationId", "00000000-0000-4000-8000-0000008c9001");
    assertThatThrownBy(() -> client.parse(body(prep), null, 2)).isInstanceOf(PlannerBaselineContractException.class).hasMessageContaining("outside the contract");
    // a missing required property
    JsonNode missing = full.get("response").deepCopy();
    ((ObjectNode) missing.get("learners").get(0).get("days").get(0)).remove("editNote");
    assertThatThrownBy(() -> client.parse(body(missing), null, 2)).isInstanceOf(PlannerBaselineContractException.class).hasMessageContaining("misses");
    // a fractional SMALLINT
    JsonNode fraction = full.get("response").deepCopy();
    ((ObjectNode) fraction.get("learners").get(0).get("tasks").get(0)).put("carryCount", 1.5);
    assertThatThrownBy(() -> client.parse(body(fraction), null, 2)).isInstanceOf(PlannerBaselineContractException.class);
    // the messages never carry a row value
    assertThatThrownBy(() -> client.parse(body(stale), null, 2)).satisfies(e -> assertThat(e.getMessage()).doesNotContain("tamamlandi").doesNotContain("8c0001"));
  }

  @Test
  void the_cursor_rules_hold_against_the_requested_cursor() {
    HttpPlannerBaselineClient client = client(URI.create("http://127.0.0.1:1"));
    String u = "00000000-0000-4000-8000-0000008c0003";
    String one = "{\"learners\":[" + emptyLearner(u) + "],\"nextAfterUserId\":null}";
    assertThat(client.parse(one, null, 1).learners()).hasSize(1);
    assertThatThrownBy(() -> client.parse(one, UUID.fromString(u), 5)).as("a learner not after the cursor").isInstanceOf(PlannerBaselineContractException.class);
    String cursorOnShortPage = "{\"learners\":[" + emptyLearner(u) + "],\"nextAfterUserId\":\"" + u + "\"}";
    assertThatThrownBy(() -> client.parse(cursorOnShortPage, null, 5)).isInstanceOf(PlannerBaselineContractException.class);
    assertThat(client.parse(cursorOnShortPage, null, 1).nextAfterUserId()).isEqualTo(UUID.fromString(u));
    assertThat(client.parse(cursorOnShortPage, UUID.fromString("00000000-0000-4000-8000-0000008c0002"), 1).afterUserId())
        .isEqualTo(UUID.fromString("00000000-0000-4000-8000-0000008c0002"));
    assertThatThrownBy(() -> client.parse("not json", null, 5)).isInstanceOf(PlannerBaselineContractException.class);
    assertThatThrownBy(() -> client.parse("[]", null, 5)).isInstanceOf(PlannerBaselineContractException.class);
  }

  private static String emptyLearner(String id) {
    return "{\"userId\":\"" + id + "\",\"plannerStreamPosition\":0,\"plannerFactStreamPosition\":0,\"days\":[],\"tasks\":[]}";
  }

  @Test
  void the_client_calls_the_route_with_the_stage1_headers_and_fails_closed_on_non_200() throws Exception {
    HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
    AtomicReference<String> seenQuery = new AtomicReference<>();
    AtomicReference<String> seenCaller = new AtomicReference<>();
    AtomicReference<String> seenCredential = new AtomicReference<>();
    AtomicReference<Integer> status = new AtomicReference<>(200);
    server.createContext(
        "/prefix" + HttpPlannerBaselineClient.PATH,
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
      HttpPlannerBaselineClient client = client(base);
      UUID after = UUID.fromString("00000000-0000-4000-8000-0000008c0002");
      assertThat(client.fetchPage(after, 3).learners()).isEmpty();
      assertThat(seenQuery.get()).isEqualTo("limit=3&afterUserId=" + after);
      assertThat(seenCaller.get()).isEqualTo("platform-planner");
      assertThat(seenCredential.get()).isEqualTo(CREDENTIAL);
      client.fetchPage(null);
      assertThat(seenQuery.get()).isEqualTo("limit=10");

      status.set(403);
      assertThatThrownBy(() -> client.fetchPage(null, 1))
          .isInstanceOf(PlannerBaselineUnavailableException.class)
          .hasMessageContaining("403")
          .satisfies(e -> assertThat(e.getMessage()).doesNotContain(CREDENTIAL));
    } finally {
      server.stop(0);
    }
    assertThatThrownBy(() -> client(URI.create("http://127.0.0.1:1")).fetchPage(null, 1)).isInstanceOf(PlannerBaselineUnavailableException.class);
  }

  // ---- configuration guards (T12) ---------------------------------------------------------------------------------

  @Test
  void the_backfill_settings_are_checked_before_any_pool_exists() {
    assertThat(PlannerCompositionConfiguration.requireRunKey(new PlannerProperties.Backfill(true, "run-1", null))).isEqualTo("run-1");
    for (String bad : new String[] {null, "", "   ", "x".repeat(201)}) {
      assertThatThrownBy(() -> PlannerCompositionConfiguration.requireRunKey(new PlannerProperties.Backfill(true, bad, null)))
          .isInstanceOf(PlatformConfigurationException.class)
          .hasMessageContaining("run-key");
    }
    PlannerProperties.BaselineClient ok = new PlannerProperties.BaselineClient("http://127.0.0.1:1", 10, "platform-planner", "c");
    assertThat(PlannerCompositionConfiguration.requireBaselineClient(ok)).isSameAs(ok);
    assertThatThrownBy(() -> PlannerCompositionConfiguration.requireBaselineClient(new PlannerProperties.BaselineClient(" ", 10, "platform-planner", "c")))
        .isInstanceOf(PlatformConfigurationException.class).hasMessageContaining("base-url");
    assertThatThrownBy(() -> PlannerCompositionConfiguration.requireBaselineClient(new PlannerProperties.BaselineClient("http://h", 10, "platform-planner", "")))
        .isInstanceOf(PlatformConfigurationException.class).hasMessageContaining("credential");
    assertThatThrownBy(() -> PlannerCompositionConfiguration.requireBaselineClient(new PlannerProperties.BaselineClient("http://h", 10, "platform-planner", null)))
        .isInstanceOf(PlatformConfigurationException.class).hasMessageContaining("credential");
    assertThatThrownBy(() -> PlannerCompositionConfiguration.requireBaselineClient(new PlannerProperties.BaselineClient("http://h", 11, "platform-planner", "c")))
        .isInstanceOf(PlatformConfigurationException.class).hasMessageContaining("page-size");
    assertThatThrownBy(() -> PlannerCompositionConfiguration.requireBaselineClient(new PlannerProperties.BaselineClient("http://h", 0, "platform-planner", "c")))
        .isInstanceOf(PlatformConfigurationException.class).hasMessageContaining("page-size");
  }

  private static boolean backfillCondition(MockEnvironment env) {
    ConditionContext context = mock(ConditionContext.class);
    when(context.getEnvironment()).thenReturn(env);
    return new PlannerBackfillEnabledCondition().matches(context, null);
  }

  private static boolean compositionCondition(MockEnvironment env) {
    ConditionContext context = mock(ConditionContext.class);
    when(context.getEnvironment()).thenReturn(env);
    return new PlannerCompositionConfiguration.CompositionWired().matches(context, null);
  }

  @Test
  void the_backfill_needs_the_context_the_switch_and_a_non_production_environment() {
    MockEnvironment all =
        new MockEnvironment()
            .withProperty("kpss.platform.planner.datasource.jdbc-url", "jdbc:postgresql://127.0.0.1/x")
            .withProperty("kpss.platform.planner.backfill.enabled", "true")
            .withProperty("kpss.platform.environment", "test");
    assertThat(backfillCondition(all)).isTrue();
    assertThat(backfillCondition(new MockEnvironment().withProperty("kpss.platform.planner.backfill.enabled", "true").withProperty("kpss.platform.environment", "test")))
        .as("no planner context").isFalse();
    assertThat(backfillCondition(new MockEnvironment().withProperty("kpss.platform.planner.datasource.jdbc-url", "jdbc:x").withProperty("kpss.platform.environment", "test")))
        .as("switch absent = off").isFalse();
    for (String env : new String[] {"production", "staging", "", "Prod", "tset"}) {
      MockEnvironment e =
          new MockEnvironment()
              .withProperty("kpss.platform.planner.datasource.jdbc-url", "jdbc:x")
              .withProperty("kpss.platform.planner.backfill.enabled", "true")
              .withProperty("kpss.platform.environment", env);
      assertThat(backfillCondition(e)).as("environment '%s'", env).isFalse();
    }
  }

  @Test
  void the_composition_needs_all_four_contexts() {
    MockEnvironment all = new MockEnvironment();
    for (String c : new String[] {"planner", "preparation", "curriculum", "account"}) all.withProperty("kpss.platform." + c + ".datasource.jdbc-url", "jdbc:x");
    assertThat(compositionCondition(all)).isTrue();
    for (String missing : new String[] {"planner", "preparation", "curriculum", "account"}) {
      MockEnvironment e = new MockEnvironment();
      for (String c : new String[] {"planner", "preparation", "curriculum", "account"}) {
        if (!c.equals(missing)) e.withProperty("kpss.platform." + c + ".datasource.jdbc-url", "jdbc:x");
      }
      assertThat(compositionCondition(e)).as("without %s", missing).isFalse();
      e.withProperty("kpss.platform." + missing + ".datasource.jdbc-url", " ");
      assertThat(compositionCondition(e)).as("blank %s", missing).isFalse();
    }
  }
}

package dev.kpssos.platform.app.it;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import dev.kpssos.platform.app.assessment.backfill.AssessmentBackfillConfiguration;
import dev.kpssos.platform.app.assessment.backfill.AssessmentBackfillRunner;
import dev.kpssos.platform.app.assessment.backfill.AssessmentBackfillSettings;
import dev.kpssos.platform.app.assessment.backfill.AssessmentEligibilityAdapter;
import dev.kpssos.platform.app.assessment.backfill.HttpHistoricalBaselineClient;
import dev.kpssos.platform.app.assessment.backfill.LegacyCurriculumIdMap;
import dev.kpssos.platform.app.assessment.backfill.W9hPlatformStack;
import dev.kpssos.platform.assessment.backfill.BackfillSummary;
import dev.kpssos.platform.assessment.backfill.HistoricalBackfillService;
import dev.kpssos.platform.foundation.persistence.PlatformConfigurationException;
import dev.kpssos.platform.preparation.BaselineTarget;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.springframework.context.ConfigurableApplicationContext;

/**
 * W9-H {@code Wave9BackfillAppIT} (WAVE9_EXECUTION_BRIEF §4 W9-H, §3.6): the backfill composition in the real
 * application.
 *
 * <ul>
 *   <li>off by default: no backfill bean without the switch, and none in a production-like environment;
 *   <li>fails closed at startup: Account unwired, an empty credential, or an absent backfill pool refuse startup;
 *   <li>a real run against a stub exams-api (strict client → eligibility → set-replace through the import-only pool):
 *       ids = legacy ids, {@code MIGRATION_BASELINE} with {@code attempt_id} NULL, KPSS v1 attribution, the {@code exams:
 *       []} user with zero rows, the user without an Account standing skipped and counted, a restart under a new run key
 *       writes nothing;
 *   <li>the same run over W9-C's committed 3-page golden served unchanged (fails while it is absent).
 * </ul>
 */
class Wave9BackfillAppIT {

  private static final ObjectMapper JSON = new ObjectMapper();

  private static final Class<?>[] BACKFILL_TYPES = {
    AssessmentBackfillConfiguration.class,
    AssessmentBackfillSettings.class,
    HttpHistoricalBaselineClient.class,
    LegacyCurriculumIdMap.class,
    AssessmentEligibilityAdapter.class,
    HistoricalBackfillService.class,
    AssessmentBackfillRunner.class
  };

  private static final UUID U1 = UUID.fromString("9a000000-0000-4000-8000-0000000c0001");
  private static final UUID U2 = UUID.fromString("9a000000-0000-4000-8000-0000000c0002");
  private static final UUID U3 = UUID.fromString("9a000000-0000-4000-8000-0000000c0003");
  private static final UUID U4 = UUID.fromString("9a000000-0000-4000-8000-0000000c0004");

  private static W9hPlatformStack stack;

  @BeforeAll
  static void provision() {
    stack = new W9hPlatformStack();
  }

  @AfterAll
  static void stop() {
    if (stack != null) stack.close();
  }

  private static void assertAbsent(ConfigurableApplicationContext context) {
    for (Class<?> type : BACKFILL_TYPES) {
      assertThat(context.getBeanNamesForType(type)).as("must carry no %s", type.getSimpleName()).isEmpty();
    }
  }

  // ---- synthetic pages (fixed synthetic ids; no real learner data) ----------------------------------------------

  private static ObjectNode exam(UUID user, String id, String date, String publisher) {
    ObjectNode e = JSON.createObjectNode();
    e.put("id", id);
    e.put("userId", user.toString());
    e.put("date", date);
    e.put("name", "Genel Deneme " + date);
    if (publisher == null) e.putNull("publisher");
    else e.put("publisher", publisher);
    e.put("type", "genel_deneme");
    e.put("durationMin", 130);
    e.put("totalQuestions", 120);
    e.putNull("note");
    e.put("createdAt", date + "T08:00:00.250125Z");
    e.put("updatedAt", date + "T09:00:00.000001Z");
    ObjectNode s = e.putArray("subjects").addObject();
    s.put("subjectId", "9b000000-0000-4000-8000-0000000000ff");
    s.put("correct", 20);
    s.put("wrong", 6);
    s.put("blank", 4);
    s.put("net", 18.5);
    ObjectNode t = e.putArray("topics").addObject();
    t.put("topicId", "9c000000-0000-4000-8000-0000000000ff");
    t.put("correctCount", 8);
    t.put("wrongCount", 1);
    t.put("blankCount", 1);
    return e;
  }

  private static ObjectNode user(UUID id, long watermark, ObjectNode... exams) {
    ObjectNode u = JSON.createObjectNode();
    u.put("userId", id.toString());
    u.put("watermark", watermark);
    ArrayNode arr = u.putArray("exams");
    for (ObjectNode e : exams) arr.add(e);
    return u;
  }

  private static ObjectNode page(UUID next, ObjectNode... users) {
    ObjectNode p = JSON.createObjectNode();
    ArrayNode arr = p.putArray("users");
    for (ObjectNode u : users) arr.add(u);
    if (next == null) p.putNull("nextAfterUserId");
    else p.put("nextAfterUserId", next.toString());
    return p;
  }

  /** U1 (2 exams), U2 (all exams deleted: exams []), U3 (1 exam, no Account standing), U4 (1 exam), page size 2. */
  private static List<JsonNode> syntheticPages() {
    return List.of(
        page(U2, user(U1, 5, exam(U1, "9e000000-00c1-4000-8000-000000000001", "2026-06-07", "A"), exam(U1, "9e000000-00c1-4000-8000-000000000002", "2026-06-21", "")), user(U2, 3)),
        page(U4, user(U3, 2, exam(U3, "9e000000-00c3-4000-8000-000000000001", "2026-05-01", null)), user(U4, 1, exam(U4, "9e000000-00c4-4000-8000-000000000001", "2026-04-01", "B"))),
        page(null));
  }

  // ---- off by default --------------------------------------------------------------------------------------------

  @Test
  void the_default_boot_and_a_switched_off_backfill_carry_no_backfill_bean() {
    String db = stack.migratedDatabase("w9h_default");
    try (ConfigurableApplicationContext context = W9hPlatformStack.start(stack.baseProperties(db, "test"))) {
      assertAbsent(context);
      assertThat(context.containsBean("assessmentBackfillDataSource")).isFalse();
    }
    Map<String, String> off = stack.backfill(db, "test", "http://127.0.0.1:1", "w9h-off", 2);
    off.put("kpss.platform.assessment.backfill.enabled", "false");
    try (ConfigurableApplicationContext context = W9hPlatformStack.start(off)) {
      assertAbsent(context);
    }
    assertThat(stack.count(db, "SELECT count(*) FROM assessment.backfill_checkpoint")).isZero();
  }

  @Test
  void the_backfill_is_absent_in_a_production_like_environment() {
    String db = stack.migratedDatabase("w9h_staging");
    Map<String, String> p = stack.backfill(db, "staging", "http://127.0.0.1:1", "w9h-staging", 2);
    p.put("kpss.platform.migration.run-on-startup", "false"); // migrated up front; a production-like env refuses startup DDL
    try (ConfigurableApplicationContext context = W9hPlatformStack.start(p)) {
      assertAbsent(context);
    }
    assertThat(stack.count(db, "SELECT count(*) FROM assessment.backfill_checkpoint")).isZero();
  }

  // ---- fail closed ---------------------------------------------------------------------------------------------

  @Test
  void startup_is_refused_without_the_account_context_an_empty_credential_or_the_backfill_pool() {
    String db = stack.migratedDatabase("w9h_refuse");
    Map<String, String> noAccount = stack.backfill(db, "test", "http://127.0.0.1:1", "w9h-refuse", 2);
    noAccount.remove("kpss.platform.account.datasource.jdbc-url");
    assertRefused(noAccount, "kpss.platform.account.datasource.jdbc-url");

    Map<String, String> noCredential = stack.backfill(db, "test", "http://127.0.0.1:1", "w9h-refuse", 2);
    noCredential.put("kpss.platform.assessment.baseline-client.credential", "");
    assertRefused(noCredential, "KPSS_PLATFORM_ASSESSMENT_BASELINE_CREDENTIAL");

    Map<String, String> noPool = stack.backfill(db, "test", "http://127.0.0.1:1", "w9h-refuse", 2);
    noPool.remove("kpss.platform.assessment.backfill-datasource.jdbc-url");
    assertRefused(noPool, "backfill-datasource.jdbc-url");

    Map<String, String> noCurriculumVersion = stack.backfill(db, "test", "http://127.0.0.1:1", "w9h-refuse", 2);
    assertRefused(noCurriculumVersion, "curriculum version is not published");

    assertThat(stack.count(db, "SELECT count(*) FROM assessment.backfill_checkpoint")).isZero();
    assertThat(stack.count(db, "SELECT count(*) FROM assessment.assessment_result")).isZero();
  }

  private static void assertRefused(Map<String, String> properties, String messagePart) {
    assertThatThrownBy(() -> W9hPlatformStack.start(properties).close())
        .satisfies(
            failure -> {
              Throwable root = failure;
              boolean found = false;
              for (Throwable t = failure; t != null; t = t.getCause()) {
                root = t;
                if (t instanceof PlatformConfigurationException && t.getMessage() != null && t.getMessage().contains(messagePart)) found = true;
              }
              assertThat(found).as("a PlatformConfigurationException naming %s (root: %s)", messagePart, root).isTrue();
            });
  }

  // ---- a real run -----------------------------------------------------------------------------------------------

  @Test
  void a_real_run_imports_the_baseline_through_the_import_only_pool_and_a_restart_writes_nothing() {
    String db = stack.migratedDatabase("w9h_run");
    stack.publishCurriculumV1(db);
    stack.seedActiveStanding(db, List.of(U1, U2, U4)); // U3: no standing -> NOT_ESTABLISHED, skipped
    String baseline = stack.startBaselineStub(syntheticPages(), 2);

    try (ConfigurableApplicationContext context = W9hPlatformStack.start(stack.backfill(db, "test", baseline, "w9h-run-1", 2))) {
      BackfillSummary s = context.getBean(AssessmentBackfillRunner.class).lastSummary();
      assertThat(s).isNotNull();
      assertThat(s.usersSeen()).isEqualTo(4);
      assertThat(s.imported()).isEqualTo(3);
      assertThat(s.skippedNotEstablished()).isEqualTo(1);
      assertThat(s.resultsWritten()).isEqualTo(3);
    }
    assertThat(stack.count(db, "SELECT count(*) FROM assessment.assessment_result")).isEqualTo(3);
    assertThat(stack.count(db, "SELECT count(*) FROM assessment.assessment_result WHERE origin <> 'MIGRATION_BASELINE' OR attempt_id IS NOT NULL OR migrated_at IS NULL")).isZero();
    assertThat(stack.count(db, "SELECT count(*) FROM assessment.assessment_result WHERE id = '9e000000-00c1-4000-8000-000000000002'::uuid AND publisher = ''")).isEqualTo(1);
    assertThat(stack.count(db, "SELECT count(*) FROM assessment.assessment_result WHERE user_id = ?::uuid", U3.toString())).isZero();
    assertThat(stack.count(db, "SELECT count(*) FROM assessment.assessment_result WHERE user_id = ?::uuid", U2.toString())).isZero();
    assertThat(stack.count(db, "SELECT source_watermark FROM assessment.backfill_user_watermark WHERE user_id = ?::uuid", U2.toString())).isEqualTo(3);
    assertThat(
            stack.count(
                db,
                "SELECT count(*) FROM assessment.assessment_result WHERE user_id = ?::uuid AND preparation_id = ?::uuid AND exam_version_id = ?::uuid",
                U1.toString(),
                BaselineTarget.KPSS_V1.baselinePreparationId(U1).toString(),
                BaselineTarget.KPSS_V1.examVersionId().toString()))
        .isEqualTo(2);
    assertThat(stack.count(db, "SELECT count(*) FROM assessment.result_section WHERE mapping_status = 'UNMAPPED' AND curriculum_subject_id IS NULL AND net = 18.50")).isEqualTo(3);
    assertThat(stack.count(db, "SELECT count(*) FROM assessment.result_topic WHERE mapping_status = 'UNMAPPED'")).isEqualTo(3);
    assertThat(stack.count(db, "SELECT skipped_ineligible FROM assessment.backfill_checkpoint WHERE run_key = 'w9h-run-1'")).isEqualTo(1);

    long rows = stack.count(db, "SELECT (SELECT count(*) FROM assessment.assessment_result) + (SELECT count(*) FROM assessment.result_section) + (SELECT count(*) FROM assessment.result_topic)");
    try (ConfigurableApplicationContext context = W9hPlatformStack.start(stack.backfill(db, "test", baseline, "w9h-run-2", 2))) {
      BackfillSummary again = context.getBean(AssessmentBackfillRunner.class).lastSummary();
      assertThat(again.wroteNoData()).isTrue();
      assertThat(again.unchanged()).isEqualTo(3);
    }
    assertThat(stack.count(db, "SELECT (SELECT count(*) FROM assessment.assessment_result) + (SELECT count(*) FROM assessment.result_section) + (SELECT count(*) FROM assessment.result_topic)"))
        .isEqualTo(rows);
  }

  @Test
  void a_wrong_credential_at_exams_api_aborts_startup_and_writes_nothing() {
    String db = stack.migratedDatabase("w9h_403");
    stack.publishCurriculumV1(db);
    stack.seedActiveStanding(db, List.of(U1));
    String baseline = stack.startBaselineStub(syntheticPages(), 2);
    Map<String, String> p = stack.backfill(db, "test", baseline, "w9h-403", 2);
    p.put("kpss.platform.assessment.baseline-client.credential", "not-the-registered-credential");
    assertThatThrownBy(() -> W9hPlatformStack.start(p).close()).hasStackTraceContaining("HTTP 403");
    assertThat(stack.count(db, "SELECT count(*) FROM assessment.assessment_result")).isZero();
  }

  // ---- W9-C's committed pages golden ------------------------------------------------------------------------------

  @Test
  void a_real_run_over_the_w9c_pages_golden_imports_every_listed_user_exactly() throws Exception {
    Path golden = repoRoot().resolve("contracts/conformance/assessment.get-historical-results-baseline.pages.v1.golden.json");
    assertThat(golden).as("W9-C's committed pages golden (BLOCKED-ON-SIBLING until W9-C lands)").isRegularFile();
    List<JsonNode> pages = new ArrayList<>();
    collectPages(JSON.readTree(Files.readString(golden)), pages);
    assertThat(pages).hasSizeGreaterThanOrEqualTo(3);
    int limit = Math.max(1, pages.get(0).get("users").size());
    List<UUID> users = new ArrayList<>();
    long exams = 0;
    for (JsonNode page : pages) {
      for (JsonNode u : page.get("users")) {
        users.add(UUID.fromString(u.get("userId").asText()));
        exams += u.get("exams").size();
      }
    }

    String db = stack.migratedDatabase("w9h_golden");
    stack.publishCurriculumV1(db);
    stack.seedActiveStanding(db, users);
    String baseline = stack.startBaselineStub(pages, limit);
    try (ConfigurableApplicationContext context = W9hPlatformStack.start(stack.backfill(db, "test", baseline, "w9h-golden", limit))) {
      BackfillSummary s = context.getBean(AssessmentBackfillRunner.class).lastSummary();
      assertThat(s.usersSeen()).isEqualTo(users.size());
      assertThat(s.imported()).isEqualTo(users.size());
      assertThat((long) s.resultsWritten()).isEqualTo(exams);
    }
    assertThat(stack.count(db, "SELECT count(*) FROM assessment.assessment_result WHERE origin = 'MIGRATION_BASELINE' AND attempt_id IS NULL AND migrated_at IS NOT NULL")).isEqualTo(exams);
    for (JsonNode page : pages) {
      for (JsonNode u : page.get("users")) {
        assertThat(stack.count(db, "SELECT count(*) FROM assessment.assessment_result WHERE user_id = ?::uuid", u.get("userId").asText()))
            .as("rows of user %s", u.get("userId").asText())
            .isEqualTo(u.get("exams").size());
        for (JsonNode e : u.get("exams")) {
          assertThat(stack.count(db, "SELECT count(*) FROM assessment.assessment_result WHERE id = ?::uuid AND user_id = ?::uuid", e.get("id").asText(), u.get("userId").asText()))
              .as("legacy id %s kept", e.get("id").asText())
              .isEqualTo(1);
          assertThat(stack.count(db, "SELECT count(*) FROM assessment.result_section WHERE result_id = ?::uuid", e.get("id").asText())).isEqualTo(e.get("subjects").size());
          assertThat(stack.count(db, "SELECT count(*) FROM assessment.result_topic WHERE result_id = ?::uuid", e.get("id").asText())).isEqualTo(e.get("topics").size());
        }
      }
    }
  }

  private static void collectPages(JsonNode node, List<JsonNode> out) {
    if (node.isObject()) {
      List<String> keys = new ArrayList<>();
      node.fieldNames().forEachRemaining(keys::add);
      if (keys.size() == 2 && keys.contains("users") && keys.contains("nextAfterUserId")) {
        out.add(node);
        return;
      }
      node.elements().forEachRemaining(child -> collectPages(child, out));
    } else if (node.isArray()) {
      node.forEach(child -> collectPages(child, out));
    }
  }

  private static Path repoRoot() {
    for (Path dir = Path.of("").toAbsolutePath(); dir != null; dir = dir.getParent()) {
      if (Files.isDirectory(dir.resolve("services/spring-platform")) && Files.isDirectory(dir.resolve("contracts"))) return dir;
    }
    throw new IllegalStateException("services/spring-platform not found above " + Path.of("").toAbsolutePath());
  }
}

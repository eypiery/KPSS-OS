package dev.kpssos.platform.app.it;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.JsonNode;
import dev.kpssos.platform.app.planner.AccountEligibilityPlannerAdapter;
import dev.kpssos.platform.app.planner.CurriculumTopicResolutionAdapter;
import dev.kpssos.platform.app.planner.HttpPlannerBaselineClient;
import dev.kpssos.platform.app.planner.MigratedPreparationPlannerAdapter;
import dev.kpssos.platform.app.planner.PlannerBackfillRunner;
import dev.kpssos.platform.app.planner.PlannerCompositionConfiguration;
import dev.kpssos.platform.app.planner.W8hPlatformStack;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.foundation.persistence.PlatformConfigurationException;
import dev.kpssos.platform.planner.PlannerModule;
import dev.kpssos.platform.planner.backfill.PlannerBackfillSummary;
import dev.kpssos.platform.planner.port.PlannerEligibility;
import dev.kpssos.platform.planner.port.PlannerPreparationScope;
import dev.kpssos.platform.planner.port.PlannerTopicResolution;
import dev.kpssos.platform.planner.store.PlannerBackfillStore.RejectionReason;
import dev.kpssos.platform.preparation.BaselineTarget;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.MethodOrderer;
import org.junit.jupiter.api.Order;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestMethodOrder;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.context.annotation.Bean;

/**
 * W8-H exit evidence (WAVE8_EXECUTION_BRIEF §4 W8-H "Wave8CompositionAppIT"): the full application with the Planner,
 * Preparation, Curriculum Registry and Account Lifecycle contexts wired and the operator backfill on, against real
 * PostgreSQL 17 (V001..V020 applied) and a stub planner-api serving W8-C's baseline golden UNCHANGED.
 *
 * <ul>
 *   <li>W8-E's REAL {@code PlannerBackfill} and JDBC stores run END-TO-END at startup through the real ports: the
 *       attributed learner U1 is imported and its mirror counts equal the golden (every day and task row, each row's
 *       {@code rowSha256} exactly as served), one T7 {@code MIGRATION_BASELINE} record per sealed golden day, the
 *       attribution is the KPSS v1 baseline Preparation (T8), unresolved topic keys are quarantined exactly as the T9
 *       adapter answers; U2 (no migrated baseline) is rejected {@code NO_BASELINE} with no mirror row;
 *   <li>a re-start under the completed run key reads nothing (idempotent per run key);
 *   <li>an EMPTY credential fails startup before any baseline page is read;
 *   <li>a context with a non-KPSS_V1 {@code BaselineTarget} bean refuses to start; an under- or over-privileged backfill
 *       role aborts startup before anything is read.
 * </ul>
 */
@TestMethodOrder(MethodOrderer.OrderAnnotation.class)
class Wave8CompositionAppIT {

  private static final String RUN_KEY = "w8h-run-golden";

  private static W8hPlatformStack stack;
  private static String db;
  private static String baselineUrl;
  private static JsonNode goldenLearner;

  @BeforeAll
  static void provision() {
    stack = new W8hPlatformStack();
    db = stack.migratedDatabase("w8h_composition");
    stack.seedLearners(db);
    stack.publishV1(db);
    baselineUrl = stack.startBaselineStub();
    goldenLearner = W8hPlatformStack.validResponse("full-page-with-t22-oversize-and-raw-text-rows").get("response").get("learners").get(0);
    assertThat(UUID.fromString(goldenLearner.get("userId").asText())).isEqualTo(W8hPlatformStack.U1);
  }

  @AfterAll
  static void stop() {
    if (stack != null) stack.close();
  }

  private static Throwable root(Throwable e) {
    Throwable t = e;
    while (t.getCause() != null && t.getCause() != t) t = t.getCause();
    return t;
  }

  private static long count(String sql, Object... params) {
    return stack.count(db, sql, params);
  }

  private static Set<String> goldenShas(String rows) {
    Set<String> out = new HashSet<>();
    goldenLearner.get(rows).forEach(r -> out.add(r.get("rowSha256").asText()));
    return out;
  }

  @Test
  @Order(1)
  void the_real_backfill_imports_the_golden_through_the_real_ports() {
    String u1 = W8hPlatformStack.U1.toString();
    String u2 = W8hPlatformStack.U2.toString();
    try (ConfigurableApplicationContext context =
        W8hPlatformStack.start(stack.composition(db, "test", baselineUrl, RUN_KEY, W8hPlatformStack.PLANNER_BACKFILL_ROLE))) {
      assertThat(context.getBeanNamesForType(PlannerCompositionConfiguration.class)).hasSize(1);
      assertThat(context.getBeanNamesForType(HttpPlannerBaselineClient.class)).hasSize(1);
      ContextBoundDataSource backfillPool = context.getBean("plannerBackfillDataSource", ContextBoundDataSource.class);
      assertThat(backfillPool.contextName()).isEqualTo(PlannerModule.BACKFILL_CONTEXT_NAME);
      assertThat(backfillPool.jdbc().sql("SELECT current_user").query(String.class).single()).isEqualTo(W8hPlatformStack.PLANNER_BACKFILL_ROLE);

      PlannerBackfillSummary summary = context.getBean(PlannerBackfillRunner.class).lastSummary();
      assertThat(summary).as("the runner ran at startup").isNotNull();
      assertThat(summary.alreadyCompleted()).isFalse();
      assertThat(summary.imported()).isEqualTo(1);
      assertThat(summary.rejected(RejectionReason.NO_BASELINE)).isEqualTo(1);
      assertThat(summary.rejectedTotal()).isEqualTo(1);
      assertThat(stack.stubRequests.get()).as("the full page, then the empty last page").isEqualTo(2);

      // mirror counts equal the golden; every row as served
      int goldenDays = goldenLearner.get("days").size();
      int goldenTasks = goldenLearner.get("tasks").size();
      assertThat(goldenDays).isEqualTo(5);
      assertThat(goldenTasks).isEqualTo(9);
      assertThat(count("SELECT count(*) FROM planner.planner_program_day")).isEqualTo(goldenDays);
      assertThat(count("SELECT count(*) FROM planner.planner_task")).isEqualTo(goldenTasks);
      assertThat(count("SELECT count(*) FROM planner.planner_program_day WHERE user_id = ?::uuid", u1)).isEqualTo(goldenDays);
      assertThat(count("SELECT count(*) FROM planner.planner_task WHERE user_id = ?::uuid", u1)).isEqualTo(goldenTasks);
      assertThat(new HashSet<>(stack.strings(db, "SELECT row_sha256 FROM planner.planner_program_day"))).isEqualTo(goldenShas("days"));
      assertThat(new HashSet<>(stack.strings(db, "SELECT row_sha256 FROM planner.planner_task"))).isEqualTo(goldenShas("tasks"));
      long watermark = goldenLearner.get("plannerFactStreamPosition").asLong();
      assertThat(count("SELECT count(*) FROM planner.planner_program_day WHERE origin = 'MIGRATION_BASELINE' AND migrated_at IS NOT NULL AND source_position = ?", watermark))
          .isEqualTo(goldenDays);
      assertThat(count("SELECT count(*) FROM planner.planner_task WHERE origin = 'MIGRATION_BASELINE' AND migrated_at IS NOT NULL AND source_position = ?", watermark))
          .isEqualTo(goldenTasks);

      // T8: every mirror row of U1 carries its KPSS v1 baseline Preparation
      UUID prep1 = BaselineTarget.KPSS_V1.baselinePreparationId(W8hPlatformStack.U1);
      assertThat(count("SELECT count(*) FROM planner.planner_program_day WHERE preparation_id IS DISTINCT FROM ?::uuid", prep1.toString())).isZero();
      assertThat(count("SELECT count(*) FROM planner.planner_task WHERE preparation_id IS DISTINCT FROM ?::uuid", prep1.toString())).isZero();
      assertThat(count("SELECT count(*) FROM planner.planner_task WHERE user_id = ?::uuid", u2)).as("the rejected learner imports nothing").isZero();

      // T7: one MIGRATION_BASELINE record per sealed golden day
      int sealed = 0;
      for (JsonNode d : goldenLearner.get("days")) if (!d.get("closedAt").isNull()) sealed++;
      assertThat(sealed).isEqualTo(3);
      assertThat(count("SELECT count(*) FROM planner.planner_sealed_day WHERE seal_origin = 'MIGRATION_BASELINE' AND user_id = ?::uuid AND preparation_id = ?::uuid", u1, prep1.toString()))
          .isEqualTo(sealed);
      assertThat(summary.sealedRecordsWritten()).isEqualTo(sealed);
      assertThat(summary.mirrorRowsWritten()).isEqualTo(goldenDays + goldenTasks);

      // checkpoints: U1 completed at the page watermark, U2 rejected NO_BASELINE
      assertThat(count("SELECT count(*) FROM planner.planner_backfill_checkpoint WHERE run_key = ? AND user_id = ?::uuid AND status = 'completed'"
              + " AND (watermark ->> 'plannerFactStream')::bigint = ? AND (watermark ->> 'plannerStream')::bigint = ?",
          RUN_KEY, u1, watermark, goldenLearner.get("plannerStreamPosition").asLong()))
          .isEqualTo(1);
      assertThat(count("SELECT count(*) FROM planner.planner_backfill_checkpoint WHERE run_key = ? AND user_id = ?::uuid AND status = 'rejected' AND rejection_reason = 'NO_BASELINE'", RUN_KEY, u2))
          .isEqualTo(1);
      assertThat(count("SELECT count(*) FROM planner.planner_backfill_run WHERE run_key = ? AND status = 'completed' AND imported_count = 1 AND rejected_count = 1", RUN_KEY))
          .isEqualTo(1);

      // T9: exactly the topic keys the real adapter leaves unresolved are quarantined; resolved ones carry the topic id
      CurriculumTopicResolutionAdapter topics = context.getBean(CurriculumTopicResolutionAdapter.class);
      UUID pin = BaselineTarget.KPSS_V1.curriculumVersionId();
      List<String> expectedUnmapped = new ArrayList<>();
      int resolved = 0;
      for (JsonNode t : goldenLearner.get("tasks")) {
        String taskId = t.get("taskId").asText();
        if (!t.get("topicKeyOversize").isNull()) {
          expectedUnmapped.add(taskId + "|UNKNOWN_KEY");
          continue;
        }
        if (t.get("topicKey").isNull()) {
          assertThat(count("SELECT count(*) FROM planner.planner_task WHERE legacy_task_id = ?::uuid AND curriculum_topic_id IS NULL", taskId)).isEqualTo(1);
          continue;
        }
        String subject = t.get("subjectKey").isNull() ? null : t.get("subjectKey").asText();
        PlannerTopicResolution r = topics.resolve(pin, subject, t.get("topicKey").asText());
        if (r.outcome().resolved()) {
          resolved++;
          assertThat(count("SELECT count(*) FROM planner.planner_task WHERE legacy_task_id = ?::uuid AND curriculum_topic_id = ?::uuid", taskId, r.curriculumTopicId().toString()))
              .as("resolved task %s", taskId).isEqualTo(1);
        } else {
          expectedUnmapped.add(taskId + "|" + r.outcome().name());
          assertThat(count("SELECT count(*) FROM planner.planner_task WHERE legacy_task_id = ?::uuid AND curriculum_topic_id IS NULL", taskId)).isEqualTo(1);
        }
      }
      assertThat(resolved).as("at least one golden topic key resolves at the KPSS v1 pin").isPositive();
      assertThat(stack.strings(db, "SELECT legacy_task_id::text || '|' || outcome FROM planner.planner_unmapped WHERE run_key = ? AND user_id = ?::uuid", RUN_KEY, u1))
          .containsExactlyInAnyOrderElementsOf(expectedUnmapped);
      assertThat(summary.unmapped()).isEqualTo(expectedUnmapped.size());

      // the ports through the real queries
      assertThat(context.getBean(MigratedPreparationPlannerAdapter.class).scopeOf(W8hPlatformStack.U1))
          .isEqualTo(new PlannerPreparationScope.Attributed(prep1, BaselineTarget.KPSS_V1.curriculumVersionId(), BaselineTarget.KPSS_V1.examVersionId()));
      assertThat(context.getBean(MigratedPreparationPlannerAdapter.class).scopeOf(W8hPlatformStack.U2)).isEqualTo(new PlannerPreparationScope.NoBaseline());
      AccountEligibilityPlannerAdapter eligibility = context.getBean(AccountEligibilityPlannerAdapter.class);
      assertThat(eligibility.eligibilityOf(W8hPlatformStack.U1)).isEqualTo(PlannerEligibility.ELIGIBLE);
      assertThat(eligibility.eligibilityOf(UUID.fromString("00000000-0000-4000-8000-0000008cffff"))).isEqualTo(PlannerEligibility.NOT_ESTABLISHED);
    }
  }

  @Test
  @Order(2)
  void a_restart_under_the_completed_run_key_reads_and_writes_nothing() {
    int before = stack.stubRequests.get();
    long rows = count("SELECT count(*) FROM planner.planner_task") + count("SELECT count(*) FROM planner.planner_program_day");
    try (ConfigurableApplicationContext context =
        W8hPlatformStack.start(stack.composition(db, "test", baselineUrl, RUN_KEY, W8hPlatformStack.PLANNER_BACKFILL_ROLE))) {
      PlannerBackfillSummary summary = context.getBean(PlannerBackfillRunner.class).lastSummary();
      assertThat(summary.alreadyCompleted()).isTrue();
      assertThat(summary.imported()).isZero();
    }
    assertThat(stack.stubRequests.get()).isEqualTo(before);
    assertThat(count("SELECT count(*) FROM planner.planner_task") + count("SELECT count(*) FROM planner.planner_program_day")).isEqualTo(rows);
  }

  @Test
  @Order(3)
  void an_empty_credential_fails_startup_before_anything_is_read() {
    int before = stack.stubRequests.get();
    Map<String, String> props = stack.composition(db, "test", baselineUrl, "w8h-run-no-credential", W8hPlatformStack.PLANNER_BACKFILL_ROLE);
    props.put("kpss.platform.planner.baseline-client.credential", "");
    assertThatThrownBy(() -> W8hPlatformStack.start(props).close())
        .satisfies(e -> assertThat(root(e)).isInstanceOf(PlatformConfigurationException.class).hasMessageContaining("credential"));
    props.put("kpss.platform.planner.baseline-client.credential", "   ");
    assertThatThrownBy(() -> W8hPlatformStack.start(props).close())
        .satisfies(e -> assertThat(root(e)).isInstanceOf(PlatformConfigurationException.class).hasMessageContaining("credential"));
    assertThat(stack.stubRequests.get()).isEqualTo(before);
    assertThat(count("SELECT count(*) FROM planner.planner_backfill_run WHERE run_key = 'w8h-run-no-credential'")).isZero();
  }

  /**
   * A BaselineTarget other than KPSS_V1 (replaces the Preparation default, which is {@code @ConditionalOnMissingBean}).
   * Deliberately NOT annotated: it sits under the component-scan root and must reach only the one start it is passed to.
   */
  static class OtherBaselineTarget {
    @Bean
    BaselineTarget preparationBaselineTarget() {
      return new BaselineTarget("kpss", "v2", UUID.fromString("00000000-0000-4000-8000-0000008ca001"), UUID.fromString("00000000-0000-4000-8000-0000008ca002"), "w8h-other-baseline");
    }
  }

  @Test
  @Order(4)
  void a_context_with_a_non_kpss_v1_baseline_target_refuses_to_start() {
    Map<String, String> props = stack.composition(db, "test", baselineUrl, null, null);
    props.put("spring.main.allow-bean-definition-overriding", "true"); // only so the test bean can replace the Preparation default
    assertThatThrownBy(() -> W8hPlatformStack.start(props, OtherBaselineTarget.class).close())
        .satisfies(e -> assertThat(root(e)).isInstanceOf(PlatformConfigurationException.class).hasMessageContaining("KPSS v1"));
  }

  @Test
  @Order(5)
  void an_under_or_over_privileged_backfill_role_aborts_startup_before_anything_is_read() {
    int before = stack.stubRequests.get();
    Map<String, String> under = stack.composition(db, "test", baselineUrl, "w8h-run-under", W8hPlatformStack.CURRICULUM_ROLE);
    assertThatThrownBy(() -> W8hPlatformStack.start(under).close())
        .satisfies(e -> assertThat(root(e)).isInstanceOf(PlatformConfigurationException.class).hasMessageContaining("backfill role"));

    Map<String, String> over = stack.composition(db, "test", baselineUrl, "w8h-run-over", W8hPlatformStack.PLANNER_BACKFILL_ROLE);
    over.put("kpss.platform.planner.backfill.datasource.username", stack.adminUser());
    over.put("kpss.platform.planner.backfill.datasource.password", stack.adminPassword());
    assertThatThrownBy(() -> W8hPlatformStack.start(over).close())
        .satisfies(e -> assertThat(root(e)).isInstanceOf(PlatformConfigurationException.class).hasMessageContaining("backfill role"));

    Map<String, String> runtime = stack.composition(db, "test", baselineUrl, "w8h-run-runtime-role", W8hPlatformStack.PLANNER_ROLE);
    assertThatThrownBy(() -> W8hPlatformStack.start(runtime).close())
        .satisfies(e -> assertThat(root(e)).isInstanceOf(PlatformConfigurationException.class).hasMessageContaining("runtime role"));

    assertThat(stack.stubRequests.get()).as("no baseline page read by a refused run").isEqualTo(before);
    assertThat(count("SELECT count(*) FROM planner.planner_backfill_run WHERE run_key IN ('w8h-run-under', 'w8h-run-over', 'w8h-run-runtime-role')")).isZero();
  }
}

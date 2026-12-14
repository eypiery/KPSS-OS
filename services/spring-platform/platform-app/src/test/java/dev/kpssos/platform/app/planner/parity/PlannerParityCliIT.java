package dev.kpssos.platform.app.planner.parity;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.zaxxer.hikari.HikariDataSource;
import dev.kpssos.platform.app.planner.W8hPlatformStack;
import dev.kpssos.platform.foundation.outbox.PostgresEventBackbone;
import java.io.ByteArrayOutputStream;
import java.io.PrintStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.MethodOrderer;
import org.junit.jupiter.api.Order;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestMethodOrder;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.context.ConfigurableApplicationContext;

/**
 * W8-K — {@link PlannerParityCli} end to end on PostgreSQL 17 (WAVE8_EXECUTION_BRIEF §4 W8-K "PlannerParityCliIT"):
 * W8-H's harness provisions the real committed migrations (V020 included), seeds the learners and publishes curriculum
 * v1; the real application runs W8-E's baseline backfill against a stub planner-api serving W8-C's baseline golden; then
 * the CLI — a plain {@code main}, no Spring context — reconciles that backfill against a FRESH page from the same stub,
 * with the recorded facts read from a real {@code platform_event_backbone} (foundation DDL) through a read-only role.
 *
 * <ul>
 *   <li>CLEAN: {@code compared} = 1 (the attributed learner; no cursor yet, so its applied position is the backfill
 *       watermark), the rejected learner parked {@code NO_BASELINE}; a recorded carry input replays clean; the report row
 *       is recorded through {@code planner_record_parity_report} and is append-only;</li>
 *   <li>{@code NO_COMPARABLE_LEARNERS} exit code on a database no backfill ran on;</li>
 *   <li>a recorded reconcile input that does not give its post-state, and a superuser-corrupted mirror row, are the
 *       not-clean exit code naming the fact and the row;</li>
 *   <li>a malformed backbone envelope of the learner fails the run (exit 3), never skipped.</li>
 * </ul>
 *
 * Fails (never skips) without Docker (T17).
 */
@TestMethodOrder(MethodOrderer.OrderAnnotation.class)
class PlannerParityCliIT {

  static final String CONSUMER = "w8k-cli-it";
  static final String RUN_KEY = "w8k-cli-run";
  static final String READER_ROLE = "kpss_w8k_backbone_reader";
  static final ObjectMapper JSON = new ObjectMapper();

  private static W8hPlatformStack stack;
  private static String backfilledDb;
  private static String emptyDb;
  private static String baselineUrl;
  private static Path corpus;
  private static JsonNode u1Task;

  @TempDir Path tmp;

  @BeforeAll
  static void provision() throws Exception {
    stack = new W8hPlatformStack();
    backfilledDb = stack.migratedDatabase("w8k_backfilled");
    stack.seedLearners(backfilledDb);
    stack.publishV1(backfilledDb);
    emptyDb = stack.migratedDatabase("w8k_empty");
    stack.seedLearners(emptyDb);
    for (String db : List.of(backfilledDb, emptyDb)) {
      try (HikariDataSource admin = stack.adminPool(db)) {
        new PostgresEventBackbone(admin, JSON); // the REAL platform_event_backbone DDL (ensureSchema)
      }
    }
    stack.exec(backfilledDb, "CREATE ROLE " + READER_ROLE + " LOGIN PASSWORD '" + W8hPlatformStack.PW + "'");
    for (String db : List.of(backfilledDb, emptyDb)) {
      stack.exec(db, "GRANT USAGE ON SCHEMA public TO " + READER_ROLE);
      stack.exec(db, "GRANT SELECT ON platform_event_backbone TO " + READER_ROLE);
    }
    baselineUrl = stack.startBaselineStub();
    try (ConfigurableApplicationContext ignored =
        W8hPlatformStack.start(stack.composition(backfilledDb, "test", baselineUrl, RUN_KEY, W8hPlatformStack.PLANNER_BACKFILL_ROLE))) {
      // the backfill ApplicationRunner ran at startup
    }
    assertThat(stack.count(backfilledDb, "SELECT count(*) FROM planner.planner_backfill_checkpoint WHERE run_key = ? AND status = 'completed'", RUN_KEY))
        .isEqualTo(1);
    corpus = W8hPlatformStack.repoRoot().resolve("services/spring-platform/platform-planner/src/test/resources/w8q/planner-differential-corpus.json");
    JsonNode u1 = W8hPlatformStack.validResponse("full-page-with-t22-oversize-and-raw-text-rows").get("response").get("learners").get(0);
    u1Task = u1.get("tasks").get(0);
    // a recorded carry (source fact with its input + the child of the same write), both within the page position
    long page = u1.get("plannerFactStreamPosition").asLong();
    assertThat(page).isGreaterThanOrEqualTo(3);
    publishFact(1, "w8k-c1", "carryover", "soru_cozumu", "devredildi", 0, 40, null, Map.of("completedQuestions", 10, "carryCountBefore", 0, "targetQuestionsBefore", 40), null, null);
    publishFact(2, "w8k-c1", "carryover", "soru_cozumu", "bekliyor", 1, 30, null, null, null, UUID.fromString(u1Task.get("taskId").asText()));
  }

  @AfterAll
  static void stop() {
    if (stack != null) stack.close();
  }

  /** Publishes one {@code planner.task.state.changed} v1 envelope of U1 into the backbone (synthetic values). */
  static void publishFact(long version, String correlation, String cause, String type, String status, int carryCount, Integer target, String completedAt,
      Map<String, Object> carryInput, Long progressTotal, UUID carriedFrom) throws Exception {
    UUID task = carriedFrom == null ? UUID.fromString(u1Task.get("taskId").asText()) : UUID.nameUUIDFromBytes(("w8k-child:" + version).getBytes(StandardCharsets.UTF_8));
    Map<String, Object> payload = new LinkedHashMap<>();
    payload.put("userId", W8hPlatformStack.U1.toString());
    payload.put("taskId", task.toString());
    payload.put("programDayId", u1Task.get("programDayId").asText());
    payload.put("cause", cause);
    payload.put("type", type);
    payload.put("status", status);
    payload.put("targetQuestions", target);
    payload.put("carriedFromTaskId", carriedFrom == null ? null : carriedFrom.toString());
    payload.put("carryCount", carryCount);
    payload.put("completedAt", completedAt);
    payload.put("carryInput", carryInput);
    payload.put("reconcileInput", progressTotal == null ? null : Map.of("progressTotal", progressTotal));
    Map<String, Object> envelope = new LinkedHashMap<>();
    UUID eventId = UUID.nameUUIDFromBytes(("w8k-event:" + version + ":" + cause).getBytes(StandardCharsets.UTF_8));
    envelope.put("eventId", eventId.toString());
    envelope.put("type", "planner.task.state.changed");
    envelope.put("payload", payload);
    envelope.put("correlationId", correlation);
    envelope.put("aggregateType", "learner_planner_facts");
    envelope.put("aggregateId", W8hPlatformStack.U1.toString());
    envelope.put("aggregateVersion", version);
    String json = JSON.writeValueAsString(envelope);
    stack.exec(backfilledDb, "INSERT INTO platform_event_backbone (event_id, event_type, canonical_envelope, envelope) VALUES (?::uuid, ?, ?, ?::jsonb)",
        eventId.toString(), "planner.task.state.changed", json, json);
  }

  record Run(int code, JsonNode result, String stderr) {}

  Run cli(String db, List<String> extra) throws Exception {
    List<String> args = new ArrayList<>(List.of(
        "--enable",
        "--baseline-url", baselineUrl,
        "--planner-jdbc-url", db, "--planner-user", W8hPlatformStack.PLANNER_ROLE,
        "--backbone-jdbc-url", db, "--backbone-user", READER_ROLE,
        "--consumer", CONSUMER,
        "--run-key", RUN_KEY,
        "--as-of", "2026-07-20",
        "--program-corpus", corpus.toString(),
        "--page-size", String.valueOf(W8hPlatformStack.PAGE_SIZE),
        "--lag-retries", "0"));
    args.addAll(extra);
    Map<String, String> env = Map.of(
        PlannerParityCli.BASELINE_CREDENTIAL_ENV, W8hPlatformStack.BASELINE_CREDENTIAL,
        PlannerParityCli.PLANNER_PASSWORD_ENV, W8hPlatformStack.PW,
        PlannerParityCli.BACKBONE_PASSWORD_ENV, W8hPlatformStack.PW);
    ByteArrayOutputStream out = new ByteArrayOutputStream();
    ByteArrayOutputStream err = new ByteArrayOutputStream();
    int code = PlannerParityCli.run(args, env::get, new PrintStream(out, true, StandardCharsets.UTF_8), new PrintStream(err, true, StandardCharsets.UTF_8));
    String line = out.toString(StandardCharsets.UTF_8).lines().filter(l -> l.startsWith(PlannerParityCli.RESULT_PREFIX)).findFirst().orElse(null);
    return new Run(code, line == null ? null : JSON.readTree(line.substring(PlannerParityCli.RESULT_PREFIX.length())), err.toString(StandardCharsets.UTF_8));
  }

  @Test
  @Order(1)
  void the_backfilled_golden_reconciles_clean_and_the_report_row_is_append_only() throws Exception {
    Path report = tmp.resolve("report.json");
    Run run = cli(backfilledDb, List.of("--out", report.toString(), "--record"));
    JsonNode full = JSON.readTree(Files.readString(report));
    assertThat(run.code()).as(run.stderr() + "\n" + full.toPrettyString()).isEqualTo(PlannerParityCli.EXIT_CLEAN);
    assertThat(run.result().get("verdict").asText()).isEqualTo("CLEAN");
    assertThat(run.result().get("legacyLearners").asInt()).isEqualTo(2);
    assertThat(run.result().get("compared").asInt()).isEqualTo(1);
    assertThat(run.result().get("notComparedByReason").get("NO_BASELINE").asInt()).isEqualTo(1);
    assertThat(run.result().get("informational").get("carryReplayed").asInt()).isEqualTo(1);
    assertThat(full.get("program").get("cases").asInt()).isEqualTo(102);
    assertThat(full.get("program").get("mismatches").asInt()).isZero();
    JsonNode u1 = full.get("learners").get(0);
    assertThat(u1.get("userId").asText()).isEqualTo(W8hPlatformStack.U1.toString());
    assertThat(u1.get("sealed").get("records").asInt()).isEqualTo(u1.get("sealed").get("legacySealedDays").asInt()).isPositive();
    assertThat(Files.readString(report)).doesNotContain(u1Task.get("title").asText());

    String reportId = run.result().get("reportId").asText();
    assertThat(stack.count(backfilledDb,
            "SELECT count(*) FROM planner.planner_parity_report WHERE id = ?::uuid AND verdict = 'CLEAN' AND compared_count = 1 AND not_compared_count = 1"
                + " AND artifact_sha256 = ?", reportId, run.result().get("artifactSha256").asText()))
        .isEqualTo(1);
    assertThatThrownBy(() -> stack.exec(backfilledDb, "UPDATE planner.planner_parity_report SET verdict = 'DRIFT', drift_count = 1 WHERE id = ?::uuid", reportId))
        .hasStackTraceContaining("append-only");
    assertThatThrownBy(() -> stack.exec(backfilledDb, "DELETE FROM planner.planner_parity_report WHERE id = ?::uuid", reportId))
        .hasStackTraceContaining("append-only");
  }

  @Test
  @Order(2)
  void a_database_no_backfill_ran_on_is_no_comparable_learners() throws Exception {
    Run run = cli(emptyDb, List.of("--out", tmp.resolve("empty.json").toString(), "--record"));
    assertThat(run.code()).as(run.stderr()).isEqualTo(PlannerParityCli.EXIT_NO_COMPARABLE_LEARNERS);
    assertThat(run.result().get("verdict").asText()).isEqualTo("NO_COMPARABLE_LEARNERS");
    assertThat(run.result().get("compared").asInt()).isZero();
    assertThat(run.result().get("notComparedByReason").get("NOT_BACKFILLED").asInt()).isEqualTo(2);
    assertThat(stack.count(emptyDb, "SELECT count(*) FROM planner.planner_parity_report WHERE verdict = 'NO_COMPARABLE_LEARNERS' AND compared_count = 0"))
        .isEqualTo(1);
  }

  @Test
  @Order(3)
  void a_recorded_input_that_does_not_give_its_post_state_is_not_clean() throws Exception {
    // progressTotal 5 < target 40, yet the recorded post-state says tamamlandi
    publishFact(3, "w8k-c2", "reconciled", "soru_cozumu", "tamamlandi", 0, 40, "2026-07-19T10:00:00.000000Z", null, 5L, null);
    Path report = tmp.resolve("replay.json");
    Run run = cli(backfilledDb, List.of("--out", report.toString()));
    assertThat(run.code()).as(run.stderr()).isEqualTo(PlannerParityCli.EXIT_NOT_CLEAN);
    assertThat(run.result().get("verdict").asText()).isEqualTo("DRIFT");
    assertThat(run.result().get("driftByCheck").get("DECISION_REPLAY").asInt()).isEqualTo(1);
    assertThat(Files.readString(report)).contains("REPLAY_RECONCILE_MISMATCH").contains("task:" + u1Task.get("taskId").asText() + "@3");
  }

  @Test
  @Order(4)
  void a_superuser_corrupted_mirror_row_is_drift_naming_the_row() throws Exception {
    String taskId = u1Task.get("taskId").asText();
    stack.exec(backfilledDb, "UPDATE planner.planner_task SET sort_order = sort_order + 1 WHERE legacy_task_id = ?::uuid", taskId);
    Path report = tmp.resolve("drift.json");
    Run run = cli(backfilledDb, List.of("--out", report.toString(), "--record"));
    assertThat(run.code()).as(run.stderr()).isEqualTo(PlannerParityCli.EXIT_NOT_CLEAN);
    assertThat(run.result().get("driftByCheck").get("ACTIVE_STATE").asInt()).isEqualTo(1);
    assertThat(Files.readString(report)).contains("\"code\":\"MIRROR_ROW_STATE_MISMATCH\",\"ref\":\"task:" + taskId + "\"");
    assertThat(stack.count(backfilledDb, "SELECT count(*) FROM planner.planner_parity_report WHERE id = ?::uuid AND verdict = 'DRIFT' AND drift_count = 1",
            run.result().get("reportId").asText()))
        .isEqualTo(1);
  }

  @Test
  @Order(5)
  void a_malformed_backbone_envelope_of_the_learner_fails_the_run() throws Exception {
    String bad = "{\"type\":\"planner.task.state.changed\",\"aggregateType\":\"learner_planner_facts\",\"aggregateId\":\"" + W8hPlatformStack.U1
        + "\",\"aggregateVersion\":\"four\",\"payload\":{}}";
    stack.exec(backfilledDb, "INSERT INTO platform_event_backbone (event_id, event_type, canonical_envelope, envelope) VALUES (?::uuid, ?, ?, ?::jsonb)",
        UUID.nameUUIDFromBytes("w8k-bad".getBytes(StandardCharsets.UTF_8)).toString(), "planner.task.state.changed", bad, bad);
    Run run = cli(backfilledDb, List.of("--out", tmp.resolve("failed.json").toString()));
    assertThat(run.code()).isEqualTo(PlannerParityCli.EXIT_FAILED);
    assertThat(run.stderr()).contains("backbone envelope").doesNotContain(W8hPlatformStack.PW).doesNotContain(W8hPlatformStack.BASELINE_CREDENTIAL);
    assertThat(run.result()).isNull();
  }
}

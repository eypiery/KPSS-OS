package dev.kpssos.platform.app.learning.parity;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.platform.app.learning.SyntheticMappingFixtureLoader;
import dev.kpssos.platform.app.learning.W7hPlatformStack;
import java.io.ByteArrayOutputStream;
import java.io.PrintStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.MethodOrderer;
import org.junit.jupiter.api.Order;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestMethodOrder;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.context.ConfigurableApplicationContext;

/**
 * W7-K — {@link LearningParityCli} end to end on PostgreSQL 17 (WAVE7_EXECUTION_BRIEF §4 W7-K): W7-H's harness provisions
 * the real committed migrations, seeds the learners and seals W7-D2's fixture (a) with its KE concepts; the real
 * application runs W7-E's baseline backfill against a stub progress-api serving W7-C's baseline golden; then the CLI —
 * a plain {@code main}, no Spring context — reconciles that backfill against a FRESH page from the same stub.
 *
 * <ul>
 *   <li>CLEAN over the backfilled fixture, {@code compared} = the learners the backfill imported (the golden's third
 *       learner has no account standing: parked {@code ELIGIBILITY_NOT_ESTABLISHED}, NOT_COMPARED, never CLEAN);
 *   <li>{@code NO_COMPARABLE_LEARNERS} exit code on a database no backfill ran on;
 *   <li>the drift exit code after one mirrored value is changed;
 *   <li>a non-local URL is refused before any connection;
 *   <li>the recorded report row is immutable.
 * </ul>
 *
 * Fails (never skips) without Docker (T17).
 */
@TestMethodOrder(MethodOrderer.OrderAnnotation.class)
class LearningParityCliIT {

  static final String CONSUMER = "w7k-cli-it";
  static final ObjectMapper JSON = new ObjectMapper();

  private static W7hPlatformStack stack;
  private static String backfilledDb;
  private static String emptyDb; // JDBC URLs
  private static String baselineUrl;

  @TempDir Path tmp;

  @BeforeAll
  static void provision() {
    stack = new W7hPlatformStack();
    SyntheticMappingFixtureLoader.Fixture ready = SyntheticMappingFixtureLoader.load(SyntheticMappingFixtureLoader.Variant.READY);
    backfilledDb = stack.migratedDatabase("w7k_backfilled");
    stack.seedLearners(backfilledDb);
    stack.sealFixture(backfilledDb, ready);
    emptyDb = stack.migratedDatabase("w7k_empty");
    stack.seedLearners(emptyDb);
    stack.sealFixture(emptyDb, ready);
    baselineUrl = stack.startBaselineStub();
    try (ConfigurableApplicationContext ignored =
        W7hPlatformStack.start(stack.composition(backfilledDb, "test", baselineUrl, "w7k-cli-run", W7hPlatformStack.LEARNING_BACKFILL_ROLE))) {
      // the backfill ApplicationRunner ran at startup
    }
    assertThat(stack.count(backfilledDb, "SELECT count(*) FROM learning.learning_backfill_checkpoint WHERE status = 'completed'")).isEqualTo(2);
  }

  @AfterAll
  static void stop() {
    if (stack != null) stack.close();
  }

  record Run(int code, JsonNode result, String stderr) {}

  Run cli(String db, List<String> extra) throws Exception {
    String url = db; // migratedDatabase returns the database's JDBC URL
    List<String> args = new ArrayList<>(List.of(
        "--enable",
        "--baseline-url", baselineUrl,
        "--learning-jdbc-url", url, "--learning-user", W7hPlatformStack.LEARNING_ROLE,
        "--curriculum-jdbc-url", url, "--curriculum-user", W7hPlatformStack.CURRICULUM_ROLE,
        "--ke-jdbc-url", url, "--ke-user", W7hPlatformStack.KE_ROLE,
        "--consumer", CONSUMER,
        "--page-size", "2",
        "--lag-retries", "0",
        "--test-profile"));
    args.addAll(extra);
    Map<String, String> env = Map.of(
        LearningParityCli.BASELINE_CREDENTIAL_ENV, W7hPlatformStack.BASELINE_CREDENTIAL,
        LearningParityCli.LEARNING_PASSWORD_ENV, W7hPlatformStack.PW,
        LearningParityCli.CURRICULUM_PASSWORD_ENV, W7hPlatformStack.PW,
        LearningParityCli.KE_PASSWORD_ENV, W7hPlatformStack.PW);
    ByteArrayOutputStream out = new ByteArrayOutputStream();
    ByteArrayOutputStream err = new ByteArrayOutputStream();
    int code = LearningParityCli.run(args, env::get, new PrintStream(out, true, StandardCharsets.UTF_8), new PrintStream(err, true, StandardCharsets.UTF_8));
    String line = out.toString(StandardCharsets.UTF_8).lines().filter(l -> l.startsWith(LearningParityCli.RESULT_PREFIX)).findFirst().orElse(null);
    return new Run(code, line == null ? null : JSON.readTree(line.substring(LearningParityCli.RESULT_PREFIX.length())), err.toString(StandardCharsets.UTF_8));
  }

  @Test
  @Order(1)
  void the_backfilled_fixture_reconciles_clean_and_the_report_row_is_immutable() throws Exception {
    Path report = tmp.resolve("report.json");
    Run run = cli(backfilledDb, List.of("--out", report.toString(), "--record"));
    JsonNode full = JSON.readTree(Files.readString(report));
    assertThat(run.code()).as(run.stderr() + "\n" + full.toPrettyString()).isEqualTo(LearningParityCli.EXIT_CLEAN);
    assertThat(run.result().get("verdict").asText()).isEqualTo("CLEAN");
    assertThat(run.result().get("compared").asInt()).isEqualTo(2);
    assertThat(run.result().get("legacyLearners").asInt()).isEqualTo(3);
    assertThat(run.result().get("notCompared").get("ELIGIBILITY_NOT_ESTABLISHED").asInt()).isEqualTo(1);
    assertThat(run.result().get("testProfile").asBoolean()).isTrue();
    assertThat(run.result().get("profile").asText()).isEqualTo("TEST_PROFILE");
    assertThat(full.get("profile").asText()).isEqualTo("TEST_PROFILE");
    assertThat(Files.readString(Path.of(report + ".needs-human-sample.json"))).contains("\"label\":\"NEEDS_HUMAN\"");

    String reportId = run.result().get("reportId").asText();
    assertThat(stack.count(backfilledDb, "SELECT count(*) FROM learning.learning_parity_report WHERE id = ?::uuid AND verdict = 'CLEAN' AND compared_count = 2", reportId))
        .isEqualTo(1);
    // the recorded row says it is a test-profile run: W7-G can tell a synthetic-fixture CLEAN from a real-data one
    assertThat(stack.count(backfilledDb, "SELECT count(*) FROM learning.learning_parity_report WHERE id = ?::uuid AND summary->>'profile' = 'TEST_PROFILE'", reportId))
        .isEqualTo(1);
    assertThatThrownBy(() -> stack.exec(backfilledDb, "UPDATE learning.learning_parity_report SET verdict = 'DRIFT', drift_count = 1 WHERE id = ?::uuid", reportId))
        .hasStackTraceContaining("append-only");
    assertThatThrownBy(() -> stack.exec(backfilledDb, "DELETE FROM learning.learning_parity_report WHERE id = ?::uuid", reportId))
        .hasStackTraceContaining("append-only");
  }

  @Test
  @Order(2)
  void a_database_no_backfill_ran_on_is_no_comparable_learners() throws Exception {
    Run run = cli(emptyDb, List.of("--out", tmp.resolve("empty.json").toString()));
    assertThat(run.code()).as(run.stderr()).isEqualTo(LearningParityCli.EXIT_NO_COMPARABLE_LEARNERS);
    assertThat(run.result().get("verdict").asText()).isEqualTo("NO_COMPARABLE_LEARNERS");
    assertThat(run.result().get("compared").asInt()).isZero();
    assertThat(run.result().get("notCompared").get("NO_CHECKPOINT").asInt()).isEqualTo(3);
  }

  /**
   * D-W7-F-incident-2: an invalid envelope that named no learner (a durable consumer-level incident) is a global finding:
   * every learner still compares CLEAN, but the run is INCIDENT (drift exit code), never CLEAN, and the row is named.
   */
  @Test
  @Order(3)
  void a_consumer_incident_naming_no_learner_makes_an_otherwise_clean_run_an_incident() throws Exception {
    String backboneRow = "7e7e7e7e-0000-4000-8000-000000000001";
    stack.exec(
        backfilledDb,
        "SELECT learning.learning_shadow_record_consumer_incident(?, 'INVALID_ENVELOPE', ?::uuid, 99, NULL, 'INVALID_ENVELOPE: no learner', NULL)",
        CONSUMER, backboneRow);
    Path report = tmp.resolve("incident.json");
    Run run = cli(backfilledDb, List.of("--out", report.toString(), "--record"));
    assertThat(run.code()).as(run.stderr()).isEqualTo(LearningParityCli.EXIT_DRIFT);
    assertThat(run.result().get("verdict").asText()).isEqualTo("INCIDENT");
    assertThat(run.result().get("compared").asInt()).isEqualTo(2);
    assertThat(run.result().get("mismatched").asInt()).isZero();
    assertThat(run.result().get("globalFindingCount").asInt()).isEqualTo(1);
    assertThat(Files.readString(report)).contains("backbone:" + backboneRow).contains("\"kind\":\"INVALID_ENVELOPE\"");
    assertThat(stack.count(backfilledDb, "SELECT count(*) FROM learning.learning_parity_report WHERE id = ?::uuid AND verdict = 'DRIFT' AND drift_count = 1",
            run.result().get("reportId").asText()))
        .isEqualTo(1);
  }

  @Test
  @Order(5)
  void one_changed_mirrored_value_is_the_drift_exit_code() throws Exception {
    stack.exec(
        backfilledDb,
        "UPDATE learning.legacy_topic_progress SET mastery_score = mastery_score + 1"
            + " WHERE user_id = ?::uuid AND topic_key = (SELECT min(topic_key) FROM learning.legacy_topic_progress WHERE user_id = ?::uuid)",
        W7hPlatformStack.U1.toString(), W7hPlatformStack.U1.toString());
    Path report = tmp.resolve("drift.json");
    Run run = cli(backfilledDb, List.of("--out", report.toString()));
    assertThat(run.code()).as(run.stderr()).isEqualTo(LearningParityCli.EXIT_DRIFT);
    assertThat(run.result().get("verdict").asText()).isEqualTo("MISMATCH");
    // the mirror digest is recomputed from the stored columns: the changed column is a MIRROR_ROW drift too (T19)
    assertThat(Files.readString(report)).contains("MASTERY_EXACT").contains("STORED_ROW_SHA256_IS_NOT_THE_COLUMNS");
  }

  @Test
  @Order(4)
  void a_non_local_url_is_refused_before_any_connection() throws Exception {
    ByteArrayOutputStream err = new ByteArrayOutputStream();
    int code = LearningParityCli.run(
        List.of("--enable", "--baseline-url", "http://progress.example.com:8080", "--learning-jdbc-url", "jdbc:postgresql://127.0.0.1:5432/x",
            "--learning-user", "u", "--curriculum-jdbc-url", "jdbc:postgresql://127.0.0.1:5432/x", "--curriculum-user", "u",
            "--consumer", CONSUMER, "--out", tmp.resolve("x.json").toString()),
        Map.<String, String>of()::get, new PrintStream(new ByteArrayOutputStream()), new PrintStream(err, true, StandardCharsets.UTF_8));
    assertThat(code).isEqualTo(LearningParityCli.EXIT_REFUSED);
    assertThat(err.toString(StandardCharsets.UTF_8)).contains("--baseline-url");
    assertThatThrownBy(() -> LearningParityCli.localJdbc("jdbc:postgresql://db.example.com:5432/x", "--learning-jdbc-url")).isInstanceOf(LearningParityCli.Refused.class);
    assertThatThrownBy(() -> LearningParityCli.localJdbc("jdbc:postgresql://127.0.0.1:5432/x?host=db.example.com", "--learning-jdbc-url")).isInstanceOf(LearningParityCli.Refused.class);
    assertThatThrownBy(() -> LearningParityCli.localJdbc("jdbc:postgresql://127.0.0.1,db.example.com/x", "--learning-jdbc-url")).isInstanceOf(LearningParityCli.Refused.class);
    assertThatThrownBy(() -> LearningParityCli.parse(List.of("--enable"))).isInstanceOf(LearningParityCli.Refused.class);
    assertThatThrownBy(() -> LearningParityCli.parse(List.of("--baseline-url", baselineUrl))).hasMessageContaining("off by default");
  }
}

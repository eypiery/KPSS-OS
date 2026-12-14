package dev.kpssos.platform.app.assessment.parity;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.sun.net.httpserver.HttpServer;
import dev.kpssos.platform.app.assessment.backfill.W9hPlatformStack;
import java.io.ByteArrayOutputStream;
import java.io.OutputStream;
import java.io.PrintStream;
import java.net.InetSocketAddress;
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
 * W9-R — {@link AssessmentParityCli} end to end on PostgreSQL 17 (WAVE9_EXECUTION_BRIEF §4 W9-R): provisions the real
 * committed migrations (V021 included), runs W9-H's real backfill against a stub exams-api (including an all-deleted
 * {@code exams: []} user and 1 skipped ineligible user), and runs {@link AssessmentParityCli} (a plain {@code main}, no
 * Spring context) for {@code --historical}, {@code --trend}, and {@code --grading}.
 */
@TestMethodOrder(MethodOrderer.OrderAnnotation.class)
class AssessmentParityCliIT {

  private static final ObjectMapper JSON = new ObjectMapper();
  private static final UUID U1 = UUID.fromString("9a000000-0000-4000-8000-000000000001");
  private static final UUID U2 = UUID.fromString("9a000000-0000-4000-8000-000000000002");
  private static final UUID U3 = UUID.fromString("9a000000-0000-4000-8000-000000000003");
  private static final UUID U_SKIP = UUID.fromString("9a000000-0000-4000-8000-000000000009");
  private static final String SUBJ_A = "9b000000-0000-4000-8000-000000000001";
  private static final String SUBJ_B = "9b000000-0000-4000-8000-000000000002";
  private static final String RUN_KEY = "w9r-it-run";
  private static final String TREND_CREDENTIAL = "synthetic-w9r-core-credential";

  private static W9hPlatformStack stack;
  private static String cleanDb;
  private static String tieDb;
  private static String emptyDb;
  private static String cleanBaselineUrl;
  private static String tieBaselineUrl;
  private static String cleanTrendUrl;
  private static HttpServer trendStub;
  private static Path gradingFixtures;
  private static Path pinnedFixture;

  @TempDir Path tmp;

  @BeforeAll
  static void provision() throws Exception {
    stack = new W9hPlatformStack();
    cleanDb = stack.migratedDatabase("w9r_clean");
    tieDb = stack.migratedDatabase("w9r_tie");
    emptyDb = stack.migratedDatabase("w9r_empty");

    for (String db : List.of(cleanDb, tieDb)) {
      stack.publishCurriculumV1(db);
      // U_SKIP deliberately has no AccountStanding -> skipped as NOT_ESTABLISHED
      stack.seedActiveStanding(db, List.of(U1, U2, U3));
    }

    cleanBaselineUrl = stack.startBaselineStub(cleanPages(), 2);
    tieBaselineUrl = stack.startBaselineStub(tiePages(), 2);
    cleanTrendUrl = startTrendStub();

    try (ConfigurableApplicationContext ignored =
        W9hPlatformStack.start(stack.backfill(cleanDb, "test", cleanBaselineUrl, RUN_KEY, 2))) {
      // Backfill ran on startup for cleanDb
    }
    try (ConfigurableApplicationContext ignored =
        W9hPlatformStack.start(stack.backfill(tieDb, "test", tieBaselineUrl, RUN_KEY, 2))) {
      // Backfill ran on startup for tieDb
    }

    Path root = repoRoot();
    gradingFixtures = root.resolve("services/exams-api/src/__tests__/fixtures/w9-grading-fixtures.v1.json");
    pinnedFixture = root.resolve("services/spring-platform/platform-assessment/src/test/resources/w9e/pinned-baseline-questions.v1.json");
    seedPinnedQuestions(cleanDb, pinnedFixture);
  }

  @AfterAll
  static void stop() {
    if (trendStub != null) trendStub.stop(0);
    if (stack != null) stack.close();
  }

  record CliRun(int code, JsonNode result, String stderr) {}

  CliRun cli(String db, String baselineUrl, List<String> extra) throws Exception {
    List<String> args = new ArrayList<>(List.of("--enable", "--out"));
    Path outPath = tmp.resolve("report-" + UUID.randomUUID() + ".json");
    args.add(outPath.toString());
    if (baselineUrl != null) {
      args.addAll(List.of("--baseline-url", baselineUrl, "--backfill-jdbc-url", db, "--backfill-user", W9hPlatformStack.ASSESSMENT_BACKFILL_ROLE));
    }
    args.addAll(extra);
    Map<String, String> env =
        Map.of(
            AssessmentParityCli.BASELINE_CREDENTIAL_ENV,
            W9hPlatformStack.BASELINE_CREDENTIAL,
            AssessmentParityCli.BACKFILL_PASSWORD_ENV,
            W9hPlatformStack.PW,
            AssessmentParityCli.ASSESSMENT_PASSWORD_ENV,
            W9hPlatformStack.PW,
            AssessmentParityCli.GRADER_PASSWORD_ENV,
            W9hPlatformStack.PW,
            AssessmentParityCli.TREND_CREDENTIAL_ENV,
            TREND_CREDENTIAL);
    ByteArrayOutputStream out = new ByteArrayOutputStream();
    ByteArrayOutputStream err = new ByteArrayOutputStream();
    int code = AssessmentParityCli.run(args, env::get, new PrintStream(out, true, StandardCharsets.UTF_8), new PrintStream(err, true, StandardCharsets.UTF_8));
    String line = out.toString(StandardCharsets.UTF_8).lines().filter(l -> l.startsWith(AssessmentParityCli.RESULT_PREFIX)).findFirst().orElse(null);
    return new CliRun(code, line == null ? null : JSON.readTree(line.substring(AssessmentParityCli.RESULT_PREFIX.length())), err.toString(StandardCharsets.UTF_8));
  }

  @Test
  @Order(1)
  void historical_grading_and_trend_reconcile_clean_with_skipped_user_and_live_trend_check() throws Exception {
    CliRun run =
        cli(
            cleanDb,
            cleanBaselineUrl,
            List.of(
                "--historical",
                "--grading",
                "--trend",
                "--run-key",
                RUN_KEY,
                "--page-size",
                "2",
                "--trend-url",
                cleanTrendUrl,
                "--assessment-jdbc-url",
                cleanDb,
                "--assessment-user",
                W9hPlatformStack.ASSESSMENT_ROLE,
                "--grader-jdbc-url",
                cleanDb,
                "--grader-user",
                W9hPlatformStack.ASSESSMENT_GRADER_ROLE,
                "--grading-fixtures",
                gradingFixtures.toString(),
                "--pinned-fixture",
                pinnedFixture.toString()));

    assertThat(run.code()).as(run.stderr()).isEqualTo(AssessmentParityCli.EXIT_CLEAN);
    assertThat(run.result().get("verdict").asText()).isEqualTo("CLEAN");
    assertThat(run.result().get("sourceUsers").asInt()).isEqualTo(4);
    assertThat(run.result().get("comparedUsers").asInt()).isEqualTo(3);
    assertThat(run.result().get("skippedIneligibleUsers").asInt()).isEqualTo(1);
    assertThat(run.result().get("skippedExams").asInt()).isEqualTo(1);
    assertThat(run.result().get("unaccountedUsers").asInt()).isZero();
    assertThat(run.result().get("grading").get("checked").asInt()).isEqualTo(24);
    assertThat(run.result().get("grading").get("passed").asInt()).isEqualTo(24);
    assertThat(run.result().get("grading").get("mismatches").asInt()).isZero();

    JsonNode full = JSON.readTree(Files.readString(Path.of(run.result().get("reportPath").asText())));
    assertThat(full.get("verdict").asText()).isEqualTo("CLEAN");
    assertThat(full.get("learners"))
        .anySatisfy(l -> {
          assertThat(l.get("userId").asText()).isEqualTo(U_SKIP.toString());
          assertThat(l.get("status").asText()).isEqualTo("SKIPPED_INELIGIBLE");
        });
  }

  @Test
  @Order(2)
  void a_tie_in_backfilled_data_returns_not_clean_with_ambiguous_verdict() throws Exception {
    CliRun run = cli(tieDb, tieBaselineUrl, List.of("--historical", "--trend", "--run-key", RUN_KEY, "--page-size", "2"));
    assertThat(run.code()).as(run.stderr()).isEqualTo(AssessmentParityCli.EXIT_NOT_CLEAN);
    assertThat(run.result().get("verdict").asText()).isEqualTo("AMBIGUOUS");
    assertThat(run.result().get("ambiguousUsers").asInt()).isEqualTo(1);
  }

  @Test
  @Order(3)
  void an_empty_database_with_no_backfill_is_no_comparable_learners() throws Exception {
    CliRun run = cli(emptyDb, cleanBaselineUrl, List.of("--historical", "--trend", "--run-key", RUN_KEY, "--page-size", "2"));
    assertThat(run.code()).as(run.stderr()).isEqualTo(AssessmentParityCli.EXIT_NO_COMPARABLE_LEARNERS);
    assertThat(run.result().get("verdict").asText()).isEqualTo("NO_COMPARABLE_LEARNERS");
    assertThat(run.result().get("comparedUsers").asInt()).isZero();
  }

  @Test
  @Order(4)
  void a_corrupted_stored_result_is_drift_naming_the_exam() throws Exception {
    stack.exec(cleanDb, "UPDATE assessment.result_section SET net = net + 0.25 WHERE result_id = '9e000000-0001-4000-8000-000000000001'::uuid AND section_key = ?", SUBJ_A);
    CliRun run = cli(cleanDb, cleanBaselineUrl, List.of("--historical", "--run-key", RUN_KEY, "--page-size", "2"));
    assertThat(run.code()).as(run.stderr()).isEqualTo(AssessmentParityCli.EXIT_NOT_CLEAN);
    assertThat(run.result().get("verdict").asText()).isEqualTo("DRIFT");
    assertThat(run.result().get("driftedUsers").asInt()).isEqualTo(1);
    String reportJson = Files.readString(Path.of(run.result().get("reportPath").asText()));
    assertThat(reportJson).contains("RECORD_HASH_MISMATCH").contains("exam:9e000000-0001-4000-8000-000000000001");
  }

  // ---- Synthetic page & trend-stub helpers ----

  private static List<JsonNode> cleanPages() {
    ObjectNode u1 =
        user(
            U1,
            7,
            exam(U1, "9e000000-0001-4000-8000-000000000001", "2026-06-07", "2026-06-07T08:00:00.000000Z", 18.5, 13.0),
            exam(U1, "9e000000-0001-4000-8000-000000000002", "2026-06-21", "2026-06-21T08:00:00.500000Z", 21.0, 15.5),
            exam(U1, "9e000000-0001-4000-8000-000000000003", "2026-07-05", "2026-07-05T09:30:00.250125Z", 23.0, 17.0),
            exam(U1, "9e000000-0001-4000-8000-000000000004", "2026-07-19", "2026-07-19T19:20:21.987654Z", 24.25, 18.75));
    ObjectNode u2 = user(U2, 5, exam(U2, "9e000000-0002-4000-8000-000000000001", "2026-05-10", "2026-05-10T10:00:00.000000Z", 16.5, 9.5));
    ObjectNode u3 = user(U3, 4); // all exams deleted
    ObjectNode uSkip = user(U_SKIP, 2, exam(U_SKIP, "9e000000-0009-4000-8000-000000000001", "2026-04-01", "2026-04-01T10:00:00.000000Z", 10.0, 8.0));
    return List.of(page(U2, u1, u2), page(null, u3, uSkip));
  }

  private static List<JsonNode> tiePages() {
    ObjectNode u1 =
        user(
            U1,
            7,
            exam(U1, "9e000000-0001-4000-8000-000000000001", "2026-06-07", "2026-06-07T08:00:00.000000Z", 18.5, 13.0),
            exam(U1, "9e000000-0001-4000-8000-000000000003", "2026-07-05", "2026-07-05T09:30:00.250125Z", 23.0, 17.0),
            exam(U1, "9e000000-0001-4000-8000-000000000004", "2026-07-05", "2026-07-05T09:30:00.250125Z", 23.0, 17.0));
    ObjectNode u2 = user(U2, 5);
    return List.of(page(null, u1, u2));
  }

  private static String startTrendStub() throws Exception {
    trendStub = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
    trendStub.createContext(
        HttpLegacyTrendClient.PATH,
        exchange -> {
          boolean auth =
              "core".equals(exchange.getRequestHeaders().getFirst("x-service-caller"))
                  && TREND_CREDENTIAL.equals(exchange.getRequestHeaders().getFirst("x-service-auth"));
          String query = exchange.getRequestURI().getRawQuery();
          if (!auth || query == null || !query.startsWith("userId=")) {
            byte[] b = "{}".getBytes(StandardCharsets.UTF_8);
            exchange.sendResponseHeaders(403, b.length);
            try (OutputStream os = exchange.getResponseBody()) {
              os.write(b);
            }
            return;
          }
          String userId = query.substring("userId=".length());
          ObjectNode body = JSON.createObjectNode();
          ArrayNode subjects = body.putArray("subjects");
          if (U1.toString().equals(userId)) {
            subjects.add(trendEntry(SUBJ_A, "9e000000-0001-4000-8000-000000000004", 21.0, 23.0, 24.25));
            subjects.add(trendEntry(SUBJ_B, "9e000000-0001-4000-8000-000000000004", 15.5, 17.0, 18.75));
          }
          byte[] bytes = JSON.writeValueAsBytes(body);
          exchange.sendResponseHeaders(200, bytes.length);
          try (OutputStream os = exchange.getResponseBody()) {
            os.write(bytes);
          }
        });
    trendStub.start();
    return "http://127.0.0.1:" + trendStub.getAddress().getPort();
  }

  private static ObjectNode trendEntry(String subjectId, String latestExamId, double n1, double n2, double n3) {
    ObjectNode s = JSON.createObjectNode();
    s.put("subjectId", subjectId);
    ArrayNode nets = s.putArray("lastThreeNetsChronological");
    nets.add(n1);
    nets.add(n2);
    nets.add(n3);
    s.put("latestExamId", latestExamId);
    return s;
  }

  private static ObjectNode exam(UUID user, String id, String date, String createdAt, double netA, double netB) {
    ObjectNode e = JSON.createObjectNode();
    e.put("id", id);
    e.put("userId", user.toString());
    e.put("date", date);
    e.put("name", "Genel Deneme " + date);
    e.put("publisher", "Yayınevi A");
    e.put("type", "genel_deneme");
    e.put("durationMin", 130);
    e.put("totalQuestions", 120);
    e.putNull("note");
    e.put("createdAt", createdAt);
    e.put("updatedAt", date + "T10:00:00.000000Z");
    ArrayNode subs = e.putArray("subjects");
    subs.add(subjectNode(SUBJ_A, netA));
    subs.add(subjectNode(SUBJ_B, netB));
    e.putArray("topics");
    return e;
  }

  private static ObjectNode subjectNode(String id, double net) {
    ObjectNode s = JSON.createObjectNode();
    s.put("subjectId", id);
    s.put("correct", 20);
    s.put("wrong", 4);
    s.put("blank", 6);
    s.put("net", net);
    return s;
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

  private static void seedPinnedQuestions(String db, Path pinnedPath) throws Exception {
    JsonNode root = JSON.readTree(Files.readString(pinnedPath));
    for (JsonNode q : root.path("questions")) {
      JsonNode s = q.path("snapshot");
      stack.exec(
          db,
          "INSERT INTO assessment.pinned_question (question_version_id, question_id, publish_sequence, content_hash, subject, snapshot, pinned_at)"
              + " VALUES (?::uuid, ?::uuid, ?, ?, ?, ?::jsonb, TIMESTAMPTZ '2026-11-18T00:00:00.000000Z')",
          q.path("questionVersionId").asText(),
          s.path("questionId").asText(),
          s.path("publishSequence").asInt(),
          q.path("contentHash").asText(),
          s.path("subject").asText(),
          s.toString());
      stack.exec(
          db,
          "INSERT INTO assessment.grading_key (question_version_id, content_hash, correct_option_id, pinned_at)"
              + " VALUES (?::uuid, ?, ?::uuid, TIMESTAMPTZ '2026-11-18T00:00:00.000000Z')",
          q.path("questionVersionId").asText(),
          q.path("contentHash").asText(),
          q.path("correctOptionId").asText());
    }
  }

  private static Path repoRoot() {
    for (Path dir = Path.of("").toAbsolutePath(); dir != null; dir = dir.getParent()) {
      if (Files.isDirectory(dir.resolve("services/spring-platform")) && Files.isDirectory(dir.resolve("contracts"))) return dir;
    }
    throw new IllegalStateException("repository root not found above " + Path.of("").toAbsolutePath());
  }
}

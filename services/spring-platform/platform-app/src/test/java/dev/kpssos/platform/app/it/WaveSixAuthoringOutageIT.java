package dev.kpssos.platform.app.it;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import dev.kpssos.platform.app.it.support.WaveSixPipelineHarness;
import dev.kpssos.platform.app.it.support.WaveSixPipelineHarness.ContentApi;
import dev.kpssos.platform.app.it.support.WaveSixPipelineHarness.MaterializeResult;
import dev.kpssos.platform.foundation.testsupport.CrossRuntimeNode;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.sql.DriverManager;
import java.sql.SQLException;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.TreeSet;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/**
 * W6-X (WAVE6_EXECUTION_BRIEF §4 "W6-X"; roadmap §M16 step 4 and the Rollback row; brief §1 C12, C14; §2 T6, T8; D-W6-13)
 * — the authoring-outage and rollback proof, end to end, on W6-X1's {@link WaveSixPipelineHarness} (used UNCHANGED:
 * containers, the {@code KillableTcpProxy}, relays + owner routes, fixtures, {@code drain} / {@code materialize} /
 * {@code serve}). This class holds only the scenarios, in three groups, each on its OWN fresh harness (no restart):
 *
 * <ol>
 *   <li>{@link #authoringOutageKeepsServing} — drain → materialize (g1) → W6-P delivery parity CLEAN (driver {@code
 *       parity}, report {@code target/w6-evidence/delivery-parity.json}) → capture A → close the Spring context →
 *       {@code AUTHORING.stop()} → capture B: A ≡ B byte for byte, {@code /health/ready} 200, bounded latency. Precondition:
 *       content-api never reached AUTHORING (no proxy client and no {@code pg_stat_activity} session with a content-api
 *       application name). NEGATIVE CONTROL: a second content-api with W6-X0's {@code coupleToAuthoring} answers its coupled
 *       route 200 before the kill and NOT after it, while its legacy routes stay 200. BITE: stop the serving content-api,
 *       remove the generations root, start it again → readiness 503 and no legacy or delivery route answers 2xx (never an
 *       empty catalog);
 *   <li>{@link #authoringStallKeepsServing} — drain → materialize (g1) → capture A → proxy stall mode → capture B ≡ A,
 *       bounded latency (a JDBC probe through the stalled proxy times out, so the stall is real);
 *   <li>{@link #materializerDownAndRollback} — drain → materialize (g1) → capture A → a REAL authored QB publish with no
 *       materializer running → drain → still g1 (on disk and served; capture ≡ A) → materialize → g2 (exactly one new secure
 *       {@code learner_question}, public entries unchanged) → CLI rollback → the served manifest ETag returns to g1 within
 *       the bounded wait, pointer {@code pinned}, capture ≡ A; the materializer refuses with exit 4; every public artifact of
 *       g1 / g2 still 200; the g2 {@code learner_question} key 404 before and after the rollback; CLI {@code list} shows
 *       both generations sealed and verified.
 * </ol>
 *
 * <p>No scenario inserts a publication by SQL (W6-X1 rule): g2 comes only from {@link
 * WaveSixPipelineHarness#publishQuestion(String)}. Capture JSON files go to the git-ignored {@code
 * platform-app/target/w6-evidence/} (W6-G's {@code collect-evidence.ts} indexes them). Fails, never skips (Docker, node,
 * tsx are prerequisites).
 */
class WaveSixAuthoringOutageIT {

  private static final ObjectMapper JSON = new ObjectMapper();
  private static final HttpClient HTTP = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build();

  /** Per-request latency bound while authoring is down or stalled (local, in-memory serving; generous for a loaded host). */
  static final Duration LATENCY_BOUND = Duration.ofSeconds(3);
  /** The bounded wait for a poll-driven repoint ({@code serve} polls every 200 ms; brief §4 W6-X Group 3). */
  static final Duration REPOINT_BOUND = Duration.ofSeconds(10);
  private static final Duration CAPTURE_BOUND = Duration.ofMinutes(5);
  private static final Duration PARITY_BOUND = Duration.ofMinutes(6);
  private static final Duration ROLLBACK_BOUND = Duration.ofMinutes(3);
  private static final Duration CLI_BOUND = Duration.ofMinutes(2);
  private static final Duration REQUEST_TIMEOUT = Duration.ofSeconds(30);

  /** The Stage-1 credential the W6-X0 {@code serve} registers for caller {@code core} (A's {@code legacy-output.ts}). */
  private static final String GOLDEN_CALLER_ID = "core";
  private static final String GOLDEN_CALLER_SECRET = "w6-golden-synthetic-core-to-content-credential";
  private static final String INTERNAL_GAME_PATH = "/v1/internal/game/question-sets";
  /** Every content-api application name starts with this (the coupled negative control is the only one with a DB client). */
  private static final String CONTENT_API_APPLICATION_PREFIX = "kpss-content-api";

  /** Sample routes timed against {@link #LATENCY_BOUND} after the kill / stall. */
  private static final List<String> LATENCY_SAMPLES =
      List.of("/health/ready", "/v1/meta", "/v1/content/version", "/v1/content/catalog", "/v1/subjects", "/v1/content/manifest");

  // ===================================================================================================================
  // Group 1 — outage
  // ===================================================================================================================

  @Test
  void authoringOutageKeepsServing(@TempDir Path work) throws Exception {
    try (WaveSixPipelineHarness h = WaveSixPipelineHarness.start(work)) {
      Path root = h.generationsRoot();
      h.drain();
      MaterializeResult g1 = materializeG1(h, root);

      // W6-P: the published set ≡ the delivery-ready set of g1 (the report is gate evidence, collected by W6-G)
      JsonNode parity = runParity(h, root);
      assertThat(parity.get("exitCode").asInt()).as("W6-P delivery parity exit code: %s", parity).isZero();
      assertThat(parity.get("status").asText()).isEqualTo("CLEAN");
      JsonNode report = JSON.readTree(Files.readAllBytes(evidenceFile("delivery-parity.json")));
      assertThat(report.get("status").asText()).as("delivery-parity.json status").isEqualTo("CLEAN");

      ContentApi api = h.serve(root);
      assertServedGeneration(api, g1.generationId());
      Capture a = capture(api, "outage-capture-A.json");
      assertThat(a.publicArtifacts()).as("capture A holds the public artifacts of g1").isPositive();
      assertThat(a.contentVersionLookups()).as("capture A holds the KE content-version lookups of g1").isPositive();

      // precondition: the serving content-api never reached AUTHORING (it has no database client at all)
      assertContentApiNeverReachedAuthoring(h, true, false);

      // negative control, started while AUTHORING is up
      ContentApi coupled = h.serveCoupled(root);
      HttpResponse<String> coupledBefore = get(coupled.baseUrl() + WaveSixPipelineHarness.COUPLED_ROUTE);
      assertThat(coupledBefore.statusCode()).as("coupled route with AUTHORING up: %s", coupledBefore.body()).isEqualTo(200);
      assertThat(h.proxy().connectionsFrom(WaveSixPipelineHarness.COUPLED_APPLICATION_NAME))
          .as("the negative control reached AUTHORING through the proxy")
          .isPositive();

      // the outage: Spring KE/QB down (context closed) and the AUTHORING database stopped
      h.context().close();
      h.authoring().stop();
      assertThat(h.authoring().isRunning()).as("AUTHORING is stopped").isFalse();

      Capture b = capture(api, "outage-capture-B.json");
      assertSameCapture(a, b, "outage");
      assertWithinLatency(api, "outage");
      assertThat(getStatus(api.baseUrl() + "/health/ready")).as("readiness during the outage").isEqualTo(200);
      assertContentApiNeverReachedAuthoring(h, false, true);

      // negative control: the coupled route fails without AUTHORING; its store-backed legacy routes keep serving
      HttpResponse<String> coupledAfter = get(coupled.baseUrl() + WaveSixPipelineHarness.COUPLED_ROUTE);
      assertThat(coupledAfter.statusCode()).as("coupled route after the kill must fail: %s", coupledAfter.body()).isNotEqualTo(200);
      for (String path : List.of("/v1/content/catalog", "/v1/subjects", "/v1/content/version", "/v1/content/manifest")) {
        assertThat(getStatus(coupled.baseUrl() + path)).as("negative control legacy/delivery route %s after the kill", path).isEqualTo(200);
      }

      // bite: without its generation store content-api must NOT serve (a generation is loaded and verified into memory, so
      // deleting files under a running process proves nothing — restart it on a removed root)
      coupled.close();
      api.close();
      assertThat(api.isAlive()).as("the serving content-api stopped").isFalse();
      deleteRecursively(root);
      assertThat(Files.exists(root)).isFalse();
      ContentApi bitten = h.serve(root);
      assertThat(getStatus(bitten.baseUrl() + "/health/ready")).as("readiness on a removed root").isEqualTo(503);
      assertThat(getStatus(bitten.baseUrl() + "/v1/content/catalog")).as("never an empty catalog").isEqualTo(503);
      assertThat(getStatus(bitten.baseUrl() + "/v1/content/manifest")).as("no manifest without a generation").isEqualTo(503);
      List<String> answered = new ArrayList<>();
      for (String path : probePaths(a)) {
        int status = getStatus(bitten.baseUrl() + path);
        if (status >= 200 && status <= 299) {
          answered.add(path + " -> " + status);
        }
      }
      int game = postInternalGame(bitten.baseUrl(), a.json().get("legacy").get("internalGame").get(0).get("request"));
      if (game >= 200 && game <= 299) {
        answered.add("POST " + INTERNAL_GAME_PATH + " -> " + game);
      }
      assertThat(answered).as("no legacy or delivery route answers 2xx without a generation store").isEmpty();
      bitten.close();
    }
  }

  // ===================================================================================================================
  // Group 2 — stall
  // ===================================================================================================================

  @Test
  void authoringStallKeepsServing(@TempDir Path work) throws Exception {
    try (WaveSixPipelineHarness h = WaveSixPipelineHarness.start(work)) {
      Path root = h.generationsRoot();
      h.drain();
      MaterializeResult g1 = materializeG1(h, root);
      ContentApi api = h.serve(root);
      assertServedGeneration(api, g1.generationId());
      Capture a = capture(api, "stall-capture-A.json");
      assertContentApiNeverReachedAuthoring(h, true, false);

      h.proxy().stall();
      assertThat(h.proxy().isStalled()).isTrue();
      // the stall is real: a fresh JDBC login through the proxy never completes
      String probeUrl = h.proxy().jdbcUrl(h.authoringDatabase(), "kpss-w6x-stall-probe") + "&loginTimeout=3";
      long probeStart = System.nanoTime();
      assertThatThrownBy(() -> DriverManager.getConnection(probeUrl, h.authoring().getUsername(), h.authoring().getPassword()).close())
          .as("a JDBC login through the stalled proxy must time out")
          .isInstanceOf(SQLException.class);
      assertThat(Duration.ofNanos(System.nanoTime() - probeStart)).as("the stall probe ended by its own login timeout").isLessThan(Duration.ofSeconds(30));

      Capture b = capture(api, "stall-capture-B.json");
      assertSameCapture(a, b, "stall");
      assertWithinLatency(api, "stall");
      assertThat(getStatus(api.baseUrl() + "/health/ready")).as("readiness during the stall").isEqualTo(200);
      assertContentApiNeverReachedAuthoring(h, false, false);

      // release every connection the stall holds so the context closes promptly (the kill is terminal; the harness ends)
      h.proxy().kill();
    }
  }

  // ===================================================================================================================
  // Group 3 — materializer down + rollback
  // ===================================================================================================================

  @Test
  void materializerDownAndRollback(@TempDir Path work) throws Exception {
    try (WaveSixPipelineHarness h = WaveSixPipelineHarness.start(work)) {
      Path root = h.generationsRoot();
      h.drain();
      MaterializeResult g1 = materializeG1(h, root);
      JsonNode g1Manifest = WaveSixPipelineHarness.currentManifest(root);
      ContentApi api = h.serve(root);
      assertServedGeneration(api, g1.generationId());
      HttpResponse<String> servedG1 = get(api.baseUrl() + "/v1/content/manifest");
      assertThat(servedG1.statusCode()).isEqualTo(200);
      Capture a = capture(api, "rollback-capture-A.json");

      // a REAL authored publication while no materializer runs: nothing appears
      UUID published = h.publishQuestion("w6x-rollback-1");
      h.drain();
      assertThat(WaveSixPipelineHarness.currentManifest(root).get("generationSequence").asInt())
          .as("without the materializer the pointer stays on g1")
          .isEqualTo(1);
      assertServedGeneration(api, g1.generationId());
      Capture held = capture(api, "rollback-capture-held.json");
      assertSameCapture(a, held, "materializer down");

      // the materializer runs → g2
      MaterializeResult g2 = h.materialize(root);
      assertThat(g2.exitCode()).as("materialize after the authored publish").isZero();
      JsonNode g2Manifest = WaveSixPipelineHarness.currentManifest(root);
      assertThat(g2Manifest.get("generationSequence").asInt()).isEqualTo(2);
      assertThat(g2.generationId()).isEqualTo(WaveSixPipelineHarness.currentGenerationId(root));
      Map<String, JsonNode> q1 = byLogicalKey(g1Manifest, "learner_question");
      Map<String, JsonNode> q2 = byLogicalKey(g2Manifest, "learner_question");
      List<JsonNode> added = q2.entrySet().stream().filter(x -> !q1.containsKey(x.getKey())).map(Map.Entry::getValue).toList();
      assertThat(q2.keySet()).containsAll(q1.keySet());
      assertThat(added).as("g2 adds exactly one learner_question").hasSize(1);
      JsonNode fresh = added.get(0);
      assertThat(fresh.get("sourceVersionId").asText()).isEqualTo(published.toString());
      assertThat(fresh.get("visibility").asText()).isEqualTo("secure");
      assertThat(fresh.get("status").asText()).isEqualTo("READY");
      String freshKey = fresh.get("artifactKey").asText();
      assertThat(publicEntries(g2Manifest)).as("public entry set unchanged g1 → g2").isEqualTo(publicEntries(g1Manifest));

      awaitManifestEtag(api, g2.generationId());
      assertThat(getStatus(api.baseUrl() + "/v1/content/artifacts/" + freshKey))
          .as("the g2 learner_question key is secure (404) before the rollback")
          .isEqualTo(404);

      // rollback to g1 through the operator CLI (W6-E)
      ObjectNode rb = JSON.createObjectNode();
      rb.put("generationsRoot", root.toAbsolutePath().toString());
      JsonNode rolled = CrossRuntimeNode.runOnce(WaveSixPipelineHarness.DRIVER, "rollback", rb.toString(), ROLLBACK_BOUND);
      assertThat(rolled.get("exitCode").asInt()).as("rollback exit code").isZero();
      JsonNode pointer = WaveSixPipelineHarness.pointer(root);
      assertThat(pointer.get("generationSequence").asInt()).isEqualTo(1);
      assertThat(pointer.get("pinned").asBoolean()).as("the rollback pins the pointer").isTrue();
      assertThat(WaveSixPipelineHarness.currentGenerationId(root)).isEqualTo(g1.generationId());

      awaitManifestEtag(api, g1.generationId());
      HttpResponse<String> servedAfter = get(api.baseUrl() + "/v1/content/manifest");
      assertThat(servedAfter.statusCode()).isEqualTo(200);
      assertThat(servedAfter.headers().firstValue("etag")).hasValue(servedG1.headers().firstValue("etag").orElseThrow());
      JsonNode before = JSON.readTree(servedG1.body());
      JsonNode after = JSON.readTree(servedAfter.body());
      assertThat(after.get("generationId")).as("served generationId reverts to g1").isEqualTo(before.get("generationId"));
      assertThat(after.get("entries")).as("served entry list reverts to g1").isEqualTo(before.get("entries"));
      Capture back = capture(api, "rollback-capture-after-rollback.json");
      assertSameCapture(a, back, "after rollback");

      // the hold: the materializer refuses while pinned
      MaterializeResult refused = h.materialize(root);
      assertThat(refused.exitCode()).as("materializer on a pinned pointer").isEqualTo(4);
      assertThat(refused.generationId()).isNull();
      assertThat(WaveSixPipelineHarness.currentManifest(root).get("generationSequence").asInt()).isEqualTo(1);

      // every public artifact of g1 and g2 (the same set) still serves; the g2 secure key stays 404
      Set<String> publicKeys = new TreeSet<>(publicArtifactKeys(g1Manifest));
      assertThat(publicArtifactKeys(g2Manifest)).as("g1 and g2 share one public artifact set").isEqualTo(publicKeys);
      assertThat(publicKeys).isNotEmpty();
      for (String key : publicKeys) {
        assertThat(getStatus(api.baseUrl() + "/v1/content/artifacts/" + key)).as("public artifact %s after the rollback", key).isEqualTo(200);
      }
      assertThat(getStatus(api.baseUrl() + "/v1/content/artifacts/" + freshKey))
          .as("the g2 learner_question key is secure (404) after the rollback")
          .isEqualTo(404);

      // both generations stay on disk, sealed and verifiable (nothing is deleted, T8)
      JsonNode list = runGenerationCliList(root);
      assertThat(list.get("ok").asBoolean()).isTrue();
      Map<Integer, JsonNode> generations = new TreeMap<>();
      list.get("generations").forEach(g -> generations.put(g.get("generationSequence").asInt(), g));
      for (int seq : new int[] {1, 2}) {
        JsonNode g = generations.get(seq);
        assertThat(g).as("CLI list shows generation %d", seq).isNotNull();
        assertThat(g.get("sealed").asBoolean()).as("generation %d sealed", seq).isTrue();
        assertThat(g.get("verified").asBoolean()).as("generation %d verifies", seq).isTrue();
      }
      assertThat(generations.get(1).get("generationId").asText()).isEqualTo(g1.generationId());
      assertThat(generations.get(1).get("current").asBoolean()).as("g1 is current").isTrue();
      assertThat(generations.get(2).get("generationId").asText()).isEqualTo(g2.generationId());
      assertThat(generations.get(2).get("current").asBoolean()).isFalse();
    }
  }

  // ===================================================================================================================
  // helpers
  // ===================================================================================================================

  private static MaterializeResult materializeG1(WaveSixPipelineHarness h, Path root) {
    MaterializeResult g1 = h.materialize(root);
    assertThat(g1.exitCode()).as("first materialize").isZero();
    assertThat(WaveSixPipelineHarness.currentManifest(root).get("generationSequence").asInt()).isEqualTo(1);
    assertThat(g1.generationId()).isEqualTo(WaveSixPipelineHarness.currentGenerationId(root));
    return g1;
  }

  private static JsonNode runParity(WaveSixPipelineHarness h, Path root) throws IOException {
    Path out = evidenceFile("delivery-parity.json");
    Files.deleteIfExists(out);
    ObjectNode cfg = JSON.createObjectNode();
    cfg.put("backboneUrl", h.backboneNodeUrl());
    cfg.put("generationsRoot", root.toAbsolutePath().toString());
    cfg.put("out", out.toString());
    cfg.put("timeoutMs", PARITY_BOUND.toMillis() - 30_000);
    return CrossRuntimeNode.runOnce(WaveSixPipelineHarness.DRIVER, "parity", cfg.toString(), PARITY_BOUND);
  }

  /** One W6-X0 {@code capture} of a running content-api, written to {@code target/w6-evidence/<fileName>}. */
  record Capture(String fileName, String sha256, byte[] bytes, JsonNode json, int publicArtifacts, int contentVersionLookups) {}

  private static Capture capture(ContentApi api, String fileName) throws IOException {
    Path out = evidenceFile(fileName);
    Files.deleteIfExists(out);
    ObjectNode cfg = JSON.createObjectNode();
    cfg.put("baseUrl", api.baseUrl());
    cfg.put("out", out.toString());
    JsonNode r = CrossRuntimeNode.runOnce(WaveSixPipelineHarness.DRIVER, "capture", cfg.toString(), CAPTURE_BOUND);
    assertThat(r.get("internalGameAuthFailures").asInt()).as("%s: internal-game 401/403", fileName).isZero();
    assertThat(r.get("internalGameCases").asInt()).as("%s: internal-game cases", fileName).isPositive();
    assertThat(r.get("manifestStatus").asInt()).as("%s: manifest status", fileName).isEqualTo(200);
    byte[] bytes = Files.readAllBytes(out);
    assertThat(sha256Hex(bytes)).as("%s: the result sha256 is the file's", fileName).isEqualTo(r.get("sha256").asText());
    return new Capture(fileName, r.get("sha256").asText(), bytes, JSON.readTree(bytes), r.get("publicArtifacts").asInt(), r.get("contentVersionLookups").asInt());
  }

  private static void assertSameCapture(Capture expected, Capture actual, String phase) {
    assertThat(actual.sha256()).as("%s: %s ≡ %s (sha256)", phase, actual.fileName(), expected.fileName()).isEqualTo(expected.sha256());
    assertThat(actual.bytes()).as("%s: %s ≡ %s byte for byte", phase, actual.fileName(), expected.fileName()).isEqualTo(expected.bytes());
  }

  private static void assertWithinLatency(ContentApi api, String phase) throws Exception {
    for (String path : LATENCY_SAMPLES) {
      long start = System.nanoTime();
      int status = getStatus(api.baseUrl() + path);
      Duration took = Duration.ofNanos(System.nanoTime() - start);
      assertThat(status).as("%s: %s", phase, path).isEqualTo(200);
      assertThat(took).as("%s: latency of %s", phase, path).isLessThanOrEqualTo(LATENCY_BOUND);
    }
  }

  /**
   * The SERVING content-api holds no database client: no proxy client and (while AUTHORING is up) no {@code
   * pg_stat_activity} session carries a content-api application name — other than the negative control's own {@link
   * WaveSixPipelineHarness#COUPLED_APPLICATION_NAME} once it has deliberately been started ({@code coupledStarted}) —
   * while the platform's own sessions are visible (the query is not vacuous).
   */
  private static void assertContentApiNeverReachedAuthoring(WaveSixPipelineHarness h, boolean authoringUp, boolean coupledStarted)
      throws SQLException {
    Map<String, Integer> clients = h.proxy().connectionsByClient();
    assertThat(
            clients.keySet().stream()
                .filter(k -> k.startsWith(CONTENT_API_APPLICATION_PREFIX))
                .filter(k -> !(coupledStarted && k.equals(WaveSixPipelineHarness.COUPLED_APPLICATION_NAME)))
                .toList())
        .as("proxy clients with a content-api application name (all clients: %s)", clients)
        .isEmpty();
    assertThat(h.proxy().connectionsFrom(WaveSixPipelineHarness.PLATFORM_APPLICATION_NAME)).as("the platform reached AUTHORING via the proxy").isPositive();
    if (authoringUp) {
      String exclude = coupledStarted ? " AND application_name <> '" + WaveSixPipelineHarness.COUPLED_APPLICATION_NAME + "'" : "";
      assertThat(h.authoringCount("SELECT count(*) FROM pg_stat_activity WHERE application_name LIKE '" + CONTENT_API_APPLICATION_PREFIX + "%'" + exclude))
          .as("pg_stat_activity sessions with a content-api application name")
          .isZero();
      assertThat(h.authoringCount("SELECT count(*) FROM pg_stat_activity WHERE application_name = '" + WaveSixPipelineHarness.PLATFORM_APPLICATION_NAME + "'"))
          .as("the platform's own sessions are visible in pg_stat_activity")
          .isPositive();
    }
  }

  private static void assertServedGeneration(ContentApi api, String generationId) throws Exception {
    awaitManifestEtag(api, generationId);
    HttpResponse<String> version = get(api.baseUrl() + "/v1/content/version");
    assertThat(version.statusCode()).isEqualTo(200);
    assertThat(JSON.readTree(version.body()).get("generationId").asText()).isEqualTo(generationId);
  }

  /** Polls {@code /v1/content/manifest} until its ETag is {@code "<generationId>"} (bounded by {@link #REPOINT_BOUND}). */
  private static void awaitManifestEtag(ContentApi api, String generationId) throws Exception {
    String expected = "\"" + generationId + "\"";
    long deadline = System.nanoTime() + REPOINT_BOUND.toNanos();
    String last = "";
    while (true) {
      HttpResponse<String> r = get(api.baseUrl() + "/v1/content/manifest");
      last = r.statusCode() + " " + r.headers().firstValue("etag").orElse("<no etag>");
      if (r.statusCode() == 200 && expected.equals(r.headers().firstValue("etag").orElse(null))) {
        return;
      }
      if (System.nanoTime() > deadline) {
        throw new AssertionError("the served manifest did not reach " + expected + " within " + REPOINT_BOUND + " (last: " + last + ")");
      }
      Thread.sleep(100);
    }
  }

  /** Every GET path capture A answered: the legacy public matrix, the manifest, every public artifact and KE lookup. */
  private static List<String> probePaths(Capture a) {
    List<String> paths = new ArrayList<>();
    a.json().get("legacy").get("public").forEach(c -> paths.add(c.get("path").asText()));
    JsonNode delivery = a.json().get("delivery");
    paths.add(delivery.get("manifest").get("path").asText());
    delivery.get("artifacts").forEach(c -> paths.add(c.get("path").asText()));
    delivery.get("contentVersions").forEach(c -> paths.add(c.get("path").asText()));
    assertThat(paths).as("bite probe paths").hasSizeGreaterThan(10);
    return paths;
  }

  private static int postInternalGame(String baseUrl, JsonNode request) throws Exception {
    HttpRequest req =
        HttpRequest.newBuilder(URI.create(baseUrl + INTERNAL_GAME_PATH))
            .timeout(REQUEST_TIMEOUT)
            .header("Content-Type", "application/json")
            .header("x-service-caller", GOLDEN_CALLER_ID)
            .header("x-service-auth", GOLDEN_CALLER_SECRET)
            .POST(HttpRequest.BodyPublishers.ofString(request.toString()))
            .build();
    return HTTP.send(req, HttpResponse.BodyHandlers.discarding()).statusCode();
  }

  private static Map<String, JsonNode> byLogicalKey(JsonNode manifest, String kind) {
    Map<String, JsonNode> out = new TreeMap<>();
    for (JsonNode e : manifest.get("entries")) {
      if (e.get("artifactKind").asText().equals(kind)) {
        out.put(e.get("logicalKey").asText(), e);
      }
    }
    return out;
  }

  /** Every public entry, keyed by (kind, logicalKey), as its full JSON. */
  private static Map<String, String> publicEntries(JsonNode manifest) {
    Map<String, String> out = new TreeMap<>();
    for (JsonNode e : manifest.get("entries")) {
      if (e.get("visibility").asText().equals("public")) {
        out.put(e.get("artifactKind").asText() + "/" + e.get("logicalKey").asText(), e.toString());
      }
    }
    return out;
  }

  private static Set<String> publicArtifactKeys(JsonNode manifest) {
    Set<String> out = new TreeSet<>();
    for (JsonNode e : manifest.get("entries")) {
      if (e.get("visibility").asText().equals("public") && e.get("status").asText().equals("READY") && e.hasNonNull("artifactKey")) {
        out.add(e.get("artifactKey").asText());
      }
    }
    return out;
  }

  /** W6-E's operator CLI {@code list} on {@code root} (a child process with the OS variables and the root only). */
  private static JsonNode runGenerationCliList(Path root) throws Exception {
    Path repo = CrossRuntimeNode.repoRoot();
    ProcessBuilder pb =
        new ProcessBuilder(
                "node",
                repo.resolve("node_modules/tsx/dist/cli.mjs").toString(),
                repo.resolve("services/content-api/src/delivery-generation-cli.ts").toString(),
                "list")
            .directory(repo.toFile());
    Map<String, String> env = pb.environment();
    Map<String, String> keep = new TreeMap<>(String.CASE_INSENSITIVE_ORDER);
    for (String key : List.of("PATH", "PATHEXT", "SystemRoot", "windir", "ComSpec", "TEMP", "TMP", "TMPDIR", "HOME", "USERPROFILE", "APPDATA", "LOCALAPPDATA")) {
      env.entrySet().stream().filter(x -> x.getKey().equalsIgnoreCase(key)).forEach(x -> keep.put(x.getKey(), x.getValue()));
    }
    env.clear();
    env.putAll(keep);
    env.put("CONTENT_GENERATIONS_DIR", root.toAbsolutePath().toString());
    Process p = pb.start();
    p.getOutputStream().close();
    CompletableFuture<String> out = CompletableFuture.supplyAsync(() -> readAll(p.getInputStream()));
    CompletableFuture<String> err = CompletableFuture.supplyAsync(() -> readAll(p.getErrorStream()));
    if (!p.waitFor(CLI_BOUND.toMillis(), TimeUnit.MILLISECONDS)) {
      p.destroyForcibly();
      throw new AssertionError("delivery-generation-cli list did not finish within " + CLI_BOUND);
    }
    String stdout = out.get(10, TimeUnit.SECONDS);
    String stderr = err.get(10, TimeUnit.SECONDS);
    assertThat(p.exitValue()).as("delivery-generation-cli list exit code (stderr: %s)", stderr).isZero();
    String line = stdout.lines().filter(l -> l.startsWith("{")).reduce((x, y) -> y).orElseThrow(() -> new AssertionError("list printed no JSON line: " + stdout));
    return JSON.readTree(line);
  }

  private static String readAll(InputStream in) {
    try (in) {
      ByteArrayOutputStream buf = new ByteArrayOutputStream();
      in.transferTo(buf);
      return buf.toString(StandardCharsets.UTF_8);
    } catch (IOException e) {
      throw new UncheckedIOException(e);
    }
  }

  private static Path evidenceFile(String name) throws IOException {
    Path dir = CrossRuntimeNode.repoRoot().resolve("services/spring-platform/platform-app/target/w6-evidence");
    Files.createDirectories(dir);
    return dir.resolve(name);
  }

  /** Deletes {@code root} and everything under it; retries briefly while a just-stopped Node child releases handles. */
  private static void deleteRecursively(Path root) throws Exception {
    long deadline = System.nanoTime() + Duration.ofSeconds(15).toNanos();
    while (true) {
      try (Stream<Path> files = Files.walk(root)) {
        for (Path p : files.sorted(Comparator.reverseOrder()).toList()) {
          Files.deleteIfExists(p);
        }
        return;
      } catch (IOException | UncheckedIOException e) {
        if (System.nanoTime() > deadline) {
          throw e;
        }
        Thread.sleep(250);
      }
    }
  }

  private static HttpResponse<String> get(String url) throws Exception {
    return HTTP.send(HttpRequest.newBuilder(URI.create(url)).timeout(REQUEST_TIMEOUT).GET().build(), HttpResponse.BodyHandlers.ofString());
  }

  private static int getStatus(String url) throws Exception {
    return HTTP.send(HttpRequest.newBuilder(URI.create(url)).timeout(REQUEST_TIMEOUT).GET().build(), HttpResponse.BodyHandlers.discarding()).statusCode();
  }

  /** sha256 hex (the harness's own helper is package-private to its support package). */
  private static String sha256Hex(byte[] bytes) {
    try {
      return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
    } catch (NoSuchAlgorithmException e) {
      throw new IllegalStateException(e);
    }
  }
}

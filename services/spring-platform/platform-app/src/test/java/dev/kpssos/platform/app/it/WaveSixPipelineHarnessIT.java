package dev.kpssos.platform.app.it;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.platform.app.it.support.WaveSixPipelineHarness;
import dev.kpssos.platform.app.it.support.WaveSixPipelineHarness.ContentApi;
import dev.kpssos.platform.app.it.support.WaveSixPipelineHarness.MaterializeResult;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.file.Path;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/**
 * W6-X1 smoke (WAVE6_EXECUTION_BRIEF §4 "W6-X1"): the whole Wave 6 publication pipeline on {@link WaveSixPipelineHarness}
 * — real Spring KE + QB on PostgreSQL 17 behind the KillableTcpProxy, the W6-R relays into a real backbone, the W6-S / W6-T
 * owner routes, the W6-M materializer and a W6-D/E/F content-api, the last two as Node children through the W6-X0
 * driver.
 *
 * <ol>
 *   <li>drain → materialize → exit 0 and g1 sealed with ≥ 1 READY {@code ke_content_version} and 487 secure {@code
 *       learner_question} entries (READY, or HELD with a reason), no public {@code learner_question};
 *   <li>a second materialize → exit 2 (nothing new);
 *   <li>the served {@code /v1/content/manifest} lists the KE entries and no secure entry;
 *   <li>the negative-control content-api's coupled route answers 200 while AUTHORING is up, through the proxy (so the
 *       {@code serveCoupled} API is exercised before W6-X);
 *   <li>{@code publishQuestion} (a REAL authored QB publish) → drain → materialize → exit 0, g2 sealed with exactly one new
 *       secure {@code learner_question} entry whose {@code sourceVersionId} is the returned id, public entries equal to
 *       g1's.
 * </ol>
 *
 * <p>Fails, never skips (Docker, node, tsx are prerequisites). No publication is inserted by SQL.
 */
class WaveSixPipelineHarnessIT {

  private static final ObjectMapper JSON = new ObjectMapper();
  private static final HttpClient HTTP = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build();

  @Test
  void thePublicationPipelineMaterializesServesAndPicksUpARealAuthoredPublish(@TempDir Path work) throws Exception {
    try (WaveSixPipelineHarness h = WaveSixPipelineHarness.start(work)) {
      Path root = h.generationsRoot();
      JsonNode g0 = WaveSixPipelineHarness.currentManifest(root);
      assertThat(g0.get("generationSequence").asInt()).isZero();
      assertThat(h.proxy().connectionsFrom(WaveSixPipelineHarness.PLATFORM_APPLICATION_NAME))
          .as("the platform-app reaches AUTHORING through the proxy")
          .isPositive();

      // 1. drain → materialize → g1
      h.drain();
      MaterializeResult first = h.materialize(root);
      assertThat(first.exitCode()).as("first materialize").isZero();
      JsonNode g1 = WaveSixPipelineHarness.currentManifest(root);
      assertThat(g1.get("generationSequence").asInt()).isEqualTo(1);
      assertThat(first.generationId()).isEqualTo(WaveSixPipelineHarness.currentGenerationId(root));
      assertThat(g1.get("origin").asText()).isEqualTo("MATERIALIZED");

      List<JsonNode> keReady = entries(g1, "ke_content_version", "READY");
      assertThat(keReady).as("READY ke_content_version entries").isNotEmpty();
      for (JsonNode e : keReady) {
        assertThat(e.get("visibility").asText()).isEqualTo("public");
      }
      List<JsonNode> questions = entries(g1, "learner_question", null);
      assertThat(questions).as("one learner_question entry per baseline version").hasSize(WaveSixPipelineHarness.POOL_QUESTIONS);
      for (JsonNode e : questions) {
        assertThat(e.get("visibility").asText()).as("learner_question %s", e.get("logicalKey")).isEqualTo("secure");
        String status = e.get("status").asText();
        assertThat(status).isIn("READY", "HELD");
        if (status.equals("HELD")) {
          assertThat(e.get("heldReason").asText()).as("a HELD entry names its reason").isNotBlank();
        }
      }

      // 2. nothing new → exit 2, no new generation
      MaterializeResult second = h.materialize(root);
      assertThat(second.exitCode()).as("second materialize (nothing new)").isEqualTo(2);
      assertThat(second.generationId()).isNull();
      assertThat(WaveSixPipelineHarness.currentManifest(root).get("generationSequence").asInt()).isEqualTo(1);

      // 3. the served public manifest: the KE entries, no secure entry
      try (ContentApi api = h.serve(root)) {
        HttpResponse<String> manifest = get(api.baseUrl() + "/v1/content/manifest");
        assertThat(manifest.statusCode()).isEqualTo(200);
        JsonNode served = JSON.readTree(manifest.body());
        List<String> servedKe = new ArrayList<>();
        for (JsonNode e : served.get("entries")) {
          String kind = e.get("artifactKind").asText();
          assertThat(kind).as("no secure kind on the public manifest").isNotIn("learner_question", "secure_game_pool");
          if (e.has("visibility")) {
            assertThat(e.get("visibility").asText()).isEqualTo("public");
          }
          if (kind.equals("ke_content_version")) {
            servedKe.add(e.get("logicalKey").asText());
          }
        }
        assertThat(servedKe).containsAll(keReady.stream().map(e -> e.get("logicalKey").asText()).toList());
        HttpResponse<String> version = get(api.baseUrl() + "/v1/content/version");
        assertThat(JSON.readTree(version.body()).get("generationId").asText()).isEqualTo(first.generationId());
      }

      // 4. the negative control's coupled route works while AUTHORING is up (through the proxy)
      int coupledBefore = h.proxy().connectionsFrom(WaveSixPipelineHarness.COUPLED_APPLICATION_NAME);
      try (ContentApi coupled = h.serveCoupled(root)) {
        HttpResponse<String> catalog = get(coupled.baseUrl() + WaveSixPipelineHarness.COUPLED_ROUTE);
        assertThat(catalog.statusCode()).as("coupled route with AUTHORING up: %s", catalog.body()).isEqualTo(200);
        assertThat(JSON.readTree(catalog.body()).has("subjects")).isTrue();
      }
      assertThat(h.proxy().connectionsFrom(WaveSixPipelineHarness.COUPLED_APPLICATION_NAME))
          .as("the coupled client went through the proxy under its own application name")
          .isGreaterThan(coupledBefore);

      // 5. a real authored publication → g2
      UUID published = h.publishQuestion("w6x1-smoke-1");
      h.drain();
      MaterializeResult third = h.materialize(root);
      assertThat(third.exitCode()).as("materialize after the authored publish").isZero();
      JsonNode g2 = WaveSixPipelineHarness.currentManifest(root);
      assertThat(g2.get("generationSequence").asInt()).isEqualTo(2);
      assertThat(third.generationId()).isEqualTo(WaveSixPipelineHarness.currentGenerationId(root));

      Map<String, JsonNode> q1 = byKey(entries(g1, "learner_question", null));
      Map<String, JsonNode> q2 = byKey(entries(g2, "learner_question", null));
      assertThat(q2).hasSize(q1.size() + 1);
      assertThat(q2.keySet()).containsAll(q1.keySet());
      List<JsonNode> added = q2.entrySet().stream().filter(x -> !q1.containsKey(x.getKey())).map(Map.Entry::getValue).toList();
      assertThat(added).hasSize(1);
      JsonNode fresh = added.get(0);
      assertThat(fresh.get("sourceVersionId").asText()).isEqualTo(published.toString());
      assertThat(fresh.get("visibility").asText()).isEqualTo("secure");
      assertThat(fresh.get("status").asText()).as("the authored question is delivery-ready").isEqualTo("READY");
      assertThat(publicEntries(g2)).as("public entry set unchanged g1 → g2").isEqualTo(publicEntries(g1));
    }
  }

  private static HttpResponse<String> get(String url) throws Exception {
    return HTTP.send(HttpRequest.newBuilder(URI.create(url)).timeout(Duration.ofSeconds(30)).GET().build(), HttpResponse.BodyHandlers.ofString());
  }

  private static List<JsonNode> entries(JsonNode manifest, String kind, String status) {
    List<JsonNode> out = new ArrayList<>();
    for (JsonNode e : manifest.get("entries")) {
      if (e.get("artifactKind").asText().equals(kind) && (status == null || e.get("status").asText().equals(status))) {
        out.add(e);
      }
    }
    return out;
  }

  private static Map<String, JsonNode> byKey(List<JsonNode> entries) {
    Map<String, JsonNode> out = new TreeMap<>();
    entries.forEach(e -> out.put(e.get("logicalKey").asText(), e));
    return out;
  }

  /** Every public entry, keyed by (kind, logicalKey), as its full JSON — the "public entry set". */
  private static Map<String, String> publicEntries(JsonNode manifest) {
    Map<String, String> out = new TreeMap<>();
    for (JsonNode e : manifest.get("entries")) {
      if (e.get("visibility").asText().equals("public")) {
        out.put(e.get("artifactKind").asText() + "/" + e.get("logicalKey").asText(), e.toString());
      }
    }
    return out;
  }
}

package dev.kpssos.platform.app.bootstrap;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.platform.preparation.ConfirmedLearner;
import dev.kpssos.platform.preparation.LegacyLearnerSourceContractException;
import dev.kpssos.platform.preparation.LegacyLearnerStateDataset;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.ArrayList;
import java.util.EnumSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * Wave 3 gap S2 — {@link HttpLegacyLearnerSource} against a hermetic in-process HTTP stub of the three owners: the
 * language-neutral GOLDEN vectors of {@code migration.getLegacyLearnerStateEvidence} v1 (the same file the TypeScript
 * suite reads) merge to exactly the golden {@code confirmedLearners}; every golden rejected response fails closed; the
 * merge never emits a learner before every owner has reported up to it; transport / status failures fail closed.
 */
class HttpLegacyLearnerSourceTest {

  private static final ObjectMapper JSON = new ObjectMapper();
  private static final String CALLER = "platform-preparation";
  private static final String CREDENTIAL = "synthetic-s2-platform-credential";

  private LearnerStateOwnersStub stub;
  private HttpLegacyLearnerSource source;

  @BeforeEach
  void setUp() throws Exception {
    stub = new LearnerStateOwnersStub(CALLER, CREDENTIAL);
    source = sourceWith(CREDENTIAL);
  }

  @AfterEach
  void tearDown() {
    stub.close();
  }

  private HttpLegacyLearnerSource sourceWith(String credential) {
    return new HttpLegacyLearnerSource(
        new HttpLegacyLearnerSource.Settings(stub.baseUrls(), CALLER, credential, Duration.ofSeconds(2), Duration.ofSeconds(5)), JSON);
  }

  private static JsonNode golden() throws Exception {
    Path dir = Path.of("").toAbsolutePath();
    while (dir != null && !Files.isRegularFile(dir.resolve("contracts/conformance/migration.get-legacy-learner-state-evidence.v1.golden.json"))) {
      dir = dir.getParent();
    }
    assertThat(dir).as("located the golden vectors").isNotNull();
    return JSON.readTree(Files.readString(dir.resolve("contracts/conformance/migration.get-legacy-learner-state-evidence.v1.golden.json")));
  }

  private static HttpLegacyLearnerSource.Owner owner(String wire) {
    for (HttpLegacyLearnerSource.Owner o : HttpLegacyLearnerSource.Owner.values()) if (o.wire().equals(wire)) return o;
    return null;
  }

  private void loadGoldenModel(JsonNode golden) {
    for (JsonNode vector : golden.get("vectors")) {
      JsonNode response = vector.get("response");
      HttpLegacyLearnerSource.Owner o = owner(response.get("owner").asText());
      for (JsonNode learner : response.get("learners")) {
        List<String> labels = new ArrayList<>();
        learner.get("datasets").forEach(d -> labels.add(d.asText()));
        stub.put(o, learner.get("userId").asText(), labels.toArray(String[]::new));
      }
    }
  }

  private static Map<String, EnumSet<LegacyLearnerStateDataset>> expected(JsonNode golden) {
    Map<String, EnumSet<LegacyLearnerStateDataset>> out = new LinkedHashMap<>();
    for (JsonNode c : golden.get("confirmedLearners")) {
      EnumSet<LegacyLearnerStateDataset> set = EnumSet.noneOf(LegacyLearnerStateDataset.class);
      c.get("stateEvidence").forEach(d -> set.add(LegacyLearnerStateDataset.valueOf(d.asText())));
      out.put(c.get("userId").asText(), set);
    }
    return out;
  }

  private List<ConfirmedLearner> drain(int limit) {
    List<ConfirmedLearner> all = new ArrayList<>();
    UUID cursor = null;
    while (true) {
      List<ConfirmedLearner> page = source.page(cursor, limit);
      if (page.isEmpty()) return all;
      assertThat(page.size()).isLessThanOrEqualTo(limit);
      all.addAll(page);
      cursor = page.get(page.size() - 1).userId();
    }
  }

  private static Map<String, EnumSet<LegacyLearnerStateDataset>> asMap(List<ConfirmedLearner> learners) {
    Map<String, EnumSet<LegacyLearnerStateDataset>> out = new LinkedHashMap<>();
    for (ConfirmedLearner l : learners) out.put(l.userId().toString(), EnumSet.copyOf(l.stateEvidence()));
    return out;
  }

  @Test
  void theGoldenVectorsMergeToExactlyTheGoldenConfirmedLearners_atEveryPageSize() throws Exception {
    JsonNode golden = golden();
    loadGoldenModel(golden);
    for (int limit : new int[] {500, 3, 2, 1}) {
      List<ConfirmedLearner> merged = drain(limit);
      assertThat(asMap(merged)).as("limit %s", limit).containsExactlyEntriesOf(expected(golden));
    }
  }

  @Test
  void theWorkloadHeadersAndTheStrictQueryAreSent_andTheCredentialNeverAppearsInTheUrl() {
    stub.put(HttpLegacyLearnerSource.Owner.PROGRESS, "00000000-0000-4000-8000-0000000a0001", "STUDY_SESSIONS");
    UUID after = UUID.fromString("00000000-0000-4000-8000-000000000000");
    source.page(after, 7);
    assertThat(stub.seen()).hasSize(3);
    for (LearnerStateOwnersStub.Seen seen : stub.seen()) {
      assertThat(seen.caller()).isEqualTo(CALLER);
      assertThat(seen.credential()).isEqualTo(CREDENTIAL);
      assertThat(seen.query()).containsOnlyKeys("limit", "afterUserId").containsEntry("limit", "7").containsEntry("afterUserId", after.toString());
      assertThat(seen.query().values()).doesNotContain(CREDENTIAL);
    }
    stub.clearSeen();
    source.page(null, 3);
    assertThat(stub.seen()).allSatisfy(s -> assertThat(s.query()).containsOnlyKeys("limit"));
  }

  @Test
  void aLearnerIsNeverEmittedBeforeEverySlowerOwnerHasReportedUpToIt() {
    // progress has many learners; assessment holds a LATE label for the 3rd learner. With limit 2 the progress page is
    // full at #2, so #3 must wait for the next page — where it arrives WITH the assessment label.
    String[] ids = {"00000000-0000-4000-8000-000000000101", "00000000-0000-4000-8000-000000000102", "00000000-0000-4000-8000-000000000103"};
    for (String id : ids) stub.put(HttpLegacyLearnerSource.Owner.PROGRESS, id, "STUDY_SESSIONS");
    stub.put(HttpLegacyLearnerSource.Owner.ASSESSMENT, ids[2], "EXAMS");

    List<ConfirmedLearner> first = source.page(null, 2);
    assertThat(first).extracting(l -> l.userId().toString()).containsExactly(ids[0], ids[1]);
    List<ConfirmedLearner> second = source.page(first.get(1).userId(), 2);
    assertThat(second).singleElement().satisfies(l -> {
      assertThat(l.userId().toString()).isEqualTo(ids[2]);
      assertThat(l.stateEvidence()).containsExactlyInAnyOrder(LegacyLearnerStateDataset.STUDY_SESSIONS, LegacyLearnerStateDataset.EXAMS);
    });
    assertThat(source.page(second.get(0).userId(), 2)).isEmpty();
  }

  @Test
  void anAccountWithoutLearnerStateIsNeverAConfirmedLearner() {
    stub.put(HttpLegacyLearnerSource.Owner.PLANNER, "00000000-0000-4000-8000-0000000c0001", "TASKS");
    List<ConfirmedLearner> all = drain(10);
    assertThat(all).extracting(l -> l.userId().toString()).containsExactly("00000000-0000-4000-8000-0000000c0001");
  }

  @Test
  void everyGoldenRejectedResponseFailsClosedAsAContractViolation() throws Exception {
    JsonNode golden = golden();
    int checked = 0;
    for (JsonNode rejected : golden.get("rejectedResponses")) {
      stub.clearOverrides();
      JsonNode response = rejected.get("response");
      HttpLegacyLearnerSource.Owner served = owner(response.path("owner").asText(""));
      stub.answerRaw(served == null ? HttpLegacyLearnerSource.Owner.PROGRESS : served, JSON.writeValueAsString(response));
      assertThatThrownBy(() -> source.page(null, 500)).as(rejected.get("name").asText()).isInstanceOf(LegacyLearnerSourceContractException.class);
      checked++;
    }
    assertThat(checked).isGreaterThanOrEqualTo(12);
  }

  @Test
  void rowDataBeyondTheLabelsAnOversizedPageAndAWrongCursorFailClosed() {
    String extraKey = "{\"owner\":\"planner\",\"learners\":[{\"userId\":\"00000000-0000-4000-8000-0000000a0001\",\"datasets\":[\"TASKS\"],\"title\":\"x\"}],\"nextAfterUserId\":null}";
    String oversized = "{\"owner\":\"planner\",\"learners\":[{\"userId\":\"00000000-0000-4000-8000-0000000a0001\",\"datasets\":[\"TASKS\"]},{\"userId\":\"00000000-0000-4000-8000-0000000a0002\",\"datasets\":[\"TASKS\"]}],\"nextAfterUserId\":\"00000000-0000-4000-8000-0000000a0002\"}";
    String fullWithoutCursor = "{\"owner\":\"planner\",\"learners\":[{\"userId\":\"00000000-0000-4000-8000-0000000a0001\",\"datasets\":[\"TASKS\"]}],\"nextAfterUserId\":null}";
    String notAfterCursor = "{\"owner\":\"planner\",\"learners\":[{\"userId\":\"00000000-0000-4000-8000-0000000a0001\",\"datasets\":[\"TASKS\"]}],\"nextAfterUserId\":null}";
    String notJson = "<html>oops</html>";

    stub.answerRaw(HttpLegacyLearnerSource.Owner.PLANNER, extraKey);
    assertThatThrownBy(() -> source.page(null, 10)).isInstanceOf(LegacyLearnerSourceContractException.class);
    stub.answerRaw(HttpLegacyLearnerSource.Owner.PLANNER, oversized);
    assertThatThrownBy(() -> source.page(null, 1)).isInstanceOf(LegacyLearnerSourceContractException.class);
    stub.answerRaw(HttpLegacyLearnerSource.Owner.PLANNER, fullWithoutCursor);
    assertThatThrownBy(() -> source.page(null, 1)).isInstanceOf(LegacyLearnerSourceContractException.class);
    stub.answerRaw(HttpLegacyLearnerSource.Owner.PLANNER, notAfterCursor);
    assertThatThrownBy(() -> source.page(UUID.fromString("00000000-0000-4000-8000-0000000a0005"), 10))
        .isInstanceOf(LegacyLearnerSourceContractException.class);
    stub.answerRaw(HttpLegacyLearnerSource.Owner.PLANNER, notJson);
    assertThatThrownBy(() -> source.page(null, 10)).isInstanceOf(LegacyLearnerSourceContractException.class);
  }

  @Test
  void aNon200AnswerOrAnUnreachableOwnerFailsClosed_andAWrongCredentialIsRefusedByTheOwner() throws Exception {
    stub.answerStatus(HttpLegacyLearnerSource.Owner.ASSESSMENT, 500);
    assertThatThrownBy(() -> source.page(null, 10)).isInstanceOf(LearnerSourceUnavailableException.class);
    stub.clearOverrides();
    assertThatThrownBy(() -> sourceWith("wrong-credential").page(null, 10))
        .isInstanceOf(LearnerSourceUnavailableException.class)
        .hasMessageNotContaining("wrong-credential");

    Map<HttpLegacyLearnerSource.Owner, java.net.URI> dead = new LinkedHashMap<>(stub.baseUrls());
    try (java.net.ServerSocket probe = new java.net.ServerSocket(0)) {
      dead.put(HttpLegacyLearnerSource.Owner.PLANNER, java.net.URI.create("http://127.0.0.1:" + probe.getLocalPort()));
    }
    HttpLegacyLearnerSource unreachable =
        new HttpLegacyLearnerSource(new HttpLegacyLearnerSource.Settings(dead, CALLER, CREDENTIAL, Duration.ofSeconds(1), Duration.ofSeconds(2)), JSON);
    assertThatThrownBy(() -> unreachable.page(null, 10)).isInstanceOf(LearnerSourceUnavailableException.class);
  }

  @Test
  void settingsAreValidatedAndTheCredentialIsNeverRendered() {
    assertThatThrownBy(() -> source.page(null, 0)).isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> source.page(null, 501)).isInstanceOf(IllegalArgumentException.class);
    Map<HttpLegacyLearnerSource.Owner, java.net.URI> withQuery = new LinkedHashMap<>(stub.baseUrls());
    withQuery.put(HttpLegacyLearnerSource.Owner.PROGRESS, java.net.URI.create("http://user:pw@127.0.0.1:1"));
    assertThatThrownBy(() -> new HttpLegacyLearnerSource.Settings(withQuery, CALLER, CREDENTIAL, null, null))
        .isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> new HttpLegacyLearnerSource.Settings(stub.baseUrls(), CALLER, " ", null, null))
        .isInstanceOf(IllegalArgumentException.class);
    assertThat(new HttpLegacyLearnerSource.Settings(stub.baseUrls(), CALLER, CREDENTIAL, null, null).toString()).doesNotContain(CREDENTIAL);
  }
}

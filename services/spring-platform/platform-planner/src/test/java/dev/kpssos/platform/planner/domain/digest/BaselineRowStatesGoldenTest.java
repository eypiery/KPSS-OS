package dev.kpssos.platform.planner.domain.digest;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import dev.kpssos.platform.planner.domain.W8dRepoFiles;
import dev.kpssos.platform.planner.port.PlannerDayRow;
import dev.kpssos.platform.planner.port.PlannerTaskRow;
import dev.kpssos.platform.planner.port.TextDigest;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/**
 * W8-D — {@link BaselineRowStates} + {@link PlannerRowDigest} recompute the producer's {@code rowSha256} of EVERY row of
 * every valid response of the W8-C baseline golden ({@code planner.get-planner-baseline.v1}: T22 tokens, SMALLINT
 * extremes, oversize topic keys, raw text), and every raw free text hashes to its served digest.
 */
class BaselineRowStatesGoldenTest {

  private static final String GOLDEN = "contracts/conformance/planner.get-planner-baseline.v1.golden.json";

  @Test
  void every_valid_baseline_row_digest_recomputed() {
    JsonNode golden = W8dRepoFiles.readJson(GOLDEN);
    int days = 0;
    int tasks = 0;
    for (JsonNode resp : golden.get("validResponses")) {
      for (JsonNode learner : resp.at("/response/learners")) {
        UUID userId = UUID.fromString(learner.get("userId").textValue());
        for (JsonNode d : learner.get("days")) {
          PlannerDayRow row = day(d);
          assertThat(BaselineRowStates.of(userId, row).rowSha256()).as(d.toString()).isEqualTo(row.rowSha256());
          assertThat(BaselineRowStates.digestMatches(userId, row)).isTrue();
          assertThat(PlannerRowDigest.textDigestOrNull(row.note())).isEqualTo(row.noteDigest());
          assertThat(PlannerRowDigest.textDigestOrNull(row.editNote())).isEqualTo(row.editNoteDigest());
          days++;
        }
        for (JsonNode t : learner.get("tasks")) {
          PlannerTaskRow row = task(t);
          assertThat(BaselineRowStates.of(userId, row).rowSha256()).as(t.toString()).isEqualTo(row.rowSha256());
          assertThat(BaselineRowStates.digestMatches(userId, row)).isTrue();
          assertThat(PlannerRowDigest.textDigest(row.title())).isEqualTo(row.titleDigest());
          assertThat(PlannerRowDigest.textDigestOrNull(row.cancelNote())).isEqualTo(row.cancelNoteDigest());
          tasks++;
        }
      }
    }
    assertThat(days).isPositive();
    assertThat(tasks).isPositive();
  }

  @Test
  void a_changed_row_does_not_match_the_served_digest_bite() {
    JsonNode golden = W8dRepoFiles.readJson(GOLDEN);
    JsonNode learner = golden.at("/validResponses/0/response/learners/0");
    UUID userId = UUID.fromString(learner.get("userId").textValue());
    PlannerTaskRow t = task(learner.at("/tasks/0"));
    PlannerTaskRow changed = new PlannerTaskRow(t.taskId(), t.programDayId(), t.subjectKey(), t.topicKey(),
        t.topicKeyOversize(), t.type(), t.title(), t.titleDigest(), t.targetQuestions(), t.status(), t.carriedFromTaskId(),
        t.carryCount() + 1, t.sortOrder(), t.completedAt(), t.cancelNote(), t.cancelNoteDigest(), t.createdAt(),
        t.updatedAt(), t.rowSha256());
    assertThat(BaselineRowStates.digestMatches(userId, changed)).isFalse();
    // Another learner's id changes the digest too (userId is part of the row state).
    assertThat(BaselineRowStates.digestMatches(UUID.fromString("00000000-0000-4000-8000-000000000000"), t)).isFalse();
  }

  private static PlannerDayRow day(JsonNode d) {
    return new PlannerDayRow(
        UUID.fromString(d.get("programDayId").textValue()),
        d.get("dayDate").textValue(),
        d.get("dayNumber").intValue(),
        d.get("phase").textValue(),
        d.get("isBuffer").booleanValue(),
        d.get("isExamDay").booleanValue(),
        d.get("isRestDay").booleanValue(),
        text(d.get("note")),
        digest(d.get("noteDigest")),
        text(d.get("editNote")),
        digest(d.get("editNoteDigest")),
        text(d.get("editedAt")),
        text(d.get("closedAt")),
        d.get("createdAt").textValue(),
        d.get("updatedAt").textValue(),
        d.get("rowSha256").textValue());
  }

  private static PlannerTaskRow task(JsonNode t) {
    return new PlannerTaskRow(
        UUID.fromString(t.get("taskId").textValue()),
        UUID.fromString(t.get("programDayId").textValue()),
        text(t.get("subjectKey")),
        text(t.get("topicKey")),
        digest(t.get("topicKeyOversize")),
        t.get("type").textValue(),
        t.get("title").textValue(),
        digest(t.get("titleDigest")),
        t.get("targetQuestions").isNull() ? null : t.get("targetQuestions").intValue(),
        t.get("status").textValue(),
        t.get("carriedFromTaskId").isNull() ? null : UUID.fromString(t.get("carriedFromTaskId").textValue()),
        t.get("carryCount").intValue(),
        t.get("sortOrder").intValue(),
        text(t.get("completedAt")),
        text(t.get("cancelNote")),
        digest(t.get("cancelNoteDigest")),
        t.get("createdAt").textValue(),
        t.get("updatedAt").textValue(),
        t.get("rowSha256").textValue());
  }

  private static String text(JsonNode n) {
    return n == null || n.isNull() ? null : n.textValue();
  }

  private static TextDigest digest(JsonNode n) {
    return n == null || n.isNull() ? null : new TextDigest(n.get("sha256").textValue(), n.get("length").intValue());
  }
}

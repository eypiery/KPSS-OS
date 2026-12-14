package dev.kpssos.platform.planner.parity;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.platform.planner.port.LearnerPlannerBaseline;
import dev.kpssos.platform.planner.port.PlannerDayRow;
import dev.kpssos.platform.planner.port.PlannerLegacyValues;
import dev.kpssos.platform.planner.port.PlannerTaskRow;
import dev.kpssos.platform.planner.port.TextDigest;
import dev.kpssos.platform.planner.store.PlannerBackfillStore;
import dev.kpssos.platform.planner.store.PlannerMirrorStore.ProgramDayMirror;
import dev.kpssos.platform.planner.store.PlannerMirrorStore.TaskMirror;
import dev.kpssos.platform.planner.store.PlannerOrigin;
import dev.kpssos.platform.planner.store.PlannerParityStore;
import dev.kpssos.platform.planner.store.PlannerShadowCursorStore;
import dev.kpssos.platform.planner.store.PlannerWatermark;
import dev.kpssos.platform.planner.store.SealedDayStore;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Iterator;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

/**
 * W8-K — the Java half of the independent recomputation (WAVE8_EXECUTION_BRIEF §4 W8-K: "the TS and Java verdicts are
 * equal on 3 fixtures"). Each shared fixture ({@code /w8k/reconciliation-<name>.json}: legacy baseline learners in the
 * {@code planner.get-planner-baseline} v1 wire shape plus their Spring side — cursor, checkpoint, incidents, mirror rows,
 * sealed records, post-seal counts) is loaded into the fakes and run through the real {@link PlannerParityReconciler};
 * its checks 1-3 projection ({@link PlannerParityReport#independentProjection}) must equal {@code
 * /w8k/reconciliation-<name>.golden.json} byte for byte. The TypeScript half ({@code
 * src/test/w8-planner-reconciliation-independent.test.ts}) recomputes the same projection through {@code
 * src/lib/migration/planner/expected-planner-state.ts} from the fixture alone and must equal the same golden.
 *
 * <p>Regenerate (a reviewed change only): run with {@code -Dw8k.writeGolden=<absolute path of the w8k resource dir>}.
 */
class PlannerParityIndependentGoldenTest {

  private static final ObjectMapper JSON = new ObjectMapper();

  @ParameterizedTest
  @ValueSource(strings = {"clean", "drift", "lagging"})
  void the_java_projection_equals_the_shared_golden(String name) throws Exception {
    JsonNode fixture = JSON.readTree(resource("/w8k/reconciliation-" + name + ".json"));
    ParityTestWorld w = load(fixture);
    PlannerParityReport report = w.reconciler(LocalDate.parse(fixture.get("asOf").textValue()), 0, new ArrayList<>(), PlannerParityReconcilerTest.CORPUS).run();
    String actual = report.independentProjection();
    String target = System.getProperty("w8k.writeGolden");
    if (target != null && !target.isBlank()) {
      Files.writeString(Path.of(target, "reconciliation-" + name + ".golden.json"), actual + "\n", StandardCharsets.UTF_8);
    }
    String golden = new String(resource("/w8k/reconciliation-" + name + ".golden.json"), StandardCharsets.UTF_8).strip();
    assertThat(actual).isEqualTo(golden);
    assertThat(JSON.readTree(golden).get("verdict").textValue()).isEqualTo(expectedVerdict(name));
    assertThat(report.verdict().name()).isEqualTo(expectedVerdict(name));
  }

  private static String expectedVerdict(String name) {
    return switch (name) {
      case "clean" -> "CLEAN";
      case "drift" -> "DRIFT";
      default -> "NOT_COMPARED";
    };
  }

  static byte[] resource(String path) throws IOException {
    try (InputStream in = PlannerParityIndependentGoldenTest.class.getResourceAsStream(path)) {
      if (in == null) {
        throw new IllegalStateException("missing test resource " + path);
      }
      return in.readAllBytes();
    }
  }

  /** Loads one fixture into a fresh world. */
  static ParityTestWorld load(JsonNode fixture) {
    if (!ParityTestWorld.CONSUMER.equals(fixture.get("consumer").textValue()) || !ParityTestWorld.RUN_KEY.equals(fixture.get("runKey").textValue())) {
      throw new IllegalStateException("fixture consumer / run key differ from the test world");
    }
    ParityTestWorld w = new ParityTestWorld();
    for (JsonNode l : fixture.get("learners")) {
      JsonNode b = l.get("baseline");
      UUID user = UUID.fromString(b.get("userId").textValue());
      List<PlannerDayRow> days = new ArrayList<>();
      b.get("days").forEach(d -> days.add(day(d)));
      List<PlannerTaskRow> tasks = new ArrayList<>();
      b.get("tasks").forEach(t -> tasks.add(task(t)));
      w.legacy.put(user.toString(), new LearnerPlannerBaseline(user, days, tasks, b.get("plannerStreamPosition").longValue(),
          b.get("plannerFactStreamPosition").longValue()));

      JsonNode s = l.get("spring");
      JsonNode cursor = s.get("cursor");
      if (!cursor.isNull()) {
        w.cursor(user, cursor.get("appliedSequence").longValue(), PlannerShadowCursorStore.CursorStatus.valueOf(cursor.get("status").textValue()));
      }
      JsonNode cp = s.get("checkpoint");
      if (!cp.isNull()) {
        PlannerBackfillStore.CheckpointStatus status = PlannerBackfillStore.CheckpointStatus.valueOf(cp.get("status").textValue());
        w.checkpoints.put(user, new PlannerBackfillStore.CheckpointRow(ParityTestWorld.RUN_KEY, user, status,
            cp.get("rejectionReason").isNull() ? null : PlannerBackfillStore.RejectionReason.valueOf(cp.get("rejectionReason").textValue()),
            new PlannerWatermark(0, cp.get("plannerFactStream").longValue()), ParityTestWorld.T0, ParityTestWorld.T0,
            status == PlannerBackfillStore.CheckpointStatus.COMPLETED ? ParityTestWorld.T0 : null));
      }
      for (int i = 0; i < s.get("incidents").intValue(); i++) {
        w.incidents.add(new PlannerParityStore.IncidentRow(ParityTestWorld.id("incident:" + user + ":" + i), ParityTestWorld.CONSUMER, user,
            PlannerShadowCursorStore.IncidentKind.SEQUENCE_GAP, null, null, null, "fixture incident", List.of(), null, ParityTestWorld.T0));
      }
      List<ProgramDayMirror> mirrorDays = new ArrayList<>();
      s.get("mirrorDays").forEach(d -> mirrorDays.add(mirrorDay(user, d)));
      w.mirrorDays.put(user, mirrorDays);
      List<TaskMirror> mirrorTasks = new ArrayList<>();
      s.get("mirrorTasks").forEach(t -> mirrorTasks.add(mirrorTask(user, t)));
      w.mirrorTasks.put(user, mirrorTasks);
      List<SealedDayStore.SealedDayRecord> records = new ArrayList<>();
      for (JsonNode r : s.get("sealedRecords")) {
        UUID dayId = UUID.fromString(r.get("legacyDayId").textValue());
        records.add(new SealedDayStore.SealedDayRecord(ParityTestWorld.id("sealed:" + dayId), dayId, user, ParityTestWorld.PREPARATION,
            r.get("dayDateToken").textValue(), r.get("closedAtToken").textValue(), SealedDayStore.SealOrigin.valueOf(r.get("sealOrigin").textValue()),
            r.get("dayRowSha256").textValue(), r.get("taskSetSha256").textValue(), r.get("taskCount").intValue(), 3, ParityTestWorld.T0,
            ParityTestWorld.T0));
      }
      w.sealed.put(user, records);
      for (Iterator<Map.Entry<String, JsonNode>> it = s.get("postSealCounts").fields(); it.hasNext(); ) {
        Map.Entry<String, JsonNode> e = it.next();
        UUID dayId = UUID.fromString(e.getKey());
        List<SealedDayStore.PostSealChange> changes = new ArrayList<>();
        for (int i = 0; i < e.getValue().intValue(); i++) {
          changes.add(new SealedDayStore.PostSealChange(ParityTestWorld.id("psc:" + dayId + ":" + i), dayId, null, 5 + i,
              SealedDayStore.ChangeCause.TASK_STATUS_SET, null, "a".repeat(64), PlannerOrigin.LIVE_TAIL, null, ParityTestWorld.T0));
        }
        w.postSeal.put(dayId, changes);
      }
    }
    return w;
  }

  private static String text(JsonNode n, String field) {
    JsonNode v = n.get(field);
    return v == null || v.isNull() ? null : v.textValue();
  }

  private static Integer integer(JsonNode n, String field) {
    JsonNode v = n.get(field);
    return v == null || v.isNull() ? null : v.intValue();
  }

  private static UUID uuid(JsonNode n, String field) {
    String v = text(n, field);
    return v == null ? null : UUID.fromString(v);
  }

  private static TextDigest digest(JsonNode n, String field) {
    JsonNode v = n.get(field);
    return v == null || v.isNull() ? null : new TextDigest(v.get("sha256").textValue(), v.get("length").intValue());
  }

  static PlannerDayRow day(JsonNode d) {
    return new PlannerDayRow(uuid(d, "programDayId"), text(d, "dayDate"), d.get("dayNumber").intValue(), text(d, "phase"),
        d.get("isBuffer").booleanValue(), d.get("isExamDay").booleanValue(), d.get("isRestDay").booleanValue(), text(d, "note"), digest(d, "noteDigest"),
        text(d, "editNote"), digest(d, "editNoteDigest"), text(d, "editedAt"), text(d, "closedAt"), text(d, "createdAt"), text(d, "updatedAt"),
        text(d, "rowSha256"));
  }

  static PlannerTaskRow task(JsonNode t) {
    return new PlannerTaskRow(uuid(t, "taskId"), uuid(t, "programDayId"), text(t, "subjectKey"), text(t, "topicKey"), digest(t, "topicKeyOversize"),
        text(t, "type"), text(t, "title"), digest(t, "titleDigest"), integer(t, "targetQuestions"), text(t, "status"), uuid(t, "carriedFromTaskId"),
        t.get("carryCount").intValue(), t.get("sortOrder").intValue(), text(t, "completedAt"), text(t, "cancelNote"), digest(t, "cancelNoteDigest"),
        text(t, "createdAt"), text(t, "updatedAt"), text(t, "rowSha256"));
  }

  static ProgramDayMirror mirrorDay(UUID user, JsonNode d) {
    String token = text(d, "dayDate");
    return new ProgramDayMirror(uuid(d, "programDayId"), user, ParityTestWorld.PREPARATION, token,
        PlannerLegacyValues.UNREPRESENTABLE.equals(token) ? null : LocalDate.parse(token), d.get("dayNumber").intValue(), text(d, "phase"),
        d.get("isBuffer").booleanValue(), d.get("isExamDay").booleanValue(), d.get("isRestDay").booleanValue(), text(d, "note"), digest(d, "noteDigest"),
        text(d, "editNote"), digest(d, "editNoteDigest"), text(d, "editedAt"), text(d, "closedAt"), text(d, "createdAt"), text(d, "updatedAt"),
        text(d, "rowSha256"), d.get("sourcePosition").longValue(), PlannerOrigin.MIGRATION_BASELINE, ParityTestWorld.T0);
  }

  static TaskMirror mirrorTask(UUID user, JsonNode t) {
    return new TaskMirror(uuid(t, "taskId"), user, ParityTestWorld.PREPARATION, uuid(t, "programDayId"), text(t, "subjectKey"), text(t, "topicKey"),
        digest(t, "topicKeyOversize"), null, text(t, "type"), text(t, "title"), digest(t, "titleDigest"), integer(t, "targetQuestions"),
        text(t, "status"), uuid(t, "carriedFromTaskId"), t.get("carryCount").intValue(), t.get("sortOrder").intValue(), text(t, "completedAt"),
        text(t, "createdAt"), text(t, "updatedAt"), text(t, "cancelNote"), digest(t, "cancelNoteDigest"), text(t, "rowSha256"),
        t.get("sourcePosition").longValue(), PlannerOrigin.MIGRATION_BASELINE, ParityTestWorld.T0);
  }
}

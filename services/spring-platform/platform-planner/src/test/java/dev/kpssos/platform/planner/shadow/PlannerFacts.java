package dev.kpssos.platform.planner.shadow;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import dev.kpssos.platform.foundation.outbox.CanonicalJson;
import dev.kpssos.platform.planner.domain.digest.PlannerRowDigest;
import dev.kpssos.platform.planner.domain.digest.ProgramDayRowState;
import dev.kpssos.platform.planner.domain.digest.TaskRowState;
import dev.kpssos.platform.planner.domain.digest.TopicKeyForm;
import dev.kpssos.platform.planner.port.LearnerPlannerBaseline;
import dev.kpssos.platform.planner.port.PlannerDayRow;
import dev.kpssos.platform.planner.port.PlannerTaskRow;
import dev.kpssos.platform.planner.port.TextDigest;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.UUID;

/**
 * W8-F test model of ONE learner's legacy Planner state (synthetic values only — no real learner data). It plays the
 * planner-api producer: a {@link Write} names the rows one legacy statement really wrote and emits exactly one fact per
 * row in the T4 in-transaction order (task facts by day date, sort order, id; then day facts by date, id) at gapless
 * {@code aggregateVersion}s, each carrying the row's full state and its {@code planner.row-digest.v1} digest. {@link
 * #baseline()} serves the same state as a {@code planner.get-planner-baseline} learner (raw free text plus digests), so a
 * test can compare the shadow's mirror with what a backfill of the final legacy state holds.
 */
final class PlannerFacts {

  static final ObjectMapper JSON = new ObjectMapper();
  static final String TS0 = "2026-07-15T06:00:00.000000Z";
  static final String PRODUCER = "kpss-planner-api";

  /** One legacy {@code program_days} row (mutable: a write changes it, then emits its fact). */
  static final class Day {
    final UUID id;
    String date;
    int number;
    String phase = "temel";
    boolean buffer;
    boolean exam;
    boolean rest;
    String note;
    String editNote;
    String editedAt;
    String closedAt;
    String createdAt = TS0;
    String updatedAt = TS0;

    Day(UUID id, String date, int number) {
      this.id = id;
      this.date = date;
      this.number = number;
    }
  }

  /** One legacy {@code tasks} row (mutable). */
  static final class Task {
    final UUID id;
    UUID dayId;
    String subject = "matematik";
    String topic = "turev";
    String type = "soru_cozumu";
    String title;
    Integer target = 40;
    String status = "bekliyor";
    UUID carriedFrom;
    int carryCount;
    int sortOrder;
    String completedAt;
    String cancelNote;
    String createdAt = TS0;
    String updatedAt = TS0;

    Task(UUID id, UUID dayId, int sortOrder, String title) {
      this.id = id;
      this.dayId = dayId;
      this.sortOrder = sortOrder;
      this.title = title;
    }
  }

  final UUID user;
  final Map<UUID, Day> days = new LinkedHashMap<>();
  final Map<UUID, Task> tasks = new LinkedHashMap<>();
  /** {@code planner_fact_stream.last_sequence}. */
  long sequence;
  /** {@code planner_stream.last_sequence} (provenance only). */
  long dayStream;
  private int ids;
  private int writes;

  PlannerFacts(UUID user) {
    this.user = user;
  }

  private UUID nextId(int kind) {
    ids++;
    return UUID.nameUUIDFromBytes(("w8f:" + user + ":" + kind + ":" + ids).getBytes(StandardCharsets.UTF_8));
  }

  Day day(String date, int number) {
    Day d = new Day(nextId(0xd), date, number);
    days.put(d.id, d);
    return d;
  }

  Task task(Day day, int sortOrder, String title) {
    Task t = new Task(nextId(0xe), day.id, sortOrder, title);
    tasks.put(t.id, t);
    return t;
  }

  /** A carried / rest-day child of {@code source} on {@code target} (a NEW row; the caller sets its carry count). */
  Task child(Task source, Day target, int sortOrder, int carryCount) {
    Task c = task(target, sortOrder, source.title);
    c.subject = source.subject;
    c.topic = source.topic;
    c.type = source.type;
    c.target = source.target;
    c.carriedFrom = source.id;
    c.carryCount = carryCount;
    return c;
  }

  // ------------------------------------------------------------------------------------------------ row states

  ProgramDayRowState state(Day d) {
    return new ProgramDayRowState(
        user.toString(), d.id.toString(), d.date, d.number, d.phase, d.buffer, d.exam, d.rest,
        PlannerRowDigest.textDigestOrNull(d.note), PlannerRowDigest.textDigestOrNull(d.editNote), d.editedAt, d.closedAt,
        d.createdAt, d.updatedAt);
  }

  TaskRowState state(Task t) {
    TopicKeyForm topic = TopicKeyForm.of(t.topic);
    return new TaskRowState(
        user.toString(), t.id.toString(), t.dayId.toString(), t.subject, topic.topicKey(), topic.topicKeyOversize(), t.type,
        PlannerRowDigest.textDigest(t.title), t.target, t.status, t.carriedFrom == null ? null : t.carriedFrom.toString(),
        t.carryCount, t.sortOrder, t.completedAt, PlannerRowDigest.textDigestOrNull(t.cancelNote), t.createdAt, t.updatedAt);
  }

  String rowSha(Day d) {
    return state(d).rowSha256();
  }

  String rowSha(Task t) {
    return state(t).rowSha256();
  }

  /** Every row's current digest, keyed by row id (days and tasks). */
  Map<UUID, String> rowShas() {
    Map<UUID, String> out = new TreeMap<>();
    days.values().forEach(d -> out.put(d.id, rowSha(d)));
    tasks.values().forEach(t -> out.put(t.id, rowSha(t)));
    return out;
  }

  /** The {@code task_set_sha256} and count a backfill of the current state records for {@code day} (T7). */
  String taskSetSha(Day day) {
    List<String> shas = new ArrayList<>();
    tasks.values().stream().filter(t -> t.dayId.equals(day.id)).forEach(t -> shas.add(rowSha(t)));
    return PlannerRowDigest.taskSetSha256(shas);
  }

  int taskCount(Day day) {
    return (int) tasks.values().stream().filter(t -> t.dayId.equals(day.id)).count();
  }

  // ------------------------------------------------------------------------------------------------ baseline

  /** The current state as one {@code planner.get-planner-baseline} learner, at the current stream positions. */
  LearnerPlannerBaseline baseline() {
    List<PlannerDayRow> dayRows = new ArrayList<>();
    for (Day d : sortedDays(days.values())) {
      dayRows.add(
          new PlannerDayRow(
              d.id, d.date, d.number, d.phase, d.buffer, d.exam, d.rest, d.note, PlannerRowDigest.textDigestOrNull(d.note),
              d.editNote, PlannerRowDigest.textDigestOrNull(d.editNote), d.editedAt, d.closedAt, d.createdAt, d.updatedAt,
              rowSha(d)));
    }
    List<PlannerTaskRow> taskRows = new ArrayList<>();
    for (Task t : sortedTasks(tasks.values())) {
      TopicKeyForm topic = TopicKeyForm.of(t.topic);
      taskRows.add(
          new PlannerTaskRow(
              t.id, t.dayId, t.subject, topic.topicKey(), topic.topicKeyOversize(), t.type, t.title,
              PlannerRowDigest.textDigest(t.title), t.target, t.status, t.carriedFrom, t.carryCount, t.sortOrder, t.completedAt,
              t.cancelNote, PlannerRowDigest.textDigestOrNull(t.cancelNote), t.createdAt, t.updatedAt, rowSha(t)));
    }
    return new LearnerPlannerBaseline(user, dayRows, taskRows, dayStream, sequence);
  }

  private List<Day> sortedDays(java.util.Collection<Day> in) {
    List<Day> out = new ArrayList<>(in);
    out.sort(Comparator.comparing((Day d) -> d.date).thenComparing(d -> d.id.toString()));
    return out;
  }

  private List<Task> sortedTasks(java.util.Collection<Task> in) {
    List<Task> out = new ArrayList<>(in);
    out.sort(
        Comparator.comparing((Task t) -> days.get(t.dayId) == null ? "" : days.get(t.dayId).date)
            .thenComparingInt(t -> t.sortOrder)
            .thenComparing(t -> t.id.toString()));
    return out;
  }

  // ------------------------------------------------------------------------------------------------ writes

  /** One legacy write: the rows it wrote, its cause and its recorded inputs. */
  Write write(String cause) {
    return new Write(cause);
  }

  final class Write {
    final String cause;
    final Map<UUID, Task> writtenTasks = new LinkedHashMap<>();
    final Map<UUID, Day> writtenDays = new LinkedHashMap<>();
    final Map<UUID, ObjectNode> carryInputs = new LinkedHashMap<>();
    final Map<UUID, ObjectNode> reconcileInputs = new LinkedHashMap<>();

    Write(String cause) {
      this.cause = cause;
    }

    Write task(Task t) {
      writtenTasks.putIfAbsent(t.id, t);
      return this;
    }

    /** The SOURCE task of a carry, with the inputs legacy really used. */
    Write carrySource(Task t, long completedQuestions, int carryCountBefore, Integer targetBefore) {
      ObjectNode in = JSON.createObjectNode();
      in.put("completedQuestions", completedQuestions);
      in.put("carryCountBefore", carryCountBefore);
      if (targetBefore == null) {
        in.putNull("targetQuestionsBefore");
      } else {
        in.put("targetQuestionsBefore", targetBefore);
      }
      carryInputs.put(t.id, in);
      return task(t);
    }

    Write reconciled(Task t, long progressTotal) {
      ObjectNode in = JSON.createObjectNode();
      in.put("progressTotal", progressTotal);
      reconcileInputs.put(t.id, in);
      return task(t);
    }

    Write day(Day d) {
      writtenDays.putIfAbsent(d.id, d);
      return this;
    }

    /** One fact per written row, T4 order, at the next gapless positions (allocated now). */
    List<ObjectNode> facts() {
      writes++;
      String lineage = "w8f-write-" + writes;
      List<ObjectNode> out = new ArrayList<>();
      for (Task t : sortedTasks(writtenTasks.values())) {
        out.add(envelope(PlannerFactEnvelopeValidator.TASK_STATE_CHANGED, ++sequence, taskPayload(t), lineage));
      }
      for (Day d : sortedDays(writtenDays.values())) {
        out.add(envelope(PlannerFactEnvelopeValidator.PROGRAM_DAY_STATE_CHANGED, ++sequence, dayPayload(d), lineage));
      }
      if (!writtenDays.isEmpty()) {
        dayStream++;
      }
      return out;
    }

    private ObjectNode taskPayload(Task t) {
      TaskRowState s = state(t);
      ObjectNode p = JSON.createObjectNode();
      p.put("userId", s.userId());
      p.put("taskId", s.taskId());
      p.put("programDayId", s.programDayId());
      p.put("cause", cause);
      text(p, "subjectKey", s.subjectKey());
      text(p, "topicKey", s.topicKey());
      p.set("topicKeyOversize", digest(s.topicKeyOversize()));
      p.put("type", s.type());
      p.set("title", digest(s.title()));
      if (s.targetQuestions() == null) {
        p.putNull("targetQuestions");
      } else {
        p.put("targetQuestions", s.targetQuestions());
      }
      p.put("status", s.status());
      text(p, "carriedFromTaskId", s.carriedFromTaskId());
      p.put("carryCount", s.carryCount());
      p.put("sortOrder", s.sortOrder());
      text(p, "completedAt", s.completedAt());
      p.set("cancelNote", digest(s.cancelNote()));
      p.put("createdAt", s.createdAt());
      p.put("updatedAt", s.updatedAt());
      p.put("rowSha256", s.rowSha256());
      p.set("carryInput", carryInputs.getOrDefault(t.id, null) == null ? JSON.nullNode() : carryInputs.get(t.id));
      p.set("reconcileInput", reconcileInputs.getOrDefault(t.id, null) == null ? JSON.nullNode() : reconcileInputs.get(t.id));
      return p;
    }

    private ObjectNode dayPayload(Day d) {
      ProgramDayRowState s = state(d);
      ObjectNode p = JSON.createObjectNode();
      p.put("userId", s.userId());
      p.put("programDayId", s.programDayId());
      p.put("cause", cause);
      p.put("dayDate", s.dayDate());
      p.put("dayNumber", s.dayNumber());
      p.put("phase", s.phase());
      p.put("isBuffer", s.isBuffer());
      p.put("isExamDay", s.isExamDay());
      p.put("isRestDay", s.isRestDay());
      p.set("note", digest(s.note()));
      p.set("editNote", digest(s.editNote()));
      text(p, "editedAt", s.editedAt());
      text(p, "closedAt", s.closedAt());
      p.put("createdAt", s.createdAt());
      p.put("updatedAt", s.updatedAt());
      p.put("rowSha256", s.rowSha256());
      return p;
    }
  }

  ObjectNode envelope(String type, long seq, ObjectNode payload, String lineage) {
    ObjectNode e = JSON.createObjectNode();
    e.put("eventId", UUID.randomUUID().toString());
    e.put("type", type);
    e.put("version", "1.0.0");
    e.put("occurredAt", Instant.parse("2026-07-20T05:00:00.123Z").plusSeconds(seq).toString());
    e.put("traceId", lineage);
    e.put("producer", PRODUCER);
    e.set("payload", payload);
    e.put("correlationId", lineage);
    e.putNull("causationId");
    e.put("aggregateType", PlannerFactEnvelopeValidator.AGGREGATE_TYPE);
    e.put("aggregateId", user.toString());
    e.put("aggregateVersion", seq);
    return e;
  }

  private static void text(ObjectNode p, String key, String value) {
    if (value == null) {
      p.putNull(key);
    } else {
      p.put(key, value);
    }
  }

  private static com.fasterxml.jackson.databind.JsonNode digest(TextDigest d) {
    if (d == null) {
      return JSON.nullNode();
    }
    ObjectNode n = JSON.createObjectNode();
    n.put("sha256", d.sha256());
    n.put("length", d.length());
    return n;
  }

  // ------------------------------------------------------------------------------------------------ transport

  static String canonical(ObjectNode envelope) {
    return CanonicalJson.canonicalize(envelope);
  }

  static PlannerBackboneMessage message(ObjectNode envelope, long appendXid) {
    return new PlannerBackboneMessage(
        envelope.path("eventId").asText(), envelope.path("type").asText(), canonical(envelope), Instant.now(), appendXid);
  }

  static String utf8Sha(String text) {
    return PlannerRowDigest.sha256Hex(text.getBytes(StandardCharsets.UTF_8));
  }
}

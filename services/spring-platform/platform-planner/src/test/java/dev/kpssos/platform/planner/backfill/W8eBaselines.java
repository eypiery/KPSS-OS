package dev.kpssos.platform.planner.backfill;

import dev.kpssos.platform.planner.domain.digest.BaselineRowStates;
import dev.kpssos.platform.planner.domain.digest.PlannerRowDigest;
import dev.kpssos.platform.planner.port.LearnerPlannerBaseline;
import dev.kpssos.platform.planner.port.PlannerDayRow;
import dev.kpssos.platform.planner.port.PlannerTaskRow;
import dev.kpssos.platform.planner.port.TextDigest;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/**
 * W8-E test builders of synthetic {@code planner.get-planner-baseline} learners. Every row carries the T19 digests of its
 * raw free text and the {@code rowSha256} the producer would serve (W8-D {@link BaselineRowStates}, the shared {@code
 * planner.row-digest.v1} rules), so a baseline built here passes the backfill's integrity check unless a test corrupts
 * it on purpose. Synthetic identifiers and values only.
 */
final class W8eBaselines {

  static final String PLACEHOLDER_SHA = "0".repeat(64);
  static final String TS = "2026-07-15T06:00:00.000001Z";

  private W8eBaselines() {}

  /** A deterministic synthetic id. */
  static UUID id(String name) {
    return UUID.nameUUIDFromBytes(("w8e:" + name).getBytes(StandardCharsets.UTF_8));
  }

  static TextDigest digest(String raw) {
    return raw == null ? null : PlannerRowDigest.textDigest(raw);
  }

  static Builder learner(UUID userId) {
    return new Builder(userId);
  }

  /** A day row with its producer digest. */
  static PlannerDayRow day(UUID userId, UUID dayId, String date, int number, String phase, boolean rest, String note, String editNote,
      String editedAt, String closedAt, String createdAt, String updatedAt) {
    PlannerDayRow draft =
        new PlannerDayRow(dayId, date, number, phase, false, false, rest, note, digest(note), editNote, digest(editNote), editedAt,
            closedAt, createdAt, updatedAt, PLACEHOLDER_SHA);
    return withSha(draft, BaselineRowStates.of(userId, draft).rowSha256());
  }

  static PlannerDayRow withSha(PlannerDayRow d, String sha) {
    return new PlannerDayRow(d.programDayId(), d.dayDate(), d.dayNumber(), d.phase(), d.isBuffer(), d.isExamDay(), d.isRestDay(),
        d.note(), d.noteDigest(), d.editNote(), d.editNoteDigest(), d.editedAt(), d.closedAt(), d.createdAt(), d.updatedAt(), sha);
  }

  /** A task row with its producer digest; a topic key longer than 128 code points travels as its digest only (T2). */
  static PlannerTaskRow task(UUID userId, UUID taskId, UUID dayId, String subject, String rawTopicKey, String type, String title,
      Integer target, String status, UUID carriedFrom, int carryCount, int sortOrder, String completedAt, String cancelNote) {
    String topicKey = rawTopicKey;
    TextDigest oversize = null;
    if (rawTopicKey != null && rawTopicKey.codePointCount(0, rawTopicKey.length()) > 128) {
      topicKey = null;
      oversize = PlannerRowDigest.textDigest(rawTopicKey);
    }
    PlannerTaskRow draft =
        new PlannerTaskRow(taskId, dayId, subject, topicKey, oversize, type, title, digest(title), target, status, carriedFrom,
            carryCount, sortOrder, completedAt, cancelNote, digest(cancelNote), TS, TS, PLACEHOLDER_SHA);
    return withSha(draft, BaselineRowStates.of(userId, draft).rowSha256());
  }

  static PlannerTaskRow withSha(PlannerTaskRow t, String sha) {
    return new PlannerTaskRow(t.taskId(), t.programDayId(), t.subjectKey(), t.topicKey(), t.topicKeyOversize(), t.type(), t.title(),
        t.titleDigest(), t.targetQuestions(), t.status(), t.carriedFromTaskId(), t.carryCount(), t.sortOrder(), t.completedAt(),
        t.cancelNote(), t.cancelNoteDigest(), t.createdAt(), t.updatedAt(), sha);
  }

  /** The same task with a different status (and its new producer digest). */
  static PlannerTaskRow withStatus(UUID userId, PlannerTaskRow t, String status, String completedAt) {
    PlannerTaskRow draft =
        new PlannerTaskRow(t.taskId(), t.programDayId(), t.subjectKey(), t.topicKey(), t.topicKeyOversize(), t.type(), t.title(),
            t.titleDigest(), t.targetQuestions(), status, t.carriedFromTaskId(), t.carryCount(), t.sortOrder(), completedAt,
            t.cancelNote(), t.cancelNoteDigest(), t.createdAt(), "2026-07-21T09:00:00.000000Z", PLACEHOLDER_SHA);
    return withSha(draft, BaselineRowStates.of(userId, draft).rowSha256());
  }

  static final class Builder {
    final UUID userId;
    final List<PlannerDayRow> days = new ArrayList<>();
    final List<PlannerTaskRow> tasks = new ArrayList<>();
    long plannerStream;
    long plannerFactStream;

    Builder(UUID userId) {
      this.userId = userId;
    }

    Builder positions(long plannerStream, long plannerFactStream) {
      this.plannerStream = plannerStream;
      this.plannerFactStream = plannerFactStream;
      return this;
    }

    Builder day(String name, String date, int number, String closedAt) {
      days.add(W8eBaselines.day(userId, id(userId + ":" + name), date, number, "temel", false, null, null, null, closedAt, TS, TS));
      return this;
    }

    Builder day(PlannerDayRow row) {
      days.add(row);
      return this;
    }

    Builder task(String name, String dayName, String subject, String topicKey, int sortOrder) {
      tasks.add(W8eBaselines.task(userId, id(userId + ":" + name), id(userId + ":" + dayName), subject, topicKey, "konu_calismasi",
          "Konu: " + name, null, "bekliyor", null, 0, sortOrder, null, null));
      return this;
    }

    Builder task(PlannerTaskRow row) {
      tasks.add(row);
      return this;
    }

    UUID dayId(String name) {
      return id(userId + ":" + name);
    }

    UUID taskId(String name) {
      return id(userId + ":" + name);
    }

    LearnerPlannerBaseline build() {
      return new LearnerPlannerBaseline(userId, days, tasks, plannerStream, plannerFactStream);
    }
  }
}

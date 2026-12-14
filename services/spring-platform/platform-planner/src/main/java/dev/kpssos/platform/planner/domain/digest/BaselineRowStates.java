package dev.kpssos.platform.planner.domain.digest;

import dev.kpssos.platform.planner.port.PlannerDayRow;
import dev.kpssos.platform.planner.port.PlannerTaskRow;
import java.util.Objects;
import java.util.UUID;

/**
 * W8-D — the row state of a baseline row (golden {@code planner.row-digest.v1} rule {@code fromBaseline}: {@code userId}
 * = the learner, every column as served, free text replaced by its digest). Lets the backfill (W8-E) and the parity
 * reconciler (W8-K) recompute {@code rowSha256} from a {@code planner.get-planner-baseline} page and check it against
 * the producer's value. UUIDs serialize in their canonical lowercase text form ({@link UUID#toString()}), the form
 * PostgreSQL returns. Pure.
 */
public final class BaselineRowStates {

  private BaselineRowStates() {}

  /** The row state of a baseline {@code program_days} row of learner {@code userId}. */
  public static ProgramDayRowState of(UUID userId, PlannerDayRow d) {
    Objects.requireNonNull(userId, "userId");
    Objects.requireNonNull(d, "day");
    return new ProgramDayRowState(
        userId.toString(),
        d.programDayId().toString(),
        d.dayDate(),
        d.dayNumber(),
        d.phase(),
        d.isBuffer(),
        d.isExamDay(),
        d.isRestDay(),
        d.noteDigest(),
        d.editNoteDigest(),
        d.editedAt(),
        d.closedAt(),
        d.createdAt(),
        d.updatedAt());
  }

  /** The row state of a baseline {@code tasks} row of learner {@code userId}. */
  public static TaskRowState of(UUID userId, PlannerTaskRow t) {
    Objects.requireNonNull(userId, "userId");
    Objects.requireNonNull(t, "task");
    return new TaskRowState(
        userId.toString(),
        t.taskId().toString(),
        t.programDayId().toString(),
        t.subjectKey(),
        t.topicKey(),
        t.topicKeyOversize(),
        t.type(),
        t.titleDigest(),
        t.targetQuestions(),
        t.status(),
        t.carriedFromTaskId() == null ? null : t.carriedFromTaskId().toString(),
        t.carryCount(),
        t.sortOrder(),
        t.completedAt(),
        t.cancelNoteDigest(),
        t.createdAt(),
        t.updatedAt());
  }

  /** Whether the producer's {@code rowSha256} of a baseline day row equals the recomputed one. */
  public static boolean digestMatches(UUID userId, PlannerDayRow d) {
    return of(userId, d).rowSha256().equals(d.rowSha256());
  }

  /** Whether the producer's {@code rowSha256} of a baseline task row equals the recomputed one. */
  public static boolean digestMatches(UUID userId, PlannerTaskRow t) {
    return of(userId, t).rowSha256().equals(t.rowSha256());
  }
}

package dev.kpssos.platform.planner.store;

import dev.kpssos.platform.planner.port.PlannerLegacyValues;
import dev.kpssos.platform.planner.port.TextDigest;
import java.time.Instant;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;

/**
 * The two lossless legacy mirrors ({@code planner.planner_program_day}, {@code planner.planner_task}) and the topic-key
 * quarantine ({@code planner.planner_unmapped}), WAVE8_EXECUTION_BRIEF §2 T2 items 1, 2 and 5, T9. Rows are keyed by the
 * legacy ids and stored in the canonical mirror form: raw open codes, exact SMALLINTs, T22 tokens, free text as a
 * nullable raw value plus its always-kept digest (raw present after a baseline write, {@code null} after a tail update
 * whose fact carries only the digest). Implemented by W8-E (JDBC); used by the backfill (W8-E), the shadow (W8-F) and
 * the reconciliation (W8-K). Writes run on the caller's transaction.
 */
public interface PlannerMirrorStore {

  /**
   * One {@code planner_program_day} row.
   *
   * @param dayDate the typed date: {@code null} iff {@code dayDateToken} is {@code UNREPRESENTABLE} (V020 CHECK)
   * @param sourcePosition the learner's {@code planner_fact_stream} position the row state is at (the baseline watermark
   *     for a backfill row, the fact's {@code aggregateVersion} for a tail row; 0 = before any fact)
   */
  record ProgramDayMirror(
      UUID legacyDayId,
      UUID userId,
      UUID preparationId,
      String dayDateToken,
      java.time.LocalDate dayDate,
      int dayNumber,
      String phase,
      boolean isBuffer,
      boolean isExamDay,
      boolean isRestDay,
      String note,
      TextDigest noteDigest,
      String editNote,
      TextDigest editNoteDigest,
      String editedAt,
      String closedAt,
      String createdAt,
      String updatedAt,
      String rowSha256,
      long sourcePosition,
      PlannerOrigin origin,
      Instant migratedAt) {

    public ProgramDayMirror {
      Objects.requireNonNull(legacyDayId, "legacyDayId");
      Objects.requireNonNull(userId, "userId");
      PlannerLegacyValues.requireDateToken(dayDateToken, "dayDateToken");
      if ((dayDate == null) != PlannerLegacyValues.UNREPRESENTABLE.equals(dayDateToken)) {
        throw new IllegalArgumentException("dayDate is null iff dayDateToken is UNREPRESENTABLE");
      }
      if (dayDate != null && !dayDate.toString().equals(dayDateToken)) {
        throw new IllegalArgumentException("dayDate names exactly the token's date");
      }
      PlannerLegacyValues.requireSmallint(dayNumber, "dayNumber");
      PlannerLegacyValues.requireCode(phase, PlannerLegacyValues.MAX_CODE_CODE_POINTS, "phase");
      if (note != null && noteDigest == null) {
        throw new IllegalArgumentException("a raw note always keeps its digest");
      }
      if (editNote != null && editNoteDigest == null) {
        throw new IllegalArgumentException("a raw editNote always keeps its digest");
      }
      PlannerLegacyValues.optionalTimestampToken(editedAt, "editedAt");
      PlannerLegacyValues.optionalTimestampToken(closedAt, "closedAt");
      PlannerLegacyValues.requireTimestampToken(createdAt, "createdAt");
      PlannerLegacyValues.requireTimestampToken(updatedAt, "updatedAt");
      PlannerLegacyValues.requireSha256(rowSha256, "rowSha256");
      if (sourcePosition < 0) {
        throw new IllegalArgumentException("sourcePosition is never negative");
      }
      PlannerOrigin.requireProvenance(origin, migratedAt);
    }

    /** True iff the legacy day is sealed ({@code closed_at} non-null, T7). */
    public boolean sealed() {
      return closedAt != null;
    }
  }

  /**
   * One {@code planner_task} row. {@code curriculumTopicId} is {@code null} when the key did not resolve (then a
   * {@link Unmapped} row counts it) or the task has no topic key.
   */
  record TaskMirror(
      UUID legacyTaskId,
      UUID userId,
      UUID preparationId,
      UUID legacyDayId,
      String subjectKey,
      String topicKey,
      TextDigest topicKeyOversize,
      UUID curriculumTopicId,
      String type,
      String title,
      TextDigest titleDigest,
      Integer targetQuestions,
      String status,
      UUID carriedFromTaskId,
      int carryCount,
      int sortOrder,
      String completedAt,
      String createdAt,
      String updatedAt,
      String cancelNote,
      TextDigest cancelNoteDigest,
      String rowSha256,
      long sourcePosition,
      PlannerOrigin origin,
      Instant migratedAt) {

    public TaskMirror {
      Objects.requireNonNull(legacyTaskId, "legacyTaskId");
      Objects.requireNonNull(userId, "userId");
      Objects.requireNonNull(legacyDayId, "legacyDayId");
      PlannerLegacyValues.optionalCode(subjectKey, PlannerLegacyValues.MAX_KEY_CODE_POINTS, "subjectKey");
      PlannerLegacyValues.optionalCode(topicKey, PlannerLegacyValues.MAX_KEY_CODE_POINTS, "topicKey");
      if (topicKey != null && topicKeyOversize != null) {
        throw new IllegalArgumentException("a topic key is either raw (<= 128 code points) or oversize, never both");
      }
      if (topicKeyOversize != null && topicKeyOversize.length() <= PlannerLegacyValues.MAX_KEY_CODE_POINTS) {
        throw new IllegalArgumentException("an oversize topic key is longer than 128 code points");
      }
      PlannerLegacyValues.requireCode(type, PlannerLegacyValues.MAX_CODE_CODE_POINTS, "type");
      Objects.requireNonNull(titleDigest, "titleDigest");
      PlannerLegacyValues.optionalSmallint(targetQuestions, "targetQuestions");
      PlannerLegacyValues.requireCode(status, PlannerLegacyValues.MAX_CODE_CODE_POINTS, "status");
      PlannerLegacyValues.requireSmallint(carryCount, "carryCount");
      PlannerLegacyValues.requireSmallint(sortOrder, "sortOrder");
      PlannerLegacyValues.optionalTimestampToken(completedAt, "completedAt");
      PlannerLegacyValues.requireTimestampToken(createdAt, "createdAt");
      PlannerLegacyValues.requireTimestampToken(updatedAt, "updatedAt");
      if (cancelNote != null && cancelNoteDigest == null) {
        throw new IllegalArgumentException("a raw cancelNote always keeps its digest");
      }
      PlannerLegacyValues.requireSha256(rowSha256, "rowSha256");
      if (sourcePosition < 0) {
        throw new IllegalArgumentException("sourcePosition is never negative");
      }
      PlannerOrigin.requireProvenance(origin, migratedAt);
    }
  }

  /** The {@code planner_unmapped.outcome} values (exactly the unresolved {@code PlannerTopicResolution} outcomes). */
  enum UnmappedOutcome {
    UNKNOWN_KEY,
    NOT_IN_VERSION,
    AMBIGUOUS
  }

  /** One quarantined task topic key (keys and digests only — never the raw key). */
  record Unmapped(String runKey, UUID userId, UUID legacyTaskId, String topicKeySha256, UnmappedOutcome outcome) {
    public Unmapped {
      PlannerLegacyValues.requireToken(runKey, 200, "runKey");
      Objects.requireNonNull(userId, "userId");
      Objects.requireNonNull(legacyTaskId, "legacyTaskId");
      PlannerLegacyValues.requireSha256(topicKeySha256, "topicKeySha256");
      Objects.requireNonNull(outcome, "outcome");
    }
  }

  /**
   * Inserts or replaces the day row (full state).
   *
   * @return {@code true} iff a row was inserted or changed; an identical row writes nothing (idempotent re-runs)
   */
  boolean upsertDay(ProgramDayMirror day, Instant now);

  /**
   * Inserts or replaces the task row (full state).
   *
   * @return {@code true} iff a row was inserted or changed; an identical row writes nothing (idempotent re-runs)
   */
  boolean upsertTask(TaskMirror task, Instant now);

  Optional<ProgramDayMirror> findDay(UUID legacyDayId);

  Optional<TaskMirror> findTask(UUID legacyTaskId);

  /** Every mirrored day of the learner, ordered by date token, then id. */
  List<ProgramDayMirror> daysOf(UUID userId);

  /** Every mirrored task of the learner, ordered by its day's date token, sort order, then id (the T4 order). */
  List<TaskMirror> tasksOf(UUID userId);

  /** Every mirrored task whose {@code legacy_day_id} is the given day (the T7 seal point task set). */
  List<TaskMirror> tasksOfDay(UUID legacyDayId);

  /** Appends one quarantine row (append-only). */
  UUID recordUnmapped(Unmapped unmapped, Instant now);

  /** The quarantine rows of one run, ordered by user id, then legacy task id. */
  List<Unmapped> unmappedOf(String runKey);
}

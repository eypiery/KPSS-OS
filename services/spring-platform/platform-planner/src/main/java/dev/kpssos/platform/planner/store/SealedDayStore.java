package dev.kpssos.platform.planner.store;

import dev.kpssos.platform.planner.port.PlannerLegacyValues;
import java.time.Instant;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;

/**
 * Sealed-day history ({@code planner.planner_sealed_day} + {@code planner.planner_post_seal_change}, WAVE8_EXECUTION_BRIEF
 * §2 T2 items 3-4, T7, C7). Both tables are append-only (V020 trigger, SQLSTATE {@code PS000}). A record is written ONCE,
 * the first time a legacy day is seen with {@code closed_at} non-null, at the seal point (the mirror state right after
 * that day row is applied); it is never updated. Every later legacy change of a sealed day or one of its tasks is mirrored
 * exactly and appends one post-seal row (a re-baseline appends one {@link ChangeCause#REBASELINED} row per changed row). Implemented by W8-E; used by the backfill (W8-E), the shadow (W8-F) and the
 * reconciliation (W8-K).
 */
public interface SealedDayStore {

  /** How a sealed record came to be (T7). */
  enum SealOrigin {
    /** From the baseline backfill. */
    MIGRATION_BASELINE,
    /** From a {@code sealed} fact. */
    LIVE_TAIL,
    /** From an {@code imported} fact (an import inserted an already-sealed day, C7). */
    IMPORTED_SEALED;

    /** The §M32 origin of a record with this seal origin (V020 CHECK: a backfill record is MIGRATION_BASELINE). */
    public PlannerOrigin origin() {
      return this == MIGRATION_BASELINE ? PlannerOrigin.MIGRATION_BASELINE : PlannerOrigin.LIVE_TAIL;
    }
  }

  /**
   * The legacy writer of a post-seal change: the fact {@code cause} (T4) for a LIVE_TAIL row, or {@link #REBASELINED} for
   * the MIGRATION_BASELINE row a re-baseline appends (V020 CHECK: {@code cause = 'rebaselined'} iff {@code origin =
   * MIGRATION_BASELINE}).
   */
  enum ChangeCause {
    PROVISIONED("provisioned"),
    TASK_STATUS_SET("task_status_set"),
    REST_DAY("rest_day"),
    CARRYOVER("carryover"),
    SEALED("sealed"),
    RECONCILED("reconciled"),
    APPENDED("appended"),
    IMPORTED("imported"),
    /**
     * Not a fact cause: the backfill found a sealed day's baseline row different from the mirror row it overwrites (a
     * re-baseline after a halt; the facts in between are never applied). The baseline carries no fact cause, so none is
     * invented. Only the backfill role writes it (V020 writer rule).
     */
    REBASELINED("rebaselined");

    private final String wire;

    ChangeCause(String wire) {
      this.wire = wire;
    }

    /** The contract / V020 value ({@code PlannerFactCause}). */
    public String wire() {
      return wire;
    }

    public static ChangeCause fromWire(String wire) {
      for (ChangeCause cause : values()) {
        if (cause.wire.equals(wire)) {
          return cause;
        }
      }
      throw new IllegalArgumentException("not a PlannerFactCause: " + wire);
    }
  }

  /**
   * One sealed record.
   *
   * @param taskSetSha256 sha256 over the sorted task {@code row_sha256}s at the seal point (computed with W8-D's {@code
   *     PlannerRowDigest})
   * @param taskCount the number of tasks of the day at the seal point
   * @param sourcePosition the {@code planner_fact_stream} position of the seal point (the baseline watermark, or the fact)
   */
  record SealedDayRecord(
      UUID sealedRecordId,
      UUID legacyDayId,
      UUID userId,
      UUID preparationId,
      String dayDateToken,
      String closedAtToken,
      SealOrigin sealOrigin,
      String dayRowSha256,
      String taskSetSha256,
      int taskCount,
      long sourcePosition,
      Instant migratedAt,
      Instant recordedAt) {

    public SealedDayRecord {
      Objects.requireNonNull(sealedRecordId, "sealedRecordId");
      Objects.requireNonNull(legacyDayId, "legacyDayId");
      Objects.requireNonNull(userId, "userId");
      PlannerLegacyValues.requireDateToken(dayDateToken, "dayDateToken");
      PlannerLegacyValues.requireTimestampToken(closedAtToken, "closedAtToken");
      Objects.requireNonNull(sealOrigin, "sealOrigin");
      PlannerLegacyValues.requireSha256(dayRowSha256, "dayRowSha256");
      PlannerLegacyValues.requireSha256(taskSetSha256, "taskSetSha256");
      if (taskCount < 0 || sourcePosition < 0) {
        throw new IllegalArgumentException("taskCount and sourcePosition are never negative");
      }
      PlannerOrigin.requireProvenance(sealOrigin.origin(), migratedAt);
      Objects.requireNonNull(recordedAt, "recordedAt");
    }

    public PlannerOrigin origin() {
      return sealOrigin.origin();
    }
  }

  /**
   * One post-seal change: the day row itself ({@code legacyTaskId == null}) or one of its tasks. A LIVE_TAIL row (the
   * shadow, one per fact) carries the fact cause; a MIGRATION_BASELINE row (the backfill, one per changed row on a
   * re-baseline) is always {@link ChangeCause#REBASELINED}.
   *
   * @param sourcePosition the fact's {@code aggregateVersion} (>= 1); for a {@link ChangeCause#REBASELINED} row, the
   *     re-baseline watermark (the learner's {@code plannerFactStream} position the baseline page was read at; baseline
   *     rows carry no position of their own), shared by every row of one re-baseline (D-W8-A-15)
   * @param rowSha256Before the row digest before the change (for a re-baseline: the mirror digest it replaced), or {@code
   *     null} for a row new after the seal
   */
  record PostSealChange(
      UUID postSealChangeId,
      UUID legacyDayId,
      UUID legacyTaskId,
      long sourcePosition,
      ChangeCause cause,
      String rowSha256Before,
      String rowSha256After,
      PlannerOrigin origin,
      Instant migratedAt,
      Instant recordedAt) {

    public PostSealChange {
      Objects.requireNonNull(postSealChangeId, "postSealChangeId");
      Objects.requireNonNull(legacyDayId, "legacyDayId");
      if (sourcePosition < 1) {
        throw new IllegalArgumentException("a post-seal change is at a fact position (>= 1)");
      }
      Objects.requireNonNull(cause, "cause");
      Objects.requireNonNull(origin, "origin");
      if ((cause == ChangeCause.REBASELINED) != (origin == PlannerOrigin.MIGRATION_BASELINE)) {
        throw new IllegalArgumentException("a post-seal change is REBASELINED iff it is a MIGRATION_BASELINE row");
      }
      if (rowSha256Before != null) {
        PlannerLegacyValues.requireSha256(rowSha256Before, "rowSha256Before");
      }
      PlannerLegacyValues.requireSha256(rowSha256After, "rowSha256After");
      PlannerOrigin.requireProvenance(origin, migratedAt);
      Objects.requireNonNull(recordedAt, "recordedAt");
    }
  }

  /**
   * Writes the day's sealed record unless one already exists (V020 {@code UNIQUE legacy_day_id}).
   *
   * @return {@code true} iff this call wrote it; an existing record is never touched
   */
  boolean recordIfAbsent(SealedDayRecord record);

  Optional<SealedDayRecord> find(UUID legacyDayId);

  /** Every sealed record of the learner, ordered by date token, then legacy day id. */
  List<SealedDayRecord> sealedOf(UUID userId);

  /**
   * Appends one post-seal change. Idempotent per its origin's V020 key (D-W8-A-15): a LIVE_TAIL row per {@code
   * (legacyDayId, sourcePosition)}, so a replay of the same fact writes nothing; a MIGRATION_BASELINE row per {@code
   * (legacyDayId, legacyTaskId or the day row, sourcePosition = watermark)}, so a re-run of the same re-baseline writes
   * nothing while several changed rows of one day at one watermark each get their own row. A DIFFERENT change at an
   * already-used key fails closed.
   *
   * @return {@code true} iff this call wrote it
   */
  boolean appendPostSealChange(PostSealChange change);

  /**
   * The post-seal changes of one day, ordered by source position, then origin, then legacy task id (the day row first).
   */
  List<PostSealChange> postSealChangesOf(UUID legacyDayId);
}

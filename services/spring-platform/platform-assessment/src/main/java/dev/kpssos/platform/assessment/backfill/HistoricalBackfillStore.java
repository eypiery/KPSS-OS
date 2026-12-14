package dev.kpssos.platform.assessment.backfill;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

/**
 * The write side of the historical backfill (WAVE9_EXECUTION_BRIEF §2 T8): the run checkpoint and the per-user
 * set-replace of {@code MIGRATION_BASELINE} results. The real implementation is {@link JdbcHistoricalBackfillStore} over
 * the import-only {@code assessment-backfill} pool.
 */
public interface HistoricalBackfillStore {

  /** The persisted progress of one run key. */
  record Checkpoint(UUID afterUserId, long pages, long imported, long skippedIneligible) {}

  /** What one user's transaction did. */
  record UserOutcome(boolean replaced, int deleted, int inserted) {
    /** The user was already at the page's watermark: no data row written. */
    public static final UserOutcome UNCHANGED = new UserOutcome(false, 0, 0);
  }

  /**
   * The checkpoint of {@code runKey}, if the run key was ever used. {@code afterUserId == null} means the next run of that
   * key starts at the FIRST user: either the key never got past a first user, or its last pass reached the end of the
   * source ({@link #markPassCompleted}).
   */
  Optional<Checkpoint> checkpoint(String runKey);

  /**
   * Records that the current pass of {@code runKey} reached the end of the baseline user set: clears {@code
   * after_user_id} so the NEXT run of the same key restarts from the first user (the per-user watermark keeps an unchanged
   * user a no-op), instead of reading past the end and silently missing later legacy deletions / updates or a user whose
   * standing was established since (T8; §M33). The counters are cumulative over the key's passes. A no-op when the key has
   * no checkpoint row (an empty source on a fresh key).
   */
  void markPassCompleted(String runKey, Instant now);

  /**
   * Advances the checkpoint of {@code runKey} past a user that writes no data (skipped), in its own transaction.
   *
   * @param pageCompleted the user is the last of its page (the page counter advances)
   * @param skipped the user was skipped as ineligible / not established (the skip counter advances)
   */
  void advancePast(String runKey, UUID userId, boolean pageCompleted, boolean skipped, Instant now);

  /**
   * Set-replaces one eligible user's {@code MIGRATION_BASELINE} results at the page's watermark, or leaves them untouched
   * when already at that watermark, and advances the checkpoint to that user — in ONE transaction.
   *
   * @throws IllegalStateException when the stored watermark is above the page's (the source moved backwards)
   */
  UserOutcome replaceUserIfChanged(
      String runKey,
      HistoricalBaselinePage.User user,
      boolean pageCompleted,
      BaselineAttribution attribution,
      LegacyCurriculumMapping mapping,
      Instant migratedAt);
}

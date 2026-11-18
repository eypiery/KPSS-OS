package dev.kpssos.platform.learning.store;

import java.time.Instant;
import java.util.List;
import java.util.Objects;
import java.util.UUID;

/**
 * The append-only quarantine ({@code learning.learning_unmapped}, WAVE7_EXECUTION_BRIEF §2 T2 item 6, D-W7-12): every
 * legacy row the backfill could not attribute or resolve is counted here, never dropped and never guessed. Implemented
 * by W7-E.
 */
public interface UnmappedStore {

  /**
   * One quarantined legacy row.
   *
   * @param outcome an upper-snake token (a {@code ResolutionOutcome}, a {@code TopicRefResolution.Outcome} or an
   *     integrity reason), at most 64 characters
   */
  record UnmappedRow(UUID unmappedId, String runKey, UUID userId, LearningDataset dataset, String legacyRef, String outcome, Instant recordedAt) {
    public UnmappedRow {
      Objects.requireNonNull(unmappedId, "unmappedId");
      StoreValues.token(runKey, 200, "runKey");
      Objects.requireNonNull(userId, "userId");
      Objects.requireNonNull(dataset, "dataset");
      StoreValues.token(legacyRef, 200, "legacyRef");
      StoreValues.token(outcome, 64, "outcome");
      if (!outcome.matches("^[A-Z][A-Z0-9_]*$")) {
        throw new IllegalArgumentException("outcome is an upper-snake token");
      }
      Objects.requireNonNull(recordedAt, "recordedAt");
    }
  }

  void append(UnmappedRow row);

  /** The number of quarantined rows of a run. */
  long count(String runKey);

  /** The quarantined rows of one learner in one run, ordered by dataset then legacy ref. */
  List<UnmappedRow> list(String runKey, UUID userId);
}

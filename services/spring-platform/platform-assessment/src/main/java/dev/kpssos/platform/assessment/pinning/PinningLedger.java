package dev.kpssos.platform.assessment.pinning;

import java.util.Objects;
import java.util.Optional;
import java.util.UUID;

/**
 * The Assessment-side persistence the pinning consumer needs (implemented by {@link JdbcPinningLedger} over the
 * Assessment runtime pool, role {@code kpss_assessment_app}): {@code pin_cursor}, {@code pinned_question}, {@code
 * grading_key} (INSERT only) and {@code pin_incident} (INSERT only).
 */
public interface PinningLedger {

  /** The consumer's position (the last fully consumed backbone {@code append_xid}); creates the row at 0 if absent. */
  long cursor(String consumerKey);

  /** The content hash of an already pinned version, or empty. */
  Optional<String> pinnedContentHash(UUID questionVersionId);

  /**
   * In ONE transaction: inserts {@code pinned_question} + {@code grading_key} for {@code question} and, when {@code
   * advance} is non-null, advances the cursor by UPDATE. When the version is already pinned (a concurrent writer won)
   * NOTHING is written and the cursor is NOT moved: the caller checks the stored hash and advances itself.
   *
   * @return whether the rows were inserted ({@link PinWrite#PINNED}) or the version was already pinned
   * @throws PinningCursorConflictException the cursor is no longer at {@code advance.from()} (the transaction is rolled
   *     back, nothing is pinned)
   */
  PinWrite pin(PinnableQuestion question, CursorAdvance advance);

  /**
   * Advances the cursor alone (a transaction whose last row was a redelivery).
   *
   * @throws PinningCursorConflictException the cursor is no longer at {@code advance.from()}
   */
  void advance(CursorAdvance advance);

  /** Records an incident durably in its own transaction (insert-only table). */
  void raiseIncident(PinIncident incident);

  /** The outcome of {@link #pin}. */
  enum PinWrite {
    PINNED,
    ALREADY_PINNED
  }

  /** A cursor move from {@code from} to {@code to} for {@code consumerKey} (optimistic: refused unless still at from). */
  record CursorAdvance(String consumerKey, long from, long to) {
    public CursorAdvance {
      Objects.requireNonNull(consumerKey, "consumerKey");
      if (from < 0 || to <= from) throw new IllegalArgumentException("a cursor only moves forward");
    }
  }
}

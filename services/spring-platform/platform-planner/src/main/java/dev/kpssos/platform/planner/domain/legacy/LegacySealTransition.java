package dev.kpssos.platform.planner.domain.legacy;

/**
 * W8-D — bit-exact port of planner-api {@code PostgresPlannerRepository.sealDay} (WAVE8_EXECUTION_BRIEF §2 T10, §1 C7):
 * {@code UPDATE program_days SET closed_at = NOW() WHERE user_id AND date AND closed_at IS NULL}.
 *
 * <p>Only the day row changes (its tasks are untouched). An absent or already-sealed day changes nothing and emits
 * nothing. Legacy does NOT make a sealed day immutable: later status, reconcile, rest-day and append writes still change
 * its tasks (C7) — that is mirrored, never enforced here.
 */
public final class LegacySealTransition {

  private LegacySealTransition() {}

  public enum Outcome {
    /** {@code closed_at} goes from NULL to {@code NOW()}; one day fact with cause {@code sealed}. */
    SEAL,
    /** {@code closed_at} is already set: no write. */
    ALREADY_SEALED,
    /** No day on that date: no write. */
    DAY_ABSENT;

    public boolean writes() {
      return this == SEAL;
    }
  }

  /**
   * @param dayExists whether the learner has a day on the closing date
   * @param closedAtToken the day's current {@code closed_at} (T22 token), {@code null} when SQL NULL
   */
  public static Outcome decide(boolean dayExists, String closedAtToken) {
    if (!dayExists) {
      return Outcome.DAY_ABSENT;
    }
    return closedAtToken == null ? Outcome.SEAL : Outcome.ALREADY_SEALED;
  }
}

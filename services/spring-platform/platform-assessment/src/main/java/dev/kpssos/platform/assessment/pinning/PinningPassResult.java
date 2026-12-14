package dev.kpssos.platform.assessment.pinning;

/**
 * The outcome of one {@link QuestionPinningConsumer#runOnce()} pass: rows read, versions newly pinned, redeliveries
 * skipped (dedupe by {@code questionVersionId}), the cursor after the pass, and — when the pass raised an incident — the
 * halt and its code ({@code null} otherwise).
 */
public record PinningPassResult(int read, int pinned, int deduplicated, long cursor, boolean halted, PinningIncidentCode incident) {

  public static PinningPassResult haltedAlready(long cursor, PinningIncidentCode incident) {
    return new PinningPassResult(0, 0, 0, cursor, true, incident);
  }
}

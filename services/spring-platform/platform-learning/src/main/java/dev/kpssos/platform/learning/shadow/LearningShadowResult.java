package dev.kpssos.platform.learning.shadow;

/**
 * The counters of one consumer pass (or of a drain to quiescence).
 *
 * @param examined backbone rows read in the pass
 * @param applied facts applied (receipted)
 * @param duplicates redeliveries of a receipted fact (no-op)
 * @param snapshotCovered facts at or below the learner's backfill watermark (skipped)
 * @param held facts parked behind a sequence gap (HOLD) in this pass
 * @param incidents incidents filed (each halts one learner's stream)
 * @param haltedSkipped facts of an already halted learner stream (left until a re-baseline rebases the stream)
 * @param notReady facts of a learner whose stream cannot open yet ({@code SHADOW_NOT_READY}: no completed backfill
 *     checkpoint, or a backfill in progress)
 * @param unattributable invalid envelopes that name no learner (neither {@code aggregateId} nor {@code payload.userId}
 *     is a UUID; one with either is a durable {@code INVALID_FACT} incident on that learner): never applied, never
 *     blocking; each is stored durably as a consumer-level {@code INVALID_ENVELOPE} incident keyed by its backbone row
 *     ({@code learning_consumer_incident}, D-W7-F-incident-2) before it is counted here (a re-read of the same row is
 *     counted again but recorded once)
 * @param failed transient failures (a store / backbone failure; nothing of that fact was committed)
 * @param rescanScheduled true when the pass found a stream that opened or rebased and reset the scan to the start
 * @param position the scan position after the pass
 */
public record LearningShadowResult(
    int examined,
    int applied,
    int duplicates,
    int snapshotCovered,
    int held,
    int incidents,
    int haltedSkipped,
    int notReady,
    int unattributable,
    int failed,
    boolean rescanScheduled,
    LearningBackboneCursor position) {

  static LearningShadowResult empty(LearningBackboneCursor position) {
    return new LearningShadowResult(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, false, position);
  }

  LearningShadowResult plus(LearningShadowResult next) {
    return new LearningShadowResult(
        examined + next.examined,
        applied + next.applied,
        duplicates + next.duplicates,
        snapshotCovered + next.snapshotCovered,
        held + next.held,
        incidents + next.incidents,
        haltedSkipped + next.haltedSkipped,
        notReady + next.notReady,
        unattributable + next.unattributable,
        failed + next.failed,
        rescanScheduled || next.rescanScheduled,
        next.position);
  }
}

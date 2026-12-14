package dev.kpssos.platform.planner.shadow;

/**
 * W8-F — the counters of one consumer pass (or of a drain to quiescence).
 *
 * @param examined backbone rows read in the pass
 * @param applied facts applied (receipted)
 * @param duplicates redeliveries of a receipted fact (no-op)
 * @param snapshotCovered facts at or below the learner's backfill watermark (skipped, counted)
 * @param held facts parked behind a sequence gap (HOLD) in this pass
 * @param incidents incidents filed (each halts one learner's stream)
 * @param haltedSkipped facts of an already halted learner stream (left until a re-baseline rebases the stream)
 * @param notReady facts of a learner whose stream cannot open yet (no completed backfill checkpoint, or a backfill in
 *     progress: V020 {@code PS001})
 * @param sealedRecords T7 sealed records written ({@code LIVE_TAIL} or {@code IMPORTED_SEALED})
 * @param postSealChanges post-seal rows appended (C7)
 * @param unattributable invalid envelopes that name no learner (neither {@code aggregateId} nor {@code payload.userId} is
 *     a UUID): V020 has no learner stream to file them on, so the pass STOPS at such a row and the scan position never
 *     moves past its backbone transaction (fail closed, an operator signal)
 * @param failed transient failures (a store / backbone failure; nothing of that fact was committed)
 * @param rescanScheduled true when the pass found a stream that opened or rebased and reset the scan to the start
 * @param position the scan position after the pass
 */
public record PlannerShadowResult(
    int examined,
    int applied,
    int duplicates,
    int snapshotCovered,
    int held,
    int incidents,
    int haltedSkipped,
    int notReady,
    int sealedRecords,
    int postSealChanges,
    int unattributable,
    int failed,
    boolean rescanScheduled,
    PlannerBackboneCursor position) {

  static PlannerShadowResult empty(PlannerBackboneCursor position) {
    return new PlannerShadowResult(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, false, position);
  }

  /** True iff the pass stopped before the end of its batch (a transient failure or an unattributable row). */
  public boolean stopped() {
    return failed > 0 || unattributable > 0;
  }

  PlannerShadowResult plus(PlannerShadowResult next) {
    return new PlannerShadowResult(
        examined + next.examined,
        applied + next.applied,
        duplicates + next.duplicates,
        snapshotCovered + next.snapshotCovered,
        held + next.held,
        incidents + next.incidents,
        haltedSkipped + next.haltedSkipped,
        notReady + next.notReady,
        sealedRecords + next.sealedRecords,
        postSealChanges + next.postSealChanges,
        unattributable + next.unattributable,
        failed + next.failed,
        rescanScheduled || next.rescanScheduled,
        next.position);
  }
}

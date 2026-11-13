package dev.kpssos.platform.knowledgeengine.shadow;

/**
 * The outcome of one {@link KeShadowConsumer#drainOnce} pass.
 *
 * @param examined backbone rows read this pass
 * @param applied facts applied, receipted and the cursor advanced
 * @param actorUnresolved of {@code applied}, facts Core recorded with {@code actorSource = "unresolved"} (brief §7 W3-4:
 *     applied and counted, never dropped)
 * @param duplicates redeliveries of a receipted fact (same event id, same payload digest) — no effect
 * @param snapshotCovered facts at or below the stream's backfill watermark — already in the imported snapshot
 * @param incidents parity incidents persisted this pass (each one halts the stream)
 * @param failed transient failures (a store / transaction error): nothing was committed for that fact, the pass stopped
 *     before it and a later pass retries it
 * @param streamHalted the stream is halted on a persisted incident (now or from an earlier pass)
 * @param notReady the stream could not be opened (backfill in progress / never completed / rebase would move back)
 * @param appliedSequence the stream's applied sequence after the pass ({@code -1} when it is not open)
 * @param position the in-memory backbone scan position after the pass
 */
public record KeShadowResult(
    int examined,
    int applied,
    int actorUnresolved,
    int duplicates,
    int snapshotCovered,
    int incidents,
    int failed,
    boolean streamHalted,
    boolean notReady,
    long appliedSequence,
    KeBackboneCursor position) {

  /** True when the pass stopped early: a halt, a transient failure, or a stream that is not ready. */
  public boolean stopped() {
    return streamHalted || notReady || failed > 0;
  }
}

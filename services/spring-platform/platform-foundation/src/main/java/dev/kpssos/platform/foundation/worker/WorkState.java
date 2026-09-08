package dev.kpssos.platform.foundation.worker;

/**
 * The durable work state machine (§J3 / §J8). Deliberately small — this is a worker
 * <i>convention</i>, not a second queue product.
 */
public enum WorkState {
  /** Enqueued, due, unclaimed. */
  PENDING,
  /** Leased to a worker; the lease token fences a stale worker. */
  LEASED,
  /** A handler failed; will become claimable again at {@code available_at}. */
  RETRY_WAIT,
  /** ACKed after the durable business effect committed. */
  COMPLETED,
  /** Attempt budget exhausted — durable, queryable, never auto-consumed. */
  DEAD_LETTER,
  /** Cancelled before it ran (a safe pre-run point, §J20). */
  CANCELLED
}

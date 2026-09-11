package dev.kpssos.platform.account.shadow;

import java.util.UUID;

/**
 * A consumption position over the backbone's {@code (append_xid, event_id)} pair (W2-D
 * remediation — {@code W2_D_XID_CURSOR_NON_UNIQUE_ROW_LOSS}). {@code append_xid} is the
 * inserting transaction's 64-bit non-wrapping id (W2-D remediation —
 * {@code W2_D_CURSOR_LATE_COMMIT_INVISIBILITY}); {@code eventId} is the transport row's own
 * primary key, a stable unique tie-breaker. {@link #START} is "before the first row".
 *
 * <p><b>Why a composite key.</b> {@code append_xid} identifies a TRANSACTION, not a row — a
 * single transaction that inserts several {@code account.registered} rows in one commit
 * assigns them ALL the same {@code append_xid}. A cursor keyed on {@code append_xid} alone
 * cannot express "I have consumed some, but not all, of this transaction's rows": advancing
 * past the transaction's {@code append_xid} after only a partial page permanently strands its
 * remaining siblings (`append_xid > cursor.appendXid()` then excludes them forever). Ordering
 * and paging by the ROW pair {@code (append_xid, event_id)} gives a total, stable order: within
 * one transaction's rows (equal {@code append_xid}) {@code event_id} is a strict tie-breaker, so
 * a page boundary that lands mid-transaction resumes exactly at the next sibling row next poll.
 *
 * <p>The cursor still advances ONLY past rows whose {@code append_xid} is below the current
 * transaction visibility horizon ({@code pg_snapshot_xmin(pg_current_snapshot())}) — the
 * {@code W2_D_CURSOR_LATE_COMMIT_INVISIBILITY} fix is unchanged and composes cleanly: once a
 * transaction's {@code append_xid} is below the horizon, EVERY row it committed (all sharing
 * that {@code append_xid}) is visible together in the same instant (PostgreSQL MVCC commit is
 * atomic), so the composite ordering never observes a "torn" transaction.
 *
 * <p>It is a within-drain scan optimisation, NOT the durability boundary. A restart resets to
 * {@link #START} and re-scans; the durable {@code account_registration_receipt} makes
 * re-processing a safe no-op (at-least-once + durable idempotency).
 */
public record BackboneCursor(long appendXid, UUID eventId) {

  /** The lowest possible {@code event_id} — never a real row's primary key ({@code uuid_generate_v4}/{@code gen_random_uuid} never returns the nil UUID). */
  private static final UUID NIL_EVENT_ID = new UUID(0L, 0L);

  public static final BackboneCursor START = new BackboneCursor(0L, NIL_EVENT_ID);

  public BackboneCursor {
    if (appendXid < 0) {
      throw new IllegalArgumentException("BackboneCursor.appendXid must not be negative");
    }
    if (eventId == null) {
      throw new IllegalArgumentException("BackboneCursor.eventId must not be null");
    }
  }

  public static BackboneCursor at(long appendXid, UUID eventId) {
    return new BackboneCursor(appendXid, eventId);
  }
}

package dev.kpssos.platform.account.shadow;

/**
 * A consumption position over the backbone's {@code append_xid} — the inserting
 * transaction's 64-bit non-wrapping id (W2-D remediation — {@code W2_D_CURSOR_LATE_COMMIT_INVISIBILITY}).
 * {@link #START} is "before the first row".
 *
 * <p>The cursor advances ONLY past rows whose {@code append_xid} is below the current
 * transaction visibility horizon ({@code pg_snapshot_xmin(pg_current_snapshot())}), so a row
 * that a longer-running earlier transaction later commits — and which would carry an older
 * {@code published_at} — is still delivered to the live consumer without a restart / reset.
 *
 * <p>It is a within-drain scan optimisation, NOT the durability boundary. A restart resets to
 * {@link #START} and re-scans; the durable {@code account_registration_receipt} makes
 * re-processing a safe no-op (at-least-once + durable idempotency).
 */
public record BackboneCursor(long appendXid) {

  public static final BackboneCursor START = new BackboneCursor(0L);

  public BackboneCursor {
    if (appendXid < 0) {
      throw new IllegalArgumentException("BackboneCursor.appendXid must not be negative");
    }
  }

  public static BackboneCursor at(long appendXid) {
    return new BackboneCursor(appendXid);
  }
}

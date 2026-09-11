package dev.kpssos.platform.account.shadow;

import java.time.OffsetDateTime;
import java.util.List;
import javax.sql.DataSource;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * The consume-side read of the Wave-1 local event backbone (§M9.3). It reads the backbone's
 * OWN append-only transport table {@code platform_event_backbone} (DB
 * {@code kpss_platform_backbone}) — transport infrastructure, NOT a bounded-context DB, NOT
 * the Account Lifecycle schema.
 *
 * <p><b>Ordering (W2-D remediation — {@code W2_D_CURSOR_LATE_COMMIT_INVISIBILITY} +
 * {@code W2_D_XID_CURSOR_NON_UNIQUE_ROW_LOSS}).</b> Rows are ordered and paged by the ROW pair
 * {@code (append_xid, event_id)} — NEVER by {@code published_at} (transaction-start, not
 * commit, order), and NEVER by {@code append_xid} alone (an {@code xid8} identifies a
 * TRANSACTION, not a row: several rows committed by the same transaction share one
 * {@code append_xid}, so an {@code append_xid}-only cursor cannot resume mid-transaction and
 * permanently strands siblings once the page boundary lands between them). {@code event_id} —
 * the row's own primary key — is the strict intra-transaction tie-breaker. {@link #poll}
 * additionally returns ONLY rows whose {@code append_xid} is strictly below the current
 * transaction visibility horizon ({@code pg_snapshot_xmin(pg_current_snapshot())}) — a value no
 * in-flight or future transaction can undercut — so the consumer never advances its cursor past
 * a position a still-running earlier transaction could later fill; since a transaction's commit
 * is atomic, once its {@code append_xid} clears the horizon EVERY row it wrote is visible
 * together, so the composite ordering never observes a torn transaction. {@link #backlog}
 * counts every visible-yet-unconsumed row (settled or not), so it cannot report zero while a
 * committed event remains unseen.
 *
 * <p>Bounded, keyset paging (§J13 — no {@code OFFSET}). The {@code event_type} filter is a
 * bound parameter, never interpolated. {@code SELECT} only — the {@link DataSource} it is
 * handed authenticates as a narrow read-only role that cannot write the backbone and holds
 * no grant on any business schema.
 */
public final class RegistrationBackboneReader {

  static final int MAX_BATCH = 500;

  private final JdbcClient jdbc;

  public RegistrationBackboneReader(DataSource backboneReadDataSource) {
    this.jdbc = JdbcClient.create(backboneReadDataSource);
  }

  /**
   * The next bounded batch of <b>settled</b> messages of {@code eventType} strictly after
   * {@code cursor} (row-wise, {@code (append_xid, event_id)} order) — settled = {@code
   * append_xid} below the transaction visibility horizon.
   */
  public List<BackboneMessage> poll(String eventType, BackboneCursor cursor, int limit) {
    int bounded = Math.min(Math.max(1, limit), MAX_BATCH);
    return jdbc
        .sql(
            """
            SELECT event_id, event_type, envelope::text AS envelope_json, published_at,
                   append_xid::text::bigint AS append_xid
            FROM platform_event_backbone
            WHERE event_type = ?
              AND (append_xid, event_id) > (?::xid8, ?::uuid)
              AND append_xid < pg_snapshot_xmin(pg_current_snapshot())
            ORDER BY append_xid, event_id
            LIMIT ?
            """)
        .params(eventType, Long.toString(cursor.appendXid()), cursor.eventId().toString(), bounded)
        .query(
            (rs, rowNum) ->
                new BackboneMessage(
                    rs.getString("event_id"),
                    rs.getString("event_type"),
                    rs.getString("envelope_json"),
                    rs.getObject("published_at", OffsetDateTime.class).toInstant(),
                    rs.getLong("append_xid")))
        .list();
  }

  /**
   * How many messages of {@code eventType} are committed / visible and not yet consumed
   * (strictly after {@code cursor}, row-wise) — <b>no</b> horizon filter, so a committed event
   * an in-flight transaction is blocking is still counted (truthful lag / drain signal).
   */
  public long backlog(String eventType, BackboneCursor cursor) {
    return jdbc
        .sql(
            "SELECT count(*)::bigint FROM platform_event_backbone"
                + " WHERE event_type = ? AND (append_xid, event_id) > (?::xid8, ?::uuid)")
        .params(eventType, Long.toString(cursor.appendXid()), cursor.eventId().toString())
        .query(Long.class)
        .single();
  }

  /** The largest settled {@code append_xid} for {@code eventType}, or {@code 0} when none. */
  public long settledHead(String eventType) {
    Long head =
        jdbc.sql(
                "SELECT coalesce(max(append_xid::text::bigint), 0) FROM platform_event_backbone"
                    + " WHERE event_type = ? AND append_xid < pg_snapshot_xmin(pg_current_snapshot())")
            .param(eventType)
            .query(Long.class)
            .single();
    return head == null ? 0L : head;
  }
}

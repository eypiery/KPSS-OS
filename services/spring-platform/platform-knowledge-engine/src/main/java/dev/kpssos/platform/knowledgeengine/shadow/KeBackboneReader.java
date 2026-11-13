package dev.kpssos.platform.knowledgeengine.shadow;

import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.List;
import javax.sql.DataSource;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * The consume-side read of the platform event backbone for the Knowledge Engine shadow (brief §1 C10 / T1): the
 * append-only transport table {@code platform_event_backbone} (DB {@code kpss_platform_backbone}) — transport
 * infrastructure, never a bounded-context database. Mirrors the Account {@code RegistrationBackboneReader}:
 *
 * <ul>
 *   <li>rows are ordered and paged by the ROW pair {@code (append_xid, event_id)} — never by {@code published_at};
 *   <li>{@link #poll} returns only rows whose {@code append_xid} is strictly below the transaction visibility horizon
 *       ({@code pg_snapshot_xmin(pg_current_snapshot())}), so a still-running earlier backbone transaction can never be
 *       overtaken; once a transaction clears the horizon every row it wrote is visible together;
 *   <li>a page never splits one backbone transaction: when a page ends inside a transaction's rows, the rest of that
 *       transaction is read too, so the consumer can order a multi-fact transaction by fact sequence. The TOTAL stays at
 *       most {@value #MAX_BATCH} rows: when completing the last transaction would exceed it, that transaction is left
 *       whole for the next poll; a single transaction with more than {@value #MAX_BATCH} rows fails closed
 *       ({@link KeBackboneTransactionTooLargeException} — nothing of it is returned, so the consumer never advances past
 *       a partly read transaction);
 *   <li>{@link #backlog} counts every visible row after the position (settled or not) — it cannot report zero while a
 *       committed fact is unseen;
 *   <li>bounded keyset paging, {@value #MAX_BATCH} rows at most, the event type is a bound parameter; SELECT only, through
 *       a narrow read-only role.
 * </ul>
 */
public final class KeBackboneReader {

  /** The one event type the Knowledge Engine shadow reads (W5-C {@code knowledge_engine.legacy.mutation_recorded}). */
  public static final String EVENT_TYPE = "knowledge_engine.legacy.mutation_recorded";

  public static final int MAX_BATCH = 500;

  private static final RowMapper<KeBackboneMessage> ROW =
      (rs, n) ->
          new KeBackboneMessage(
              rs.getString("event_id"),
              rs.getString("event_type"),
              rs.getString("envelope_json"),
              rs.getObject("published_at", OffsetDateTime.class).toInstant(),
              rs.getLong("append_xid"));

  private final JdbcClient jdbc;

  public KeBackboneReader(DataSource backboneReadDataSource) {
    this.jdbc = JdbcClient.create(backboneReadDataSource);
  }

  /**
   * The next bounded batch of SETTLED Knowledge Engine fact rows strictly after {@code cursor}: whole backbone
   * transactions only, at most {@value #MAX_BATCH} rows in total (at most {@code limit} rows unless the last transaction
   * needs completing).
   *
   * @throws KeBackboneTransactionTooLargeException one transaction holds more than {@value #MAX_BATCH} rows after the
   *     cursor (fail closed: no row of it is returned)
   */
  public List<KeBackboneMessage> poll(KeBackboneCursor cursor, int limit) {
    int bounded = Math.min(Math.max(1, limit), MAX_BATCH);
    List<KeBackboneMessage> page =
        new ArrayList<>(
            jdbc.sql(
                    """
                    SELECT event_id::text AS event_id, event_type, canonical_envelope AS envelope_json, published_at,
                           append_xid::text::bigint AS append_xid
                    FROM platform_event_backbone
                    WHERE event_type = ?
                      AND (append_xid, event_id) > (?::xid8, ?::uuid)
                      AND append_xid < pg_snapshot_xmin(pg_current_snapshot())
                    ORDER BY append_xid, event_id
                    LIMIT ?
                    """)
                .params(EVENT_TYPE, Long.toString(cursor.appendXid()), cursor.eventId().toString(), bounded)
                .query(ROW)
                .list());
    if (page.size() < bounded) {
      // everything settled after the cursor fits: every transaction in the page is whole
      return page;
    }
    KeBackboneMessage last = page.get(page.size() - 1);
    // one row more than the budget allows: seeing it proves the completion does not fit
    int budget = MAX_BATCH - page.size() + 1;
    List<KeBackboneMessage> rest =
        jdbc.sql(
                """
                SELECT event_id::text AS event_id, event_type, canonical_envelope AS envelope_json, published_at,
                       append_xid::text::bigint AS append_xid
                FROM platform_event_backbone
                WHERE event_type = ? AND append_xid = ?::xid8 AND event_id > ?::uuid
                ORDER BY event_id
                LIMIT ?
                """)
            .params(EVENT_TYPE, Long.toString(last.appendXid()), last.eventId(), budget)
            .query(ROW)
            .list();
    if (page.size() + rest.size() <= MAX_BATCH) {
      page.addAll(rest);
      return page;
    }
    int firstOfLast = page.size() - 1;
    while (firstOfLast > 0 && page.get(firstOfLast - 1).appendXid() == last.appendXid()) {
      firstOfLast--;
    }
    if (firstOfLast > 0) {
      // leave the last transaction whole for the next poll (which starts at its first row)
      return new ArrayList<>(page.subList(0, firstOfLast));
    }
    throw new KeBackboneTransactionTooLargeException(last.appendXid());
  }

  /** How many Knowledge Engine fact rows are visible strictly after {@code cursor} — NO horizon filter. */
  public long backlog(KeBackboneCursor cursor) {
    return jdbc.sql(
            "SELECT count(*)::bigint FROM platform_event_backbone"
                + " WHERE event_type = ? AND (append_xid, event_id) > (?::xid8, ?::uuid)")
        .params(EVENT_TYPE, Long.toString(cursor.appendXid()), cursor.eventId().toString())
        .query(Long.class)
        .single();
  }
}

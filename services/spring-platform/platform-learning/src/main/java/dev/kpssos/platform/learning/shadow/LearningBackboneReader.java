package dev.kpssos.platform.learning.shadow;

import dev.kpssos.platform.learning.store.ShadowCursorStore;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Objects;
import javax.sql.DataSource;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * The consume-side read of the platform event backbone for the Learning shadow (WAVE7_EXECUTION_BRIEF §2 T5, §4 W7-F):
 * the append-only transport table {@code platform_event_backbone}. It copies the {@code KeBackboneReader} semantics:
 *
 * <ul>
 *   <li>rows are ordered and paged by the ROW pair {@code (append_xid, event_id)} — never by {@code published_at};
 *   <li>{@link #poll} returns only rows whose {@code append_xid} is strictly below the transaction visibility horizon
 *       ({@code pg_snapshot_xmin(pg_current_snapshot())}), so a still-running earlier backbone transaction is never
 *       overtaken (late commit); once a transaction clears the horizon every row it wrote is visible together;
 *   <li>a page never splits one backbone transaction; the total stays at most {@value #MAX_BATCH} rows, and a single
 *       transaction with more than {@value #MAX_BATCH} rows fails closed ({@link
 *       LearningBackboneTransactionTooLargeException}) — W7-T publishes at most 500 envelopes per transaction (T5);
 *   <li>the type list is EXACTLY the five {@code learning_fact_stream} types ({@link ShadowCursorStore#EVENT_TYPES}),
 *       bound as parameters — never {@code study.session.*} or {@code review.item.changed};
 *   <li>{@link #backlog} counts every visible row after the position (settled or not); SELECT only.
 * </ul>
 */
public final class LearningBackboneReader {

  /** The five event types this reader reads, in the order of {@link ShadowCursorStore#EVENT_TYPES}. */
  public static final List<String> EVENT_TYPES = ShadowCursorStore.EVENT_TYPES;

  public static final int MAX_BATCH = 500;

  private static final String TYPE_FILTER = "event_type IN (?, ?, ?, ?, ?)";

  private static final RowMapper<LearningBackboneMessage> ROW =
      (rs, n) ->
          new LearningBackboneMessage(
              rs.getString("event_id"),
              rs.getString("event_type"),
              rs.getString("envelope_json"),
              rs.getObject("published_at", OffsetDateTime.class).toInstant(),
              rs.getLong("append_xid"));

  private final JdbcClient jdbc;

  public LearningBackboneReader(DataSource backboneReadDataSource) {
    this.jdbc = JdbcClient.create(Objects.requireNonNull(backboneReadDataSource, "backboneReadDataSource"));
  }

  /**
   * The next bounded batch of SETTLED Learning fact rows strictly after {@code cursor}: whole backbone transactions only,
   * at most {@value #MAX_BATCH} rows in total (at most {@code limit} rows unless the last transaction needs completing).
   *
   * @throws LearningBackboneTransactionTooLargeException one transaction holds more than {@value #MAX_BATCH} rows after
   *     the cursor (fail closed: no row of it is returned)
   */
  public List<LearningBackboneMessage> poll(LearningBackboneCursor cursor, int limit) {
    int bounded = Math.min(Math.max(1, limit), MAX_BATCH);
    List<Object> params = new ArrayList<>(EVENT_TYPES);
    params.add(Long.toString(cursor.appendXid()));
    params.add(cursor.eventId().toString());
    params.add(bounded);
    List<LearningBackboneMessage> page =
        new ArrayList<>(
            jdbc.sql(
                    "SELECT event_id::text AS event_id, event_type, canonical_envelope AS envelope_json, published_at,"
                        + " append_xid::text::bigint AS append_xid"
                        + " FROM platform_event_backbone"
                        + " WHERE " + TYPE_FILTER
                        + " AND (append_xid, event_id) > (?::xid8, ?::uuid)"
                        + " AND append_xid < pg_snapshot_xmin(pg_current_snapshot())"
                        + " ORDER BY append_xid, event_id"
                        + " LIMIT ?")
                .params(params)
                .query(ROW)
                .list());
    if (page.size() < bounded) {
      // everything settled after the cursor fits: every transaction in the page is whole
      return page;
    }
    LearningBackboneMessage last = page.get(page.size() - 1);
    // one row more than the budget allows: seeing it proves the completion does not fit
    int budget = MAX_BATCH - page.size() + 1;
    List<Object> restParams = new ArrayList<>(EVENT_TYPES);
    restParams.add(Long.toString(last.appendXid()));
    restParams.add(last.eventId());
    restParams.add(budget);
    List<LearningBackboneMessage> rest =
        jdbc.sql(
                "SELECT event_id::text AS event_id, event_type, canonical_envelope AS envelope_json, published_at,"
                    + " append_xid::text::bigint AS append_xid"
                    + " FROM platform_event_backbone"
                    + " WHERE " + TYPE_FILTER + " AND append_xid = ?::xid8 AND event_id > ?::uuid"
                    + " ORDER BY event_id"
                    + " LIMIT ?")
            .params(restParams)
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
    throw new LearningBackboneTransactionTooLargeException(last.appendXid());
  }

  /** How many Learning fact rows are visible strictly after {@code cursor} — NO horizon filter. */
  public long backlog(LearningBackboneCursor cursor) {
    List<Object> params = new ArrayList<>(EVENT_TYPES);
    params.add(Long.toString(cursor.appendXid()));
    params.add(cursor.eventId().toString());
    return jdbc.sql(
            "SELECT count(*)::bigint FROM platform_event_backbone WHERE " + TYPE_FILTER
                + " AND (append_xid, event_id) > (?::xid8, ?::uuid)")
        .params(params)
        .query(Long.class)
        .single();
  }
}

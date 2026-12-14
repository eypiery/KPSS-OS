package dev.kpssos.platform.assessment.pinning;

import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Objects;
import javax.sql.DataSource;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * The consume-side read of the platform event backbone for Assessment question pinning (WAVE9_EXECUTION_BRIEF §2.1 T5,
 * §4 W9-S). It COPIES the semantics of the Account {@code RegistrationBackboneReader} and the Learning reader (it never
 * imports either):
 *
 * <ul>
 *   <li>it reads only {@code platform_event_backbone}, only the one type {@value PublishedQuestionEvent#EVENT_TYPE},
 *       bound as a parameter, and only through the DEDICATED read-only backbone pool ({@code
 *       kpss.platform.assessment.pinning.backbone-reader-datasource}) — never the runtime pool or an assessment pool;
 *   <li>rows are ordered by the ROW pair {@code (append_xid, event_id)}, never by {@code published_at};
 *   <li>only SETTLED rows are returned ({@code append_xid} strictly below {@code pg_snapshot_xmin(pg_current_snapshot())}),
 *       so a still-running earlier backbone transaction is never overtaken (late commit), and once a transaction clears
 *       the horizon every row it wrote is visible together;
 *   <li>a page holds WHOLE backbone transactions only. The position is therefore one number, the {@code append_xid} of
 *       the last fully consumed transaction ({@code assessment.pin_cursor.last_backbone_sequence}); a transaction with
 *       more rows than {@value #MAX_BATCH} fails closed ({@link PinningBackboneTransactionTooLargeException}). The W6-R
 *       relay publishes one envelope per backbone transaction;
 *   <li>SELECT only; bounded keyset paging, no {@code OFFSET}.
 * </ul>
 */
public final class PinningBackboneReader implements PinningBackbone {

  public static final int MAX_BATCH = 500;

  private static final String COLUMNS =
      "SELECT event_id::text AS event_id, event_type, envelope::text AS envelope_json, published_at,"
          + " append_xid::text::bigint AS append_xid FROM platform_event_backbone";

  private static final RowMapper<PinningBackboneMessage> ROW =
      (rs, n) ->
          new PinningBackboneMessage(
              rs.getString("event_id"),
              rs.getString("event_type"),
              rs.getString("envelope_json"),
              rs.getObject("published_at", OffsetDateTime.class).toInstant(),
              rs.getLong("append_xid"));

  private final JdbcClient jdbc;

  public PinningBackboneReader(DataSource backboneReadDataSource) {
    this.jdbc = JdbcClient.create(Objects.requireNonNull(backboneReadDataSource, "backboneReadDataSource"));
  }

  @Override
  public List<PinningBackboneMessage> poll(long afterAppendXid, int limit) {
    if (afterAppendXid < 0) throw new IllegalArgumentException("afterAppendXid must be >= 0");
    int bounded = Math.min(Math.max(1, limit), MAX_BATCH);
    List<PinningBackboneMessage> page =
        new ArrayList<>(
            jdbc.sql(
                    COLUMNS
                        + " WHERE event_type = ?"
                        + " AND append_xid > ?::xid8"
                        + " AND append_xid < pg_snapshot_xmin(pg_current_snapshot())"
                        + " ORDER BY append_xid, event_id"
                        + " LIMIT ?")
                .params(PublishedQuestionEvent.EVENT_TYPE, Long.toString(afterAppendXid), bounded)
                .query(ROW)
                .list());
    if (page.size() < bounded) {
      // everything settled after the position fits: every transaction in the page is whole
      return page;
    }
    PinningBackboneMessage last = page.get(page.size() - 1);
    // one row more than the budget allows: seeing it proves the completion does not fit
    int budget = MAX_BATCH - page.size() + 1;
    List<PinningBackboneMessage> rest =
        jdbc.sql(
                COLUMNS
                    + " WHERE event_type = ? AND append_xid = ?::xid8 AND event_id > ?::uuid"
                    + " ORDER BY event_id"
                    + " LIMIT ?")
            .params(PublishedQuestionEvent.EVENT_TYPE, Long.toString(last.appendXid()), last.eventId(), budget)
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
      // leave the last transaction whole for the next poll
      return new ArrayList<>(page.subList(0, firstOfLast));
    }
    throw new PinningBackboneTransactionTooLargeException(last.appendXid(), page.get(0).eventId(), MAX_BATCH);
  }
}

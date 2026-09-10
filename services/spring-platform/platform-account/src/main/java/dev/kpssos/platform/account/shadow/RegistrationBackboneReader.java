package dev.kpssos.platform.account.shadow;

import java.time.Instant;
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
 * <p>Bounded, keyset ({@code (published_at, event_id)}) paging (§J13 — no {@code OFFSET}).
 * The {@code event_type} filter is a bound parameter, never interpolated. It issues
 * {@code SELECT} only — the {@link DataSource} it is handed authenticates as a narrow
 * read-only role that cannot write the backbone and holds no grant on any business schema.
 */
public final class RegistrationBackboneReader {

  static final int MAX_BATCH = 500;

  private final JdbcClient jdbc;

  public RegistrationBackboneReader(DataSource backboneReadDataSource) {
    this.jdbc = JdbcClient.create(backboneReadDataSource);
  }

  /** The next bounded batch of messages of {@code eventType} strictly after {@code cursor}. */
  public List<BackboneMessage> poll(String eventType, BackboneCursor cursor, int limit) {
    int bounded = Math.min(Math.max(1, limit), MAX_BATCH);
    return jdbc
        .sql(
            """
            SELECT event_id, event_type, envelope::text AS envelope_json, published_at
            FROM platform_event_backbone
            WHERE event_type = ?
              AND (published_at, event_id) > (?::timestamptz, ?::uuid)
            ORDER BY published_at, event_id
            LIMIT ?
            """)
        .params(eventType, cursor.publishedAt().toString(), cursor.eventId().toString(), bounded)
        .query(
            (rs, rowNum) ->
                new BackboneMessage(
                    rs.getString("event_id"),
                    rs.getString("event_type"),
                    rs.getString("envelope_json"),
                    rs.getObject("published_at", OffsetDateTime.class).toInstant()))
        .list();
  }

  /** How many messages of {@code eventType} remain strictly after {@code cursor} (lag / drain signal). */
  public long backlog(String eventType, BackboneCursor cursor) {
    return jdbc
        .sql(
            "SELECT count(*)::bigint FROM platform_event_backbone"
                + " WHERE event_type = ? AND (published_at, event_id) > (?::timestamptz, ?::uuid)")
        .params(eventType, cursor.publishedAt().toString(), cursor.eventId().toString())
        .query(Long.class)
        .single();
  }

  /** The newest {@code published_at} on the backbone for {@code eventType}, or {@code null} when empty. */
  public Instant newestPublishedAt(String eventType) {
    OffsetDateTime newest =
        jdbc.sql("SELECT max(published_at) FROM platform_event_backbone WHERE event_type = ?")
            .param(eventType)
            .query(OffsetDateTime.class)
            .optional()
            .orElse(null);
    return newest == null ? null : newest.toInstant();
  }
}

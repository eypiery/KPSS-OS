package dev.kpssos.platform.foundation.outbox;

import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.platform.foundation.error.PlatformException;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/**
 * Isolated SQL for the Progress-style transactional outbox convention (§M9.3 / §J16). Every
 * operation joins the ambient Spring transaction (the {@link JdbcClient} uses
 * {@code DataSourceUtils}), so {@link #append} commits in the SAME local transaction as the
 * domain state mutation, and {@link #claimBatch}'s {@code FOR UPDATE SKIP LOCKED} rows stay
 * locked until that surrounding transaction commits.
 *
 * <p>This foundation registers no producer; the only writers are the synthetic canary
 * integration tests. A future outbox-bearing context owns its OWN outbox table + relay.
 */
@Component
public class OutboxStore {

  private static final int DEFAULT_BATCH = 50;
  private static final int MAX_BATCH = 200;
  private static final int MAX_PRUNE = 5_000;

  private final JdbcClient jdbc;
  private final ObjectMapper objectMapper;

  public OutboxStore(JdbcClient jdbc, ObjectMapper objectMapper) {
    this.jdbc = jdbc;
    this.objectMapper = objectMapper;
  }

  /** Append an event row in the CURRENT transaction. Strict-envelope validated first. */
  public void append(OutboxEnvelope envelope) {
    NeutralEnvelopes.requireStrict(envelope);
    String json = serialize(NeutralEnvelopes.toNeutral(envelope));
    jdbc.sql(
            """
            INSERT INTO platform_outbox
              (event_id, event_type, contract_version, aggregate_type, aggregate_id, envelope)
            VALUES (?::uuid, ?, ?, ?, ?, ?::jsonb)
            """)
        .params(
            envelope.eventId(),
            envelope.type(),
            envelope.contractVersion(),
            envelope.aggregateType(),
            envelope.aggregateId(),
            json)
        .update();
  }

  /**
   * Bounded claim — {@code FOR UPDATE SKIP LOCKED} so two relay workers can never claim the
   * same row. Local {@code created_at, event_id} order is a convenience, not a global
   * ordering promise. Must run inside the transaction that stays open for publish + mark.
   */
  public List<OutboxRecord> claimBatch(int limit) {
    int bounded = Math.min(Math.max(1, limit <= 0 ? DEFAULT_BATCH : limit), MAX_BATCH);
    return jdbc.sql(
            """
            SELECT event_id, event_type, contract_version, aggregate_type, aggregate_id,
                   envelope::text AS envelope_json, attempt_count
            FROM platform_outbox
            WHERE processed_at IS NULL
            ORDER BY created_at, event_id
            FOR UPDATE SKIP LOCKED
            LIMIT ?
            """)
        .param(bounded)
        .query(
            (rs, rowNum) -> {
              String raw = rs.getString("envelope_json");
              return new OutboxRecord(
                  rs.getString("event_id"),
                  rs.getString("event_type"),
                  rs.getString("contract_version"),
                  rs.getString("aggregate_type"),
                  rs.getString("aggregate_id"),
                  NeutralEnvelopes.fromNeutral(deserialize(raw)),
                  raw,
                  rs.getInt("attempt_count"));
            })
        .list();
  }

  /** Idempotent — {@code processed_at} is written only while still NULL. */
  public void markProcessed(String eventId) {
    jdbc.sql("UPDATE platform_outbox SET processed_at = now() WHERE event_id = ?::uuid AND processed_at IS NULL")
        .param(eventId)
        .update();
  }

  /** Failure accounting — {@code processed_at} stays NULL, attempt counter +1, bounded error. */
  public void markFailed(String eventId, String safeError) {
    jdbc.sql(
            """
            UPDATE platform_outbox
            SET attempt_count = attempt_count + 1,
                last_error = ?
            WHERE event_id = ?::uuid AND processed_at IS NULL
            """)
        .params(truncate(safeError), eventId)
        .update();
  }

  public Lag lag() {
    return jdbc.sql(
            """
            SELECT count(*)::bigint AS pending,
                   min(created_at) AS oldest,
                   EXTRACT(EPOCH FROM (now() - min(created_at)))::bigint AS age_seconds
            FROM platform_outbox
            WHERE processed_at IS NULL
            """)
        .query(
            (rs, rowNum) -> {
              long pending = rs.getLong("pending");
              OffsetDateTime oldest = rs.getObject("oldest", OffsetDateTime.class);
              Long age = pending > 0 ? rs.getLong("age_seconds") : null;
              return new Lag(pending, oldest != null ? oldest.toInstant() : null, age);
            })
        .single();
  }

  /** A COMPLETELY separate retention job — the relay never calls this. Processed rows only. */
  public int prune(Instant before, int limit) {
    if (before == null) {
      throw new IllegalArgumentException("prune requires an explicit cutoff");
    }
    int bounded = Math.min(Math.max(1, limit), MAX_PRUNE);
    List<String> deleted = new ArrayList<>();
    jdbc.sql(
            """
            DELETE FROM platform_outbox
            WHERE event_id IN (
              SELECT event_id FROM platform_outbox
              WHERE processed_at IS NOT NULL AND processed_at < ?
              ORDER BY processed_at
              LIMIT ?
            )
            RETURNING event_id
            """)
        .params(OffsetDateTime.ofInstant(before, java.time.ZoneOffset.UTC), bounded)
        .query((rs, rowNum) -> deleted.add(rs.getString("event_id")))
        .list();
    return deleted.size();
  }

  public Optional<OutboxRecord> find(String eventId) {
    return jdbc.sql(
            """
            SELECT event_id, event_type, contract_version, aggregate_type, aggregate_id,
                   envelope::text AS envelope_json, attempt_count
            FROM platform_outbox WHERE event_id = ?::uuid
            """)
        .param(eventId)
        .query(
            (rs, rowNum) -> {
              String raw = rs.getString("envelope_json");
              return new OutboxRecord(
                  rs.getString("event_id"),
                  rs.getString("event_type"),
                  rs.getString("contract_version"),
                  rs.getString("aggregate_type"),
                  rs.getString("aggregate_id"),
                  NeutralEnvelopes.fromNeutral(deserialize(raw)),
                  raw,
                  rs.getInt("attempt_count"));
            })
        .optional();
  }

  private String serialize(Object value) {
    try {
      return objectMapper.writeValueAsString(value);
    } catch (Exception e) {
      throw new PlatformException(
          dev.kpssos.platform.foundation.error.ErrorCategory.INTERNAL, "cannot serialize outbox envelope");
    }
  }

  private dev.kpssos.contracts.generated.EnrichedEventEnvelope deserialize(String json) {
    try {
      return objectMapper.readValue(json, dev.kpssos.contracts.generated.EnrichedEventEnvelope.class);
    } catch (Exception e) {
      throw new PlatformException(
          dev.kpssos.platform.foundation.error.ErrorCategory.INTERNAL, "cannot deserialize outbox envelope");
    }
  }

  private static String truncate(String value) {
    if (value == null) {
      return null;
    }
    return value.length() > 500 ? value.substring(0, 500) : value;
  }

  public record Lag(long pendingCount, Instant oldestUnprocessedAt, Long oldestAgeSeconds) {}
}

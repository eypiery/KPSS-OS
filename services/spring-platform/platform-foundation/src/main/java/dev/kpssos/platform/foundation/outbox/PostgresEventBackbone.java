package dev.kpssos.platform.foundation.outbox;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.List;
import javax.sql.DataSource;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * A disposable local-PostgreSQL persistent transport adapter (§M9.3 "zero-cost local
 * persistent backbone"). It lives in its OWN database — {@code kpss_platform_backbone} —
 * which is transport infrastructure, NOT a bounded-context DB. The relay's source
 * transaction and this adapter never share a connection (no 2PC).
 *
 * <p>Idempotent by {@code event_id}: {@code INSERT ... ON CONFLICT DO NOTHING}, then a
 * canonical-content comparison decides {@code ALREADY_PRESENT} vs a fail-closed conflict.
 */
public class PostgresEventBackbone implements EventBackbone {

  private final JdbcClient jdbc;
  private final ObjectMapper objectMapper;

  public PostgresEventBackbone(DataSource backboneDataSource, ObjectMapper objectMapper) {
    this.jdbc = JdbcClient.create(backboneDataSource);
    this.objectMapper = objectMapper;
    ensureSchema();
  }

  /** Transport-infra bootstrap — a separate DB with a single append-only table. */
  public final void ensureSchema() {
    jdbc.sql(
            """
            CREATE TABLE IF NOT EXISTS platform_event_backbone (
              event_id           UUID PRIMARY KEY,
              event_type         TEXT NOT NULL,
              canonical_envelope TEXT NOT NULL,
              envelope           JSONB NOT NULL,
              published_at       TIMESTAMPTZ NOT NULL DEFAULT now()
            )
            """)
        .update();
  }

  @Override
  public PublishOutcome publish(OutboxEnvelope envelope) {
    String canonical = CanonicalJson.canonicalize(NeutralEnvelopes.toNeutral(envelope));
    String json = serialize(NeutralEnvelopes.toNeutral(envelope));

    int inserted =
        jdbc.sql(
                """
                INSERT INTO platform_event_backbone (event_id, event_type, canonical_envelope, envelope)
                VALUES (?::uuid, ?, ?, ?::jsonb)
                ON CONFLICT (event_id) DO NOTHING
                """)
            .params(envelope.eventId(), envelope.type(), canonical, json)
            .update();
    if (inserted == 1) {
      return PublishOutcome.PUBLISHED;
    }

    List<String> existing =
        jdbc.sql("SELECT canonical_envelope FROM platform_event_backbone WHERE event_id = ?::uuid")
            .param(envelope.eventId())
            .query(String.class)
            .list();
    String stored = existing.isEmpty() ? null : existing.get(0);
    if (stored != null && stored.equals(canonical)) {
      return PublishOutcome.ALREADY_PRESENT;
    }
    throw new BackbonePublishConflictException(envelope.eventId());
  }

  public long count() {
    return jdbc.sql("SELECT count(*)::bigint FROM platform_event_backbone").query(Long.class).single();
  }

  public boolean contains(String eventId) {
    return jdbc.sql("SELECT count(*)::bigint FROM platform_event_backbone WHERE event_id = ?::uuid")
            .param(eventId)
            .query(Long.class)
            .single()
        > 0;
  }

  private String serialize(Object value) {
    try {
      return objectMapper.writeValueAsString(value);
    } catch (Exception e) {
      throw new IllegalStateException("cannot serialize backbone envelope", e);
    }
  }
}

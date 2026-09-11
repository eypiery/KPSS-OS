package dev.kpssos.platform.foundation.outbox;

import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.platform.foundation.persistence.SqlSafety;
import java.util.List;
import javax.sql.DataSource;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * A disposable local-PostgreSQL persistent transport adapter (§M9.3 "zero-cost local
 * persistent backbone"). It lives in its OWN database — {@code kpss_platform_backbone} —
 * which is transport infrastructure, NOT a bounded-context DB. The relay's source
 * transaction and this adapter never share a connection (no 2PC).
 *
 * <p>Every publish runs in a SHORT backbone transaction with application-controlled finite
 * bounds (§M9.6 R2D): transaction-local {@code statement_timeout} + {@code lock_timeout}
 * ({@code set_config(..., is_local := true)}) and a Spring transaction timeout that Spring
 * applies as a JDBC query timeout. The backbone {@link DataSource} additionally carries a
 * driver {@code socketTimeout} (see {@code OutboxConfig}). A blocked publish therefore
 * fails within a finite bound; the relay classifies that as
 * {@link BackbonePublishTimeoutException} by SQLSTATE, never by an English message.
 *
 * <p>Idempotent by {@code event_id}: {@code INSERT ... ON CONFLICT DO NOTHING}, then a
 * canonical-content comparison decides {@code ALREADY_PRESENT} vs a fail-closed conflict.
 *
 * <p><b>Append position (W2-D remediation — {@code W2_D_CURSOR_LATE_COMMIT_INVISIBILITY}).</b>
 * {@code published_at} is {@code now()} / {@code transaction_timestamp()} — <i>transaction
 * start</i> time, NOT commit order. A consumer that keys off {@code (published_at, event_id)}
 * can advance its cursor past a row that a longer-running earlier transaction later commits
 * with an older {@code published_at}, hiding that committed row from the live consumer. Every
 * row therefore also carries {@code append_xid xid8 DEFAULT pg_current_xact_id()} — the
 * inserting transaction's 64-bit, non-wrapping, strictly-monotonic id. A consumer advances
 * its cursor only past rows whose {@code append_xid} is below the current transaction
 * <i>visibility horizon</i> ({@code pg_snapshot_xmin(pg_current_snapshot())}); any row an
 * in-flight transaction could still commit has {@code append_xid >= horizon} and is left for
 * a later poll — so no committed event can stay permanently invisible. This is the local
 * Postgres-transport mechanism; a production backbone (product-open) uses native
 * commit-ordered offsets.
 */
public class PostgresEventBackbone implements EventBackbone {

  private final JdbcClient jdbc;
  private final ObjectMapper objectMapper;
  private final TransactionTemplate publishTx;
  private final int statementTimeoutMs;
  private final int lockTimeoutMs;

  public PostgresEventBackbone(DataSource backboneDataSource, ObjectMapper objectMapper) {
    this(backboneDataSource, objectMapper, 5_000, 2_000, 30);
  }

  public PostgresEventBackbone(
      DataSource backboneDataSource,
      ObjectMapper objectMapper,
      int statementTimeoutMs,
      int lockTimeoutMs,
      int transactionTimeoutSeconds) {
    this.jdbc = JdbcClient.create(backboneDataSource);
    this.objectMapper = objectMapper;
    this.statementTimeoutMs = Math.max(1, statementTimeoutMs);
    this.lockTimeoutMs = Math.max(1, lockTimeoutMs);
    this.publishTx = new TransactionTemplate(new DataSourceTransactionManager(backboneDataSource));
    this.publishTx.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
    this.publishTx.setIsolationLevel(TransactionDefinition.ISOLATION_READ_COMMITTED);
    this.publishTx.setTimeout(Math.max(1, transactionTimeoutSeconds));
    ensureSchema();
  }

  /**
   * Transport-infra bootstrap — a separate DB with a single append-only table. Idempotent:
   * safe to run on every construction. The {@code append_xid} column + its provisioning is
   * additive and forward-only (the local backbone has no Flyway stream — this Java-driven
   * {@code CREATE TABLE IF NOT EXISTS} / {@code ADD COLUMN IF NOT EXISTS} <i>is</i> the
   * backbone-transport migration mechanism; see the class javadoc).
   */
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

    // Append position — the inserting transaction's 64-bit non-wrapping id (W2-D remediation
    // W2_D_CURSOR_LATE_COMMIT_INVISIBILITY). Additive; existing rows are backfilled with one
    // value (they are all long-settled) before NOT NULL.
    jdbc.sql("ALTER TABLE platform_event_backbone ADD COLUMN IF NOT EXISTS append_xid xid8").update();
    jdbc.sql("UPDATE platform_event_backbone SET append_xid = pg_current_xact_id() WHERE append_xid IS NULL").update();
    jdbc.sql("ALTER TABLE platform_event_backbone ALTER COLUMN append_xid SET DEFAULT pg_current_xact_id()").update();
    jdbc.sql("ALTER TABLE platform_event_backbone ALTER COLUMN append_xid SET NOT NULL").update();
    jdbc.sql(
            "CREATE INDEX IF NOT EXISTS idx_platform_event_backbone_type_append_xid"
                + " ON platform_event_backbone (event_type, append_xid)")
        .update();
  }

  @Override
  public PublishOutcome publish(OutboxEnvelope envelope) {
    String canonical = CanonicalJson.canonicalize(NeutralEnvelopes.toNeutral(envelope));
    String json = serialize(NeutralEnvelopes.toNeutral(envelope));
    try {
      PublishOutcome outcome =
          publishTx.execute(
              status -> {
                SqlSafety.applyLocalTimeouts(jdbc, statementTimeoutMs, lockTimeoutMs);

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
              });
      return outcome != null ? outcome : PublishOutcome.PUBLISHED;
    } catch (BackbonePublishConflictException conflict) {
      throw conflict; // fail closed — not a timeout, propagate as-is
    } catch (RuntimeException error) {
      if (SqlSafety.isTimeoutOrCancellation(error)) {
        throw new BackbonePublishTimeoutException(envelope.eventId(), error);
      }
      throw error; // a fast transport error — the relay handles it per-row
    }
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

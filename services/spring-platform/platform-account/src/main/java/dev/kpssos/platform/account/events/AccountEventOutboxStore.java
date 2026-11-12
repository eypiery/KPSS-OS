package dev.kpssos.platform.account.events;

import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.contracts.generated.EnrichedEventEnvelope;
import dev.kpssos.platform.foundation.error.ErrorCategory;
import dev.kpssos.platform.foundation.error.PlatformException;
import dev.kpssos.platform.foundation.logging.SafeError;
import dev.kpssos.platform.foundation.outbox.NeutralEnvelopes;
import dev.kpssos.platform.foundation.outbox.OutboxEnvelope;
import dev.kpssos.platform.foundation.outbox.OutboxRecord;
import dev.kpssos.platform.foundation.outbox.OutboxStore;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * The Account Lifecycle {@code account.*} event outbox, adapted to the UNCHANGED Wave-1 {@link
 * dev.kpssos.platform.foundation.outbox.OutboxRelay} (§M9.3 / §J16 — Wave 2 gap S1).
 *
 * <p>The rows are written ONLY by the database primitives {@code apply_standing_transition} /
 * {@code request_account_deletion} (V013), in the same call as the standing mutation — there is
 * no Java producer path, so {@link #append} is refused. The runtime role holds {@code SELECT}
 * only on {@code account_lifecycle.outbox}; claiming and marking go through the narrow
 * {@code SECURITY DEFINER} relay primitives, which only ever see the four {@code account.*}
 * event types (V014 added {@code account.deletion_cancelled} / {@code account.restrictions.changed}) —
 * the V008 staff allow-list audit-intent rows in the same table are never claimed,
 * marked or published by this store.
 *
 * <p>Every call joins the ambient (relay source) transaction, exactly like the foundation store:
 * the claim's {@code FOR UPDATE SKIP LOCKED} row locks stay held until the relay's source
 * transaction commits. Every object reference is schema-qualified.
 */
public final class AccountEventOutboxStore extends OutboxStore {

  /** The only event types this store claims, marks or reports. */
  public static final Set<String> ACCOUNT_EVENT_TYPES =
      Set.of("account.status.changed", "account.deletion_requested", "account.deletion_cancelled", "account.restrictions.changed");

  private final JdbcClient jdbc;
  private final ObjectMapper objectMapper;

  public AccountEventOutboxStore(JdbcClient accountRuntimeJdbc, ObjectMapper objectMapper) {
    super(accountRuntimeJdbc, objectMapper);
    this.jdbc = accountRuntimeJdbc;
    this.objectMapper = objectMapper;
  }

  /** Refused — account events are produced only inside the database mutation primitives. */
  @Override
  public void append(OutboxEnvelope envelope) {
    throw new UnsupportedOperationException(
        "account.* events are appended only by the account_lifecycle mutation primitives, never from Java");
  }

  @Override
  public List<OutboxRecord> claimBatch(int limit) {
    return jdbc.sql(
            "SELECT event_id, event_type, contract_version, aggregate_type, aggregate_id, envelope_json, attempt_count"
                + " FROM account_lifecycle.claim_account_event_outbox(?)")
        .param(limit)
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

  @Override
  public void markProcessed(String eventId) {
    jdbc.sql("SELECT account_lifecycle.mark_account_event_outbox_processed(?::uuid)")
        .param(eventId)
        .query(Boolean.class)
        .single();
  }

  @Override
  public void markFailed(String eventId, Object error) {
    jdbc.sql("SELECT account_lifecycle.mark_account_event_outbox_failed(?::uuid, ?)")
        .params(eventId, SafeError.forStorage(error))
        .query(Boolean.class)
        .single();
  }

  @Override
  public Lag lag() {
    return jdbc.sql(
            """
            SELECT count(*)::bigint AS pending,
                   min(created_at) AS oldest,
                   EXTRACT(EPOCH FROM (now() - min(created_at)))::bigint AS age_seconds
            FROM account_lifecycle.outbox
            WHERE processed_at IS NULL
              AND event_type IN ('account.status.changed', 'account.deletion_requested',
                                 'account.deletion_cancelled', 'account.restrictions.changed')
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

  /** Refused — the runtime role has no DELETE on the outbox; retention is an owner concern. */
  @Override
  public int prune(Instant before, int limit) {
    throw new UnsupportedOperationException("account event outbox retention is not a runtime capability");
  }

  @Override
  public Optional<OutboxRecord> find(String eventId) {
    return jdbc.sql(
            """
            SELECT event_id, event_type, contract_version, aggregate_type, aggregate_id,
                   envelope::text AS envelope_json, attempt_count
            FROM account_lifecycle.outbox
            WHERE event_id = ?::uuid
              AND event_type IN ('account.status.changed', 'account.deletion_requested',
                                 'account.deletion_cancelled', 'account.restrictions.changed')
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

  private EnrichedEventEnvelope deserialize(String json) {
    try {
      return objectMapper.readValue(json, EnrichedEventEnvelope.class);
    } catch (Exception e) {
      throw new PlatformException(ErrorCategory.INTERNAL, "cannot deserialize account event envelope");
    }
  }
}

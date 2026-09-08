package dev.kpssos.platform.foundation.idempotency;

import dev.kpssos.platform.foundation.FoundationProperties;
import dev.kpssos.platform.foundation.error.IdempotencyConflictException;
import dev.kpssos.platform.foundation.outbox.CanonicalJson;
import java.util.List;
import java.util.Optional;
import javax.sql.DataSource;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/**
 * PostgreSQL {@link IdempotencyStore} on {@code platform_idempotency_key} (+ V002
 * {@code reservation_token} / {@code reservation_expires_at}).
 *
 * <ul>
 *   <li>{@code begin} either INSERTs a fresh reservation, atomically RECLAIMs an expired /
 *       legacy one (exactly one concurrent reclaimer wins), REPLAYs a completed result, or
 *       reports an unexpired IN_PROGRESS. Reservation expiry is authoritative on the
 *       <b>PostgreSQL</b> clock ({@code now()}), never a worker wall clock.
 *   <li>{@code complete} requires the caller's reservation token AND an unexpired
 *       reservation; a stale/foreign/expired token or a conflicting duplicate completion
 *       fails closed.
 * </ul>
 */
@Component
public class PostgresIdempotencyStore implements IdempotencyStore {

  private final JdbcClient jdbc;
  private final long reservationTtlMs;

  public PostgresIdempotencyStore(DataSource dataSource, FoundationProperties properties) {
    this.jdbc = JdbcClient.create(dataSource);
    this.reservationTtlMs = properties.idempotency().reservationTtlMs();
  }

  @Override
  public IdempotencyOutcome begin(IdempotencyKey key, String operation, RequestFingerprint fingerprint) {
    for (int attempt = 0; attempt < 3; attempt++) {
      IdempotencyOutcome outcome = tryBegin(key, operation, fingerprint.value());
      if (outcome != null) {
        return outcome;
      }
      // Lost a reclaim race; re-read and re-classify.
    }
    // Extremely contended — treat as in-progress rather than spin forever.
    return IdempotencyOutcome.inProgress();
  }

  private IdempotencyOutcome tryBegin(IdempotencyKey key, String operation, String fp) {
    List<String> fresh =
        jdbc.sql(
                """
                INSERT INTO platform_idempotency_key
                  (idempotency_key, operation, fingerprint, state, reservation_token, reservation_expires_at)
                VALUES (?, ?, ?, 'IN_PROGRESS', gen_random_uuid(),
                        now() + (? || ' milliseconds')::interval)
                ON CONFLICT (idempotency_key, operation) DO NOTHING
                RETURNING reservation_token::text
                """)
            .params(key.value(), operation, fp, String.valueOf(reservationTtlMs))
            .query(String.class)
            .list();
    if (!fresh.isEmpty()) {
      return IdempotencyOutcome.fresh(fresh.get(0));
    }

    Row row =
        jdbc.sql(
                """
                SELECT fingerprint, state, response_status, response_body::text AS response_body,
                       reservation_token::text AS reservation_token,
                       (reservation_expires_at IS NOT NULL AND reservation_expires_at > now()) AS unexpired
                FROM platform_idempotency_key WHERE idempotency_key = ? AND operation = ?
                """)
            .params(key.value(), operation)
            .query(
                (rs, n) ->
                    new Row(
                        rs.getString("fingerprint"),
                        rs.getString("state"),
                        (Integer) rs.getObject("response_status"),
                        rs.getString("response_body"),
                        rs.getString("reservation_token"),
                        rs.getBoolean("unexpired")))
            .single();

    if (!row.fingerprint().equals(fp)) {
      throw new IdempotencyConflictException("Idempotency-Key was already used for a different request");
    }
    if ("COMPLETED".equals(row.state())) {
      return IdempotencyOutcome.replay(row.status() != null ? row.status() : 200, row.body());
    }
    // IN_PROGRESS
    if (row.unexpired()) {
      return IdempotencyOutcome.inProgress();
    }
    // Expired reservation, or a legacy row with NULL reservation provenance (R6H) —
    // atomically reclaim. Exactly one concurrent reclaimer wins (the WHERE clause no
    // longer matches once the winner has set a future expiry).
    List<String> reclaimed =
        jdbc.sql(
                """
                UPDATE platform_idempotency_key
                SET reservation_token = gen_random_uuid(),
                    reservation_expires_at = now() + (? || ' milliseconds')::interval
                WHERE idempotency_key = ? AND operation = ? AND state = 'IN_PROGRESS'
                  AND (reservation_expires_at IS NULL OR reservation_expires_at <= now())
                RETURNING reservation_token::text
                """)
            .params(String.valueOf(reservationTtlMs), key.value(), operation)
            .query(String.class)
            .list();
    if (!reclaimed.isEmpty()) {
      return IdempotencyOutcome.reclaimed(reclaimed.get(0));
    }
    return null; // another thread reclaimed / completed first — caller re-classifies
  }

  @Override
  public void complete(
      IdempotencyKey key, String operation, String reservationToken, int status, String body) {
    int updated =
        jdbc.sql(
                """
                UPDATE platform_idempotency_key
                SET state = 'COMPLETED', response_status = ?, response_body = ?::jsonb, completed_at = now()
                WHERE idempotency_key = ? AND operation = ? AND state = 'IN_PROGRESS'
                  AND reservation_token = ?::uuid AND reservation_expires_at > now()
                """)
            .params(status, body, key.value(), operation, reservationToken)
            .update();
    if (updated == 1) {
      return;
    }

    Optional<CompleteRow> current =
        jdbc.sql(
                """
                SELECT state, response_status, response_body::text AS response_body,
                       (reservation_token = ?::uuid) AS same_token,
                       (reservation_expires_at IS NOT NULL AND reservation_expires_at > now()) AS unexpired
                FROM platform_idempotency_key WHERE idempotency_key = ? AND operation = ?
                """)
            .params(reservationToken, key.value(), operation)
            .query(
                (rs, n) ->
                    new CompleteRow(
                        rs.getString("state"),
                        (Integer) rs.getObject("response_status"),
                        rs.getString("response_body"),
                        rs.getBoolean("same_token"),
                        rs.getBoolean("unexpired")))
            .optional();

    CompleteRow row =
        current.orElseThrow(
            () -> new IdempotencyConflictException("complete() called for an unreserved idempotency key"));

    if ("COMPLETED".equals(row.state())) {
      if (row.sameToken() && sameResult(row, status, body)) {
        return; // response-loss duplicate completion by the SAME owner — safe no-op
      }
      throw new IdempotencyConflictException(
          "Idempotency-Key completion conflict — a stale token or a divergent completion intent");
    }
    // still IN_PROGRESS: either a foreign token, or this token's reservation has expired.
    throw new IdempotencyConflictException(
        "Idempotency-Key reservation is not current for this token — fail closed");
  }

  public long count() {
    List<Long> rows = jdbc.sql("SELECT count(*)::bigint FROM platform_idempotency_key").query(Long.class).list();
    return rows.isEmpty() ? 0 : rows.get(0);
  }

  private static boolean sameResult(CompleteRow row, int status, String body) {
    if (row.status() == null || row.status() != status) {
      return false;
    }
    String stored = row.body();
    if (stored == null && body == null) {
      return true;
    }
    if (stored == null || body == null) {
      return false;
    }
    return CanonicalJson.canonicalizeJsonString(stored).equals(CanonicalJson.canonicalizeJsonString(body));
  }

  private record Row(
      String fingerprint, String state, Integer status, String body, String reservationToken, boolean unexpired) {}

  private record CompleteRow(String state, Integer status, String body, boolean sameToken, boolean unexpired) {}
}

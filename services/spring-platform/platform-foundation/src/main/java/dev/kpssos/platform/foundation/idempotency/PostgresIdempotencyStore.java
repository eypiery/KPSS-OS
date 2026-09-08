package dev.kpssos.platform.foundation.idempotency;

import dev.kpssos.platform.foundation.error.IdempotencyConflictException;
import java.util.List;
import java.util.Optional;
import javax.sql.DataSource;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/**
 * PostgreSQL {@link IdempotencyStore} on {@code platform_idempotency_key}. The
 * {@code (idempotency_key, operation)} primary key + {@code INSERT ... ON CONFLICT DO
 * NOTHING} makes concurrent same-key requests resolve to ONE logical record: exactly one
 * caller gets {@code NEW}, the rest see {@code IN_PROGRESS} or (once done) {@code REPLAY}.
 * A different fingerprint for the same key fails closed.
 */
@Component
public class PostgresIdempotencyStore implements IdempotencyStore {

  private final JdbcClient jdbc;

  public PostgresIdempotencyStore(DataSource dataSource) {
    this.jdbc = JdbcClient.create(dataSource);
  }

  @Override
  public IdempotencyOutcome begin(IdempotencyKey key, String operation, RequestFingerprint fingerprint) {
    String fp = fingerprint.value();
    int inserted =
        jdbc.sql(
                """
                INSERT INTO platform_idempotency_key (idempotency_key, operation, fingerprint, state)
                VALUES (?, ?, ?, 'IN_PROGRESS')
                ON CONFLICT (idempotency_key, operation) DO NOTHING
                """)
            .params(key.value(), operation, fp)
            .update();
    if (inserted == 1) {
      return IdempotencyOutcome.fresh();
    }

    Row row =
        jdbc.sql(
                "SELECT fingerprint, state, response_status, response_body::text AS response_body"
                    + " FROM platform_idempotency_key WHERE idempotency_key = ? AND operation = ?")
            .params(key.value(), operation)
            .query((rs, n) -> new Row(rs.getString("fingerprint"), rs.getString("state"),
                (Integer) rs.getObject("response_status"), rs.getString("response_body")))
            .single();

    if (!row.fingerprint().equals(fp)) {
      throw new IdempotencyConflictException(
          "Idempotency-Key was already used for a different request");
    }
    if ("COMPLETED".equals(row.state())) {
      return IdempotencyOutcome.replay(row.status() != null ? row.status() : 200, row.body());
    }
    return IdempotencyOutcome.inProgress();
  }

  @Override
  public void complete(IdempotencyKey key, String operation, int status, String body) {
    int updated =
        jdbc.sql(
                """
                UPDATE platform_idempotency_key
                SET state = 'COMPLETED', response_status = ?, response_body = ?::jsonb, completed_at = now()
                WHERE idempotency_key = ? AND operation = ? AND state = 'IN_PROGRESS'
                """)
            .params(status, body, key.value(), operation)
            .update();
    if (updated != 1) {
      // Either already completed (a duplicate complete — safe) or never reserved.
      Optional<String> state =
          jdbc.sql("SELECT state FROM platform_idempotency_key WHERE idempotency_key = ? AND operation = ?")
              .params(key.value(), operation)
              .query(String.class)
              .optional();
      if (state.isEmpty()) {
        throw new IllegalStateException("complete() called for an unreserved idempotency key");
      }
    }
  }

  public long count() {
    List<Long> rows = jdbc.sql("SELECT count(*)::bigint FROM platform_idempotency_key").query(Long.class).list();
    return rows.isEmpty() ? 0 : rows.get(0);
  }

  private record Row(String fingerprint, String state, Integer status, String body) {}
}

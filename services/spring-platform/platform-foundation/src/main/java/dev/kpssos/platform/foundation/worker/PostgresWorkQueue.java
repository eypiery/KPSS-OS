package dev.kpssos.platform.foundation.worker;

import com.fasterxml.jackson.databind.ObjectMapper;
import dev.kpssos.platform.foundation.logging.SafeError;
import dev.kpssos.platform.foundation.outbox.CanonicalJson;
import dev.kpssos.platform.foundation.worker.WorkModel.CompleteOutcome;
import dev.kpssos.platform.foundation.worker.WorkModel.EnqueueInput;
import dev.kpssos.platform.foundation.worker.WorkModel.EnqueueResult;
import dev.kpssos.platform.foundation.worker.WorkModel.FailOutcome;
import dev.kpssos.platform.foundation.worker.WorkModel.WorkClaim;
import dev.kpssos.platform.foundation.worker.WorkModel.WorkSnapshot;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import javax.sql.DataSource;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * PostgreSQL adapter for {@link WorkQueue}. Short claim transaction with {@code FOR UPDATE
 * SKIP LOCKED}; a per-claim {@code lease_token} (a CAS fence — a stale worker's ACK / fail
 * / renew is refused); retry with a persisted {@code available_at}; explicit
 * {@code DEAD_LETTER}. At-least-once only — no exactly-once, no 2PC.
 *
 * <p>{@link #complete} additionally records the completing lease generation
 * ({@code completed_by_token} / {@code completed_by_owner}, V002) so a stale worker whose
 * lease was reclaimed cannot receive a false idempotent success after the current holder
 * completes the work (§M9.6 R1 — M96-WORKER-STALE-GENERATION-ACK).
 */
public class PostgresWorkQueue implements WorkQueue {

  private final JdbcClient jdbc;
  private final TransactionTemplate claimTx;
  private final ObjectMapper objectMapper;

  public PostgresWorkQueue(DataSource dataSource, ObjectMapper objectMapper) {
    this.jdbc = JdbcClient.create(dataSource);
    this.objectMapper = objectMapper;
    this.claimTx = new TransactionTemplate(new DataSourceTransactionManager(dataSource));
    this.claimTx.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
    this.claimTx.setIsolationLevel(TransactionDefinition.ISOLATION_READ_COMMITTED);
  }

  @Override
  public EnqueueResult enqueue(EnqueueInput input) {
    String workVersion = input.workVersion() != null ? input.workVersion() : "v1";
    int maxAttempts = WorkRetry.clampMaxAttempts(input.maxAttempts());
    long availableInMs = input.availableInMs() != null ? Math.max(0, input.availableInMs()) : 0;
    String payloadJson = serialize(input.payload());

    if (input.dedupeKey() != null && !input.dedupeKey().isBlank()) {
      Optional<Existing> existing =
          jdbc.sql(
                  "SELECT work_id, work_version, payload::text AS payload_json FROM platform_work_queue"
                      + " WHERE work_type = ? AND dedupe_key = ?")
              .params(input.workType(), input.dedupeKey())
              .query(
                  (rs, n) ->
                      new Existing(rs.getString("work_id"), rs.getString("work_version"), rs.getString("payload_json")))
              .optional();
      if (existing.isPresent()) {
        Existing row = existing.get();
        if (!row.workVersion().equals(workVersion)) {
          throw new WorkIdempotencyConflictException(
              "dedupe key reused with a different workVersion",
              WorkIdempotencyConflictException.ConflictField.WORK_VERSION);
        }
        if (!CanonicalJson.canonicalizeJsonString(row.payloadJson())
            .equals(CanonicalJson.canonicalize(input.payload()))) {
          throw new WorkIdempotencyConflictException(
              "dedupe key reused with a semantically different payload",
              WorkIdempotencyConflictException.ConflictField.PAYLOAD);
        }
        return new EnqueueResult(row.workId(), true);
      }
    }

    String workId = UUID.randomUUID().toString();
    boolean hasDedupe = input.dedupeKey() != null && !input.dedupeKey().isBlank();
    String sql =
        "INSERT INTO platform_work_queue"
            + " (work_id, work_type, work_version, payload, state, max_attempts, available_at, dedupe_key)"
            + " VALUES (?::uuid, ?, ?, ?::jsonb, 'PENDING', ?, now() + (? || ' milliseconds')::interval, ?)"
            + (hasDedupe ? " ON CONFLICT (work_type, dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING" : "");
    int inserted =
        jdbc.sql(sql)
            .params(
                workId,
                input.workType(),
                workVersion,
                payloadJson,
                maxAttempts,
                String.valueOf(availableInMs),
                input.dedupeKey())
            .update();
    if (inserted == 1) {
      return new EnqueueResult(workId, false);
    }
    // lost an enqueue race — return the winner (re-validated by the recursive call's guard)
    return enqueue(input);
  }

  @Override
  public List<WorkClaim> claim(String leaseOwner, int batchSize, long leaseMs) {
    int bounded = Math.min(Math.max(1, batchSize), 100);
    long lease = Math.min(Math.max(1_000L, leaseMs), 600_000L);
    return claimTx.execute(
        status ->
            jdbc.sql(
                    """
                    UPDATE platform_work_queue q
                    SET state = 'LEASED',
                        lease_owner = ?,
                        lease_token = gen_random_uuid(),
                        lease_expires_at = now() + (? || ' milliseconds')::interval,
                        updated_at = now()
                    FROM (
                      SELECT work_id FROM platform_work_queue
                      WHERE (state IN ('PENDING', 'RETRY_WAIT') AND available_at <= now())
                         OR (state = 'LEASED' AND lease_expires_at < now())
                      ORDER BY available_at, created_at
                      FOR UPDATE SKIP LOCKED
                      LIMIT ?
                    ) due
                    WHERE q.work_id = due.work_id
                    RETURNING q.work_id, q.work_type, q.work_version, q.payload::text AS payload_json,
                              q.attempt_count, q.max_attempts, q.lease_token, q.lease_owner, q.lease_expires_at
                    """)
                .params(leaseOwner, String.valueOf(lease), bounded)
                .query(
                    (rs, n) ->
                        new WorkClaim(
                            rs.getString("work_id"),
                            rs.getString("work_type"),
                            rs.getString("work_version"),
                            deserializePayload(rs.getString("payload_json")),
                            rs.getInt("attempt_count") + 1,
                            rs.getInt("max_attempts"),
                            rs.getString("lease_token"),
                            rs.getString("lease_owner"),
                            rs.getObject("lease_expires_at", OffsetDateTime.class).toInstant()))
                .list());
  }

  @Override
  public Instant renewLease(String workId, String leaseToken, String leaseOwner, long leaseMs) {
    long lease = Math.min(Math.max(1_000L, leaseMs), 600_000L);
    List<OffsetDateTime> renewed =
        jdbc.sql(
                """
                UPDATE platform_work_queue
                SET lease_expires_at = now() + (? || ' milliseconds')::interval, updated_at = now()
                WHERE work_id = ?::uuid AND lease_token = ?::uuid AND lease_owner = ?
                  AND state = 'LEASED' AND lease_expires_at > now()
                RETURNING lease_expires_at
                """)
            .params(String.valueOf(lease), workId, leaseToken, leaseOwner)
            .query((rs, n) -> rs.getObject("lease_expires_at", OffsetDateTime.class))
            .list();
    if (renewed.isEmpty()) {
      throw new WorkStateException("lease lost, fenced or expired for work " + workId);
    }
    return renewed.get(0).toInstant();
  }

  @Override
  public CompleteOutcome complete(String workId, String leaseToken, String leaseOwner) {
    // 1. Active-lease completion — transition AND persist the completing generation in ONE
    //    statement, then clear the active lease fields (R1A).
    int updated =
        jdbc.sql(
                """
                UPDATE platform_work_queue
                SET state = 'COMPLETED', completed_at = now(),
                    completed_by_token = lease_token, completed_by_owner = lease_owner,
                    lease_token = NULL, lease_owner = NULL, lease_expires_at = NULL, updated_at = now()
                WHERE work_id = ?::uuid AND lease_token = ?::uuid AND lease_owner = ?
                  AND state = 'LEASED' AND lease_expires_at > now()
                """)
            .params(workId, leaseToken, leaseOwner)
            .update();
    if (updated == 1) {
      return new CompleteOutcome(false);
    }

    // 2. Not an active-lease completion — classify against the durable row.
    Optional<String> state =
        jdbc.sql("SELECT state FROM platform_work_queue WHERE work_id = ?::uuid")
            .param(workId)
            .query(String.class)
            .optional();
    if (state.isEmpty()) {
      throw new WorkStateException("cannot complete work " + workId + " — no such work item");
    }
    if (!"COMPLETED".equals(state.get())) {
      throw new WorkStateException(
          "cannot complete work " + workId + " — lease lost/fenced or wrong state (" + state.get() + ")");
    }

    // 3. COMPLETED. A duplicate ACK is a SAFE no-op ONLY when THIS caller's generation is
    //    the one that completed it (response-loss replay). A stale generation — or a
    //    legacy row with NULL provenance that cannot be proven — fails closed (R1B C/D).
    long sameGeneration =
        jdbc.sql(
                """
                SELECT count(*)::bigint FROM platform_work_queue
                WHERE work_id = ?::uuid AND state = 'COMPLETED'
                  AND completed_by_token = ?::uuid AND completed_by_owner = ?
                """)
            .params(workId, leaseToken, leaseOwner)
            .query(Long.class)
            .single();
    if (sameGeneration == 1) {
      return new CompleteOutcome(true);
    }
    throw new WorkStateException(
        "stale or unverifiable completion generation for work " + workId + " — fail closed");
  }

  @Override
  public FailOutcome fail(String workId, String leaseToken, String leaseOwner, String safeError) {
    return claimTx.execute(
        status -> {
          List<Integer[]> rows =
              jdbc.sql(
                      "SELECT attempt_count, max_attempts FROM platform_work_queue"
                          + " WHERE work_id = ?::uuid AND lease_token = ?::uuid AND lease_owner = ?"
                          + " AND state = 'LEASED' AND lease_expires_at > now() FOR UPDATE")
                  .params(workId, leaseToken, leaseOwner)
                  .query((rs, n) -> new Integer[] {rs.getInt("attempt_count"), rs.getInt("max_attempts")})
                  .list();
          if (rows.isEmpty()) {
            throw new WorkStateException("cannot fail work " + workId + " — lease lost/fenced or wrong state");
          }
          int attemptCount = rows.get(0)[0];
          int maxAttempts = rows.get(0)[1];
          int nextAttempt = attemptCount + 1;
          // R5 — the durable boundary NEVER trusts the caller's "safeError" to be safe.
          String error = SafeError.forStorage(safeError);

          if (nextAttempt >= maxAttempts) {
            jdbc.sql(
                    "UPDATE platform_work_queue SET state='DEAD_LETTER', attempt_count=?, last_error=?,"
                        + " dead_lettered_at=now(), lease_token=NULL, lease_owner=NULL, lease_expires_at=NULL,"
                        + " updated_at=now() WHERE work_id=?::uuid")
                .params(nextAttempt, error, workId)
                .update();
            return new FailOutcome(FailOutcome.Outcome.DEAD_LETTER, nextAttempt, null);
          }

          long delayMs = WorkRetry.computeDelayMs(nextAttempt);
          OffsetDateTime availableAt =
              jdbc.sql(
                      "UPDATE platform_work_queue SET state='RETRY_WAIT', attempt_count=?, last_error=?,"
                          + " available_at = now() + (? || ' milliseconds')::interval,"
                          + " lease_token=NULL, lease_owner=NULL, lease_expires_at=NULL, updated_at=now()"
                          + " WHERE work_id=?::uuid RETURNING available_at")
                  .params(nextAttempt, error, String.valueOf(delayMs), workId)
                  .query((rs, n) -> rs.getObject("available_at", OffsetDateTime.class))
                  .single();
          return new FailOutcome(FailOutcome.Outcome.RETRY_WAIT, nextAttempt, availableAt.toInstant());
        });
  }

  @Override
  public List<WorkSnapshot> listDeadLetters(int limit) {
    int bounded = Math.min(Math.max(1, limit), 500);
    return jdbc.sql(
            "SELECT * FROM platform_work_queue WHERE state = 'DEAD_LETTER' ORDER BY dead_lettered_at LIMIT ?")
        .param(bounded)
        .query((rs, n) -> mapSnapshot(rs))
        .list();
  }

  @Override
  public Optional<WorkSnapshot> inspect(String workId) {
    return jdbc.sql("SELECT * FROM platform_work_queue WHERE work_id = ?::uuid")
        .param(workId)
        .query((rs, n) -> mapSnapshot(rs))
        .optional();
  }

  private WorkSnapshot mapSnapshot(java.sql.ResultSet rs) throws java.sql.SQLException {
    return new WorkSnapshot(
        rs.getString("work_id"),
        rs.getString("work_type"),
        rs.getString("work_version"),
        WorkState.valueOf(rs.getString("state")),
        rs.getInt("attempt_count"),
        rs.getInt("max_attempts"),
        instantOf(rs, "available_at"),
        rs.getString("lease_owner"),
        instantOf(rs, "lease_expires_at"),
        rs.getString("last_error"),
        instantOf(rs, "completed_at"),
        instantOf(rs, "dead_lettered_at"));
  }

  private static Instant instantOf(java.sql.ResultSet rs, String column) throws java.sql.SQLException {
    OffsetDateTime value = rs.getObject(column, OffsetDateTime.class);
    return value != null ? value.toInstant() : null;
  }

  private String serialize(Map<String, Object> payload) {
    try {
      return objectMapper.writeValueAsString(payload == null ? Map.of() : payload);
    } catch (Exception e) {
      throw new IllegalArgumentException("work payload is not serializable", e);
    }
  }

  @SuppressWarnings("unchecked")
  private Map<String, Object> deserializePayload(String json) {
    try {
      return objectMapper.readValue(json, Map.class);
    } catch (Exception e) {
      return Map.of();
    }
  }

  private record Existing(String workId, String workVersion, String payloadJson) {}
}

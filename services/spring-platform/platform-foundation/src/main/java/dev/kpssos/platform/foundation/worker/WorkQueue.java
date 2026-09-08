package dev.kpssos.platform.foundation.worker;

import dev.kpssos.platform.foundation.worker.WorkModel.CompleteOutcome;
import dev.kpssos.platform.foundation.worker.WorkModel.EnqueueInput;
import dev.kpssos.platform.foundation.worker.WorkModel.EnqueueResult;
import dev.kpssos.platform.foundation.worker.WorkModel.FailOutcome;
import dev.kpssos.platform.foundation.worker.WorkModel.WorkClaim;
import dev.kpssos.platform.foundation.worker.WorkModel.WorkSnapshot;
import java.time.Instant;
import java.util.List;
import java.util.Optional;

/**
 * A durable directed-work queue: at-least-once delivery to one logical handler group,
 * lease / visibility with a fencing token, bounded retry with a persisted backoff, and a
 * queryable dead-letter state (§J3 / §J7 / §J8 / §J10).
 *
 * <p>LOCKED semantics: handlers MUST be idempotent (a crash after the side effect but
 * before ACK re-executes); NO exactly-once execution, NO exactly-once outcome, NO 2PC.
 *
 * <p>This is the capability boundary — a PostgreSQL adapter is one implementation; the
 * product choice stays open (M42). A future Spring context instantiates its OWN queue
 * inside its boundary; there is no central platform business work DB.
 */
public interface WorkQueue {

  EnqueueResult enqueue(EnqueueInput input);

  /**
   * Claim up to {@code batchSize} due items in ONE short transaction ({@code FOR UPDATE
   * SKIP LOCKED} + set the lease + a fresh {@code leaseToken}, commit). Also reclaims
   * items whose lease has expired. The handler runs OUTSIDE this call.
   */
  List<WorkClaim> claim(String leaseOwner, int batchSize, long leaseMs);

  /** Extend an ACTIVE lease. Fails closed if the lease was lost / fenced / expired. */
  Instant renewLease(String workId, String leaseToken, String leaseOwner, long leaseMs);

  /** ACK success — only with the CURRENT lease token. A duplicate ACK is an idempotent no-op. */
  CompleteOutcome complete(String workId, String leaseToken, String leaseOwner);

  /** Record a handler failure — increments the attempt count once, then RETRY_WAIT or DEAD_LETTER. */
  FailOutcome fail(String workId, String leaseToken, String leaseOwner, String safeError);

  /** Durable, queryable dead-letter state (§J10). NEVER auto-consumed. */
  List<WorkSnapshot> listDeadLetters(int limit);

  Optional<WorkSnapshot> inspect(String workId);
}

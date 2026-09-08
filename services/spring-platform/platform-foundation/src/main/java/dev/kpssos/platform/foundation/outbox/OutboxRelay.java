package dev.kpssos.platform.foundation.outbox;

import dev.kpssos.platform.foundation.FoundationProperties;
import java.util.List;
import java.util.concurrent.atomic.AtomicBoolean;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * The reusable bounded relay convention (§M9.3 / §J16, hardened per §M9.6 R2):
 *
 * <ul>
 *   <li><b>bounded claim</b> — {@code FOR UPDATE SKIP LOCKED}, LIMIT n; safe concurrent
 *       workers, no table-wide lock;
 *   <li><b>application-controlled finite waits</b> — the source transaction opens with
 *       transaction-local {@code statement_timeout} + {@code lock_timeout} and a Spring
 *       transaction timeout; the backbone publish carries its OWN finite bounds. A blocked
 *       backbone can never hold the source {@code FOR UPDATE SKIP LOCKED} row locks
 *       indefinitely. (This does NOT bound the low-level durable COMMIT — that stays
 *       DB-engine responsibility for DEV_READY, §M9.3 governance.)
 *   <li><b>publish before mark</b> — {@code backbone.publish(...)} resolves before
 *       {@code markProcessed}; a crash / source-mark failure in between re-publishes
 *       (recovered as {@code ALREADY_PRESENT}) — <b>at-least-once</b>, never exactly-once;
 *   <li><b>publish / source-mark are classified separately</b> — a backbone timeout is
 *       relay-owned (record the failure, then CUT the batch: N hung events cannot compound
 *       to ~N × timeout); a fast transport error records the failure and continues; a
 *       SOURCE statement error / abort is NOT re-classified as a publish failure — it
 *       propagates and the whole source transaction rolls back;
 *   <li><b>graceful shutdown</b> — {@link #requestStop()} cuts the current batch cleanly.
 * </ul>
 *
 * <p>No 2PC: the backbone publish and the source mark are separate transactions on
 * separate databases.
 */
public class OutboxRelay {

  private final OutboxStore outboxStore;
  private final EventBackbone backbone;
  private final TransactionTemplate sourceTx;
  private final int sourceStatementTimeoutMs;
  private final int sourceLockTimeoutMs;
  private final AtomicBoolean stopRequested = new AtomicBoolean(false);

  public OutboxRelay(
      OutboxStore outboxStore, EventBackbone backbone, PlatformTransactionManager sourceTxManager) {
    this(outboxStore, backbone, sourceTxManager, FoundationProperties.Outbox.defaults());
  }

  public OutboxRelay(
      OutboxStore outboxStore,
      EventBackbone backbone,
      PlatformTransactionManager sourceTxManager,
      FoundationProperties.Outbox config) {
    this.outboxStore = outboxStore;
    this.backbone = backbone;
    this.sourceStatementTimeoutMs = config.sourceStatementTimeoutMs();
    this.sourceLockTimeoutMs = config.sourceLockTimeoutMs();
    this.sourceTx = new TransactionTemplate(sourceTxManager);
    this.sourceTx.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
    this.sourceTx.setIsolationLevel(TransactionDefinition.ISOLATION_READ_COMMITTED);
    // R2C — an additional finite safety net on the whole source transaction.
    this.sourceTx.setTimeout(config.sourceTransactionTimeoutSeconds());
  }

  public void requestStop() {
    stopRequested.set(true);
  }

  public void resetStop() {
    stopRequested.set(false);
  }

  public boolean isStopRequested() {
    return stopRequested.get();
  }

  /** Drain ONE bounded batch inside one source transaction. */
  public RelayResult drainOnce(int batchSize) {
    if (stopRequested.get()) {
      return RelayResult.empty();
    }
    RelayResult result =
        sourceTx.execute(
            status -> {
              // R2B — transaction-local server-side deadlines FIRST, before the claim.
              outboxStore.applySourceTransactionBounds(sourceStatementTimeoutMs, sourceLockTimeoutMs);

              List<OutboxRecord> claimed = outboxStore.claimBatch(batchSize);
              if (claimed.isEmpty()) {
                return RelayResult.empty();
              }
              int published = 0;
              int alreadyPresent = 0;
              int failed = 0;
              boolean aborted = false;
              boolean timedOut = false;

              for (OutboxRecord row : claimed) {
                if (stopRequested.get()) {
                  aborted = true;
                  break;
                }

                EventBackbone.PublishOutcome outcome;
                try {
                  outcome = backbone.publish(row.envelope()); // R2G — ONLY the publish here.
                } catch (BackbonePublishConflictException conflict) {
                  outboxStore.markFailed(row.eventId(), "backbone content conflict");
                  failed++;
                  continue;
                } catch (BackbonePublishTimeoutException timeout) {
                  // R2F — a relay-owned downstream-transport hang. The SOURCE tx is still
                  // healthy: record this row's failure accounting, then CUT the batch so the
                  // source tx commits its successful prefix and releases every remaining
                  // claimed row lock. Untouched rows stay retryable for a later pass.
                  outboxStore.markFailed(row.eventId(), "backbone publish exceeded its bound");
                  failed++;
                  timedOut = true;
                  break;
                } catch (RuntimeException fastTransportError) {
                  outboxStore.markFailed(row.eventId(), fastTransportError);
                  failed++;
                  continue;
                }

                // Publish succeeded (or safe duplicate). NOW mark. If THIS throws it is a
                // SOURCE-side failure (statement_timeout / aborted tx) — it is NOT a publish
                // failure and is NOT caught here: it propagates so the whole source
                // transaction rolls back (the backbone may already hold the event; a retry
                // recovers via ALREADY_PRESENT).
                outboxStore.markProcessed(row.eventId());
                if (outcome == EventBackbone.PublishOutcome.ALREADY_PRESENT) {
                  alreadyPresent++;
                } else {
                  published++;
                }
              }
              return new RelayResult(claimed.size(), published, alreadyPresent, failed, aborted, timedOut);
            });
    return result != null ? result : RelayResult.empty();
  }
}

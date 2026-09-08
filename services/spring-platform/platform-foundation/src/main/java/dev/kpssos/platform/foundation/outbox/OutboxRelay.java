package dev.kpssos.platform.foundation.outbox;

import dev.kpssos.platform.foundation.error.PlatformException;
import java.util.List;
import java.util.concurrent.atomic.AtomicBoolean;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * The reusable bounded relay convention (§M9.3 / §J16):
 *
 * <ul>
 *   <li><b>bounded claim</b> — {@code FOR UPDATE SKIP LOCKED}, LIMIT n; safe concurrent
 *       workers, no table-wide lock;
 *   <li><b>publish before mark</b> — {@code backbone.publish(...)} resolves before
 *       {@code markProcessed}; a crash in between re-publishes (recovered as
 *       {@code ALREADY_PRESENT} next pass) — <b>at-least-once</b>, never exactly-once;
 *   <li><b>same eventId on retry</b> — the persisted envelope is replayed verbatim;
 *   <li>an ordinary publish error leaves the row retryable ({@code processed_at} NULL,
 *       attempt +1); a fail-closed content conflict is recorded and NOT marked processed;
 *   <li><b>graceful shutdown</b> — {@link #requestStop()} cuts the current batch cleanly
 *       (the source transaction still commits its successful prefix).
 * </ul>
 *
 * <p>No 2PC: the backbone publish and the source mark are separate transactions on
 * separate databases.
 */
public class OutboxRelay {

  private final OutboxStore outboxStore;
  private final EventBackbone backbone;
  private final TransactionTemplate sourceTx;
  private final AtomicBoolean stopRequested = new AtomicBoolean(false);

  public OutboxRelay(
      OutboxStore outboxStore, EventBackbone backbone, PlatformTransactionManager sourceTxManager) {
    this.outboxStore = outboxStore;
    this.backbone = backbone;
    this.sourceTx = new TransactionTemplate(sourceTxManager);
    this.sourceTx.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
    this.sourceTx.setIsolationLevel(TransactionDefinition.ISOLATION_READ_COMMITTED);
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
              List<OutboxRecord> claimed = outboxStore.claimBatch(batchSize);
              if (claimed.isEmpty()) {
                return RelayResult.empty();
              }
              int published = 0;
              int alreadyPresent = 0;
              int failed = 0;
              boolean aborted = false;

              for (OutboxRecord row : claimed) {
                if (stopRequested.get()) {
                  aborted = true;
                  break;
                }
                try {
                  EventBackbone.PublishOutcome outcome = backbone.publish(row.envelope());
                  outboxStore.markProcessed(row.eventId());
                  if (outcome == EventBackbone.PublishOutcome.ALREADY_PRESENT) {
                    alreadyPresent++;
                  } else {
                    published++;
                  }
                } catch (BackbonePublishConflictException conflict) {
                  // Fail closed: a conflicting redefinition of one event id is permanent —
                  // record it, never mark processed, never fabricate.
                  outboxStore.markFailed(row.eventId(), "backbone content conflict");
                  failed++;
                } catch (RuntimeException publishError) {
                  outboxStore.markFailed(row.eventId(), safe(publishError));
                  failed++;
                }
              }
              return new RelayResult(claimed.size(), published, alreadyPresent, failed, aborted);
            });
    return result != null ? result : RelayResult.empty();
  }

  private static String safe(RuntimeException error) {
    if (error instanceof PlatformException platform) {
      return platform.code() + ": " + platform.getMessage();
    }
    String message = error.getMessage();
    if (message == null) {
      return error.getClass().getSimpleName();
    }
    return message.length() > 300 ? message.substring(0, 300) : message;
  }
}

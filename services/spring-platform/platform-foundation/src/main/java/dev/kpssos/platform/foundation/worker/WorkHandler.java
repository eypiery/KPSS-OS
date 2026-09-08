package dev.kpssos.platform.foundation.worker;

/**
 * A business-effect handler for one work type. Contract:
 *
 * <ul>
 *   <li>it MUST be idempotent — see {@link WorkContext};
 *   <li>it mutates ONLY its own context's state (§J5.1);
 *   <li>it runs OUTSIDE any claim transaction (the {@link WorkerRunner} guarantees this);
 *   <li>a thrown exception is a failure — the runner records it and the item retries or
 *       dead-letters.
 * </ul>
 */
@FunctionalInterface
public interface WorkHandler {
  void handle(WorkContext context) throws Exception;
}

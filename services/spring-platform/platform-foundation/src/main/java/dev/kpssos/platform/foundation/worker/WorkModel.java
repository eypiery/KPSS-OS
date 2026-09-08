package dev.kpssos.platform.foundation.worker;

import java.time.Instant;
import java.util.Map;

/** Value types for the durable work queue. */
public final class WorkModel {

  private WorkModel() {}

  /** Record intent-to-do-work. {@code payload} is a bounded snapshot — stable ids only, NEVER a secret. */
  public record EnqueueInput(
      String workType,
      Map<String, Object> payload,
      String workVersion,
      Integer maxAttempts,
      Long availableInMs,
      String dedupeKey) {

    public static EnqueueInput of(String workType, Map<String, Object> payload) {
      return new EnqueueInput(workType, payload, "v1", null, null, null);
    }
  }

  public record EnqueueResult(String workId, boolean deduplicated) {}

  /** A leased unit of work handed to a handler OUTSIDE the claim transaction. */
  public record WorkClaim(
      String workId,
      String workType,
      String workVersion,
      Map<String, Object> payload,
      int attempt,
      int maxAttempts,
      String leaseToken,
      String leaseOwner,
      Instant leaseExpiresAt) {}

  public record FailOutcome(Outcome outcome, int attempt, Instant availableAt) {
    public enum Outcome {
      RETRY_WAIT,
      DEAD_LETTER
    }
  }

  public record CompleteOutcome(boolean idempotent) {}

  public record WorkSnapshot(
      String workId,
      String workType,
      String workVersion,
      WorkState state,
      int attemptCount,
      int maxAttempts,
      Instant availableAt,
      String leaseOwner,
      Instant leaseExpiresAt,
      String lastError,
      Instant completedAt,
      Instant deadLetteredAt) {}
}

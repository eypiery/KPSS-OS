package dev.kpssos.platform.account.init;

import java.time.Instant;

/**
 * The durable, Account-Lifecycle-owned initialization checkpoint (V005
 * {@code account_lifecycle.account_initialization_checkpoint}).
 *
 * <p>{@code lastCommittedIndex} is the count of validated identities that are DURABLY
 * processed — advanced only inside the same transaction as their
 * {@code bootstrap_active_standing} effects. {@code processedEligible + processedExcluded ==
 * lastCommittedIndex} is a DB {@code CHECK}, so the checkpoint cannot lie about business rows
 * having committed. Completion requires {@code lastCommittedIndex == totalIdentities} and is
 * one-way.
 */
public record AccountInitializationCheckpoint(
    String batchId,
    String sourceViewToken,
    Status status,
    long lastCommittedIndex,
    long totalIdentities,
    long eligibleIdentities,
    long excludedIdentities,
    long processedEligible,
    long processedExcluded,
    Instant createdAt,
    Instant updatedAt,
    Instant completedAt) {

  public enum Status {
    IN_PROGRESS("in_progress"),
    COMPLETED("completed");

    private final String wire;

    Status(String wire) {
      this.wire = wire;
    }

    public String wire() {
      return wire;
    }

    public static Status fromWire(String value) {
      for (Status s : values()) {
        if (s.wire.equals(value)) {
          return s;
        }
      }
      throw new IllegalArgumentException("unknown initialization checkpoint status");
    }
  }

  public boolean isComplete() {
    return status == Status.COMPLETED;
  }

  public long remaining() {
    return totalIdentities - lastCommittedIndex;
  }
}

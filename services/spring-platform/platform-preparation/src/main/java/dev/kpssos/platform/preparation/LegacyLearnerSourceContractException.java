package dev.kpssos.platform.preparation;

/** A {@link LegacyLearnerSource} violated its paging contract (unordered, oversized, or no progress). */
public final class LegacyLearnerSourceContractException extends RuntimeException {

  public LegacyLearnerSourceContractException(String message) {
    super(message);
  }
}

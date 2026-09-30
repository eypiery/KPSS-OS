package dev.kpssos.platform.preparation;

/**
 * {@code user_id -> selected preparation_id} did not resolve to a Preparation owned by that user
 * (fail closed, MIGRATION_ROADMAP §M13.4). Consumers must treat this as "no Preparation context",
 * never fall back to a guessed or default Preparation.
 */
public final class NoSelectedPreparationException extends RuntimeException {

  public NoSelectedPreparationException(String message) {
    super(message);
  }
}

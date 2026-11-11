package dev.kpssos.platform.app.bootstrap;

/**
 * A legacy learner-state owner could not be read (transport failure, timeout, non-200). The migration batch aborts with
 * no write; a later run resumes from the committed checkpoint. The message never carries a credential or a URL.
 */
public final class LearnerSourceUnavailableException extends RuntimeException {

  public LearnerSourceUnavailableException(String message) {
    super(message);
  }
}

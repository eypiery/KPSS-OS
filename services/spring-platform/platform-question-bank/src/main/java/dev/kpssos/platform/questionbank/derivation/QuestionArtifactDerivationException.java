package dev.kpssos.platform.questionbank.derivation;

/**
 * The deriver refuses an inconsistent or tampered QuestionVersion (fail closed): the secret row belongs to another
 * version, the answer key names no option, the stored content no longer matches its content hash, or the rationale split
 * contradicts the release policy (decision T7). The message never carries question content or the answer key.
 */
public final class QuestionArtifactDerivationException extends RuntimeException {

  private static final long serialVersionUID = 1L;

  public QuestionArtifactDerivationException(String message) {
    super(message);
  }
}

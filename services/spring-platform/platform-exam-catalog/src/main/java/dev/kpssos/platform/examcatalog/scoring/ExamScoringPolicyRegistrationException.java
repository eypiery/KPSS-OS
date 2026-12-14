package dev.kpssos.platform.examcatalog.scoring;

import java.util.Objects;

/** A refused scoring-policy registration (W9-K). The message carries no id, credential or database detail. */
public final class ExamScoringPolicyRegistrationException extends IllegalStateException {

  /** Low-cardinality, operator-facing reason. */
  public enum Reason {
    /** the policy's exam version is not published */
    EXAM_VERSION_ABSENT,
    /** a different policy is already registered for the exam version */
    CONFLICTING_POLICY
  }

  private final Reason reason;

  public ExamScoringPolicyRegistrationException(Reason reason, String message) {
    super(message);
    this.reason = Objects.requireNonNull(reason, "reason");
  }

  public Reason reason() {
    return reason;
  }
}

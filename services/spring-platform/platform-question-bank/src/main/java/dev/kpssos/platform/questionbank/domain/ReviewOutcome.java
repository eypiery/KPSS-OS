package dev.kpssos.platform.questionbank.domain;

/**
 * The KE review vocabulary — exactly the V017 {@code chk_question_review_outcome} list: approve →
 * {@link QuestionStatus#APPROVED}, rework → {@link QuestionStatus#DRAFT}, reject → {@link
 * QuestionStatus#REJECTED} (terminal).
 */
public enum ReviewOutcome {
  APPROVE("approve", QuestionStatus.APPROVED),
  REWORK("rework", QuestionStatus.DRAFT),
  REJECT("reject", QuestionStatus.REJECTED);

  private final String wire;
  private final QuestionStatus nextStatus;

  ReviewOutcome(String wire, QuestionStatus nextStatus) {
    this.wire = wire;
    this.nextStatus = nextStatus;
  }

  public String wire() {
    return wire;
  }

  /** The status a review with this outcome moves the question to. */
  public QuestionStatus nextStatus() {
    return nextStatus;
  }

  public static ReviewOutcome fromWire(String value) {
    for (ReviewOutcome o : values()) {
      if (o.wire.equals(value)) return o;
    }
    throw new IllegalArgumentException("not a review outcome");
  }
}

package dev.kpssos.platform.questionbank.domain;

/**
 * The question authoring status — exactly the V017 {@code chk_question_status} list and the contract
 * {@code QuestionBankStatus}: the Knowledge Engine content vocabulary plus {@code rejected}, the
 * terminal outcome of a {@code reject} review. {@link QuestionLifecycle} owns the transitions.
 */
public enum QuestionStatus {
  DRAFT("draft"),
  REVIEW("review"),
  APPROVED("approved"),
  PUBLISHED("published"),
  REJECTED("rejected"),
  DEPRECATED("deprecated"),
  ARCHIVED("archived");

  private final String wire;

  QuestionStatus(String wire) {
    this.wire = wire;
  }

  /** The stored / wire spelling (lowercase). */
  public String wire() {
    return wire;
  }

  public static QuestionStatus fromWire(String value) {
    for (QuestionStatus s : values()) {
      if (s.wire.equals(value)) return s;
    }
    throw new IllegalArgumentException("not a question status");
  }
}

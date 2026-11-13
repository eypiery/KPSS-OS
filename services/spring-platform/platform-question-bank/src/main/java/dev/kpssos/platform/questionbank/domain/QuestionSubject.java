package dev.kpssos.platform.questionbank.domain;

/** The question subject — exactly the V017 {@code chk_question_subject} list (the five fixed KE subjects), in order. */
public enum QuestionSubject {
  MATEMATIK("matematik"),
  TARIH("tarih"),
  COGRAFYA("cografya"),
  VATANDASLIK("vatandaslik"),
  TURKCE("turkce");

  private final String wire;

  QuestionSubject(String wire) {
    this.wire = wire;
  }

  public String wire() {
    return wire;
  }

  public static QuestionSubject fromWire(String value) {
    for (QuestionSubject s : values()) {
      if (s.wire.equals(value)) return s;
    }
    throw new IllegalArgumentException("not a question subject");
  }
}

package dev.kpssos.platform.learning.store;

/** The three evidence datasets (V019 {@code learning_evidence.evidence_kind}). */
public enum EvidenceKind {
  STUDY_SESSION("study_session"),
  SR_REVIEW("sr_review"),
  WRONG_ANSWER("wrong_answer");

  private final String dbValue;

  EvidenceKind(String dbValue) {
    this.dbValue = dbValue;
  }

  public String dbValue() {
    return dbValue;
  }

  public static EvidenceKind fromDbValue(String value) {
    for (EvidenceKind k : values()) {
      if (k.dbValue.equals(value)) {
        return k;
      }
    }
    throw new IllegalArgumentException("unknown evidence kind: " + value);
  }
}

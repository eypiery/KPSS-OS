package dev.kpssos.platform.learning.domain.evidence;

/**
 * W7-D1 — the three Learning evidence datasets ({@code learning_evidence.evidence_kind}, WAVE7_EXECUTION_BRIEF §2 T2
 * item 1). {@link #dbValue()} is the stored text.
 */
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
}

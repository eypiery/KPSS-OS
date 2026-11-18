package dev.kpssos.platform.learning.store;

/**
 * The kind of one evidence revision (WAVE7_EXECUTION_BRIEF §2 T7; V019 {@code learning_evidence.revision_kind}). A
 * create appends {@link #RECORDED} (revision 1, or the next revision after a retraction), an edit {@link #SUPERSEDED},
 * a delete {@link #RETRACTED}. A ref is live iff its latest revision is {@code RECORDED} or {@code SUPERSEDED}.
 */
public enum RevisionKind {
  RECORDED("recorded"),
  SUPERSEDED("superseded"),
  RETRACTED("retracted");

  private final String dbValue;

  RevisionKind(String dbValue) {
    this.dbValue = dbValue;
  }

  public String dbValue() {
    return dbValue;
  }

  /** True iff a ref whose latest revision has this kind is live. */
  public boolean live() {
    return this != RETRACTED;
  }

  public static RevisionKind fromDbValue(String value) {
    for (RevisionKind k : values()) {
      if (k.dbValue.equals(value)) {
        return k;
      }
    }
    throw new IllegalArgumentException("unknown revision kind: " + value);
  }
}

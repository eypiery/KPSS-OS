package dev.kpssos.platform.learning.domain.evidence;

/**
 * W7-D1 — the kind of one evidence revision ({@code learning_evidence.revision_kind}, WAVE7_EXECUTION_BRIEF §2 T7): a
 * legacy create appends {@link #RECORDED}, an edit {@link #SUPERSEDED}, a delete (direct, cascade or import) {@link
 * #RETRACTED}. A ref is live iff its latest revision is RECORDED or SUPERSEDED.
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

  /** RECORDED or SUPERSEDED. */
  public boolean isLive() {
    return this != RETRACTED;
  }
}

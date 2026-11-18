package dev.kpssos.platform.learning.store;

/** The five legacy progress-api datasets (V019 {@code learning_unmapped.dataset} values, one mirror table each). */
public enum LearningDataset {
  STUDY_SESSION("study_session", "legacy_study_session"),
  WRONG_ANSWER("wrong_answer", "legacy_wrong_answer"),
  SR_ITEM("sr_item", "legacy_sr_item"),
  SR_REVIEW("sr_review", "legacy_sr_review"),
  TOPIC_PROGRESS("topic_progress", "legacy_topic_progress");

  private final String dbValue;
  private final String mirrorTable;

  LearningDataset(String dbValue, String mirrorTable) {
    this.dbValue = dbValue;
    this.mirrorTable = mirrorTable;
  }

  /** The stored value ({@code learning_unmapped.dataset}). */
  public String dbValue() {
    return dbValue;
  }

  /** The V019 mirror table of this dataset. */
  public String mirrorTable() {
    return mirrorTable;
  }

  public static LearningDataset fromDbValue(String value) {
    for (LearningDataset d : values()) {
      if (d.dbValue.equals(value)) {
        return d;
      }
    }
    throw new IllegalArgumentException("unknown learning dataset: " + value);
  }
}

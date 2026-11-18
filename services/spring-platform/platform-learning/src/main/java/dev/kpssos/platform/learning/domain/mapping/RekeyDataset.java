package dev.kpssos.platform.learning.domain.mapping;

/**
 * W7-D2 — the legacy datasets the topic re-key planner classifies (WAVE7_EXECUTION_BRIEF §4 W7-D2). The five planned
 * datasets are study sessions, wrong answers, topic progress and the two SR item kinds; {@link #SR_UNKNOWN_REF_TYPE}
 * holds the SR items whose raw {@code ref_type} is neither {@code konu} nor {@code yanlis} (empty included), so no
 * input row is filed under a kind it does not have.
 */
public enum RekeyDataset {
  STUDY_SESSIONS,
  WRONG_ANSWERS,
  USER_TOPIC_PROGRESS,
  SR_KONU,
  SR_YANLIS,
  SR_UNKNOWN_REF_TYPE
}

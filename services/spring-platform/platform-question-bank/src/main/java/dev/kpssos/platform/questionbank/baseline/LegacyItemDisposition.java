package dev.kpssos.platform.questionbank.baseline;

/**
 * The {@code question_bank.legacy_item_map.disposition} vocabulary — exactly the V017 {@code chk_legacy_item_map_disposition}
 * list (window decision W2-7). Only {@link #QUESTION_VERSION} may omit a reason.
 */
public enum LegacyItemDisposition {
  /** The legacy item IS that QuestionVersion. */
  QUESTION_VERSION,
  /** The legacy item duplicates another imported item (same stem and answer); it points at that version. */
  DUPLICATE,
  /** The legacy item has no QuestionVersion at this revision (a non-pool challenge, or changed content); with the reason. */
  NOT_IMPORTED
}

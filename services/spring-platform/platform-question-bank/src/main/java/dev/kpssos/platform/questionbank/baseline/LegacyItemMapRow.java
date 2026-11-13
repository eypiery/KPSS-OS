package dev.kpssos.platform.questionbank.baseline;

import java.util.Objects;
import java.util.UUID;

/**
 * One {@code question_bank.legacy_item_map} row of a revision (the source and revision are the import's own). {@code
 * questionId} / {@code questionVersionId} are both set unless the disposition is {@link LegacyItemDisposition#NOT_IMPORTED}.
 */
public record LegacyItemMapRow(String legacyItemId, LegacyItemDisposition disposition, UUID questionId, UUID questionVersionId, String reason) {

  public LegacyItemMapRow {
    Objects.requireNonNull(legacyItemId, "legacyItemId");
    Objects.requireNonNull(disposition, "disposition");
    boolean linked = disposition != LegacyItemDisposition.NOT_IMPORTED;
    if (linked != (questionVersionId != null) || (questionId == null) != (questionVersionId == null)) {
      throw new IllegalArgumentException("a " + disposition + " row " + (linked ? "needs" : "has no") + " question / version ids");
    }
    if (disposition != LegacyItemDisposition.QUESTION_VERSION && (reason == null || reason.isBlank())) {
      throw new IllegalArgumentException("a " + disposition + " row needs a reason");
    }
  }
}

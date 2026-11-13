package dev.kpssos.platform.questionbank.baseline;

import dev.kpssos.platform.questionbank.domain.QuestionSubject;
import java.util.Collections;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;

/**
 * The outcome of one {@link BaselineQuestionImporter#importPool} run.
 *
 * @param alreadyImported the revision's map was already present and identical: the run wrote nothing
 * @param versionsInserted the QuestionVersions this run minted (question + version + secret + outbox event each)
 * @param insertedBySubject {@code versionsInserted} per subject (every subject present, zero included)
 * @param rows the revision's full map, in legacy-id order (pool items first, then the non-pool challenges)
 */
public record BaselineImportResult(
    String legacySource,
    String revision,
    boolean alreadyImported,
    int versionsInserted,
    Map<QuestionSubject, Integer> insertedBySubject,
    List<LegacyItemMapRow> rows) {

  public BaselineImportResult {
    insertedBySubject = Collections.unmodifiableMap(new EnumMap<>(insertedBySubject));
    rows = List.copyOf(rows);
  }

  /** The number of map rows per disposition (every disposition present, zero included). */
  public Map<LegacyItemDisposition, Integer> rowsByDisposition() {
    Map<LegacyItemDisposition, Integer> counts = new EnumMap<>(LegacyItemDisposition.class);
    for (LegacyItemDisposition d : LegacyItemDisposition.values()) counts.put(d, 0);
    for (LegacyItemMapRow row : rows) counts.merge(row.disposition(), 1, Integer::sum);
    return Collections.unmodifiableMap(counts);
  }
}

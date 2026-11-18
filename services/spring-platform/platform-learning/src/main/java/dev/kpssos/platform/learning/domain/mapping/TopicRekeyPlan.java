package dev.kpssos.platform.learning.domain.mapping;

import java.util.List;
import java.util.Map;

/**
 * W7-D2 — the re-key plan: one {@link RekeyEntry} per input row (sorted by dataset, user id text, legacy ref), the count
 * of rows per dataset per class (every dataset and class present, zero included), the N:1 contributor lists and the
 * subject/topic mismatches keyed by topic (sorted by topic key).
 */
public record TopicRekeyPlan(
    List<RekeyEntry> entries,
    Map<RekeyDataset, Map<RekeyClass, Integer>> counts,
    List<MergeGroup> mergeGroups,
    List<SubjectMismatch> subjectMismatches) {

  public TopicRekeyPlan {
    entries = List.copyOf(entries);
    counts = Map.copyOf(counts);
    mergeGroups = List.copyOf(mergeGroups);
    subjectMismatches = List.copyOf(subjectMismatches);
  }

  public int total(RekeyClass rekeyClass) {
    return counts.values().stream().mapToInt(m -> m.getOrDefault(rekeyClass, 0)).sum();
  }

  public int total() {
    return counts.values().stream().flatMap(m -> m.values().stream()).mapToInt(Integer::intValue).sum();
  }
}

package dev.kpssos.platform.learning.domain.mapping;

import java.util.List;
import java.util.UUID;

/**
 * W7-D2 — the contributor list of one N:1 concept for one learner and dataset: every row of the learner in that dataset
 * that targets the concept ({@code contributorRefs}, sorted), the topics those rows came from
 * ({@code contributorTopics}, sorted, distinct) and the concept's whole mapping fan-in ({@code fanInTopics}).
 */
public record MergeGroup(
    RekeyDataset dataset,
    UUID userId,
    UUID conceptId,
    List<String> contributorRefs,
    List<String> contributorTopics,
    List<String> fanInTopics) {

  public MergeGroup {
    contributorRefs = List.copyOf(contributorRefs);
    contributorTopics = List.copyOf(contributorTopics);
    fanInTopics = List.copyOf(fanInTopics);
  }
}

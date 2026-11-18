package dev.kpssos.platform.learning.domain.mapping;

import java.util.List;
import java.util.Objects;

/**
 * W7-D2 — the planner's input: the legacy topic-keyed rows of any number of learners plus the effective mapping shape.
 * {@code wrongAnswers} doubles as the route for {@code yanlis} SR items (matched by {@code (userId, legacyRef)}).
 */
public record TopicRekeyInput(
    List<LegacyTopicRow> studySessions,
    List<LegacyTopicRow> wrongAnswers,
    List<LegacyTopicRow> topicProgress,
    List<LegacySrRef> srItems,
    MappingShape mapping) {

  public TopicRekeyInput {
    studySessions = List.copyOf(Objects.requireNonNull(studySessions, "studySessions"));
    wrongAnswers = List.copyOf(Objects.requireNonNull(wrongAnswers, "wrongAnswers"));
    topicProgress = List.copyOf(Objects.requireNonNull(topicProgress, "topicProgress"));
    srItems = List.copyOf(Objects.requireNonNull(srItems, "srItems"));
    Objects.requireNonNull(mapping, "mapping");
  }

  public int inputRefCount() {
    return studySessions.size() + wrongAnswers.size() + topicProgress.size() + srItems.size();
  }
}

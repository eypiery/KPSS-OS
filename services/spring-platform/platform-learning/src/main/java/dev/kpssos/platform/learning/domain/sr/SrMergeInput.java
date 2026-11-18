package dev.kpssos.platform.learning.domain.sr;

import dev.kpssos.platform.learning.domain.mapping.TopicResolution;
import java.util.List;
import java.util.Map;
import java.util.Objects;

/**
 * W7-D2 — everything one SR merge reads: the legacy SR items (any number of learners), the learners' wrong-answer topic
 * references (the only route for {@code yanlis} items), and the effective mapping's resolution per raw legacy topic
 * reference. A topic reference absent from {@code topicResolutions} counts as {@code UNKNOWN_TOPIC_KEY}.
 */
public record SrMergeInput(
    List<LegacySrItem> items, List<LegacyWrongAnswerTopic> wrongAnswers, Map<String, TopicResolution> topicResolutions) {

  public SrMergeInput {
    items = List.copyOf(Objects.requireNonNull(items, "items"));
    wrongAnswers = List.copyOf(Objects.requireNonNull(wrongAnswers, "wrongAnswers"));
    topicResolutions = Map.copyOf(Objects.requireNonNull(topicResolutions, "topicResolutions"));
  }
}

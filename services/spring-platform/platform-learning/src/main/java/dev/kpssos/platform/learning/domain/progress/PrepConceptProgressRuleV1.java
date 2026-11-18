package dev.kpssos.platform.learning.domain.progress;

import dev.kpssos.platform.learning.domain.glk.ConceptFanInMap;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.SortedMap;
import java.util.UUID;

/**
 * W7-D1 — the concept-level progress rule {@code prep-concept-progress-v1} (WAVE7_EXECUTION_BRIEF §1 C37, §2 T2 item 5,
 * T11, §4 W7-D1, D-W7-29), mirrored by {@code packages/contracts/src/learning-prep-concept-progress.ts}; both are held to
 * {@code contracts/conformance/learning.prep-concept-progress.v1.golden.json}.
 *
 * <p>A RECORDED DEFAULT, not a validated domain decision: real-data execution waits for NEEDS_HUMAN {@code
 * W7-HUM-PREP-CONCEPT-RULE-SIGNOFF}, whose fixture is the golden.
 *
 * <ul>
 *   <li>The fan-in of a concept is the mapping's WHOLE fan-in, never the learner's touched topics (D-W7-29: a writer and
 *       a checker both falling back to touched topics would agree on an overstated N:1 completion).
 *   <li>A row exists iff at least one fan-in topic has a legacy row; otherwise the concept is absent (never a fabricated
 *       false row).
 *   <li>{@code isCompleted} iff EVERY fan-in topic is completed; a fan-in topic without a legacy row counts as not
 *       completed. 1:1 carries, 1:N replicates, N:1 needs all of its topics.
 *   <li>{@code contributingTopicIds} = the whole fan-in, sorted by lowercase UUID text.
 * </ul>
 */
public final class PrepConceptProgressRuleV1 implements PrepConceptProgressRule {

  /** The rule id (D-W7-29). */
  public static final String RULE_ID = "prep-concept-progress-v1";

  /** Stable rejection codes (the TS {@code PREP_CONCEPT_PROGRESS_REJECTIONS}, same order). */
  public enum Rejection {
    INVALID_FAN_IN,
    DUPLICATE_TOPIC
  }

  /** The input is not one consistent completion set over one fan-in. */
  public static final class InputRejected extends IllegalArgumentException {
    private final Rejection rejection;

    InputRejected(Rejection rejection, String detail) {
      super(rejection + ": " + detail);
      this.rejection = rejection;
    }

    public Rejection rejection() {
      return rejection;
    }
  }

  @Override
  public String ruleId() {
    return RULE_ID;
  }

  @Override
  public List<PrepConceptProgressRow> apply(
      UUID mappingId, Map<UUID, ? extends Collection<UUID>> fanInInput, List<PrepTopicCompletion> topics) {
    Objects.requireNonNull(mappingId, "mappingId");
    Objects.requireNonNull(topics, "topics");
    SortedMap<UUID, List<UUID>> fanIn;
    try {
      fanIn = ConceptFanInMap.normalise(fanInInput);
    } catch (ConceptFanInMap.InvalidFanIn e) {
      throw new InputRejected(Rejection.INVALID_FAN_IN, e.getMessage());
    }

    Map<UUID, Boolean> completion = new HashMap<>();
    for (PrepTopicCompletion topic : topics) {
      Objects.requireNonNull(topic, "topic");
      if (completion.putIfAbsent(topic.curriculumTopicId(), topic.isCompleted()) != null) {
        throw new InputRejected(Rejection.DUPLICATE_TOPIC, "topic " + topic.curriculumTopicId() + " appears twice");
      }
    }

    List<PrepConceptProgressRow> rows = new ArrayList<>();
    for (Map.Entry<UUID, List<UUID>> e : fanIn.entrySet()) {
      List<UUID> fan = e.getValue();
      if (fan.stream().noneMatch(completion::containsKey)) continue;
      boolean completed = fan.stream().allMatch(t -> Boolean.TRUE.equals(completion.get(t)));
      rows.add(new PrepConceptProgressRow(e.getKey(), completed, fan, RULE_ID, mappingId));
    }
    return List.copyOf(rows);
  }
}

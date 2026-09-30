package dev.kpssos.platform.curriculum;

import static dev.kpssos.platform.curriculum.SyntheticConcepts.concept;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.kpssos.platform.curriculum.TopicConceptResolution.Outcome;
import java.util.List;
import org.junit.jupiter.api.Test;

/** Pure unit tests: a lookup answer can never present "nothing" as a mapping. */
class TopicConceptResolutionTest {

  @Test
  void concept_ids_are_present_if_and_only_if_the_outcome_is_MAPPED() {
    assertThat(TopicConceptResolution.mapped(List.of(concept(1))).conceptIds()).containsExactly(concept(1));

    for (Outcome outcome : Outcome.values()) {
      if (outcome == Outcome.MAPPED) continue;
      assertThat(TopicConceptResolution.of(outcome).conceptIds()).as("%s carries no concept", outcome).isEmpty();
      assertThatThrownBy(() -> new TopicConceptResolution(outcome, List.of(concept(1)))).as("%s may not carry a concept", outcome).isInstanceOf(IllegalArgumentException.class);
    }
    assertThatThrownBy(() -> TopicConceptResolution.mapped(List.of())).isInstanceOf(IllegalArgumentException.class);
  }

  @Test
  void returned_ids_are_in_canonical_ascending_order_whatever_order_they_arrive_in() {
    TopicConceptResolution resolution = TopicConceptResolution.mapped(List.of(concept(3), concept(1), concept(2)));

    assertThat(resolution.conceptIds()).containsExactly(concept(1), concept(2), concept(3));
  }

  @Test
  void NEEDS_CONCEPT_and_the_unresolved_states_are_distinct_outcomes_not_fake_concepts() {
    assertThat(Outcome.values()).containsExactlyInAnyOrder(Outcome.MAPPED, Outcome.NEEDS_CONCEPT, Outcome.UNRESOLVED_AMBIGUOUS, Outcome.NO_EFFECTIVE_MAPPING, Outcome.TOPIC_NOT_IN_EFFECTIVE_MAPPING);
    assertThat(TopicConceptResolution.of(Outcome.NEEDS_CONCEPT).conceptIds()).isEmpty();
    assertThat(TopicConceptResolution.of(Outcome.UNRESOLVED_AMBIGUOUS).conceptIds()).isEmpty();
  }
}

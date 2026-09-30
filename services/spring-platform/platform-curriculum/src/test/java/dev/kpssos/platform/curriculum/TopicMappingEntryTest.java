package dev.kpssos.platform.curriculum;

import static dev.kpssos.platform.curriculum.SyntheticConcepts.ref;
import static dev.kpssos.platform.curriculum.SyntheticConcepts.topic;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.lang.reflect.RecordComponent;
import java.util.Arrays;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** Pure unit tests: the Topic-level disposition rules and the MANY-TO-MANY shape. No I/O. */
class TopicMappingEntryTest {

  // ---- many-to-many (mandatory) ---------------------------------------------------------------

  @Test
  void one_topic_maps_to_one_concept() {
    TopicMappingEntry entry = TopicMappingEntry.mapped(topic(1), ref(1));

    assertThat(entry.concepts()).containsExactly(ref(1));
  }

  @Test
  void one_topic_maps_to_TWO_distinct_concepts() {
    TopicMappingEntry entry = TopicMappingEntry.mapped(topic(1), ref(1), ref(2));

    assertThat(entry.concepts()).containsExactly(ref(1), ref(2));
    assertThat(entry.disposition()).isEqualTo(MappingDisposition.MAPPED);
  }

  @Test
  void one_topic_maps_to_many_concepts() {
    TopicMappingEntry entry = TopicMappingEntry.mapped(topic(1), ref(1), ref(2), ref(3), ref(4));

    assertThat(entry.concepts()).hasSize(4);
  }

  @Test
  void concepts_are_held_in_canonical_order_regardless_of_the_order_supplied() {
    TopicMappingEntry a = TopicMappingEntry.mapped(topic(1), ref(3), ref(1), ref(2));
    TopicMappingEntry b = TopicMappingEntry.mapped(topic(1), ref(2), ref(3), ref(1));

    assertThat(a).isEqualTo(b);
    assertThat(a.concepts()).containsExactly(ref(1), ref(2), ref(3));
  }

  @Test
  void a_duplicate_Topic_Concept_link_is_rejected() {
    assertThatThrownBy(() -> TopicMappingEntry.mapped(topic(1), ref(1), ref(1)))
        .isInstanceOf(IllegalArgumentException.class)
        .hasMessageContaining("duplicate Topic<->Concept link");
  }

  @Test
  void the_same_concept_may_serve_MANY_topics() {
    TopicMappingEntry first = TopicMappingEntry.mapped(topic(1), ref(7));
    TopicMappingEntry second = TopicMappingEntry.mapped(topic(2), ref(7));

    assertThat(first.concepts()).isEqualTo(second.concepts());
    // both are valid entries of one artifact
    assertThat(TopicConceptMapping.of(SyntheticConcepts.version(1), "unit-test", java.time.Instant.EPOCH, List.of(first, second)).entries()).hasSize(2);
  }

  // ---- dispositions ----------------------------------------------------------------------------

  @Test
  void MAPPED_requires_at_least_one_concept_link() {
    assertThatThrownBy(() -> new TopicMappingEntry(topic(1), MappingDisposition.MAPPED, false, List.of()))
        .isInstanceOf(IllegalArgumentException.class)
        .hasMessageContaining("at least one concept link");
    assertThatThrownBy(() -> TopicMappingEntry.mapped(topic(1))).isInstanceOf(IllegalArgumentException.class);
  }

  @Test
  void NEEDS_CONCEPT_carries_no_concept_and_never_a_stand_in() {
    assertThat(TopicMappingEntry.needsConcept(topic(1)).concepts()).isEmpty();
    assertThatThrownBy(() -> new TopicMappingEntry(topic(1), MappingDisposition.NEEDS_CONCEPT, false, List.of(ref(1))))
        .isInstanceOf(IllegalArgumentException.class)
        .hasMessageContaining("only a MAPPED topic may carry concept links");
  }

  @Test
  void AMBIGUOUS_carries_no_effective_concept_link() {
    assertThat(TopicMappingEntry.ambiguous(topic(1)).concepts()).isEmpty();
    assertThatThrownBy(() -> new TopicMappingEntry(topic(1), MappingDisposition.AMBIGUOUS, false, List.of(ref(1))))
        .isInstanceOf(IllegalArgumentException.class);
  }

  @Test
  void human_resolution_only_applies_to_a_MAPPED_topic() {
    assertThat(TopicMappingEntry.resolvedByReview(topic(1), ref(1)).humanResolved()).isTrue();
    assertThatThrownBy(() -> new TopicMappingEntry(topic(1), MappingDisposition.NEEDS_CONCEPT, true, List.of()))
        .isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> new TopicMappingEntry(topic(1), MappingDisposition.AMBIGUOUS, true, List.of()))
        .isInstanceOf(IllegalArgumentException.class);
  }

  @Test
  void required_fields_are_enforced() {
    assertThatThrownBy(() -> new TopicMappingEntry(null, MappingDisposition.NEEDS_CONCEPT, false, List.of())).isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> new TopicMappingEntry(topic(1), null, false, List.of())).isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> new TopicMappingEntry(topic(1), MappingDisposition.NEEDS_CONCEPT, false, null)).isInstanceOf(IllegalArgumentException.class);
  }

  @Test
  void disposition_wire_values_round_trip_and_unknown_is_rejected() {
    for (MappingDisposition d : MappingDisposition.values()) {
      assertThat(MappingDisposition.fromWire(d.wire())).isEqualTo(d);
    }
    assertThat(Arrays.stream(MappingDisposition.values()).map(MappingDisposition::wire)).containsExactly("mapped", "needs_concept", "ambiguous");
    assertThatThrownBy(() -> MappingDisposition.fromWire("guessed")).isInstanceOf(IllegalArgumentException.class);
  }

  // ---- ID-only concept reference ---------------------------------------------------------------

  /** Curriculum Registry must not be able to hold or shadow ANY part of a Concept: the reference is an id and nothing else. */
  @Test
  void a_ConceptRef_carries_the_id_and_nothing_else() {
    assertThat(Arrays.stream(ConceptRef.class.getRecordComponents()).map(RecordComponent::getName)).containsExactly("id");
    assertThatThrownBy(() -> new ConceptRef(null)).isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> new ConceptRef(new UUID(0, 0))).isInstanceOf(IllegalArgumentException.class);
  }
}

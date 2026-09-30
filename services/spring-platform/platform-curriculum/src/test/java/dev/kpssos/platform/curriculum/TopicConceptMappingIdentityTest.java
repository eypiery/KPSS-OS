package dev.kpssos.platform.curriculum;

import static dev.kpssos.platform.curriculum.SyntheticConcepts.ref;
import static dev.kpssos.platform.curriculum.SyntheticConcepts.topic;
import static dev.kpssos.platform.curriculum.SyntheticConcepts.version;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** Pure unit tests: deterministic, content-addressed mapping identity. SYNTHETIC ids only. */
class TopicConceptMappingIdentityTest {

  private static List<TopicMappingEntry> entries() {
    return List.of(TopicMappingEntry.mapped(topic(1), ref(1), ref(2)), TopicMappingEntry.needsConcept(topic(2)));
  }

  /**
   * Golden literals computed INDEPENDENTLY of this code (SHA-256 of the documented canonical text, then
   * an MD5 name-UUID, in a separate implementation) and pinned as drift detectors. If any of these
   * changes, mapping identity changed silently.
   */
  @Test
  void the_digest_and_artifact_ids_are_pinned_to_independent_golden_literals() {
    assertThat(TopicConceptMappingIdentity.contentDigest(entries())).isEqualTo("efb361813c9c10d8d6b72ca9a0bc3586c3689928c9a276cee241f714c1784886");

    assertThat(TopicConceptMappingIdentity.artifactId(version(1), entries())).isEqualTo(UUID.fromString("242f68cf-41e8-39ce-bbce-a817dbd7a3df"));
    assertThat(TopicConceptMappingIdentity.artifactId(version(2), entries())).isEqualTo(UUID.fromString("193fc086-f3f6-3b02-8e78-b5bfec896dae"));
  }

  @Test
  void the_human_resolved_flag_is_part_of_the_content_and_changes_the_identity() {
    List<TopicMappingEntry> resolved = List.of(TopicMappingEntry.resolvedByReview(topic(1), ref(1), ref(2)), TopicMappingEntry.needsConcept(topic(2)));

    assertThat(TopicConceptMappingIdentity.contentDigest(resolved)).isEqualTo("a3f78585ffc07e046367e1cc77d432438cb75a8227ac782a0fee756384b41df3");
    assertThat(TopicConceptMappingIdentity.artifactId(version(1), resolved)).isEqualTo(UUID.fromString("5b8dbb87-72e2-3c25-be1b-7e277887ed8f"));
  }

  @Test
  void the_same_version_and_content_is_always_the_same_id() {
    UUID first = TopicConceptMappingIdentity.artifactId(version(1), entries());
    for (int i = 0; i < 25; i++) {
      assertThat(TopicConceptMappingIdentity.artifactId(version(1), entries())).isEqualTo(first);
    }
  }

  @Test
  void a_different_curriculum_version_is_a_different_identity_even_for_identical_content() {
    assertThat(TopicConceptMappingIdentity.artifactId(version(1), entries())).isNotEqualTo(TopicConceptMappingIdentity.artifactId(version(2), entries()));
  }

  @Test
  void different_content_is_a_different_artifact_never_an_in_place_edit() {
    List<TopicMappingEntry> swappedConcept = List.of(TopicMappingEntry.mapped(topic(1), ref(1), ref(3)), TopicMappingEntry.needsConcept(topic(2)));
    List<TopicMappingEntry> otherDisposition = List.of(TopicMappingEntry.mapped(topic(1), ref(1), ref(2)), TopicMappingEntry.ambiguous(topic(2)));

    UUID base = TopicConceptMappingIdentity.artifactId(version(1), entries());
    assertThat(TopicConceptMappingIdentity.artifactId(version(1), swappedConcept)).isNotEqualTo(base);
    assertThat(TopicConceptMappingIdentity.artifactId(version(1), otherDisposition)).isNotEqualTo(base);
  }

  @Test
  void entry_and_concept_supply_order_never_changes_the_identity() {
    UUID reference = TopicConceptMappingIdentity.artifactId(version(1), entries());
    for (long seed = 0; seed < 8; seed++) {
      List<TopicMappingEntry> shuffled = new ArrayList<>(entries());
      Collections.shuffle(shuffled, new java.util.Random(seed));
      assertThat(TopicConceptMappingIdentity.artifactId(version(1), shuffled)).isEqualTo(reference);
    }
    List<TopicMappingEntry> conceptsReversed = List.of(TopicMappingEntry.mapped(topic(1), ref(2), ref(1)), TopicMappingEntry.needsConcept(topic(2)));
    assertThat(TopicConceptMappingIdentity.artifactId(version(1), conceptsReversed)).isEqualTo(reference);
  }

  @Test
  void provenance_is_not_identity() {
    TopicConceptMapping a = TopicConceptMapping.of(version(1), "producer-one", Instant.parse("2026-01-01T00:00:00Z"), entries());
    TopicConceptMapping b = TopicConceptMapping.of(version(1), "producer-two", Instant.parse("2030-06-30T12:00:00Z"), entries());

    assertThat(a.id()).isEqualTo(b.id());
    assertThat(a.sameContentAs(b)).isTrue();
  }

  @Test
  void a_built_artifact_carries_its_derived_identity_and_a_tampered_id_is_detectable() {
    TopicConceptMapping mapping = TopicConceptMapping.of(version(1), "unit-test", Instant.EPOCH, entries());

    assertThat(mapping.hasDerivedIdentity()).isTrue();
    assertThat(mapping.contentDigest()).isEqualTo("efb361813c9c10d8d6b72ca9a0bc3586c3689928c9a276cee241f714c1784886");

    TopicConceptMapping tampered = new TopicConceptMapping(UUID.randomUUID(), version(1), "unit-test", Instant.EPOCH, mapping.entries());
    assertThat(tampered.hasDerivedIdentity()).isFalse();
    assertThat(tampered.sameContentAs(mapping)).isFalse();
  }

  @Test
  void a_topic_may_have_exactly_one_disposition_in_an_artifact() {
    assertThatThrownBy(
            () -> TopicConceptMapping.of(version(1), "unit-test", Instant.EPOCH, List.of(TopicMappingEntry.needsConcept(topic(1)), TopicMappingEntry.mapped(topic(1), ref(1)))))
        .isInstanceOf(IllegalArgumentException.class)
        .hasMessageContaining("exactly ONE disposition");
  }

  @Test
  void an_artifact_needs_entries_and_a_producer_label() {
    assertThatThrownBy(() -> TopicConceptMapping.of(version(1), "unit-test", Instant.EPOCH, List.of())).isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> TopicConceptMapping.of(version(1), " ", Instant.EPOCH, entries())).isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> TopicConceptMapping.of(null, "unit-test", Instant.EPOCH, entries())).isInstanceOf(IllegalArgumentException.class);
  }
}

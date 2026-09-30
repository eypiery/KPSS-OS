package dev.kpssos.platform.curriculum;

import static dev.kpssos.platform.curriculum.SyntheticConcepts.actor;
import static dev.kpssos.platform.curriculum.SyntheticConcepts.ref;
import static dev.kpssos.platform.curriculum.SyntheticConcepts.topic;
import static dev.kpssos.platform.curriculum.SyntheticConcepts.version;
import static org.assertj.core.api.Assertions.assertThat;

import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/**
 * Pure unit tests for {@link MappingValidator}: what must hold before a mapping may be sealed. Every
 * check is exercised on its own. Concept ids are OBVIOUSLY-SYNTHETIC and the only catalog is the
 * test-only {@link SyntheticConceptCatalog} — there is no live Knowledge Engine lookup anywhere.
 */
class MappingValidatorTest {

  private static final Instant T0 = Instant.parse("2026-09-30T12:00:00Z");
  private static final Set<UUID> TOPICS = Set.of(topic(1), topic(2), topic(3));

  /** T1 -> {c1, c2} (one topic, TWO concepts), T2 -> {c1} (c1 shared by two topics), T3 -> NEEDS_CONCEPT. */
  private static List<TopicMappingEntry> validEntries() {
    return List.of(TopicMappingEntry.mapped(topic(1), ref(1), ref(2)), TopicMappingEntry.mapped(topic(2), ref(1)), TopicMappingEntry.needsConcept(topic(3)));
  }

  private static TopicConceptMapping mapping(List<TopicMappingEntry> entries) {
    return TopicConceptMapping.of(version(1), "unit-test", T0, entries);
  }

  private static MappingReview review(TopicConceptMapping m, UUID topic, ReviewDecision decision) {
    return new MappingReview(UUID.randomUUID(), m.id(), topic, decision, actor(1), T0, null);
  }

  private static List<MappingReview> approved(TopicConceptMapping m) {
    return List.of(review(m, null, ReviewDecision.APPROVED));
  }

  private static SyntheticConceptCatalog catalog() {
    return new SyntheticConceptCatalog().usable(1, 2);
  }

  private static List<String> validate(TopicConceptMapping m, List<MappingReview> reviews, ConceptCatalogView catalog) {
    return MappingValidator.validate(m, TOPICS, reviews, catalog);
  }

  // ---- the valid case ---------------------------------------------------------------------------

  @Test
  void a_complete_approved_mapping_with_known_usable_concepts_has_no_violations() {
    TopicConceptMapping m = mapping(validEntries());

    assertThat(validate(m, approved(m), catalog())).isEmpty();
  }

  @Test
  void NEEDS_CONCEPT_topics_are_valid_in_a_sealed_mapping_they_simply_resolve_to_nothing() {
    TopicConceptMapping m = mapping(List.of(TopicMappingEntry.mapped(topic(1), ref(1)), TopicMappingEntry.needsConcept(topic(2)), TopicMappingEntry.needsConcept(topic(3))));

    assertThat(validate(m, approved(m), catalog())).isEmpty();
  }

  // ---- synthetic Concept catalog validation -------------------------------------------------------

  @Test
  void a_known_usable_synthetic_concept_is_accepted() {
    TopicConceptMapping m = mapping(List.of(TopicMappingEntry.mapped(topic(1), ref(1)), TopicMappingEntry.needsConcept(topic(2)), TopicMappingEntry.needsConcept(topic(3))));

    assertThat(validate(m, approved(m), new SyntheticConceptCatalog().usable(1))).isEmpty();
  }

  @Test
  void an_unknown_concept_fails_closed_and_names_the_catalog_it_was_checked_against() {
    TopicConceptMapping m = mapping(validEntries());

    List<String> violations = validate(m, approved(m), new SyntheticConceptCatalog().usable(1)); // c2 is unknown

    assertThat(violations).hasSize(1);
    assertThat(violations.get(0)).contains(SyntheticConcepts.concept(2).toString()).contains("unknown to catalog").contains(SyntheticConceptCatalog.LABEL);
  }

  @Test
  void an_empty_catalog_rejects_every_link() {
    TopicConceptMapping m = mapping(validEntries());

    assertThat(validate(m, approved(m), new SyntheticConceptCatalog())).hasSize(3); // c1 (topic 1), c2 (topic 1), c1 (topic 2)
  }

  @Test
  void a_known_but_not_usable_concept_fails_closed() {
    TopicConceptMapping m = mapping(validEntries());

    List<String> violations = validate(m, approved(m), new SyntheticConceptCatalog().usable(1).notUsable(2));

    assertThat(violations).singleElement().asString().contains(SyntheticConcepts.concept(2).toString()).contains("not usable");
  }

  @Test
  void the_validator_asks_only_the_supplied_view_once_per_link_and_nothing_else() {
    TopicConceptMapping m = mapping(validEntries());
    List<UUID> asked = new ArrayList<>();
    ConceptCatalogView spy =
        new ConceptCatalogView() {
          @Override
          public String catalogLabel() {
            return "spy";
          }

          @Override
          public Optional<ConceptUsability> usability(UUID conceptId) {
            asked.add(conceptId);
            return Optional.of(ConceptUsability.USABLE);
          }
        };

    assertThat(validate(m, approved(m), spy)).isEmpty();
    assertThat(asked).containsExactlyInAnyOrder(SyntheticConcepts.concept(1), SyntheticConcepts.concept(2), SyntheticConcepts.concept(1));
  }

  // ---- coverage ---------------------------------------------------------------------------------

  @Test
  void a_topic_with_no_disposition_is_a_violation() {
    TopicConceptMapping m = mapping(List.of(TopicMappingEntry.mapped(topic(1), ref(1)), TopicMappingEntry.needsConcept(topic(2)))); // topic 3 missing

    assertThat(validate(m, approved(m), catalog())).containsExactly("topic " + topic(3) + " has no disposition");
  }

  @Test
  void a_topic_that_is_not_part_of_the_curriculum_version_is_a_violation() {
    TopicConceptMapping m = mapping(List.of(TopicMappingEntry.mapped(topic(1), ref(1)), TopicMappingEntry.needsConcept(topic(2)), TopicMappingEntry.needsConcept(topic(3)), TopicMappingEntry.needsConcept(topic(99))));

    assertThat(validate(m, approved(m), catalog())).containsExactly("topic " + topic(99) + " is not part of the curriculum version");
  }

  // ---- ambiguity --------------------------------------------------------------------------------

  @Test
  void an_unresolved_ambiguous_topic_can_never_be_sealed() {
    TopicConceptMapping m = mapping(List.of(TopicMappingEntry.mapped(topic(1), ref(1)), TopicMappingEntry.ambiguous(topic(2)), TopicMappingEntry.needsConcept(topic(3))));

    assertThat(validate(m, approved(m), catalog())).containsExactly("topic " + topic(2) + " is still ambiguous and unresolved");
  }

  // ---- human review -----------------------------------------------------------------------------

  @Test
  void a_mapping_with_no_recorded_human_approval_is_refused() {
    TopicConceptMapping m = mapping(validEntries());

    assertThat(validate(m, List.of(), catalog())).containsExactly("no recorded human approval");
  }

  @Test
  void a_rejection_blocks_sealing_even_alongside_an_approval() {
    TopicConceptMapping m = mapping(validEntries());
    List<MappingReview> reviews = List.of(review(m, null, ReviewDecision.APPROVED), review(m, null, ReviewDecision.REJECTED));

    assertThat(validate(m, reviews, catalog())).containsExactly("the artifact was rejected by review");
  }

  @Test
  void an_ambiguity_resolved_by_a_human_needs_its_recorded_review_decision_before_it_can_be_effective() {
    TopicConceptMapping m = mapping(List.of(TopicMappingEntry.resolvedByReview(topic(1), ref(1)), TopicMappingEntry.needsConcept(topic(2)), TopicMappingEntry.needsConcept(topic(3))));

    // approved at artifact level, but NO topic-level decision for topic 1
    assertThat(validate(m, approved(m), catalog())).containsExactly("topic " + topic(1) + " is marked human-resolved but has no recorded review decision");

    // with the recorded topic-level decision it validates
    List<MappingReview> withDecision = List.of(review(m, null, ReviewDecision.APPROVED), review(m, topic(1), ReviewDecision.RESOLVED));
    assertThat(validate(m, withDecision, catalog())).isEmpty();
  }

  @Test
  void a_resolved_decision_for_a_different_topic_does_not_satisfy_the_requirement() {
    TopicConceptMapping m = mapping(List.of(TopicMappingEntry.resolvedByReview(topic(1), ref(1)), TopicMappingEntry.needsConcept(topic(2)), TopicMappingEntry.needsConcept(topic(3))));
    List<MappingReview> wrongTopic = List.of(review(m, null, ReviewDecision.APPROVED), review(m, topic(2), ReviewDecision.RESOLVED));

    assertThat(validate(m, wrongTopic, catalog())).hasSize(1);
  }

  /** No four-eyes rule is canonical, so none exists: the very same actor may be the reviewer of every record. */
  @Test
  void the_same_reviewer_may_record_every_decision_no_four_eyes_rule_is_invented() {
    TopicConceptMapping m = mapping(List.of(TopicMappingEntry.resolvedByReview(topic(1), ref(1)), TopicMappingEntry.needsConcept(topic(2)), TopicMappingEntry.needsConcept(topic(3))));
    UUID sameActor = actor(7);
    List<MappingReview> reviews =
        List.of(
            new MappingReview(UUID.randomUUID(), m.id(), null, ReviewDecision.APPROVED, sameActor, T0, null),
            new MappingReview(UUID.randomUUID(), m.id(), topic(1), ReviewDecision.RESOLVED, sameActor, T0, null));

    assertThat(validate(m, reviews, catalog())).isEmpty();
  }

  // ---- identity ---------------------------------------------------------------------------------

  @Test
  void an_artifact_whose_id_is_not_derived_from_its_content_is_refused() {
    TopicConceptMapping good = mapping(validEntries());
    TopicConceptMapping tampered = new TopicConceptMapping(UUID.randomUUID(), good.curriculumVersionId(), good.producerLabel(), good.generatedAt(), good.entries());

    assertThat(validate(tampered, approved(tampered), catalog())).containsExactly("the artifact id is not the identity derived from its curriculum version and content");
  }

  // ---- determinism ------------------------------------------------------------------------------

  @Test
  void violations_are_reported_together_in_a_stable_sorted_order() {
    TopicConceptMapping m = mapping(List.of(TopicMappingEntry.mapped(topic(1), ref(5)), TopicMappingEntry.ambiguous(topic(2)))); // topic 3 missing, c5 unknown, ambiguous, no approval

    List<String> first = validate(m, List.of(), catalog());
    List<String> second = validate(m, List.of(), catalog());

    assertThat(first).hasSize(4).isSorted();
    assertThat(second).isEqualTo(first);
    Map<String, Integer> counts = new HashMap<>();
    first.forEach(v -> counts.merge(v, 1, Integer::sum));
    assertThat(counts.values()).allMatch(c -> c == 1);
  }
}

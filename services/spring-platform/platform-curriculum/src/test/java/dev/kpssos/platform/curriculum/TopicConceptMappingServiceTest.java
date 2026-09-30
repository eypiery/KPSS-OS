package dev.kpssos.platform.curriculum;

import static dev.kpssos.platform.curriculum.SyntheticConcepts.actor;
import static dev.kpssos.platform.curriculum.SyntheticConcepts.ref;
import static dev.kpssos.platform.curriculum.SyntheticConcepts.topic;
import static dev.kpssos.platform.curriculum.SyntheticConcepts.version;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

/**
 * Unit tests for {@link TopicConceptMappingService} with mocked persistence (the PostgreSQL behaviour is
 * proven by the ITs). Synthetic ids only; the only catalog is the test-only {@link SyntheticConceptCatalog}.
 */
class TopicConceptMappingServiceTest {

  private static final Instant NOW = Instant.parse("2026-09-30T12:00:00.123456Z");
  private static final UUID VERSION = version(1);

  private final TopicConceptMappingRepository mappings = mock(TopicConceptMappingRepository.class);
  private final CurriculumRegistryRepository curriculum = mock(CurriculumRegistryRepository.class);
  private final TopicConceptMappingService service = new TopicConceptMappingService(mappings, curriculum, Clock.fixed(NOW, ZoneOffset.UTC));

  /** A published version with exactly the synthetic topics 1..3 in one subject. */
  private static CurriculumVersion versionWithThreeTopics(UUID versionId) {
    UUID subject = UUID.nameUUIDFromBytes(("subject-" + versionId).getBytes());
    return new CurriculumVersion(
        versionId,
        NOW,
        List.of(
            new CurriculumSubject(
                subject,
                versionId,
                null,
                "Synthetic Subject",
                0,
                List.of(
                    new CurriculumTopic(topic(1), subject, null, null, "T1", 0),
                    new CurriculumTopic(topic(2), subject, null, null, "T2", 1),
                    new CurriculumTopic(topic(3), subject, null, null, "T3", 2)))));
  }

  private static List<TopicMappingEntry> validEntries() {
    return List.of(TopicMappingEntry.mapped(topic(1), ref(1), ref(2)), TopicMappingEntry.mapped(topic(2), ref(1)), TopicMappingEntry.needsConcept(topic(3)));
  }

  private void versionExists() {
    when(curriculum.findById(VERSION)).thenReturn(Optional.of(versionWithThreeTopics(VERSION)));
    when(mappings.findEffective(VERSION)).thenReturn(Optional.empty());
  }

  private TopicConceptMapping stored(TopicConceptMapping mapping) {
    when(mappings.findMapping(mapping.id())).thenReturn(Optional.of(mapping));
    return mapping;
  }

  // ---- submit -------------------------------------------------------------------------------------

  @Test
  void submit_persists_a_new_artifact_once_with_the_derived_identity_and_verbatim_provenance() {
    versionExists();
    when(mappings.findMapping(any())).thenReturn(Optional.empty());

    TopicConceptMapping result = service.submit(VERSION, "synthetic-fixture", validEntries());

    assertThat(result.id()).isEqualTo(TopicConceptMappingIdentity.artifactId(VERSION, validEntries()));
    assertThat(result.producerLabel()).isEqualTo("synthetic-fixture");
    assertThat(result.generatedAt()).isEqualTo(NOW);
    ArgumentCaptor<TopicConceptMapping> saved = ArgumentCaptor.forClass(TopicConceptMapping.class);
    verify(mappings).submit(saved.capture());
    assertThat(saved.getValue()).isEqualTo(result);
  }

  @Test
  void submit_is_idempotent_the_same_version_and_content_returns_the_existing_artifact_without_writing() {
    versionExists();
    TopicConceptMapping first = TopicConceptMapping.of(VERSION, "first-producer", Instant.parse("2020-01-01T00:00:00Z"), validEntries());
    stored(first);

    TopicConceptMapping again = service.submit(VERSION, "a-different-producer", validEntries());

    assertThat(again).isEqualTo(first);
    verify(mappings, never()).submit(any());
  }

  @Test
  void submit_fails_closed_if_an_existing_artifact_has_the_same_id_but_different_content() {
    versionExists();
    TopicConceptMapping candidate = TopicConceptMapping.of(VERSION, "p", NOW, validEntries());
    TopicConceptMapping collision = new TopicConceptMapping(candidate.id(), VERSION, "p", NOW, List.of(TopicMappingEntry.needsConcept(topic(1))));
    stored(collision);

    assertThatThrownBy(() -> service.submit(VERSION, "p", validEntries())).isInstanceOf(MappingRejectedException.class).hasMessageContaining("different content");
    verify(mappings, never()).submit(any());
  }

  @Test
  void submit_rejects_an_unknown_curriculum_version() {
    when(curriculum.findById(VERSION)).thenReturn(Optional.empty());

    assertThatThrownBy(() -> service.submit(VERSION, "p", validEntries())).isInstanceOf(MappingRejectedException.class).hasMessageContaining("unknown CurriculumVersion");
    verify(mappings, never()).submit(any());
  }

  @Test
  void submit_rejects_a_topic_that_is_not_part_of_the_curriculum_version() {
    versionExists();
    List<TopicMappingEntry> foreign = List.of(TopicMappingEntry.needsConcept(topic(1)), TopicMappingEntry.needsConcept(topic(404)));

    assertThatThrownBy(() -> service.submit(VERSION, "p", foreign)).isInstanceOf(MappingRejectedException.class).hasMessageContaining(topic(404).toString());
    verify(mappings, never()).submit(any());
  }

  @Test
  void submit_refuses_a_version_that_already_has_an_effective_mapping_a_correction_is_a_new_version() {
    when(curriculum.findById(VERSION)).thenReturn(Optional.of(versionWithThreeTopics(VERSION)));
    when(mappings.findEffective(VERSION)).thenReturn(Optional.of(new EffectiveMapping(version(9), VERSION, NOW, actor(1), "label", 3, 2, 1, 3)));

    assertThatThrownBy(() -> service.submit(VERSION, "p", validEntries()))
        .isInstanceOf(MappingRejectedException.class)
        .hasMessageContaining("NEW CurriculumVersion");
    verify(mappings, never()).submit(any());
  }

  @Test
  void a_partial_candidate_is_accepted_as_evidence_completeness_is_a_condition_of_sealing_not_of_proposing() {
    versionExists();
    when(mappings.findMapping(any())).thenReturn(Optional.empty());

    TopicConceptMapping partial = service.submit(VERSION, "p", List.of(TopicMappingEntry.needsConcept(topic(1))));

    assertThat(partial.entries()).hasSize(1);
    verify(mappings).submit(any());
  }

  // ---- review -------------------------------------------------------------------------------------

  @Test
  void a_review_is_recorded_with_the_reviewer_identity_and_time() {
    versionExists();
    TopicConceptMapping m = stored(TopicConceptMapping.of(VERSION, "p", NOW, validEntries()));

    MappingReview review = service.recordReview(m.id(), null, ReviewDecision.APPROVED, actor(5), "looks right");

    assertThat(review.reviewerId()).isEqualTo(actor(5));
    assertThat(review.reviewedAt()).isEqualTo(NOW);
    assertThat(review.decision()).isEqualTo(ReviewDecision.APPROVED);
    assertThat(review.note()).isEqualTo("looks right");
    verify(mappings).appendReview(review);
  }

  @Test
  void a_topic_level_decision_needs_a_topic_that_is_flagged_human_resolved() {
    versionExists();
    TopicConceptMapping plain = stored(TopicConceptMapping.of(VERSION, "p", NOW, validEntries()));

    assertThatThrownBy(() -> service.recordReview(plain.id(), topic(1), ReviewDecision.RESOLVED, actor(1), null))
        .isInstanceOf(MappingRejectedException.class)
        .hasMessageContaining("not flagged human-resolved");
    assertThatThrownBy(() -> service.recordReview(plain.id(), topic(404), ReviewDecision.RESOLVED, actor(1), null))
        .isInstanceOf(MappingRejectedException.class)
        .hasMessageContaining("not part of mapping");
    verify(mappings, never()).appendReview(any());
  }

  @Test
  void a_review_for_a_version_that_is_already_effective_is_refused_its_evidence_is_frozen() {
    TopicConceptMapping m = stored(TopicConceptMapping.of(VERSION, "p", NOW, validEntries()));
    when(mappings.findEffective(VERSION)).thenReturn(Optional.of(new EffectiveMapping(m.id(), VERSION, NOW, actor(1), "label", 3, 2, 1, 3)));

    assertThatThrownBy(() -> service.recordReview(m.id(), null, ReviewDecision.APPROVED, actor(1), null))
        .isInstanceOf(MappingRejectedException.class)
        .hasMessageContaining("frozen");
    verify(mappings, never()).appendReview(any());
  }

  @Test
  void a_review_of_an_unknown_artifact_is_refused() {
    when(mappings.findMapping(any())).thenReturn(Optional.empty());

    assertThatThrownBy(() -> service.recordReview(version(9), null, ReviewDecision.APPROVED, actor(1), null)).isInstanceOf(MappingRejectedException.class);
  }

  // ---- seal ---------------------------------------------------------------------------------------

  private void approvedReviewFor(TopicConceptMapping m, UUID... resolvedTopics) {
    java.util.ArrayList<MappingReview> reviews = new java.util.ArrayList<>();
    reviews.add(new MappingReview(UUID.randomUUID(), m.id(), null, ReviewDecision.APPROVED, actor(1), NOW, null));
    for (UUID t : resolvedTopics) {
      reviews.add(new MappingReview(UUID.randomUUID(), m.id(), t, ReviewDecision.RESOLVED, actor(1), NOW, null));
    }
    when(mappings.findReviews(m.id())).thenReturn(reviews);
  }

  @Test
  void a_valid_mapping_is_sealed_with_the_validated_counts_and_the_catalog_label() {
    versionExists();
    TopicConceptMapping m = stored(TopicConceptMapping.of(VERSION, "p", NOW, validEntries()));
    approvedReviewFor(m);

    EffectiveMapping seal = service.seal(m.id(), new SyntheticConceptCatalog().usable(1, 2), actor(2));

    assertThat(seal.mappingId()).isEqualTo(m.id());
    assertThat(seal.curriculumVersionId()).isEqualTo(VERSION);
    assertThat(seal.catalogLabel()).isEqualTo(SyntheticConceptCatalog.LABEL);
    assertThat(seal.totalTopicCount()).isEqualTo(3);
    assertThat(seal.mappedTopicCount()).isEqualTo(2);
    assertThat(seal.needsConceptTopicCount()).isEqualTo(1);
    assertThat(seal.linkCount()).as("T1 has two concepts, T2 has one").isEqualTo(3);
    assertThat(seal.sealedAt()).isEqualTo(NOW);
    verify(mappings).seal(seal);
  }

  @Test
  void validation_runs_before_the_seal_and_a_failure_never_reaches_the_repository() {
    versionExists();
    TopicConceptMapping m = stored(TopicConceptMapping.of(VERSION, "p", NOW, validEntries()));
    approvedReviewFor(m);

    assertThatThrownBy(() -> service.seal(m.id(), new SyntheticConceptCatalog().usable(1), actor(2))) // c2 unknown
        .isInstanceOfSatisfying(MappingSealRejectedException.class, e -> assertThat(e.violations()).singleElement().asString().contains("unknown to catalog"));
    verify(mappings, never()).seal(any());
  }

  @Test
  void an_unresolved_ambiguous_topic_cannot_become_effective() {
    versionExists();
    TopicConceptMapping m = stored(TopicConceptMapping.of(VERSION, "p", NOW, List.of(TopicMappingEntry.mapped(topic(1), ref(1)), TopicMappingEntry.ambiguous(topic(2)), TopicMappingEntry.needsConcept(topic(3)))));
    approvedReviewFor(m);

    assertThatThrownBy(() -> service.seal(m.id(), new SyntheticConceptCatalog().usable(1), actor(2)))
        .isInstanceOfSatisfying(MappingSealRejectedException.class, e -> assertThat(e.violations()).singleElement().asString().contains("still ambiguous"));
    verify(mappings, never()).seal(any());
  }

  @Test
  void a_needs_concept_topic_stays_unresolved_when_sealed_and_is_never_turned_into_a_mapped_one() {
    versionExists();
    TopicConceptMapping m = stored(TopicConceptMapping.of(VERSION, "p", NOW, List.of(TopicMappingEntry.needsConcept(topic(1)), TopicMappingEntry.needsConcept(topic(2)), TopicMappingEntry.needsConcept(topic(3)))));
    approvedReviewFor(m);

    EffectiveMapping seal = service.seal(m.id(), new SyntheticConceptCatalog(), actor(2));

    assertThat(seal.mappedTopicCount()).isZero();
    assertThat(seal.needsConceptTopicCount()).isEqualTo(3);
    assertThat(seal.linkCount()).isZero();
  }

  @Test
  void sealing_an_incomplete_mapping_is_refused() {
    versionExists();
    TopicConceptMapping m = stored(TopicConceptMapping.of(VERSION, "p", NOW, List.of(TopicMappingEntry.mapped(topic(1), ref(1)))));
    approvedReviewFor(m);

    assertThatThrownBy(() -> service.seal(m.id(), new SyntheticConceptCatalog().usable(1), actor(2)))
        .isInstanceOfSatisfying(MappingSealRejectedException.class, e -> assertThat(e.violations()).hasSize(2).allMatch(v -> v.contains("has no disposition")));
  }

  @Test
  void a_version_that_already_has_an_effective_mapping_cannot_be_sealed_again() {
    TopicConceptMapping m = stored(TopicConceptMapping.of(VERSION, "p", NOW, validEntries()));
    when(curriculum.findById(VERSION)).thenReturn(Optional.of(versionWithThreeTopics(VERSION)));
    when(mappings.findEffective(VERSION)).thenReturn(Optional.of(new EffectiveMapping(version(9), VERSION, NOW, actor(1), "label", 3, 2, 1, 3)));
    approvedReviewFor(m);

    assertThatThrownBy(() -> service.seal(m.id(), new SyntheticConceptCatalog().usable(1, 2), actor(2))).isInstanceOf(MappingRejectedException.class);
    verify(mappings, never()).seal(any());
  }

  @Test
  void a_catalog_view_is_mandatory_there_is_no_default() {
    assertThatThrownBy(() -> service.seal(version(9), null, actor(1))).isInstanceOf(IllegalArgumentException.class);
  }

  /** No four-eyes rule is canonical: the very same actor may approve and seal. */
  @Test
  void the_same_actor_may_review_and_seal_no_four_eyes_rule_is_invented() {
    versionExists();
    TopicConceptMapping m = stored(TopicConceptMapping.of(VERSION, "p", NOW, validEntries()));
    when(mappings.findReviews(m.id())).thenReturn(List.of(new MappingReview(UUID.randomUUID(), m.id(), null, ReviewDecision.APPROVED, actor(3), NOW, null)));

    EffectiveMapping seal = service.seal(m.id(), new SyntheticConceptCatalog().usable(1, 2), actor(3));

    assertThat(seal.sealedBy()).isEqualTo(actor(3));
  }

  // ---- lookup: explicit version, effective only -----------------------------------------------------

  @Test
  void lookup_requires_an_explicit_version_and_topic_there_is_no_implicit_current_mapping() {
    assertThatThrownBy(() -> service.resolve(null, topic(1))).isInstanceOf(IllegalArgumentException.class).hasMessageContaining("no implicit current mapping");
    assertThatThrownBy(() -> service.resolve(VERSION, null)).isInstanceOf(IllegalArgumentException.class);
    verify(mappings, never()).resolve(any(), any());
  }

  @Test
  void lookup_delegates_to_the_version_scoped_resolution_with_exactly_the_ids_given() {
    TopicConceptResolution expected = TopicConceptResolution.mapped(List.of(SyntheticConcepts.concept(1)));
    when(mappings.resolve(VERSION, topic(1))).thenReturn(expected);

    assertThat(service.resolve(VERSION, topic(1))).isEqualTo(expected);
    verify(mappings).resolve(VERSION, topic(1));
  }

  // ---- reconciliation -----------------------------------------------------------------------------

  @Test
  void reconcile_reports_identity_coverage_and_seal_consistency() {
    TopicConceptMapping m = stored(TopicConceptMapping.of(VERSION, "p", NOW, validEntries()));
    when(curriculum.findById(VERSION)).thenReturn(Optional.of(versionWithThreeTopics(VERSION)));
    when(mappings.findEffective(VERSION)).thenReturn(Optional.of(new EffectiveMapping(m.id(), VERSION, NOW, actor(1), "label", 3, 2, 1, 3)));

    MappingReconciliationReport report = service.reconcile(m.id());

    assertThat(report.isExactMatch()).isTrue();
    assertThat(report.effective()).isTrue();
    assertThat(report.identityIntact()).isTrue();
    assertThat(report.sealCountsMatch()).isTrue();
    assertThat(report.coverage().totalTopics()).isEqualTo(3);
  }

  @Test
  void reconcile_flags_seal_counts_that_no_longer_match_the_artifact() {
    TopicConceptMapping m = stored(TopicConceptMapping.of(VERSION, "p", NOW, validEntries()));
    when(curriculum.findById(VERSION)).thenReturn(Optional.of(versionWithThreeTopics(VERSION)));
    when(mappings.findEffective(VERSION)).thenReturn(Optional.of(new EffectiveMapping(m.id(), VERSION, NOW, actor(1), "label", 3, 2, 1, 99)));

    MappingReconciliationReport report = service.reconcile(m.id());

    assertThat(report.sealCountsMatch()).isFalse();
    assertThat(report.isExactMatch()).isFalse();
  }

  @Test
  void reconcile_detects_a_topic_the_mapping_does_not_cover() {
    TopicConceptMapping m = stored(TopicConceptMapping.of(VERSION, "p", NOW, List.of(TopicMappingEntry.needsConcept(topic(1)))));
    when(curriculum.findById(VERSION)).thenReturn(Optional.of(versionWithThreeTopics(VERSION)));
    when(mappings.findEffective(VERSION)).thenReturn(Optional.empty());

    MappingReconciliationReport report = service.reconcile(m.id());

    assertThat(report.coverage().topicsMissingDisposition()).isEqualTo(2);
    assertThat(report.isExactMatch()).isFalse();
    assertThat(report.effective()).isFalse();
  }

  @Test
  void reconcile_detects_a_tampered_artifact_identity() {
    TopicConceptMapping good = TopicConceptMapping.of(VERSION, "p", NOW, validEntries());
    TopicConceptMapping tampered = new TopicConceptMapping(version(77), VERSION, "p", NOW, good.entries());
    when(mappings.findMapping(tampered.id())).thenReturn(Optional.of(tampered));
    when(curriculum.findById(VERSION)).thenReturn(Optional.of(versionWithThreeTopics(VERSION)));
    when(mappings.findEffective(VERSION)).thenReturn(Optional.empty());

    MappingReconciliationReport report = service.reconcile(tampered.id());

    assertThat(report.identityIntact()).isFalse();
    assertThat(report.isExactMatch()).isFalse();
  }
}

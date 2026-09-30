package dev.kpssos.platform.curriculum;

import static dev.kpssos.platform.curriculum.SyntheticConcepts.actor;
import static dev.kpssos.platform.curriculum.SyntheticConcepts.concept;
import static dev.kpssos.platform.curriculum.SyntheticConcepts.ref;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.kpssos.platform.curriculum.TopicConceptResolution.Outcome;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * Real PostgreSQL 17 — the mapping GOVERNANCE workflow end to end through the real application layer as the
 * ordinary non-privileged runtime role: submit -> human review -> validated seal -> version-scoped lookup,
 * version isolation, correction-as-new-version, restart / idempotency over a brand-new pool, reconciliation
 * and review provenance. All curricula are synthetic; all Concept ids are obviously-synthetic test ids; the
 * only catalog is the test-only {@link SyntheticConceptCatalog}. Nothing reads a provider or a real Knowledge
 * Engine.
 */
class TopicConceptMappingWorkflowIT {

  /** t0 -> {c1, c2} (one topic, TWO concepts), t1 -> {c1} (same concept, second topic), t2 -> NEEDS_CONCEPT. */
  private static List<TopicMappingEntry> entriesOf(List<UUID> t) {
    return List.of(TopicMappingEntry.mapped(t.get(0), ref(1), ref(2)), TopicMappingEntry.mapped(t.get(1), ref(1)), TopicMappingEntry.needsConcept(t.get(2)));
  }

  private static EffectiveMapping sealedMapping(MappingStack stack, CurriculumVersion version, List<TopicMappingEntry> entries, int... usable) {
    TopicConceptMapping submitted = stack.service.submit(version.id(), "workflow-it", entries);
    stack.service.recordReview(submitted.id(), null, ReviewDecision.APPROVED, actor(1), "approved in the workflow IT");
    return stack.service.seal(submitted.id(), new SyntheticConceptCatalog().usable(usable), actor(2));
  }

  // ---- the happy path ---------------------------------------------------------------------------------------

  @Test
  void submit_review_seal_lookup_resolves_one_topic_to_TWO_concepts_and_keeps_needs_concept_unmapped() {
    try (CurriculumRegistryProvisioning p = CurriculumRegistryProvisioning.migrated();
        MappingStack stack = MappingStack.of(p)) {
      CurriculumVersion version = stack.publishVersion("workflow-a");
      List<UUID> t = MappingStack.topicsOf(version);

      EffectiveMapping seal = sealedMapping(stack, version, entriesOf(t), 1, 2);

      assertThat(seal.totalTopicCount()).isEqualTo(3);
      assertThat(seal.mappedTopicCount()).isEqualTo(2);
      assertThat(seal.needsConceptTopicCount()).isEqualTo(1);
      assertThat(seal.linkCount()).isEqualTo(3);
      assertThat(seal.catalogLabel()).isEqualTo(SyntheticConceptCatalog.LABEL);

      TopicConceptResolution two = stack.service.resolve(version.id(), t.get(0));
      assertThat(two.outcome()).isEqualTo(Outcome.MAPPED);
      assertThat(two.conceptIds()).containsExactly(concept(1), concept(2)); // 1 topic -> 2 concepts, sorted
      assertThat(stack.service.resolve(version.id(), t.get(1)).conceptIds()).containsExactly(concept(1)); // the same concept serves a second topic
      TopicConceptResolution needs = stack.service.resolve(version.id(), t.get(2));
      assertThat(needs.outcome()).isEqualTo(Outcome.NEEDS_CONCEPT);
      assertThat(needs.conceptIds()).as("NEEDS_CONCEPT is never silently mapped").isEmpty();
    }
  }

  @Test
  void a_mapping_that_is_only_a_draft_is_not_authoritative_the_lookup_reports_no_effective_mapping() {
    try (CurriculumRegistryProvisioning p = CurriculumRegistryProvisioning.migrated();
        MappingStack stack = MappingStack.of(p)) {
      CurriculumVersion version = stack.publishVersion("workflow-a");
      List<UUID> t = MappingStack.topicsOf(version);

      stack.service.submit(version.id(), "workflow-it", entriesOf(t)); // submitted, reviewed by nobody, sealed by nobody

      assertThat(stack.service.resolve(version.id(), t.get(0)).outcome()).isEqualTo(Outcome.NO_EFFECTIVE_MAPPING);
      assertThat(stack.service.effectiveMappingOf(version.id())).isEmpty();
    }
  }

  @Test
  void an_unknown_topic_and_a_topic_of_another_version_are_not_in_the_effective_mapping() {
    try (CurriculumRegistryProvisioning p = CurriculumRegistryProvisioning.migrated();
        MappingStack stack = MappingStack.of(p)) {
      CurriculumVersion a = stack.publishVersion("workflow-a");
      CurriculumVersion b = stack.publishVersion("workflow-b");
      sealedMapping(stack, a, entriesOf(MappingStack.topicsOf(a)), 1, 2);

      assertThat(stack.service.resolve(a.id(), UUID.randomUUID()).outcome()).isEqualTo(Outcome.TOPIC_NOT_IN_EFFECTIVE_MAPPING);
      assertThat(stack.service.resolve(a.id(), MappingStack.topicsOf(b).get(0)).outcome()).as("a topic id alone is not enough — the version is part of the key").isEqualTo(Outcome.TOPIC_NOT_IN_EFFECTIVE_MAPPING);
      assertThat(stack.service.resolve(b.id(), MappingStack.topicsOf(b).get(0)).outcome()).as("version B has no effective mapping of its own yet").isEqualTo(Outcome.NO_EFFECTIVE_MAPPING);
    }
  }

  // ---- version isolation & correction as a new version ------------------------------------------------------------

  @Test
  void two_versions_each_keep_their_own_immutable_mapping_and_sealing_one_never_changes_the_other() {
    try (CurriculumRegistryProvisioning p = CurriculumRegistryProvisioning.migrated();
        MappingStack stack = MappingStack.of(p)) {
      CurriculumVersion a = stack.publishVersion("workflow-a");
      CurriculumVersion b = stack.publishVersion("workflow-b");
      List<UUID> ta = MappingStack.topicsOf(a);
      List<UUID> tb = MappingStack.topicsOf(b);
      assertThat(ta).doesNotContainAnyElementsOf(tb);

      EffectiveMapping sealA = sealedMapping(stack, a, entriesOf(ta), 1, 2);
      EffectiveMapping sealAReread = stack.mappings.findEffective(a.id()).orElseThrow();
      // B CORRECTS nothing in A — it maps the same kind of topic to DIFFERENT concepts
      sealedMapping(stack, b, List.of(TopicMappingEntry.mapped(tb.get(0), ref(3)), TopicMappingEntry.needsConcept(tb.get(1)), TopicMappingEntry.needsConcept(tb.get(2))), 3);

      assertThat(stack.mappings.findEffective(a.id()).orElseThrow()).as("sealing B left A's seal untouched").isEqualTo(sealAReread);
      assertThat(stack.service.resolve(a.id(), ta.get(0)).conceptIds()).containsExactly(concept(1), concept(2));
      assertThat(stack.service.resolve(b.id(), tb.get(0)).conceptIds()).containsExactly(concept(3));

      // THE VERSION IS PART OF THE KEY: with BOTH versions effective, asking version A about one of B's topics
      // (and vice versa) must not leak B's mapping into A — a lookup that dropped curriculum_version_id would.
      assertThat(stack.service.resolve(a.id(), tb.get(0)).outcome()).isEqualTo(Outcome.TOPIC_NOT_IN_EFFECTIVE_MAPPING);
      assertThat(stack.service.resolve(a.id(), tb.get(0)).conceptIds()).isEmpty();
      assertThat(stack.service.resolve(b.id(), ta.get(0)).outcome()).isEqualTo(Outcome.TOPIC_NOT_IN_EFFECTIVE_MAPPING);
      assertThat(stack.service.resolve(b.id(), ta.get(0)).conceptIds()).isEmpty();
      assertThat(sealA.mappingId()).isNotEqualTo(stack.mappings.findEffective(b.id()).orElseThrow().mappingId());
    }
  }

  @Test
  void a_sealed_version_accepts_no_replacement_a_correction_is_a_new_curriculum_version() {
    try (CurriculumRegistryProvisioning p = CurriculumRegistryProvisioning.migrated();
        MappingStack stack = MappingStack.of(p)) {
      CurriculumVersion a = stack.publishVersion("workflow-a");
      List<UUID> t = MappingStack.topicsOf(a);
      sealedMapping(stack, a, entriesOf(t), 1, 2);
      long headers = stack.count("topic_concept_mapping");

      assertThatThrownBy(() -> stack.service.submit(a.id(), "correction-attempt", List.of(TopicMappingEntry.needsConcept(t.get(0)), TopicMappingEntry.needsConcept(t.get(1)), TopicMappingEntry.needsConcept(t.get(2)))))
          .isInstanceOf(MappingRejectedException.class)
          .hasMessageContaining("NEW CurriculumVersion");
      assertThat(stack.count("topic_concept_mapping")).as("nothing was written").isEqualTo(headers);
      assertThat(stack.service.resolve(a.id(), t.get(0)).conceptIds()).as("the effective mapping is unchanged").containsExactly(concept(1), concept(2));
    }
  }

  // ---- validation gate through the real stack ----------------------------------------------------------------------

  @Test
  void a_concept_the_catalog_cannot_use_blocks_the_seal_and_leaves_no_trace() {
    try (CurriculumRegistryProvisioning p = CurriculumRegistryProvisioning.migrated();
        MappingStack stack = MappingStack.of(p)) {
      CurriculumVersion a = stack.publishVersion("workflow-a");
      List<UUID> t = MappingStack.topicsOf(a);
      TopicConceptMapping m = stack.service.submit(a.id(), "workflow-it", entriesOf(t));
      stack.service.recordReview(m.id(), null, ReviewDecision.APPROVED, actor(1), null);

      assertThatThrownBy(() -> stack.service.seal(m.id(), new SyntheticConceptCatalog().usable(1).notUsable(2), actor(2))).isInstanceOf(MappingSealRejectedException.class);

      assertThat(stack.count("topic_concept_mapping_seal")).isZero();
      assertThat(stack.service.resolve(a.id(), t.get(0)).outcome()).isEqualTo(Outcome.NO_EFFECTIVE_MAPPING);
    }
  }

  @Test
  void an_unreviewed_and_a_rejected_mapping_cannot_be_sealed_through_the_service() {
    try (CurriculumRegistryProvisioning p = CurriculumRegistryProvisioning.migrated();
        MappingStack stack = MappingStack.of(p)) {
      CurriculumVersion a = stack.publishVersion("workflow-a");
      List<UUID> t = MappingStack.topicsOf(a);
      TopicConceptMapping m = stack.service.submit(a.id(), "workflow-it", entriesOf(t));

      assertThatThrownBy(() -> stack.service.seal(m.id(), new SyntheticConceptCatalog().usable(1, 2), actor(2))).isInstanceOf(MappingSealRejectedException.class);

      stack.service.recordReview(m.id(), null, ReviewDecision.APPROVED, actor(1), null);
      stack.service.recordReview(m.id(), null, ReviewDecision.REJECTED, actor(3), "second thoughts");
      assertThatThrownBy(() -> stack.service.seal(m.id(), new SyntheticConceptCatalog().usable(1, 2), actor(2))).isInstanceOf(MappingSealRejectedException.class);
      assertThat(stack.count("topic_concept_mapping_seal")).isZero();
    }
  }

  @Test
  void an_ambiguous_topic_resolved_by_a_recorded_human_decision_becomes_sealable() {
    try (CurriculumRegistryProvisioning p = CurriculumRegistryProvisioning.migrated();
        MappingStack stack = MappingStack.of(p)) {
      CurriculumVersion a = stack.publishVersion("workflow-a");
      List<UUID> t = MappingStack.topicsOf(a);

      // while ambiguous it can never be effective
      TopicConceptMapping ambiguous = stack.service.submit(a.id(), "workflow-it", List.of(TopicMappingEntry.mapped(t.get(0), ref(1)), TopicMappingEntry.ambiguous(t.get(1)), TopicMappingEntry.needsConcept(t.get(2))));
      stack.service.recordReview(ambiguous.id(), null, ReviewDecision.APPROVED, actor(1), null);
      assertThatThrownBy(() -> stack.service.seal(ambiguous.id(), new SyntheticConceptCatalog().usable(1, 2), actor(2))).isInstanceOf(MappingSealRejectedException.class);

      // a human settles the topic in a NEW artifact: flagged human-resolved + a recorded topic-level decision
      TopicConceptMapping resolved = stack.service.submit(a.id(), "workflow-it", List.of(TopicMappingEntry.mapped(t.get(0), ref(1)), TopicMappingEntry.resolvedByReview(t.get(1), ref(2)), TopicMappingEntry.needsConcept(t.get(2))));
      stack.service.recordReview(resolved.id(), null, ReviewDecision.APPROVED, actor(1), null);
      assertThatThrownBy(() -> stack.service.seal(resolved.id(), new SyntheticConceptCatalog().usable(1, 2), actor(2))).as("human-resolved needs its topic-level decision").isInstanceOf(MappingSealRejectedException.class);
      stack.service.recordReview(resolved.id(), t.get(1), ReviewDecision.RESOLVED, actor(1), "settled by a human");

      stack.service.seal(resolved.id(), new SyntheticConceptCatalog().usable(1, 2), actor(2));

      assertThat(stack.service.resolve(a.id(), t.get(1)).conceptIds()).containsExactly(concept(2));
    }
  }

  // ---- restart, idempotency, determinism ---------------------------------------------------------------------------

  @Test
  void resubmitting_identical_content_returns_the_same_artifact_and_writes_nothing_new() {
    try (CurriculumRegistryProvisioning p = CurriculumRegistryProvisioning.migrated();
        MappingStack stack = MappingStack.of(p)) {
      CurriculumVersion a = stack.publishVersion("workflow-a");
      List<TopicMappingEntry> entries = entriesOf(MappingStack.topicsOf(a));

      TopicConceptMapping first = stack.service.submit(a.id(), "producer-one", entries);
      long headers = stack.count("topic_concept_mapping");
      long rows = stack.count("topic_concept_mapping_entry");
      long links = stack.count("topic_concept_mapping_link");
      TopicConceptMapping again = stack.service.submit(a.id(), "a-completely-different-producer", entries);

      assertThat(again.id()).isEqualTo(first.id());
      assertThat(again.producerLabel()).as("the first writer's provenance is preserved").isEqualTo("producer-one");
      assertThat(stack.count("topic_concept_mapping")).isEqualTo(headers);
      assertThat(stack.count("topic_concept_mapping_entry")).isEqualTo(rows);
      assertThat(stack.count("topic_concept_mapping_link")).isEqualTo(links);
      assertThat(again.hasDerivedIdentity()).isTrue();
    }
  }

  @Test
  void a_brand_new_pool_and_brand_new_services_see_exactly_the_same_effective_mapping() {
    try (CurriculumRegistryProvisioning p = CurriculumRegistryProvisioning.migrated()) {
      CurriculumVersion a;
      List<UUID> t;
      EffectiveMapping before;
      TopicConceptMapping artifactBefore;
      try (MappingStack first = MappingStack.of(p)) {
        a = first.publishVersion("workflow-a");
        t = MappingStack.topicsOf(a);
        before = sealedMapping(first, a, entriesOf(t), 1, 2);
        artifactBefore = first.mappings.findMapping(before.mappingId()).orElseThrow();
      } // pool + repositories + services all gone: only PostgreSQL survives — a process restart

      try (MappingStack restarted = MappingStack.of(p)) {
        assertThat(restarted.mappings.findEffective(a.id())).hasValueSatisfying(after -> {
          assertThat(after.mappingId()).isEqualTo(before.mappingId());
          assertThat(after.linkCount()).isEqualTo(before.linkCount());
          assertThat(after.catalogLabel()).isEqualTo(before.catalogLabel());
          assertThat(after.sealedAt().truncatedTo(ChronoUnit.MILLIS)).isEqualTo(before.sealedAt().truncatedTo(ChronoUnit.MILLIS));
        });
        TopicConceptMapping artifactAfter = restarted.mappings.findMapping(before.mappingId()).orElseThrow();
        assertThat(artifactAfter.entries()).isEqualTo(artifactBefore.entries());
        assertThat(artifactAfter.contentDigest()).as("the digest recomputed from PostgreSQL equals the one from before the restart").isEqualTo(artifactBefore.contentDigest());
        assertThat(artifactAfter.hasDerivedIdentity()).isTrue();
        assertThat(restarted.service.resolve(a.id(), t.get(0)).conceptIds()).containsExactly(concept(1), concept(2));

        // a retried seal after the restart is refused, and adds nothing
        assertThatThrownBy(() -> restarted.service.seal(before.mappingId(), new SyntheticConceptCatalog().usable(1, 2), actor(2))).isInstanceOf(MappingRejectedException.class);
        assertThat(restarted.count("topic_concept_mapping_seal")).isEqualTo(1);
      }
    }
  }

  @Test
  void the_same_submission_arriving_twice_at_once_converges_on_one_artifact() throws Exception {
    try (CurriculumRegistryProvisioning p = CurriculumRegistryProvisioning.migrated();
        MappingStack stack = MappingStack.of(p)) {
      CurriculumVersion a = stack.publishVersion("workflow-a");
      List<TopicMappingEntry> entries = entriesOf(MappingStack.topicsOf(a));

      CompletableFuture<TopicConceptMapping> one = CompletableFuture.supplyAsync(() -> stack.service.submit(a.id(), "racer-1", entries));
      CompletableFuture<TopicConceptMapping> two = CompletableFuture.supplyAsync(() -> stack.service.submit(a.id(), "racer-2", entries));

      TopicConceptMapping r1 = one.get(30, TimeUnit.SECONDS);
      TopicConceptMapping r2 = two.get(30, TimeUnit.SECONDS);
      assertThat(r1.id()).isEqualTo(r2.id());
      assertThat(stack.count("topic_concept_mapping")).isEqualTo(1);
      assertThat(stack.count("topic_concept_mapping_entry")).isEqualTo(3);
      assertThat(stack.count("topic_concept_mapping_link")).isEqualTo(3);
    }
  }

  @Test
  void two_rival_artifacts_sealed_at_once_yield_exactly_one_effective_mapping() throws Exception {
    try (CurriculumRegistryProvisioning p = CurriculumRegistryProvisioning.migrated();
        MappingStack stack = MappingStack.of(p)) {
      CurriculumVersion a = stack.publishVersion("workflow-a");
      List<UUID> t = MappingStack.topicsOf(a);
      TopicConceptMapping x = stack.service.submit(a.id(), "rival-x", entriesOf(t));
      TopicConceptMapping y = stack.service.submit(a.id(), "rival-y", List.of(TopicMappingEntry.mapped(t.get(0), ref(1)), TopicMappingEntry.needsConcept(t.get(1)), TopicMappingEntry.needsConcept(t.get(2))));
      stack.service.recordReview(x.id(), null, ReviewDecision.APPROVED, actor(1), null);
      stack.service.recordReview(y.id(), null, ReviewDecision.APPROVED, actor(1), null);

      CompletableFuture<Boolean> sealX = CompletableFuture.supplyAsync(() -> sealQuietly(stack, x.id()));
      CompletableFuture<Boolean> sealY = CompletableFuture.supplyAsync(() -> sealQuietly(stack, y.id()));

      boolean xWon = sealX.get(30, TimeUnit.SECONDS);
      boolean yWon = sealY.get(30, TimeUnit.SECONDS);
      assertThat(xWon ^ yWon).as("exactly one rival wins").isTrue();
      assertThat(stack.count("topic_concept_mapping_seal")).isEqualTo(1);
      assertThat(stack.service.effectiveMappingOf(a.id()).orElseThrow().mappingId()).isEqualTo(xWon ? x.id() : y.id());
    }
  }

  private static boolean sealQuietly(MappingStack stack, UUID mappingId) {
    try {
      stack.service.seal(mappingId, new SyntheticConceptCatalog().usable(1, 2), actor(2));
      return true;
    } catch (RuntimeException rejected) {
      return false; // the loser is refused (by the service check or by the database) — never both winners
    }
  }

  // ---- provenance ---------------------------------------------------------------------------------------------------

  @Test
  void review_provenance_survives_a_restart_with_reviewer_decision_time_and_note() {
    try (CurriculumRegistryProvisioning p = CurriculumRegistryProvisioning.migrated()) {
      UUID mappingId;
      try (MappingStack first = MappingStack.of(p)) {
        CurriculumVersion a = first.publishVersion("workflow-a");
        List<UUID> t = MappingStack.topicsOf(a);
        TopicConceptMapping m = first.service.submit(a.id(), "workflow-it", List.of(TopicMappingEntry.mapped(t.get(0), ref(1)), TopicMappingEntry.resolvedByReview(t.get(1), ref(2)), TopicMappingEntry.needsConcept(t.get(2))));
        mappingId = m.id();
        first.service.recordReview(m.id(), t.get(1), ReviewDecision.RESOLVED, actor(4), "the human who settled the ambiguity");
        first.service.recordReview(m.id(), null, ReviewDecision.APPROVED, actor(5), "the human who approved");
      }

      try (MappingStack restarted = MappingStack.of(p)) {
        List<MappingReview> reviews = restarted.mappings.findReviews(mappingId);

        assertThat(reviews).hasSize(2);
        assertThat(reviews).extracting(MappingReview::reviewerId).containsExactlyInAnyOrder(actor(4), actor(5));
        MappingReview approval = reviews.stream().filter(r -> r.decision() == ReviewDecision.APPROVED).findFirst().orElseThrow();
        assertThat(approval.curriculumTopicId()).isNull();
        assertThat(approval.note()).isEqualTo("the human who approved");
        assertThat(approval.reviewedAt().truncatedTo(ChronoUnit.MILLIS)).isEqualTo(MappingStack.CLOCK.instant().truncatedTo(ChronoUnit.MILLIS));
        assertThat(reviews.stream().filter(r -> r.decision() == ReviewDecision.RESOLVED).findFirst().orElseThrow().curriculumTopicId()).isNotNull();
      }
    }
  }

  @Test
  void the_same_actor_may_review_and_seal_because_no_four_eyes_rule_is_canonical() {
    try (CurriculumRegistryProvisioning p = CurriculumRegistryProvisioning.migrated();
        MappingStack stack = MappingStack.of(p)) {
      CurriculumVersion a = stack.publishVersion("workflow-a");
      TopicConceptMapping m = stack.service.submit(a.id(), "workflow-it", entriesOf(MappingStack.topicsOf(a)));
      stack.service.recordReview(m.id(), null, ReviewDecision.APPROVED, actor(1), null);

      EffectiveMapping seal = stack.service.seal(m.id(), new SyntheticConceptCatalog().usable(1, 2), actor(1));

      assertThat(seal.sealedBy()).isEqualTo(actor(1));
    }
  }

  // ---- reconciliation against the real database ---------------------------------------------------------------------

  @Test
  void reconciliation_of_a_healthy_sealed_mapping_is_an_exact_match() {
    try (CurriculumRegistryProvisioning p = CurriculumRegistryProvisioning.migrated();
        MappingStack stack = MappingStack.of(p)) {
      CurriculumVersion a = stack.publishVersion("workflow-a");
      EffectiveMapping seal = sealedMapping(stack, a, entriesOf(MappingStack.topicsOf(a)), 1, 2);

      MappingReconciliationReport report = stack.service.reconcile(seal.mappingId());

      assertThat(report.isExactMatch()).isTrue();
      assertThat(report.effective()).isTrue();
      assertThat(report.identityIntact()).isTrue();
      assertThat(report.sealCountsMatch()).isTrue();
      assertThat(report.coverage().hasExactlyOneDispositionPerTopic()).isTrue();
      assertThat(report.coverage().totalTopics()).isEqualTo(3);
      assertThat(report.coverage().mappedTopics()).isEqualTo(2);
      assertThat(report.coverage().needsConceptTopics()).isEqualTo(1);
      assertThat(report.coverage().effectiveLinkCount()).isEqualTo(3);
      assertThat(report.coverage().duplicateLinkViolations()).isZero();
    }
  }

  @Test
  void reconciliation_of_a_complete_draft_is_consistent_but_reports_that_it_is_not_effective() {
    try (CurriculumRegistryProvisioning p = CurriculumRegistryProvisioning.migrated();
        MappingStack stack = MappingStack.of(p)) {
      CurriculumVersion a = stack.publishVersion("workflow-a");
      TopicConceptMapping draft = stack.service.submit(a.id(), "workflow-it", entriesOf(MappingStack.topicsOf(a)));

      MappingReconciliationReport report = stack.service.reconcile(draft.id());

      assertThat(report.effective()).as("a draft has no seal, so it is not authoritative").isFalse();
      assertThat(report.identityIntact()).isTrue();
      assertThat(report.coverage().hasExactlyOneDispositionPerTopic()).isTrue();
      assertThat(report.isExactMatch()).as("exact match means CONSISTENT with its version — effectiveness is reported separately").isTrue();
      assertThat(stack.service.resolve(a.id(), MappingStack.topicsOf(a).get(0)).outcome()).as("and it is still not served by the lookup").isEqualTo(Outcome.NO_EFFECTIVE_MAPPING);
    }
  }

  /**
   * Simulated CORRUPTION, on a disposable database: the append-only triggers are switched off by the schema
   * owner to damage the stored artifact the way a bad restore or a manual edit could. Reconciliation must detect
   * it — it is the tool that notices what the constraints were supposed to prevent.
   */
  @Test
  void reconciliation_detects_a_damaged_stored_artifact() {
    try (CurriculumRegistryProvisioning p = CurriculumRegistryProvisioning.migrated();
        MappingStack stack = MappingStack.of(p)) {
      CurriculumVersion a = stack.publishVersion("workflow-a");
      EffectiveMapping seal = sealedMapping(stack, a, entriesOf(MappingStack.topicsOf(a)), 1, 2);
      JdbcClient owner = JdbcClient.create(p.ownerConnection());
      owner.sql("ALTER TABLE curriculum_registry.topic_concept_mapping_link DISABLE TRIGGER trg_tcm_link_immutable").update();
      owner.sql("DELETE FROM curriculum_registry.topic_concept_mapping_link WHERE mapping_id = ?::uuid AND concept_id = ?::uuid").params(seal.mappingId().toString(), concept(2).toString()).update();
      owner.sql("ALTER TABLE curriculum_registry.topic_concept_mapping_link ENABLE TRIGGER trg_tcm_link_immutable").update();

      MappingReconciliationReport report = stack.service.reconcile(seal.mappingId());

      assertThat(report.isExactMatch()).as("a link disappeared from a sealed artifact").isFalse();
      assertThat(report.identityIntact()).as("the content no longer hashes to the artifact id").isFalse();
      assertThat(report.sealCountsMatch()).as("the seal recorded 3 links, 2 remain").isFalse();
    }
  }

  // ---- no new cross-context contract, no outbox traffic ------------------------------------------------------------

  @Test
  void the_whole_mapping_workflow_publishes_nothing_to_the_outbox_because_there_is_no_new_contract() {
    try (CurriculumRegistryProvisioning p = CurriculumRegistryProvisioning.migrated();
        MappingStack stack = MappingStack.of(p)) {
      CurriculumVersion a = stack.publishVersion("workflow-a");
      long before = stack.count("platform_outbox");
      assertThat(before).as("publishing the version emitted its own event").isPositive();

      sealedMapping(stack, a, entriesOf(MappingStack.topicsOf(a)), 1, 2);
      stack.service.resolve(a.id(), MappingStack.topicsOf(a).get(0));

      assertThat(stack.count("platform_outbox")).as("submit / review / seal / lookup add NO event: mapping governance is Curriculum-local").isEqualTo(before);
    }
  }

  @Test
  void attaching_a_mapping_after_publication_leaves_the_published_version_tree_untouched() {
    try (CurriculumRegistryProvisioning p = CurriculumRegistryProvisioning.migrated();
        MappingStack stack = MappingStack.of(p)) {
      CurriculumVersion a = stack.publishVersion("workflow-a");
      String tree = "SELECT (SELECT count(*) FROM curriculum_registry.curriculum_version)::text || '/' || (SELECT count(*) FROM curriculum_registry.curriculum_subject)::text || '/' || (SELECT count(*) FROM curriculum_registry.curriculum_topic)::text";
      String before = stack.ds.jdbc().sql(tree).query(String.class).single();

      EffectiveMapping seal = sealedMapping(stack, a, entriesOf(MappingStack.topicsOf(a)), 1, 2);

      assertThat(stack.ds.jdbc().sql(tree).query(String.class).single()).isEqualTo(before);
      assertThat(stack.curriculum.findById(a.id())).hasValueSatisfying(v -> {
        assertThat(v.id()).isEqualTo(a.id());
        assertThat(v.subjects()).as("the subject/topic tree is exactly what was published").isEqualTo(a.subjects());
      });
      assertThat(JdbcClient.create(p.ownerConnection()).sql("SELECT attachment FROM curriculum_registry.topic_concept_mapping WHERE id = ?::uuid").param(seal.mappingId().toString()).query(String.class).single())
          .as("modelled explicitly as migration compatibility, never as born-with-the-version")
          .isEqualTo("post_publication_migration");
    }
  }
}

package dev.kpssos.platform.learning.backfill;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.learning.LearningProvisioning;
import dev.kpssos.platform.learning.LearningSchema;
import dev.kpssos.platform.learning.backfill.W7eFakePorts.FakeBaseline;
import dev.kpssos.platform.learning.backfill.W7eFakePorts.FakeEligibility;
import dev.kpssos.platform.learning.backfill.W7eFakePorts.FakePreparations;
import dev.kpssos.platform.learning.backfill.W7eFakePorts.FixtureConceptPort;
import dev.kpssos.platform.learning.backfill.W7eFakePorts.MappingState;
import dev.kpssos.platform.learning.backfill.W7eFakePorts.SwitchMode;
import dev.kpssos.platform.learning.backfill.W7eFakePorts.SwitchableConceptPort;
import dev.kpssos.platform.learning.concept.ConceptStage;
import dev.kpssos.platform.learning.domain.glk.GlkBaselineResult;
import dev.kpssos.platform.learning.domain.glk.GlkBaselineRow;
import dev.kpssos.platform.learning.domain.glk.GlkBaselineRuleV1;
import dev.kpssos.platform.learning.domain.glk.GlkContributor;
import dev.kpssos.platform.learning.domain.glk.GlkTopicInput;
import dev.kpssos.platform.learning.domain.glk.GlkTopicOutcome;
import dev.kpssos.platform.learning.domain.mapping.SyntheticMappingFixture;
import dev.kpssos.platform.learning.persistence.LearningStores;
import dev.kpssos.platform.learning.port.ConceptFanInResult;
import dev.kpssos.platform.learning.port.ConceptResolution;
import dev.kpssos.platform.learning.port.ConceptResolutionPort;
import dev.kpssos.platform.learning.port.LearnerEligibility;
import dev.kpssos.platform.learning.port.PreparationScope;
import dev.kpssos.platform.learning.port.TopicRefResolution;
import dev.kpssos.platform.learning.store.BackfillCheckpointStore.CheckpointStatus;
import dev.kpssos.platform.learning.store.BackfillCheckpointStore.RejectionReason;
import dev.kpssos.platform.learning.store.GlkStore;
import dev.kpssos.platform.learning.store.LearningDataset;
import dev.kpssos.platform.learning.store.UnmappedStore.UnmappedRow;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * W7-E — {@code LearningBackfillIT} (WAVE7_EXECUTION_BRIEF §4 W7-E): the baseline backfill on a real PostgreSQL 17 with
 * the committed V001→V019 migrations, the backfill role's pool, fake ports over W7-D2's synthetic fixtures (T9). Never
 * skips: no Docker → the shared container fails the class.
 */
class LearningBackfillIT {

  static final UUID U_MAIN = UUID.fromString("10000000-0000-4000-8000-000000000001");
  static final UUID U_UNTOUCHED = UUID.fromString("10000000-0000-4000-8000-000000000002");
  static final UUID U_INELIGIBLE = UUID.fromString("10000000-0000-4000-8000-000000000003");
  static final UUID U_NOT_ESTABLISHED = UUID.fromString("10000000-0000-4000-8000-000000000004");
  static final UUID U_NO_BASELINE = UUID.fromString("10000000-0000-4000-8000-000000000005");
  static final UUID U_VIOLATION = UUID.fromString("10000000-0000-4000-8000-000000000006");
  static final String RUN = "w7e-run-1";
  static final String UUID_SHAPED_UNKNOWN_KEY = "9f1c2d3e-4b5a-4c6d-8e7f-0a1b2c3d4e5f";

  static final List<String> DATA_TABLES =
      List.of("legacy_study_session", "legacy_wrong_answer", "legacy_sr_item", "legacy_sr_review", "legacy_topic_progress",
          "learning_evidence", "global_learner_knowledge", "glk_contributor", "global_sr_state", "sr_merge_audit",
          "sr_merge_contributor", "preparation_progress", "preparation_concept_progress");

  /** The fixture topics a scenario uses, picked from fixture (a). */
  record Picks(
      SyntheticMappingFixture.TopicKey oneToOne,
      UUID oneToOneConcept,
      SyntheticMappingFixture.TopicKey oneToOneUncomputed,
      UUID manyToOneConcept,
      List<SyntheticMappingFixture.TopicKey> manyToOne,
      SyntheticMappingFixture.Topic oneToMany) {

    static Picks of(FixtureConceptPort port) {
      UUID c11 = port.oneToOneConcept();
      SyntheticMappingFixture.TopicKey t11 = port.fanInOf(c11).get(0);
      SyntheticMappingFixture.TopicKey second =
          port.fixture.conceptFanIn().entrySet().stream()
              .filter(e -> !e.getKey().equals(c11) && e.getValue().size() == 1)
              .map(e -> e.getValue().get(0))
              .filter(k -> port.fixture.topicsByKey().get(k).conceptIds().size() == 1)
              .findFirst()
              .orElseThrow();
      UUID cN1 = port.manyToOneConcept();
      return new Picks(t11, c11, second, cN1, port.fanInOf(cN1), port.oneToManyTopic());
    }
  }

  static FakeBaseline baseline(Picks p) {
    FakeBaseline b = new FakeBaseline();
    W7eBaselines.Builder main =
        W7eBaselines.learner(U_MAIN)
            .watermark(4, 3, 11)
            .topic(p.oneToOne().topicKey(), true, 73, true)
            .topic(p.oneToOneUncomputed().topicKey(), false, 0, false)
            .topic(p.oneToMany().topicKey(), true, 90, true);
    for (int i = 0; i < p.manyToOne().size(); i++) {
      main.topic(p.manyToOne().get(i).topicKey(), true, i == 1 ? 0 : 60 + i, i != 1);
    }
    main.session(W7eBaselines.id("s1"), p.oneToOne().subjectKey(), p.oneToOne().topicKey(), 20, "Deneme sınavı — ğüşöçı \"alıntı\"")
        .session(W7eBaselines.id("s2"), "matematik", UUID_SHAPED_UNKNOWN_KEY, 10, null)
        .wrongAnswer(W7eBaselines.id("w1"), p.manyToOne().get(0).subjectKey(), p.manyToOne().get(0).topicKey(), "Çünkü türev sıfır.",
            Arrays.asList("hız", null, ""))
        .srItem(W7eBaselines.id("i1"), "konu", p.oneToOne().topicKey(), null, 3, "2026-11-20", "aktif", 1)
        .srItem(W7eBaselines.id("i2"), "konu", p.oneToOne().topicKey(), null, 30, "2026-10-01", "kalici", 2)
        .srItem(W7eBaselines.id("i3"), "yanlis", null, W7eBaselines.id("w1"), 1, "2026-11-19", "aktif", 0)
        .srItem(W7eBaselines.id("i4"), "konu", null, null, 1, "2026-11-19", "aktif", 0)
        .review(W7eBaselines.id("r1"), W7eBaselines.id("i1"), "hatirladim", 1, 3);
    b.put(main.build());

    W7eBaselines.Builder untouched = W7eBaselines.learner(U_UNTOUCHED).watermark(0, 0, 0);
    for (int i = 0; i < p.manyToOne().size() - 1; i++) {
      untouched.topic(p.manyToOne().get(i).topicKey(), true, 50, true);
    }
    b.put(untouched.build());
    for (UUID u : List.of(U_INELIGIBLE, U_NOT_ESTABLISHED, U_NO_BASELINE, U_VIOLATION)) {
      b.put(W7eBaselines.learner(u).session(W7eBaselines.id("s-" + u), p.oneToOne().subjectKey(), p.oneToOne().topicKey(), 5, null)
          .topic(p.oneToOne().topicKey(), true, 40, true).build());
    }
    return b;
  }

  static FakeEligibility eligibility() {
    FakeEligibility e = new FakeEligibility();
    e.answers.put(U_INELIGIBLE, LearnerEligibility.INELIGIBLE);
    e.answers.put(U_NOT_ESTABLISHED, LearnerEligibility.NOT_ESTABLISHED);
    return e;
  }

  static FakePreparations preparations() {
    FakePreparations p = new FakePreparations();
    p.answers.put(U_NO_BASELINE, new PreparationScope.NoBaseline());
    p.answers.put(U_VIOLATION, new PreparationScope.IntegrityViolation("PINS_DISAGREE"));
    return p;
  }

  static LearningBackfillService service(FakeBaseline b, ConceptResolutionPort concepts, LearningStores stores, int pageSize) {
    return new LearningBackfillService(b, eligibility(), preparations(), concepts, stores, ConceptStage.v1(), Clock.systemUTC(), pageSize);
  }

  // ================================================================================================ READY run

  @Test
  void a_ready_backfill_imports_attributes_quarantines_and_derives_the_concept_state() {
    try (LearningProvisioning p = LearningProvisioning.migrated();
        ContextBoundDataSource pool = p.newBackfillDataSource()) {
      JdbcClient owner = p.owner();
      FixtureConceptPort port = new FixtureConceptPort(MappingState.READY);
      Picks picks = Picks.of(port);
      FakeBaseline baseline = baseline(picks);
      LearningStores stores = LearningStores.over(pool.dataSource());

      BackfillSummary summary = service(baseline, port, stores, 2).run(RUN);

      // counts: two imported, one rejection per reason, each counted
      assertThat(summary.imported()).isEqualTo(2);
      assertThat(summary.rejected(RejectionReason.INELIGIBLE)).isEqualTo(1);
      assertThat(summary.rejected(RejectionReason.ELIGIBILITY_NOT_ESTABLISHED)).isEqualTo(1);
      assertThat(summary.rejected(RejectionReason.NO_BASELINE)).isEqualTo(1);
      assertThat(summary.rejected(RejectionReason.INTEGRITY_VIOLATION)).isEqualTo(1);
      assertThat(summary.mappingNotSealed()).isZero();
      assertThat(port.fanInCalls.get()).as("the fan-in is read once per run").isEqualTo(1);
      assertThat(stores.checkpoints().run(RUN).orElseThrow().importedCount()).isEqualTo(2);
      assertThat(stores.checkpoints().run(RUN).orElseThrow().rejectedCount()).isEqualTo(4);
      for (Map.Entry<UUID, RejectionReason> e : Map.of(U_INELIGIBLE, RejectionReason.INELIGIBLE, U_NOT_ESTABLISHED,
          RejectionReason.ELIGIBILITY_NOT_ESTABLISHED, U_NO_BASELINE, RejectionReason.NO_BASELINE, U_VIOLATION,
          RejectionReason.INTEGRITY_VIOLATION).entrySet()) {
        var cp = stores.checkpoints().checkpoint(RUN, e.getKey()).orElseThrow();
        assertThat(cp.status()).isEqualTo(CheckpointStatus.REJECTED);
        assertThat(cp.rejectionReason()).isEqualTo(e.getValue());
        assertThat(userRows(owner, e.getKey())).as("a rejected learner has zero rows").isZero();
      }
      assertThat(stores.checkpoints().checkpoint(RUN, U_MAIN).orElseThrow().status()).isEqualTo(CheckpointStatus.COMPLETED);
      assertThat(stores.checkpoints().checkpoint(RUN, U_MAIN).orElseThrow().watermark().learningFactStream()).isEqualTo(11);

      // mirrors
      assertThat(count(owner, "legacy_study_session", U_MAIN)).isEqualTo(2);
      assertThat(count(owner, "legacy_wrong_answer", U_MAIN)).isEqualTo(1);
      assertThat(count(owner, "legacy_sr_item", U_MAIN)).isEqualTo(4);
      assertThat(count(owner, "legacy_sr_review", U_MAIN)).isEqualTo(1);
      assertThat(count(owner, "legacy_topic_progress", U_MAIN)).isEqualTo(3 + picks.manyToOne().size());
      assertThat(owner.sql("SELECT source FROM learning.legacy_study_session WHERE id = :id").param("id", W7eBaselines.id("s1"))
          .query(String.class).single()).isEqualTo("Deneme sınavı — ğüşöçı \"alıntı\"");
      assertThat(owner.sql("SELECT array_to_string(tags, '|', '<NULL>') FROM learning.legacy_wrong_answer WHERE id = :id")
          .param("id", W7eBaselines.id("w1")).query(String.class).single()).isEqualTo("hız|<NULL>|");
      assertThat(owner.sql("SELECT count(*) FROM learning.legacy_topic_progress WHERE user_id = :u AND source_position = 11")
          .param("u", U_MAIN).query(Integer.class).single()).isEqualTo(3 + picks.manyToOne().size());

      // evidence: every row carries origin, occurred_at, provenance and the attributed Preparation
      assertThat(count(owner, "learning_evidence", U_MAIN)).isEqualTo(4);
      assertThat(owner.sql("SELECT count(*) FROM learning.learning_evidence WHERE user_id = :u AND (occurred_at IS NULL"
              + " OR preparation_id IS DISTINCT FROM :prep OR source_revision <> 1 OR revision_kind <> 'recorded'"
              + " OR provenance ->> 'runKey' IS DISTINCT FROM :run OR origin <> 'MIGRATION_BASELINE' OR migrated_at IS NULL)")
          .param("u", U_MAIN).param("prep", W7eFakePorts.preparationOf(U_MAIN)).param("run", RUN).query(Integer.class).single())
          .isZero();
      assertThat(owner.sql("SELECT occurred_at FROM learning.learning_evidence WHERE source_ref = :ref")
          .param("ref", W7eBaselines.id("s1").toString()).query(java.time.OffsetDateTime.class).single().toInstant())
          .as("study_sessions.date at Istanbul midnight")
          .isEqualTo(Instant.parse("2026-02-28T21:00:00Z"));
      assertThat(owner.sql("SELECT payload_sha256 FROM learning.learning_evidence WHERE source_ref = :ref")
          .param("ref", W7eBaselines.id("s1").toString()).query(String.class).single())
          .as("evidence digest = the canonical mirror digest")
          .isEqualTo(owner.sql("SELECT row_sha256 FROM learning.legacy_study_session WHERE id = :id").param("id", W7eBaselines.id("s1"))
              .query(String.class).single());
      assertThat(count(owner, "learning_evidence", U_UNTOUCHED)).as("no fake session evidence from user_topic_progress").isZero();

      // §M32: every migrated row is MIGRATION_BASELINE with migrated_at; no LIVE_TAIL row anywhere
      for (String table : LearningSchema.PROVENANCE_TABLES) {
        assertThat(owner.sql("SELECT count(*) FROM learning." + table + " WHERE origin <> 'MIGRATION_BASELINE' OR migrated_at IS NULL")
            .query(Integer.class).single()).as(table).isZero();
      }

      // quarantine: the UUID-shaped unresolvable key and the konu item without topic, counted, never dropped
      List<UnmappedRow> quarantined = stores.unmapped().list(RUN, U_MAIN);
      assertThat(quarantined).extracting(UnmappedRow::dataset, UnmappedRow::legacyRef, UnmappedRow::outcome)
          .contains(
              org.assertj.core.groups.Tuple.tuple(LearningDataset.STUDY_SESSION, W7eBaselines.id("s2").toString(), "UNKNOWN_REFERENCE"),
              org.assertj.core.groups.Tuple.tuple(LearningDataset.SR_ITEM, W7eBaselines.id("i4").toString(), "KONU_WITHOUT_TOPIC"));
      assertThat(summary.quarantined()).isEqualTo((int) stores.unmapped().count(RUN));

      // topic-level preparation_progress: one per resolved topic row, completed_at NULL (legacy has none)
      assertThat(owner.sql("SELECT count(*) FROM learning.preparation_progress WHERE user_id = :u AND completed_at IS NULL")
          .param("u", U_MAIN).query(Integer.class).single()).isEqualTo(3 + picks.manyToOne().size());

      // GLK + contributors, against D1's rule applied directly
      GlkBaselineResult direct = directGlk(port, picks);
      for (GlkBaselineRow expected : direct.rows()) {
        GlkStore.GlkRow row = stores.glk().find(U_MAIN, expected.conceptId()).orElseThrow();
        assertThat(row.masteryScore()).isEqualTo(expected.masteryScore());
        assertThat(row.provenance()).isEqualTo(GlkStore.Provenance.IMPORTED_AGGREGATE);
        assertThat(row.confidence()).isEqualTo(GlkStore.Confidence.MIGRATION_ESTIMATE);
        assertThat(row.ruleId()).isEqualTo("glk-baseline-v1");
        assertThat(row.mappingId()).isEqualTo(port.mappingId());
        assertThat(stores.glk().contributors(row.derivationId()))
            .extracting(c -> new GlkContributor(c.legacyTopicKey(), c.curriculumTopicId(), c.computed(), c.contributorMasteryScore(), c.fanOut()))
            .containsExactlyElementsOf(expected.contributors());
      }
      assertThat(count(owner, "global_learner_knowledge", U_MAIN)).isEqualTo(direct.rows().size());
      // 1:1 → exactly one contributor, fan_out 1
      GlkStore.GlkRow one = stores.glk().find(U_MAIN, picks.oneToOneConcept()).orElseThrow();
      assertThat(stores.glk().contributors(one.derivationId())).singleElement().satisfies(c -> {
        assertThat(c.fanOut()).isEqualTo(1);
        assertThat(c.contributorMasteryScore()).isEqualTo(73);
      });
      // uncomputed mastery → no GLK row
      UUID uncomputedConcept = port.fixture.topicsByKey().get(picks.oneToOneUncomputed()).conceptIds().get(0);
      assertThat(stores.glk().find(U_MAIN, uncomputedConcept)).isEmpty();
      // N:1 → every fan-in topic with a row, the uncomputed one with computed = false and NULL score
      GlkStore.GlkRow n1 = stores.glk().find(U_MAIN, picks.manyToOneConcept()).orElseThrow();
      List<GlkStore.GlkContributorRow> n1c = stores.glk().contributors(n1.derivationId());
      assertThat(n1c).hasSize(picks.manyToOne().size());
      assertThat(n1c).filteredOn(c -> c.legacyTopicKey().equals(picks.manyToOne().get(1).topicKey()))
          .singleElement().satisfies(c -> {
            assertThat(c.computed()).isFalse();
            assertThat(c.contributorMasteryScore()).isNull();
          });
      // 1:N → the topic on each of its n concepts' rows with fan_out = n
      int n = picks.oneToMany().conceptIds().size();
      for (UUID concept : picks.oneToMany().conceptIds()) {
        GlkStore.GlkRow r = stores.glk().find(U_MAIN, concept).orElseThrow();
        assertThat(stores.glk().contributors(r.derivationId()))
            .filteredOn(c -> c.legacyTopicKey().equals(picks.oneToMany().topicKey()))
            .singleElement().satisfies(c -> assertThat(c.fanOut()).isEqualTo(n));
      }

      // GSR + merge audit: <= 1 state per (user, concept), every contributor with its raw ref_type
      assertThat(owner.sql("SELECT count(*) FROM (SELECT user_id, concept_id FROM learning.global_sr_state GROUP BY 1, 2"
          + " HAVING count(*) > 1) d").query(Integer.class).single()).isZero();
      var gsr = stores.globalSr().find(U_MAIN, picks.oneToOneConcept()).orElseThrow();
      assertThat(gsr.status().name()).isEqualTo("ACTIVE");
      assertThat(gsr.currentStep()).isEqualTo(3);
      assertThat(gsr.nextReviewDate()).isEqualTo(LocalDate.of(2026, 11, 20));
      assertThat(gsr.mergePolicyId()).isEqualTo("sr-merge-v1-earliest-due-anchor");
      var audits = stores.srMergeAudit().audits(U_MAIN, picks.oneToOneConcept());
      assertThat(audits).hasSize(1);
      assertThat(stores.srMergeAudit().contributors(audits.get(0).auditId()))
          .extracting(c -> c.srItemId(), c -> c.refType(), c -> c.disposition().name())
          .containsExactlyInAnyOrder(
              org.assertj.core.groups.Tuple.tuple(W7eBaselines.id("i1"), "konu", "ANCHOR"),
              org.assertj.core.groups.Tuple.tuple(W7eBaselines.id("i2"), "konu", "HISTORICAL"));
      UUID yanlisConcept = port.fixture.topicsByKey().get(picks.manyToOne().get(0)).conceptIds().get(0);
      var yAudits = stores.srMergeAudit().audits(U_MAIN, yanlisConcept);
      assertThat(stores.srMergeAudit().contributors(yAudits.get(yAudits.size() - 1).auditId()))
          .extracting(c -> c.refType()).containsExactly("yanlis");
      assertThat(owner.sql("SELECT count(*) FROM learning.sr_merge_audit a WHERE NOT EXISTS (SELECT 1 FROM learning.sr_merge_contributor c"
          + " WHERE c.audit_id = a.audit_id)").query(Integer.class).single()).isZero();

      // preparation_concept_progress: rows only for concepts with a touched fan-in topic; the whole fan-in recorded
      Set<UUID> touchedConcepts = new java.util.TreeSet<>(ConceptStage.ID_ORDER);
      for (String key : topicKeysOf(baseline, U_MAIN)) {
        SyntheticMappingFixture.Topic t = port.fixture.topics().stream().filter(x -> x.topicKey().equals(key)).findFirst().orElse(null);
        if (t != null) {
          touchedConcepts.addAll(t.conceptIds());
        }
      }
      UUID prepMain = W7eFakePorts.preparationOf(U_MAIN);
      var concepts = stores.preparationProgress().concepts(prepMain);
      assertThat(concepts).extracting(r -> r.conceptId()).containsExactlyElementsOf(touchedConcepts);
      for (var row : concepts) {
        assertThat(row.contributingTopicIds()).isEqualTo(port.fanIn().topicsOf(row.conceptId()));
        assertThat(row.ruleId()).isEqualTo("prep-concept-progress-v1");
        assertThat(row.mappingId()).isEqualTo(port.mappingId());
        assertThat(row.preparationId()).isEqualTo(prepMain);
      }
      assertThat(concepts.stream().filter(r -> r.conceptId().equals(picks.oneToOneConcept())).findFirst().orElseThrow().isCompleted()).isTrue();
      assertThat(concepts.stream().filter(r -> r.conceptId().equals(uncomputedConcept)).findFirst().orElseThrow().isCompleted())
          .as("1:1 carries a not-completed topic").isFalse();
      assertThat(concepts.stream().filter(r -> r.conceptId().equals(picks.manyToOneConcept())).findFirst().orElseThrow().isCompleted())
          .as("N:1 with every fan-in topic completed").isTrue();
      // 1:N replicates the topic's completion to each concept; a concept is completed iff EVERY fan-in topic is (a fan-in
      // topic the learner has no row for counts as not completed) — checked against the fixture's whole fan-in
      Set<String> completedKeys = Set.of(picks.oneToOne().topicKey(), picks.oneToMany().topicKey());
      Set<String> allCompleted = new java.util.HashSet<>(completedKeys);
      picks.manyToOne().forEach(k -> allCompleted.add(k.topicKey()));
      for (UUID c : picks.oneToMany().conceptIds()) {
        boolean expected = port.fanInOf(c).stream().allMatch(k -> allCompleted.contains(k.topicKey()));
        assertThat(concepts.stream().filter(r -> r.conceptId().equals(c)).findFirst().orElseThrow().isCompleted())
            .as("1:N concept %s", c).isEqualTo(expected);
      }
      SyntheticMappingFixture.Topic pureOneToMany = port.fixture.topics().stream()
          .filter(t -> t.conceptIds().size() >= 2 && t.conceptIds().stream().allMatch(c -> port.fanInOf(c).size() == 1))
          .findFirst().orElse(null);
      if (pureOneToMany != null) {
        // a pure 1:N topic (each of its concepts has it as the only fan-in topic): completion replicated to every concept
        LearningStores pure = stores;
        UUID pu = UUID.fromString("10000000-0000-4000-8000-0000000000aa");
        baseline.put(W7eBaselines.learner(pu).topic(pureOneToMany.topicKey(), true, 55, true).build());
        service(baseline, port, pure, 20).run("w7e-run-pure");
        assertThat(pure.preparationProgress().concepts(W7eFakePorts.preparationOf(pu)))
            .extracting(r -> r.conceptId(), r -> r.isCompleted())
            .containsExactlyInAnyOrderElementsOf(pureOneToMany.conceptIds().stream()
                .map(c -> org.assertj.core.groups.Tuple.tuple(c, true)).toList());
        baseline.remove(pu);
      }

      // the untouched fan-in topic: N:1 concept not completed, untouched topic in contributing ids, no contributor row
      SyntheticMappingFixture.TopicKey untouchedKey = picks.manyToOne().get(picks.manyToOne().size() - 1);
      var untouchedRow = stores.preparationProgress().concepts(W7eFakePorts.preparationOf(U_UNTOUCHED)).stream()
          .filter(r -> r.conceptId().equals(picks.manyToOneConcept())).findFirst().orElseThrow();
      assertThat(untouchedRow.isCompleted()).isFalse();
      assertThat(untouchedRow.contributingTopicIds()).contains(W7eFakePorts.topicId(untouchedKey.subjectKey(), untouchedKey.topicKey()));
      assertThat(owner.sql("SELECT count(*) FROM learning.glk_contributor WHERE user_id = :u AND legacy_topic_key = :k")
          .param("u", U_UNTOUCHED).param("k", untouchedKey.topicKey()).query(Integer.class).single()).isZero();

      // re-run under a new run key over the same legacy state writes ZERO data rows
      Map<String, List<String>> before = snapshot(owner);
      BackfillSummary rerun = service(baseline, port, stores, 20).run("w7e-run-2");
      assertThat(rerun.imported()).isEqualTo(2);
      assertThat(snapshot(owner)).as("no new derivation, contributor, audit, evidence or mirror write").isEqualTo(before);
      // resuming the finished run skips every learner
      BackfillSummary resumed = service(baseline, port, stores, 3).run(RUN);
      assertThat(resumed.skipped()).isEqualTo(6);
      assertThat(snapshot(owner)).isEqualTo(before);
    }
  }

  // ================================================================================================ not READY

  @Test
  void an_unsealed_or_sealed_but_not_ready_mapping_writes_zero_concept_rows() {
    for (MappingState state : List.of(MappingState.UNSEALED, MappingState.SEALED_NOT_READY)) {
      try (LearningProvisioning p = LearningProvisioning.migrated();
          ContextBoundDataSource pool = p.newBackfillDataSource()) {
        JdbcClient owner = p.owner();
        FixtureConceptPort port = new FixtureConceptPort(state);
        Picks picks = Picks.of(new FixtureConceptPort(MappingState.READY));
        LearningStores stores = LearningStores.over(pool.dataSource());

        BackfillSummary summary = service(baseline(picks), port, stores, 20).run("w7e-" + state);

        assertThat(summary.imported()).as(state.name()).isEqualTo(2);
        assertThat(summary.mappingNotSealed()).as("MAPPING_NOT_SEALED for every imported learner").isEqualTo(2);
        for (String table : List.of("global_learner_knowledge", "glk_contributor", "global_sr_state", "sr_merge_audit",
            "sr_merge_contributor", "preparation_concept_progress")) {
          assertThat(owner.sql("SELECT count(*) FROM learning." + table).query(Integer.class).single()).as(state + " " + table).isZero();
        }
        // topic level needs no concept mapping
        assertThat(count(owner, "preparation_progress", U_MAIN)).as(state.name()).isEqualTo(3 + picks.manyToOne().size());
        assertThat(count(owner, "legacy_study_session", U_MAIN)).isEqualTo(2);
      }
    }
  }

  // ================================================================================================ kill + resume

  static final UUID U_DYING = UUID.fromString("10000000-0000-4000-8000-000000000007");

  /** A fixture topic no other scenario learner references (so its first resolution happens inside U_DYING's import). */
  static SyntheticMappingFixture.TopicKey unusedTopic(FixtureConceptPort port, Picks picks) {
    Set<String> used = new java.util.HashSet<>();
    used.add(picks.oneToOne().topicKey());
    used.add(picks.oneToOneUncomputed().topicKey());
    used.add(picks.oneToMany().topicKey());
    picks.manyToOne().forEach(k -> used.add(k.topicKey()));
    return port.fixture.topics().stream()
        .filter(t -> !used.contains(t.topicKey()) && !t.conceptIds().isEmpty())
        .map(SyntheticMappingFixture.Topic::key)
        .findFirst()
        .orElseThrow();
  }

  @Test
  void a_run_killed_inside_a_learner_after_its_writes_rolls_that_learner_back_and_resumes_without_duplicates() {
    try (LearningProvisioning p = LearningProvisioning.migrated();
        ContextBoundDataSource pool = p.newBackfillDataSource()) {
      JdbcClient owner = p.owner();
      FixtureConceptPort port = new FixtureConceptPort(MappingState.READY);
      Picks picks = Picks.of(port);
      FakeBaseline baseline = baseline(picks);
      SyntheticMappingFixture.TopicKey dying = unusedTopic(port, picks);
      SyntheticMappingFixture.TopicKey shared = picks.oneToOne();
      UUID dw1 = W7eBaselines.id("d-w1");
      UUID di1 = W7eBaselines.id("d-i1");
      baseline.put(W7eBaselines.learner(U_DYING).watermark(5, 4, 13)
          .topic(dying.topicKey(), true, 66, true)
          .topic(shared.topicKey(), false, 40, true)
          .session(W7eBaselines.id("d-s1"), dying.subjectKey(), dying.topicKey(), 12, "kaynak")
          .session(W7eBaselines.id("d-s2"), shared.subjectKey(), shared.topicKey(), 8, null)
          .wrongAnswer(dw1, dying.subjectKey(), dying.topicKey(), "gerekçe", Arrays.asList("t"))
          .srItem(di1, "konu", dying.topicKey(), null, 2, "2026-11-21", "aktif", 0)
          .srItem(W7eBaselines.id("d-i2"), "yanlis", null, dw1, 1, "2026-11-22", "aktif", 1)
          .review(W7eBaselines.id("d-r1"), di1, "hatirladim", 1, 2)
          .build());
      LearningStores stores = LearningStores.over(pool.dataSource());

      // The process "dies" in U_DYING's concept stage (step 5): its first concept resolution of the topic only it
      // references. Mirrors, evidence and topic progress (steps 2-4) are already written in its open transaction; the
      // poison reads them through that same transaction before it throws.
      JdbcClient inTx = JdbcClient.create(pool.dataSource());
      Map<String, Long> inFlight = new java.util.LinkedHashMap<>();
      ConceptResolutionPort killer = new ConceptResolutionPort() {
        @Override
        public ConceptResolution resolve(UUID version, String raw) {
          if (raw.equals(dying.topicKey())) {
            for (String table : List.of("legacy_study_session", "legacy_wrong_answer", "legacy_sr_item", "legacy_sr_review",
                "legacy_topic_progress", "learning_evidence", "preparation_progress")) {
              inFlight.put(table, inTx.sql("SELECT count(*) FROM learning." + table + " WHERE user_id = :u")
                  .param("u", U_DYING).query(Long.class).single());
            }
            throw new IllegalStateException("simulated crash");
          }
          return port.resolve(version, raw);
        }

        @Override
        public TopicRefResolution curriculumTopicId(UUID version, String raw) {
          return port.curriculumTopicId(version, raw);
        }

        @Override
        public ConceptFanInResult conceptFanIn(UUID mappingId) {
          return port.conceptFanIn(mappingId);
        }
      };
      LearningBackfillService crashing =
          new LearningBackfillService(baseline, eligibility(), preparations(), killer, stores, ConceptStage.v1(), Clock.systemUTC(), 1);
      assertThatThrownBy(() -> crashing.run(RUN)).hasMessageContaining("simulated crash");

      // the crash came after U_DYING's data writes (sessions, a wrong answer, SR items, a review, evidence, topic rows)
      assertThat(inFlight).containsExactly(
          Map.entry("legacy_study_session", 2L), Map.entry("legacy_wrong_answer", 1L), Map.entry("legacy_sr_item", 2L),
          Map.entry("legacy_sr_review", 1L), Map.entry("legacy_topic_progress", 2L), Map.entry("learning_evidence", 4L),
          Map.entry("preparation_progress", 2L));
      // ... and all of it rolled back with the learner's checkpoint; the learners before it stayed committed
      assertThat(stores.checkpoints().checkpoint(RUN, U_DYING)).as("the killed learner left no checkpoint").isEmpty();
      assertThat(userRows(owner, U_DYING)).as("the killed learner left no partial row").isZero();
      assertThat(stores.unmapped().list(RUN, U_DYING)).isEmpty();
      assertThat(stores.checkpoints().checkpoint(RUN, U_MAIN).orElseThrow().status()).isEqualTo(CheckpointStatus.COMPLETED);
      assertThat(stores.checkpoints().checkpoint(RUN, U_UNTOUCHED).orElseThrow().status()).isEqualTo(CheckpointStatus.COMPLETED);
      Map<String, List<String>> finished = userSnapshot(owner, List.of(U_MAIN, U_UNTOUCHED));

      BackfillSummary resumed = service(baseline, port, stores, 1).run(RUN);
      assertThat(resumed.skipped()).as("U_MAIN, U_UNTOUCHED and the four rejected learners").isEqualTo(6);
      assertThat(resumed.imported()).isEqualTo(1);
      assertThat(stores.checkpoints().run(RUN).orElseThrow().importedCount()).isEqualTo(3);
      var cp = stores.checkpoints().checkpoint(RUN, U_DYING).orElseThrow();
      assertThat(cp.status()).isEqualTo(CheckpointStatus.COMPLETED);
      assertThat(cp.watermark().learningFactStream()).isEqualTo(13);
      assertThat(userSnapshot(owner, List.of(U_MAIN, U_UNTOUCHED))).as("finished learners are not rewritten").isEqualTo(finished);

      // U_DYING imported exactly once: one revision-1 `recorded` row per evidence ref, mirrors once, one audit per concept
      assertThat(count(owner, "learning_evidence", U_DYING)).isEqualTo(4);
      assertThat(owner.sql("SELECT count(*) FROM learning.learning_evidence WHERE user_id = :u AND (source_revision <> 1"
          + " OR revision_kind <> 'recorded')").param("u", U_DYING).query(Integer.class).single()).isZero();
      assertThat(count(owner, "legacy_study_session", U_DYING)).isEqualTo(2);
      assertThat(count(owner, "legacy_sr_item", U_DYING)).isEqualTo(2);
      assertThat(count(owner, "legacy_sr_review", U_DYING)).isEqualTo(1);
      assertThat(owner.sql("SELECT count(*) FROM (SELECT evidence_kind, source_ref, source_revision FROM learning.learning_evidence"
          + " GROUP BY 1, 2, 3 HAVING count(*) > 1) d").query(Integer.class).single()).isZero();
      assertThat(count(owner, "sr_merge_audit", U_DYING)).as("the SR items were merged").isPositive();
      assertThat(owner.sql("SELECT count(*) FROM (SELECT concept_id FROM learning.sr_merge_audit WHERE user_id = :u GROUP BY 1"
          + " HAVING count(*) > 1) d").param("u", U_DYING).query(Integer.class).single()).as("no duplicate audit").isZero();
      assertThat(count(owner, "global_learner_knowledge", U_DYING)).isPositive();
      assertThat(owner.sql("SELECT count(*) FROM (SELECT derivation_id, legacy_topic_key FROM learning.glk_contributor"
          + " WHERE user_id = :u GROUP BY 1, 2 HAVING count(*) > 1) d").param("u", U_DYING).query(Integer.class).single()).isZero();
      assertThat(count(owner, "preparation_concept_progress", U_DYING)).isPositive();
    }
  }

  // ================================================================================================ one instance, many runs

  @Test
  void one_service_instance_re_reads_readiness_per_invocation_and_clears_concept_rows_it_cannot_derive() {
    try (LearningProvisioning p = LearningProvisioning.migrated();
        ContextBoundDataSource pool = p.newBackfillDataSource()) {
      JdbcClient owner = p.owner();
      SwitchableConceptPort port = new SwitchableConceptPort();
      Picks picks = Picks.of(port.ready);
      FakeBaseline baseline = baseline(picks);
      LearningStores stores = LearningStores.over(pool.dataSource());
      // ONE instance for every invocation below, as the platform-app singleton bean
      LearningBackfillService service = service(baseline, port, stores, 20);
      int topicRows = 3 + picks.manyToOne().size();

      // 1. READY
      BackfillSummary s1 = service.run("sw-1");
      assertThat(s1.mappingNotSealed()).isZero();
      assertThat(s1.noMappedTopic()).isZero();
      assertThat(port.fanInCalls.get()).isEqualTo(1);
      long glkMain = count(owner, "global_learner_knowledge", U_MAIN);
      long untouchedConceptRows = conceptRows(owner, U_UNTOUCHED);
      assertThat(glkMain).isPositive();
      assertThat(conceptRows(owner, U_MAIN)).isPositive();
      assertThat(untouchedConceptRows).isPositive();
      int resolvesAfterRun1 = port.resolveCalls.get();

      // 2. readiness flips: resolutions still MAPPED, the fan-in Unavailable (H's adapter when the mapping is no longer
      // the effective READY one). The same instance re-reads both, counts MAPPING_NOT_SEALED and keeps no stale row.
      port.mode = SwitchMode.MAPPED_FAN_IN_UNAVAILABLE;
      BackfillSummary s2 = service.rebaselineUser("sw-2", U_MAIN);
      assertThat(port.fanInCalls.get()).as("the fan-in is re-read per invocation, never cached across runs").isEqualTo(2);
      assertThat(port.resolveCalls.get()).as("resolutions are re-read per invocation").isGreaterThan(resolvesAfterRun1);
      assertThat(s2.mappingNotSealed()).isEqualTo(1);
      assertThat(s2.noMappedTopic()).isZero();
      assertThat(conceptRows(owner, U_MAIN)).as("zero concept rows unless READY (T9)").isZero();
      assertThat(count(owner, "preparation_progress", U_MAIN)).as("topic level needs no mapping").isEqualTo(topicRows);
      assertThat(count(owner, "legacy_topic_progress", U_MAIN)).isEqualTo(topicRows);
      assertThat(conceptRows(owner, U_UNTOUCHED)).as("another learner is untouched").isEqualTo(untouchedConceptRows);

      // 3. READY again: re-derived on the same instance (a cached Unavailable would block it)
      port.mode = SwitchMode.READY;
      BackfillSummary s3 = service.rebaselineUser("sw-3", U_MAIN);
      assertThat(port.fanInCalls.get()).isEqualTo(3);
      assertThat(s3.mappingNotSealed()).isZero();
      assertThat(count(owner, "global_learner_knowledge", U_MAIN)).isEqualTo(glkMain);

      // 4. every legacy row of U_MAIN deleted while the progress-api still lists the learner (its stream rows remain).
      // A full run with that learner FIRST in uuid order (no earlier learner, no MAPPED reference): its stale concept
      // rows are deleted, it is counted noMappedTopic (not MAPPING_NOT_SEALED), and U_UNTOUCHED still derives.
      baseline.put(W7eBaselines.learner(U_MAIN).watermark(4, 3, 12).build());
      BackfillSummary s4 = service.run("sw-4");
      assertThat(s4.imported()).isEqualTo(2);
      assertThat(s4.noMappedTopic()).isEqualTo(1);
      assertThat(s4.mappingNotSealed()).isZero();
      assertThat(conceptRows(owner, U_MAIN)).isZero();
      assertThat(count(owner, "preparation_progress", U_MAIN)).isZero();
      for (String table : List.of("legacy_study_session", "legacy_wrong_answer", "legacy_sr_item", "legacy_sr_review",
          "legacy_topic_progress")) {
        assertThat(count(owner, table, U_MAIN)).as(table).isZero();
      }
      assertThat(conceptRows(owner, U_UNTOUCHED)).isEqualTo(untouchedConceptRows);

      // 4b. the same through rebaselineUser: restore, re-derive, delete again
      baseline(picks).fetchPage(LearningBackfillService.predecessor(U_MAIN), 1).learners().forEach(baseline::put);
      service.rebaselineUser("sw-4b", U_MAIN);
      assertThat(count(owner, "global_learner_knowledge", U_MAIN)).isEqualTo(glkMain);
      baseline.put(W7eBaselines.learner(U_MAIN).watermark(4, 3, 14).build());
      BackfillSummary s4c = service.rebaselineUser("sw-4c", U_MAIN);
      assertThat(s4c.noMappedTopic()).isEqualTo(1);
      assertThat(conceptRows(owner, U_MAIN)).isZero();

      // 5. readiness gone (sealed but NOT_READY): a refusing learner reads no fan-in and keeps no concept row
      int fanInsBefore = port.fanInCalls.get();
      port.mode = SwitchMode.SEALED_NOT_READY;
      BackfillSummary s5 = service.run("sw-5");
      assertThat(s5.imported()).isEqualTo(2);
      assertThat(s5.noMappedTopic()).isEqualTo(1);
      assertThat(s5.mappingNotSealed()).isEqualTo(1);
      assertThat(port.fanInCalls.get()).isEqualTo(fanInsBefore);
      for (String table : List.of("global_learner_knowledge", "global_sr_state", "preparation_concept_progress")) {
        assertThat(owner.sql("SELECT count(*) FROM learning." + table).query(Integer.class).single()).as(table).isZero();
      }
      // the append-only history stays (merge audits of the earlier READY derivations)
      assertThat(owner.sql("SELECT count(*) FROM learning.sr_merge_audit").query(Integer.class).single()).isPositive();
    }
  }

  static long conceptRows(JdbcClient owner, UUID user) {
    return count(owner, "global_learner_knowledge", user) + count(owner, "global_sr_state", user)
        + count(owner, "preparation_concept_progress", user);
  }

  /** The physical version of every row of {@code users} in each user-keyed data table. */
  static Map<String, List<String>> userSnapshot(JdbcClient owner, List<UUID> users) {
    Map<String, List<String>> out = new java.util.LinkedHashMap<>();
    for (String table : DATA_TABLES) {
      if (!table.equals("sr_merge_contributor")) {
        out.put(table, owner.sql("SELECT ctid::text || '/' || xmin::text FROM learning." + table + " WHERE user_id IN (:users) ORDER BY 1")
            .param("users", users).query(String.class).list());
      }
    }
    return out;
  }

  // ================================================================================================ helpers

  static GlkBaselineResult directGlk(FixtureConceptPort port, Picks picks) {
    List<GlkTopicInput> inputs = new ArrayList<>();
    List<String[]> rows = new ArrayList<>();
    rows.add(new String[] {picks.oneToOne().topicKey(), "73", "true"});
    rows.add(new String[] {picks.oneToOneUncomputed().topicKey(), "0", "false"});
    rows.add(new String[] {picks.oneToMany().topicKey(), "90", "true"});
    for (int i = 0; i < picks.manyToOne().size(); i++) {
      rows.add(new String[] {picks.manyToOne().get(i).topicKey(), String.valueOf(i == 1 ? 0 : 60 + i), String.valueOf(i != 1)});
    }
    for (String[] r : rows) {
      ConceptResolution res = port.resolve(W7eFakePorts.CURRICULUM_VERSION, r[0]);
      inputs.add(new GlkTopicInput(r[0], port.curriculumTopicId(W7eFakePorts.CURRICULUM_VERSION, r[0]).curriculumTopicId(),
          GlkTopicOutcome.valueOf(res.outcome().name()), res.conceptIds(), Integer.parseInt(r[1]), Boolean.parseBoolean(r[2])));
    }
    return new GlkBaselineRuleV1().apply(port.mappingId(), W7eFakePorts.CURRICULUM_VERSION, port.fanIn().fanIn(), inputs);
  }

  static List<String> topicKeysOf(FakeBaseline b, UUID user) {
    return b.fetchPage(LearningBackfillService.predecessor(user), 1)
        .learners().get(0).topicProgress().stream().map(t -> t.topicKey()).toList();
  }

  static long count(JdbcClient owner, String table, UUID user) {
    return owner.sql("SELECT count(*) FROM learning." + table + " WHERE user_id = :u").param("u", user).query(Long.class).single();
  }

  static long userRows(JdbcClient owner, UUID user) {
    long n = 0;
    for (String table : DATA_TABLES) {
      if (!table.equals("sr_merge_contributor")) {
        n += count(owner, table, user);
      }
    }
    return n;
  }

  /** Every data row's physical version: a write of any row (or a new row) changes it. */
  static Map<String, List<String>> snapshot(JdbcClient owner) {
    Map<String, List<String>> out = new java.util.LinkedHashMap<>();
    for (String table : DATA_TABLES) {
      out.put(table, owner.sql("SELECT ctid::text || '/' || xmin::text FROM learning." + table + " ORDER BY 1").query(String.class).list());
    }
    return out;
  }

  static Instant midnightUtc(LocalDate d) {
    return d.atStartOfDay().toInstant(ZoneOffset.UTC);
  }

  static Set<String> ids(List<UUID> ids) {
    return ids.stream().map(UUID::toString).collect(Collectors.toSet());
  }
}

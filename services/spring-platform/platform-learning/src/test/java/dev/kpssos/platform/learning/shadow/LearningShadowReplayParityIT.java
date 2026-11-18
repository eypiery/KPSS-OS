package dev.kpssos.platform.learning.shadow;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.node.ObjectNode;
import dev.kpssos.platform.learning.domain.evidence.LiveEvidenceSet;
import dev.kpssos.platform.learning.persistence.CanonicalMirrorForm;
import dev.kpssos.platform.learning.port.LearnerBaseline;
import dev.kpssos.platform.learning.port.StreamWatermark;
import dev.kpssos.platform.learning.store.EvidenceKind;
import dev.kpssos.platform.learning.store.GlkStore;
import dev.kpssos.platform.learning.store.GlobalSrStore;
import dev.kpssos.platform.learning.store.LearningParityReadStore;
import dev.kpssos.platform.learning.store.PreparationProgressStore;
import dev.kpssos.platform.learning.store.SrMergeAuditStore;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.TreeSet;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/**
 * W7-F — replay parity (WAVE7_EXECUTION_BRIEF §2 T7 / T21, §4 W7-F): {@code replay(1..W)} on an empty mirror through
 * the shadow consumer equals W7-E's REAL backfill of the legacy snapshot at W, in canonical mirror form, for the five
 * mirrors, GLK and GSR rows, the current {@code glk_contributor} set of every GLK row (compared by content, never by
 * {@code derivation_id}), the latest merge audit's contributor set, {@code preparation_concept_progress}, the topic-level
 * completion set and the LIVE evidence set (chain lengths differ: create / edit / delete / re-topic revisions on the
 * replay side, one revision on the backfill side). The evidence comparison is W7-D1's {@link LiveEvidenceSet} against
 * the snapshot's legacy rows ({@code missing}, {@code extra} and {@code digestMismatch} all empty) on BOTH sides — the
 * check W7-K runs. Both drivers call the same {@code ConceptStage} (the W4-N invariant lifted to concepts). READY
 * synthetic sealed mapping (T9 fixture (a)).
 */
class LearningShadowReplayParityIT {

  private static final String TS = LearningFacts.UPDATED;

  @Test
  void replayOfTheTailEqualsTheBackfillOfTheSnapshotAtTheSamePosition() {
    {
      SyntheticConceptResolution m = SyntheticConceptResolution.ready();
      UUID u = UUID.randomUUID();
      UUID nToOne = m.manyToOneConcept(3);
      List<String> fan = m.fanInKeys(nToOne);
      String k1 = fan.get(0);
      String k2 = fan.get(1); // fan.get(2) stays untouched by the learner
      String split = m.pureOneToManyTopic();
      String one = m.oneToOneTopic();

      // ---- the legacy state at W (what the baseline route serves at watermark W)
      LearnerBaseline.TopicProgressRow tK1 = new LearnerBaseline.TopicProgressRow(k1, true, 60, "{\"accuracy\": 60}", TS, LearningFacts.CREATED);
      LearnerBaseline.TopicProgressRow tK2 = new LearnerBaseline.TopicProgressRow(k2, false, 80, "{\"accuracy\": 80}", TS, LearningFacts.CREATED);
      LearnerBaseline.TopicProgressRow tSplit = new LearnerBaseline.TopicProgressRow(split, true, 50, "{\"accuracy\": 50}", TS, LearningFacts.CREATED);
      LearnerBaseline.TopicProgressRow tOne = new LearnerBaseline.TopicProgressRow(one, false, 0, null, null, LearningFacts.CREATED);
      LearnerBaseline.WrongAnswerRow wa1 =
          new LearnerBaseline.WrongAnswerRow(
              UUID.randomUUID(), m.subjectOf(k2), k2, false, "soru kaynağı", "orta", "dikkat", "çünkü böyle", List.of("t1", "t2"), "acik", 0,
              null, LearningFacts.CREATED, TS);
      LearnerBaseline.SrItemRow i1 =
          new LearnerBaseline.SrItemRow(UUID.randomUUID(), "konu", one, null, 3, "2026-12-01", "aktif", 0, LearningFacts.CREATED, TS);
      LearnerBaseline.SrItemRow i2 =
          new LearnerBaseline.SrItemRow(UUID.randomUUID(), "konu", split, null, 7, "2026-12-04", "aktif", 1, LearningFacts.CREATED, TS);
      LearnerBaseline.SrItemRow i3 =
          new LearnerBaseline.SrItemRow(UUID.randomUUID(), "yanlis", null, wa1.id(), 1, "2026-12-02", "aktif", 0, LearningFacts.CREATED, TS);
      LearnerBaseline.SrReviewRow r1 = new LearnerBaseline.SrReviewRow(UUID.randomUUID(), i1.id(), "2026-11-17T08:00:00.123456Z", "hatirladim", 1, 3);
      LearnerBaseline.StudySessionRow s1 =
          new LearnerBaseline.StudySessionRow(UUID.randomUUID(), "2026-11-10", m.subjectOf(k1), k1, null, 10, 7, 2, 1, 40, "deneme kaynağı", LearningFacts.CREATED);
      LearnerBaseline.StudySessionRow s2 =
          new LearnerBaseline.StudySessionRow(UUID.randomUUID(), "UNREPRESENTABLE", m.subjectOf(split), split, null, 4, 2, 1, 1, null, null, LearningFacts.CREATED);

      // ---- the tail that produced it (create / edit / delete / re-topic), W = its last position
      LearnerBaseline.TopicProgressRow tK1v0 = new LearnerBaseline.TopicProgressRow(k1, false, 0, null, null, LearningFacts.CREATED);
      LearnerBaseline.StudySessionRow s1v0 =
          new LearnerBaseline.StudySessionRow(s1.id(), "2026-11-10", m.subjectOf(k1), k1, null, 5, 3, 1, 1, 20, "eski kaynak", LearningFacts.CREATED);
      LearnerBaseline.StudySessionRow sx =
          new LearnerBaseline.StudySessionRow(UUID.randomUUID(), "2026-11-11", m.subjectOf(k2), k2, null, 3, 1, 1, 1, null, null, LearningFacts.CREATED);
      LearnerBaseline.SrItemRow i1v0 =
          new LearnerBaseline.SrItemRow(i1.id(), "konu", one, null, 1, "2026-11-20", "aktif", 0, LearningFacts.CREATED, LearningFacts.CREATED);
      LearnerBaseline.WrongAnswerRow wa1v0 =
          new LearnerBaseline.WrongAnswerRow(
              wa1.id(), m.subjectOf(k1), k1, false, "soru kaynağı", "orta", "dikkat", "çünkü böyle", List.of("t1", "t2"), "acik", 0, null,
              LearningFacts.CREATED, LearningFacts.CREATED);
      LearnerBaseline.SrItemRow ix =
          new LearnerBaseline.SrItemRow(UUID.randomUUID(), "konu", one, null, 1, "2026-11-25", "aktif", 0, LearningFacts.CREATED, TS);
      List<ObjectNode> tail = new ArrayList<>();
      long seq = 0;
      tail.add(LegacyRowFacts.fact(u, ++seq, tK1v0, "mastery_updated"));
      tail.add(LegacyRowFacts.fact(u, ++seq, tK2, "cron_mastery"));
      tail.add(LegacyRowFacts.fact(u, ++seq, tSplit, "import_backup"));
      tail.add(LegacyRowFacts.fact(u, ++seq, tOne, "topic_completed"));
      tail.add(LegacyRowFacts.fact(u, ++seq, s1v0));
      tail.add(LegacyRowFacts.fact(u, ++seq, s1));
      tail.add(LegacyRowFacts.fact(u, ++seq, sx));
      tail.add(LearningFacts.studySessionDeleted(u, ++seq, sx.id()));
      tail.add(LegacyRowFacts.fact(u, ++seq, i1v0));
      tail.add(LegacyRowFacts.fact(u, ++seq, i1));
      tail.add(LegacyRowFacts.fact(u, ++seq, r1));
      tail.add(LegacyRowFacts.fact(u, ++seq, wa1v0));
      tail.add(LegacyRowFacts.fact(u, ++seq, wa1));
      tail.add(LegacyRowFacts.fact(u, ++seq, i3));
      tail.add(LegacyRowFacts.fact(u, ++seq, i2));
      tail.add(LegacyRowFacts.fact(u, ++seq, s2));
      tail.add(LegacyRowFacts.fact(u, ++seq, tK1, "cron_mastery"));
      tail.add(LegacyRowFacts.fact(u, ++seq, ix));
      tail.add(LearningFacts.srItemDeleted(u, ++seq, ix.id()));
      long w = seq;

      // ---- the snapshot's legacy evidence rows (legacy row id -> canonical payload digest)
      Instant now = Instant.now();
      Map<EvidenceKind, Map<String, String>> legacy = new TreeMap<>();
      legacy.put(
          EvidenceKind.STUDY_SESSION,
          Map.of(
              s1.id().toString(), CanonicalMirrorForm.sha256(CanonicalMirrorForm.studySession(u, s1, w, now)),
              s2.id().toString(), CanonicalMirrorForm.sha256(CanonicalMirrorForm.studySession(u, s2, w, now))));
      legacy.put(EvidenceKind.WRONG_ANSWER, Map.of(wa1.id().toString(), CanonicalMirrorForm.sha256(CanonicalMirrorForm.wrongAnswer(u, wa1, w, now))));
      legacy.put(EvidenceKind.SR_REVIEW, Map.of(r1.id().toString(), CanonicalMirrorForm.sha256(CanonicalMirrorForm.srReview(u, r1, w, now))));

      // ---- driver 1: replay(1..W) through the shadow, on an empty mirror based at watermark 0 (REAL backfill of nothing)
      Snapshot a;
      try (LearningShadowHarness replay = LearningShadowHarness.ready()) {
        replay
            .backfillService(
                new LegacyRowFacts.FakeBaseline()
                    .put(new LearnerBaseline(u, new StreamWatermark(0, 0, 0), List.of(), List.of(), List.of(), List.of(), List.of())))
            .run("w7f-replay-base");
        replay.publish(tail.toArray(ObjectNode[]::new));
        LearningShadowResult result = replay.consumer().drainToQuiescence(500, 20);
        assertThat(result.applied()).isEqualTo((int) w);
        assertThat(replay.incidents(u)).isEmpty();
        assertThat(replay.cursor(u).appliedSequence()).isEqualTo(w);
        // the replay chains are longer (s1 recorded + superseded; sx recorded + retracted), the live sets are not
        assertThat(replay.chain(EvidenceKind.STUDY_SESSION, s1.id().toString())).hasSize(2);
        assertThat(replay.parityReads().retractedRefs(u, EvidenceKind.STUDY_SESSION)).containsExactly(sx.id().toString());
        a = Snapshot.of(replay, u, legacy);
      }

      // ---- driver 2: the REAL backfill of the snapshot at W (a fresh datastore)
      LearnerBaseline snapshot =
          new LearnerBaseline(
              u,
              new StreamWatermark(0, 0, w),
              List.of(s1, s2),
              List.of(wa1),
              List.of(i1, i2, i3),
              List.of(r1),
              List.of(tK1, tK2, tSplit, tOne));
      Snapshot b;
      try (LearningShadowHarness backfill = LearningShadowHarness.ready()) {
        backfill.backfillService(new LegacyRowFacts.FakeBaseline().put(snapshot)).run("w7f-replay-snapshot");
        assertThat(backfill.chain(EvidenceKind.STUDY_SESSION, s1.id().toString())).hasSize(1);
        b = Snapshot.of(backfill, u, legacy);
      }

      // ---- replay(1..W) == backfill at W
      assertThat(a.mirrors()).isEqualTo(b.mirrors()).isNotEmpty();
      assertThat(a.topicCompletion()).isEqualTo(b.topicCompletion()).hasSize(4);
      assertThat(a.liveEvidence()).isEqualTo(b.liveEvidence());
      for (EvidenceKind kind : EvidenceKind.values()) {
        assertThat(a.vsLegacy().get(kind).isEqual()).as("replay %s vs legacy: %s", kind, a.vsLegacy().get(kind)).isTrue();
        assertThat(b.vsLegacy().get(kind).isEqual()).as("backfill %s vs legacy: %s", kind, b.vsLegacy().get(kind)).isTrue();
      }
      assertThat(a.concepts()).isEqualTo(b.concepts());
      assertThat(a.concepts().keySet()).contains(nToOne).containsAll(m.conceptsOf(split)).containsAll(m.conceptsOf(one));
      for (UUID concept : a.concepts().keySet()) {
        assertThat(a.concepts().get(concept)).as("concept %s", concept).isEqualTo(b.concepts().get(concept));
      }
      assertThat(a.conceptProgress()).isEqualTo(b.conceptProgress()).isNotEmpty();
      // the untouched fan-in topic keeps the N:1 concept incomplete on both sides
      assertThat(a.nToOneCompleted(nToOne)).isFalse();
    }
  }

  /** The comparable content of one driver's Learning state (no derivation / audit / evidence ids, no write times). */
  private record Snapshot(
      Map<dev.kpssos.platform.learning.store.LearningDataset, Map<String, String>> mirrors,
      Map<String, Boolean> topicCompletion,
      Map<EvidenceKind, Map<String, String>> liveEvidence,
      Map<EvidenceKind, LiveEvidenceSet.Comparison> vsLegacy,
      Map<UUID, List<Object>> concepts,
      Set<List<Object>> conceptProgress) {

    static Snapshot of(LearningShadowHarness h, UUID u, Map<EvidenceKind, Map<String, String>> legacy) {
      LearningParityReadStore reads = h.parityReads();
      Map<EvidenceKind, Map<String, String>> liveEvidence = new TreeMap<>();
      Map<EvidenceKind, LiveEvidenceSet.Comparison> vsLegacy = new TreeMap<>();
      for (EvidenceKind kind : EvidenceKind.values()) {
        Map<String, String> live = live(reads.latestEvidenceRevisions(u, kind));
        liveEvidence.put(kind, live);
        dev.kpssos.platform.learning.domain.evidence.EvidenceKind domain =
            dev.kpssos.platform.learning.domain.evidence.EvidenceKind.valueOf(kind.name());
        vsLegacy.put(kind, LiveEvidenceSet.ofLiveDigests(domain, live).compareWith(legacy.get(kind)));
      }
      Map<UUID, List<Object>> concepts = new TreeMap<>();
      for (UUID concept : new TreeSet<>(reads.conceptsWithState(u))) {
        LearningParityReadStore.ConceptPartition p = reads.conceptPartition(u, concept);
        concepts.put(
            concept,
            List.of(
                p.glk().map(LearningShadowReplayParityIT::glkContent).map(Object.class::cast).orElse("no GLK"),
                contributorContent(p.currentContributors()),
                p.sr().map(LearningShadowReplayParityIT::srContent).map(Object.class::cast).orElse("no GSR"),
                latestAuditContent(h, p.audits())));
      }
      return new Snapshot(
          reads.mirrorChecksums(u), reads.topicCompletion(u), liveEvidence, vsLegacy, concepts, conceptProgressContent(reads.conceptProgress(u)));
    }

    boolean nToOneCompleted(UUID concept) {
      for (List<Object> row : conceptProgress) {
        if (row.get(1).equals(concept)) {
          return (Boolean) row.get(2);
        }
      }
      throw new AssertionError("no concept progress row for " + concept);
    }
  }

  private static Map<String, String> live(Map<String, LearningParityReadStore.EvidenceRevisionView> latest) {
    Map<String, String> out = new TreeMap<>();
    latest.forEach(
        (ref, v) -> {
          if (v.revisionKind().live()) {
            out.put(ref, v.payloadSha256());
          }
        });
    return out;
  }

  private static List<Object> glkContent(GlkStore.GlkRow r) {
    return List.of(
        r.conceptId(), String.valueOf(r.masteryScore()), r.provenance(), r.confidence(), r.ruleId(), r.mappingId(), r.curriculumVersionId());
  }

  private static Set<List<Object>> contributorContent(List<GlkStore.GlkContributorRow> rows) {
    Set<List<Object>> out = new java.util.HashSet<>();
    for (GlkStore.GlkContributorRow c : rows) {
      out.add(List.of(c.legacyTopicKey(), c.curriculumTopicId(), c.computed(), String.valueOf(c.contributorMasteryScore()), c.fanOut(), c.ruleId(), c.mappingId()));
    }
    return out;
  }

  private static List<Object> srContent(GlobalSrStore.GlobalSrRow r) {
    return List.of(
        r.conceptId(), r.status(), String.valueOf(r.currentStep()), String.valueOf(r.nextReviewDate()), r.lapseCount(), r.mergePolicyId(),
        r.mappingId(), r.curriculumVersionId());
  }

  private static Set<List<Object>> latestAuditContent(LearningShadowHarness h, List<SrMergeAuditStore.SrMergeAuditRow> audits) {
    Set<List<Object>> out = new java.util.HashSet<>();
    if (audits.isEmpty()) {
      return out;
    }
    SrMergeAuditStore.SrMergeAuditRow latest = audits.get(audits.size() - 1);
    out.add(List.of("policy", latest.mergePolicyId(), latest.mappingId(), latest.curriculumVersionId()));
    for (SrMergeAuditStore.SrMergeContributorRow c : h.audits.contributors(latest.auditId())) {
      out.add(List.of(c.srItemId(), c.refType(), c.disposition()));
    }
    return out;
  }

  private static Set<List<Object>> conceptProgressContent(List<PreparationProgressStore.ConceptProgressRow> rows) {
    Set<List<Object>> out = new java.util.HashSet<>();
    for (PreparationProgressStore.ConceptProgressRow r : rows) {
      out.add(List.of(r.preparationId(), r.conceptId(), r.isCompleted(), r.contributingTopicIds(), r.ruleId(), r.mappingId()));
    }
    return out;
  }
}

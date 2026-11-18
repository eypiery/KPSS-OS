package dev.kpssos.platform.learning.shadow;

import static dev.kpssos.platform.learning.shadow.LearningFacts.CREATED;
import static dev.kpssos.platform.learning.shadow.LearningFacts.UPDATED;
import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.node.ObjectNode;
import dev.kpssos.platform.learning.application.ApplyOutcome;
import dev.kpssos.platform.learning.application.LearningOperationService;
import dev.kpssos.platform.learning.concept.ConceptStage;
import dev.kpssos.platform.learning.domain.legacy.LegacyMasteryRecompute;
import dev.kpssos.platform.learning.domain.legacy.LegacySrLadder;
import dev.kpssos.platform.learning.persistence.CanonicalMirrorForm;
import dev.kpssos.platform.learning.port.ConceptFanIn;
import dev.kpssos.platform.learning.port.ConceptFanInResult;
import dev.kpssos.platform.learning.port.ConceptResolution;
import dev.kpssos.platform.learning.port.ConceptResolutionPort;
import dev.kpssos.platform.learning.port.PreparationScope;
import dev.kpssos.platform.learning.port.TopicRefResolution;
import dev.kpssos.platform.learning.store.ShadowCursorStore.IncidentKind;
import dev.kpssos.platform.learning.store.EvidenceKind;
import dev.kpssos.platform.learning.store.EvidenceStore;
import dev.kpssos.platform.learning.store.GlkStore;
import dev.kpssos.platform.learning.store.GlobalSrStore;
import dev.kpssos.platform.learning.store.LearningDataset;
import dev.kpssos.platform.learning.store.LearningOrigin;
import dev.kpssos.platform.learning.store.LegacyMirrorStore;
import dev.kpssos.platform.learning.store.PreparationProgressStore;
import dev.kpssos.platform.learning.store.RevisionKind;
import dev.kpssos.platform.learning.store.ShadowCursorStore;
import java.sql.Connection;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/**
 * W7-F — the Learning shadow consumer on real PostgreSQL 17 (WAVE7_EXECUTION_BRIEF §4 W7-F "LearningShadowConsumerIT"):
 * the REAL {@code platform_event_backbone} table in its own database, the REAL V019 schema with W7-E's JDBC stores, the
 * canonical envelopes inserted by {@link LearningShadowHarness}, and W7-D2's READY synthetic sealed mapping behind a fake
 * {@code ConceptResolutionPort}. Each test uses fresh learners on a fresh datastore.
 */
class LearningShadowConsumerIT {

  private static final String RUN = "w7f-baseline";

  private static LearningShadowResult drain(LearningShadowConsumer c) {
    return c.drainToQuiescence(500, 40);
  }

  private static LearningShadowConsumer readyLearner(LearningShadowHarness h, UUID user) {
    h.completeBackfill(RUN, user, 0);
    return h.consumer();
  }

  // ------------------------------------------------------------------------------------------------ in order

  @Test
  void inOrderApplyBuildsTheExpectedMirrorEvidenceProgressAndConceptState() {
    try (LearningShadowHarness h = LearningShadowHarness.ready()) {
      UUID u = UUID.randomUUID();
      LearningShadowConsumer c = readyLearner(h, u);
      String topic = h.concepts.oneToOneTopic();
      String subject = h.concepts.subjectOf(topic);
      UUID concept = h.concepts.conceptsOf(topic).get(0);
      UUID item = UUID.randomUUID();
      UUID session = UUID.randomUUID();
      UUID wrong = UUID.randomUUID();
      UUID review = UUID.randomUUID();
      ObjectNode f5 = LearningFacts.topicProgress(u, 5, topic, true, 70, true, "cron_mastery");
      h.publish(
          LearningFacts.konuItem(u, 1, item, topic, "2026-12-01", 3, "aktif"),
          LearningFacts.studySession(u, 2, session, "2026-11-17", subject, topic, 10, "kaynak metni"),
          LearningFacts.wrongAnswer(u, 3, wrong, subject, topic, "acik", "çünkü"),
          LearningFacts.srReview(u, 4, review, item, "hatirladim", 1, 3, "2026-11-17T08:00:00.123456Z"),
          f5);

      LearningShadowResult r = drain(c);

      assertThat(r.applied()).isEqualTo(5);
      assertThat(r.incidents()).isZero();
      assertThat(h.incidents(u)).isEmpty();
      ShadowCursorStore.CursorRow cursor = h.cursor(u);
      assertThat(cursor.appliedSequence()).isEqualTo(5);
      assertThat(cursor.status()).isEqualTo(ShadowCursorStore.CursorStatus.OPEN);

      // mirror: canonical form, digests only, legacy timestamps reproduced exactly
      LegacyMirrorStore.StudySession s =
          (LegacyMirrorStore.StudySession) h.mirror(LearningDataset.STUDY_SESSION, u, session.toString()).orElseThrow();
      assertThat(s.createdAt()).isEqualTo(CREATED);
      assertThat(s.source().raw()).isNull();
      assertThat(s.source().sha256()).isEqualTo(LearningFacts.sha256("kaynak metni"));
      assertThat(s.meta().rowSha256()).isEqualTo(CanonicalMirrorForm.sha256(s));
      assertThat(s.meta().sourcePosition()).isEqualTo(2);
      assertThat(s.meta().origin()).isEqualTo(LearningOrigin.LIVE_TAIL);
      LegacyMirrorStore.SrItem i = (LegacyMirrorStore.SrItem) h.mirror(LearningDataset.SR_ITEM, u, item.toString()).orElseThrow();
      assertThat(i.createdAt()).isEqualTo(CREATED);
      assertThat(i.updatedAt()).isEqualTo(UPDATED);
      LegacyMirrorStore.WrongAnswer w = (LegacyMirrorStore.WrongAnswer) h.mirror(LearningDataset.WRONG_ANSWER, u, wrong.toString()).orElseThrow();
      assertThat(w.correctReasoning().raw()).isNull();
      assertThat(w.tags().raw()).isNull();
      assertThat(w.tags().count()).isEqualTo(1);
      LegacyMirrorStore.TopicProgress t = (LegacyMirrorStore.TopicProgress) h.mirror(LearningDataset.TOPIC_PROGRESS, u, topic).orElseThrow();
      assertThat(t.masteryCause()).isEqualTo("cron_mastery");
      assertThat(t.masteryPosition()).isEqualTo(5L);
      assertThat(t.masteryCalculated()).isTrue();

      // evidence: recorded at revision 1, payload = the canonical mirror form, Istanbul-midnight occurrence
      List<EvidenceStore.EvidenceRow> chain = h.chain(EvidenceKind.STUDY_SESSION, session.toString());
      assertThat(chain).hasSize(1);
      assertThat(chain.get(0).revisionKind()).isEqualTo(RevisionKind.RECORDED);
      assertThat(chain.get(0).sourceRevision()).isEqualTo(1);
      assertThat(chain.get(0).payloadSha256()).isEqualTo(s.meta().rowSha256());
      assertThat(chain.get(0).origin()).isEqualTo(LearningOrigin.LIVE_TAIL);
      assertThat(chain.get(0).preparationId()).isEqualTo(LearningShadowHarness.PREPARATION_ID);
      assertThat(chain.get(0).occurredAt()).isEqualTo(LocalDate.parse("2026-11-17").atStartOfDay(ZoneId.of("Europe/Istanbul")).toInstant());
      assertThat(chain.get(0).curriculumTopicId()).isEqualTo(h.concepts.topicIdOf(topic));
      assertThat(h.chain(EvidenceKind.SR_REVIEW, review.toString())).hasSize(1);
      assertThat(h.chain(EvidenceKind.WRONG_ANSWER, wrong.toString())).hasSize(1);

      // topic-level progress: the live completion carries the fact's occurredAt
      PreparationProgressStore.TopicProgressRow level =
          h.progress.topics(LearningShadowHarness.PREPARATION_ID).stream()
              .filter(x -> x.curriculumTopicId().equals(h.concepts.topicIdOf(topic)))
              .findFirst()
              .orElseThrow();
      assertThat(level.isCompleted()).isTrue();
      assertThat(level.completedAt()).isEqualTo(Instant.parse(f5.path("occurredAt").asText()));

      // T20 receipts: pre/post topic keys of session and konu-item facts only
      assertThat(h.receipts(u)).containsExactlyEntriesOf(
          new java.util.TreeMap<>(Map.of(1L, List.of(topic), 2L, List.of(topic), 3L, List.<String>of(), 4L, List.<String>of(), 5L, List.<String>of())));

      // concept stage (READY): GLK with its one contributor, one SR clock
      GlkStore.GlkRow glk = h.glk.find(u, concept).orElseThrow();
      assertThat(glk.masteryScore()).isEqualTo(70);
      List<GlkStore.GlkContributorRow> contributors = h.glk.contributors(glk.derivationId());
      assertThat(contributors).hasSize(1);
      assertThat(contributors.get(0).fanOut()).isEqualTo(1);
      GlobalSrStore.GlobalSrRow sr = h.globalSr.find(u, concept).orElseThrow();
      assertThat(sr.status()).isEqualTo(GlobalSrStore.ScheduleStatus.ACTIVE);
      assertThat(sr.nextReviewDate()).isEqualTo(LocalDate.parse("2026-12-01"));
      assertThat(sr.currentStep()).isEqualTo(3);
    }
  }

  // ------------------------------------------------------------------------------------------------ redelivery

  @Test
  void aRedeliveryIsANoOpAndAnotherEventAtAnAppliedPositionIsAReplayConflict() {
    try (LearningShadowHarness h = LearningShadowHarness.ready()) {
      UUID u = UUID.randomUUID();
      LearningShadowConsumer c = readyLearner(h, u);
      String topic = h.concepts.oneToOneTopic();
      h.publish(LearningFacts.konuItem(u, 1, UUID.randomUUID(), topic, "2026-12-01", 1, "aktif"));
      assertThat(drain(c).applied()).isEqualTo(1);

      c.resetPosition();
      LearningShadowResult again = drain(c);
      assertThat(again.duplicates()).isEqualTo(1);
      assertThat(again.applied()).isZero();
      assertThat(h.incidents(u)).isEmpty();

      // a DIFFERENT event (other id, other digest) claiming the applied position 1
      h.publish(LearningFacts.konuItem(u, 1, UUID.randomUUID(), topic, "2026-12-09", 1, "aktif"));
      LearningShadowResult conflict = drain(c);
      assertThat(conflict.incidents()).isEqualTo(1);
      assertThat(h.incidents(u)).singleElement().asString().startsWith("REPLAY_CONFLICT|1|");
      assertThat(h.cursor(u).status()).isEqualTo(ShadowCursorStore.CursorStatus.HALTED);
      assertThat(h.cursor(u).appliedSequence()).isEqualTo(1);
    }
  }

  // ------------------------------------------------------------------------------------------------ gaps

  @Test
  void aGapHoldsThenTheFillerAppliesBothInOrder() {
    try (LearningShadowHarness h = LearningShadowHarness.ready()) {
      UUID u = UUID.randomUUID();
      LearningShadowConsumer c = readyLearner(h, u);
      String subject = "matematik";
      UUID s1 = UUID.randomUUID();
      UUID s2 = UUID.randomUUID();
      UUID s3 = UUID.randomUUID();
      h.publish(
          LearningFacts.studySession(u, 1, s1, "2026-11-10", subject, "x1", 3, null),
          LearningFacts.studySession(u, 3, s3, "2026-11-12", subject, "x3", 3, null));
      LearningShadowResult first = c.drainOnce(500);
      assertThat(first.applied()).isEqualTo(1);
      assertThat(first.held()).isEqualTo(1);
      assertThat(h.cursor(u).status()).isEqualTo(ShadowCursorStore.CursorStatus.HOLDING);
      assertThat(h.cursor(u).holdPasses()).isEqualTo(1);
      assertThat(h.mirror(LearningDataset.STUDY_SESSION, u, s3.toString())).isEmpty();

      h.publish(LearningFacts.studySession(u, 2, s2, "2026-11-11", subject, "x2", 3, null));
      LearningShadowResult second = c.drainOnce(500);
      assertThat(second.applied()).isEqualTo(2);
      assertThat(h.cursor(u).appliedSequence()).isEqualTo(3);
      assertThat(h.cursor(u).status()).isEqualTo(ShadowCursorStore.CursorStatus.OPEN);
      assertThat(h.cursor(u).holdPasses()).isZero();
      assertThat(h.mirror(LearningDataset.STUDY_SESSION, u, s3.toString())).isPresent();
      assertThat(h.incidents(u)).isEmpty();
    }
  }

  @Test
  void aHoldBeyondTheBoundIsASequenceGapForThatLearnerOnly() {
    try (LearningShadowHarness h = LearningShadowHarness.ready()) {
      UUID a = UUID.randomUUID();
      UUID b = UUID.randomUUID();
      h.completeBackfill(RUN, a, 0);
      h.completeBackfill(RUN, b, 0);
      LearningShadowConsumer c = h.consumer(3);
      h.publish(
          LearningFacts.studySession(a, 1, UUID.randomUUID(), "2026-11-10", "matematik", "x", 1, null),
          LearningFacts.studySession(a, 3, UUID.randomUUID(), "2026-11-12", "matematik", "x", 1, null),
          LearningFacts.studySession(b, 1, UUID.randomUUID(), "2026-11-10", "matematik", "x", 1, null));
      for (int pass = 0; pass < 10 && h.incidents(a).isEmpty(); pass++) {
        c.drainOnce(500);
        if (pass == 0) {
          h.publish(LearningFacts.studySession(b, 2, UUID.randomUUID(), "2026-11-11", "matematik", "x", 1, null));
        }
      }
      assertThat(h.incidents(a)).singleElement().asString().startsWith("SEQUENCE_GAP|3|");
      assertThat(h.cursor(a).status()).isEqualTo(ShadowCursorStore.CursorStatus.HALTED);
      assertThat(h.cursor(a).appliedSequence()).isEqualTo(1);
      drain(c);
      assertThat(h.cursor(b).appliedSequence()).isEqualTo(2);
      assertThat(h.cursor(b).status()).isEqualTo(ShadowCursorStore.CursorStatus.OPEN);
      assertThat(h.incidents(b)).isEmpty();
    }
  }

  // ------------------------------------------------------------------------------------------------ snapshot / ordering

  @Test
  void factsAtOrBelowTheBackfillWatermarkAreSnapshotCovered() {
    try (LearningShadowHarness h = LearningShadowHarness.ready()) {
      UUID u = UUID.randomUUID();
      h.completeBackfill(RUN, u, 2);
      LearningShadowConsumer c = h.consumer();
      UUID s3 = UUID.randomUUID();
      h.publish(
          LearningFacts.studySession(u, 1, UUID.randomUUID(), "2026-11-10", "matematik", "x", 1, null),
          LearningFacts.studySession(u, 2, UUID.randomUUID(), "2026-11-11", "matematik", "x", 1, null),
          LearningFacts.studySession(u, 3, s3, "2026-11-12", "matematik", "x", 1, null));
      LearningShadowResult r = drain(c);
      assertThat(r.snapshotCovered()).isEqualTo(2);
      assertThat(r.applied()).isEqualTo(1);
      assertThat(h.cursor(u).appliedSequence()).isEqualTo(3);
      assertThat(h.mirror(LearningDataset.STUDY_SESSION, u, s3.toString())).isPresent();
    }
  }

  @Test
  void theFactsOfOneBackboneTransactionAreAppliedInAggregateVersionOrderPerLearner() throws Exception {
    try (LearningShadowHarness h = LearningShadowHarness.ready()) {
      UUID u = UUID.randomUUID();
      UUID v = UUID.randomUUID();
      h.completeBackfill(RUN, u, 0);
      h.completeBackfill(RUN, v, 0);
      LearningShadowConsumer c = h.consumer();
      UUID s = UUID.randomUUID();
      List<ObjectNode> tx = new ArrayList<>();
      tx.add(LearningFacts.studySessionDeleted(u, 3, s));
      tx.add(LearningFacts.studySession(v, 2, UUID.randomUUID(), "2026-11-11", "matematik", "x", 1, null));
      tx.add(LearningFacts.studySession(u, 1, s, "2026-11-10", "matematik", "a", 1, null));
      tx.add(LearningFacts.studySession(v, 1, UUID.randomUUID(), "2026-11-10", "matematik", "x", 1, null));
      tx.add(LearningFacts.studySession(u, 2, s, "2026-11-10", "matematik", "b", 2, null));
      h.publishInOneTransaction(tx);
      assertThat(h.backboneTransactionSizes()).containsExactly(5L);
      LearningShadowResult r = drain(c);
      assertThat(r.applied()).isEqualTo(5);
      assertThat(h.incidents(u)).isEmpty();
      assertThat(h.cursor(u).appliedSequence()).isEqualTo(3);
      assertThat(h.cursor(v).appliedSequence()).isEqualTo(2);
      assertThat(h.chain(EvidenceKind.STUDY_SESSION, s.toString()).stream().map(EvidenceStore.EvidenceRow::revisionKind).toList())
          .containsExactly(RevisionKind.RECORDED, RevisionKind.SUPERSEDED, RevisionKind.RETRACTED);
    }
  }

  @Test
  void twelveHundredFactsOfOneLearnerInThreeBackboneTransactionsAreAllApplied() throws Exception {
    try (LearningShadowHarness h = LearningShadowHarness.ready()) {
      UUID u = UUID.randomUUID();
      LearningShadowConsumer c = readyLearner(h, u);
      List<ObjectNode> all = new ArrayList<>();
      for (int seq = 1; seq <= 1200; seq++) {
        all.add(LearningFacts.studySession(u, seq, UUID.randomUUID(), "2026-11-10", "matematik", "x", 1, null));
      }
      h.publishInOneTransaction(all.subList(0, 500));
      h.publishInOneTransaction(all.subList(500, 1000));
      h.publishInOneTransaction(all.subList(1000, 1200));
      assertThat(h.backboneTransactionSizes()).containsExactly(500L, 500L, 200L);
      LearningShadowResult r = c.drainToQuiescence(500, 20);
      assertThat(r.failed()).isZero();
      assertThat(r.applied()).isEqualTo(1200);
      assertThat(h.cursor(u).appliedSequence()).isEqualTo(1200);
      assertThat(h.incidents(u)).isEmpty();
    }
  }

  @Test
  void aTombstoneThenTheStateOfTheSameIdInOneTransactionReRecordsAtTheNextRevision() throws Exception {
    try (LearningShadowHarness h = LearningShadowHarness.ready()) {
      UUID u = UUID.randomUUID();
      LearningShadowConsumer c = readyLearner(h, u);
      UUID s = UUID.randomUUID();
      h.publish(LearningFacts.studySession(u, 1, s, "2026-11-10", "matematik", "x", 4, "eski"));
      drain(c);
      // the importBackup preserved-id shape: tombstone, then the full state, at consecutive positions in one transaction
      h.publishInOneTransaction(
          List.of(
              LearningFacts.studySessionDeleted(u, 2, s),
              LearningFacts.studySession(u, 3, s, "2026-11-10", "matematik", "x", 4, "eski")));
      LearningShadowResult r = drain(c);
      assertThat(r.incidents()).isZero();
      assertThat(r.applied()).isEqualTo(2);
      assertThat(h.mirror(LearningDataset.STUDY_SESSION, u, s.toString())).isPresent();
      List<EvidenceStore.EvidenceRow> chain = h.chain(EvidenceKind.STUDY_SESSION, s.toString());
      assertThat(chain.stream().map(EvidenceStore.EvidenceRow::revisionKind).toList())
          .containsExactly(RevisionKind.RECORDED, RevisionKind.RETRACTED, RevisionKind.RECORDED);
      assertThat(chain.stream().map(EvidenceStore.EvidenceRow::sourceRevision).toList()).containsExactly(1, 2, 3);
    }
  }

  @Test
  void aLateCommittingBackboneTransactionIsNeverOvertaken() throws Exception {
    try (LearningShadowHarness h = LearningShadowHarness.ready()) {
      UUID u = UUID.randomUUID();
      LearningShadowConsumer c = readyLearner(h, u);
      UUID s1 = UUID.randomUUID();
      UUID s2 = UUID.randomUUID();
      try (Connection early = h.openTransactionWith(LearningFacts.studySession(u, 1, s1, "2026-11-10", "matematik", "x", 1, null))) {
        h.publish(LearningFacts.studySession(u, 2, s2, "2026-11-11", "matematik", "x", 1, null));
        LearningShadowResult blocked = c.drainOnce(500);
        assertThat(blocked.examined()).isZero();
        assertThat(c.position()).isEqualTo(LearningBackboneCursor.START);
        early.commit();
      }
      LearningShadowResult r = drain(c);
      assertThat(r.applied()).isEqualTo(2);
      assertThat(r.held()).isZero();
      assertThat(h.cursor(u).appliedSequence()).isEqualTo(2);
    }
  }

  // ------------------------------------------------------------------------------------------------ edits / deletes

  @Test
  void aSessionUpdateThenDeleteSupersedesThenRetractsAndRecordsPreAndPostTopicKeys() {
    try (LearningShadowHarness h = LearningShadowHarness.ready()) {
      UUID u = UUID.randomUUID();
      LearningShadowConsumer c = readyLearner(h, u);
      List<String> topics = h.concepts.twoDisjointTopics();
      String x = topics.get(0);
      String y = topics.get(1);
      // a baseline evidence row of another session stays untouched
      UUID baselineSession = UUID.randomUUID();
      Instant now = Instant.now();
      h.evidence.append(
          List.of(
              new EvidenceStore.EvidenceRow(
                  UUID.randomUUID(), u, LearningShadowHarness.PREPARATION_ID, EvidenceKind.STUDY_SESSION, baselineSession.toString(), 1,
                  RevisionKind.RECORDED, x, null, null, now, LearningOrigin.MIGRATION_BASELINE, now, "{}", "{}",
                  LearningFacts.sha256("{}"), now)));
      UUID a = UUID.randomUUID();
      UUID b = UUID.randomUUID();
      h.publish(
          LearningFacts.studySession(u, 1, a, "2026-11-10", "s", x, 5, null),
          LearningFacts.studySession(u, 2, a, "2026-11-10", "s", y, 6, null),
          LearningFacts.studySessionDeleted(u, 3, a),
          LearningFacts.studySession(u, 4, b, "2026-11-10", "s", x, 5, null),
          LearningFacts.studySessionDeleted(u, 5, b));
      LearningShadowResult r = drain(c);
      assertThat(r.applied()).isEqualTo(5);
      assertThat(h.mirror(LearningDataset.STUDY_SESSION, u, a.toString())).isEmpty();
      assertThat(h.chain(EvidenceKind.STUDY_SESSION, a.toString()).stream().map(EvidenceStore.EvidenceRow::revisionKind).toList())
          .containsExactly(RevisionKind.RECORDED, RevisionKind.SUPERSEDED, RevisionKind.RETRACTED);
      List<EvidenceStore.EvidenceRow> retracted = h.chain(EvidenceKind.STUDY_SESSION, a.toString());
      assertThat(retracted.get(2).payloadSha256()).isEqualTo(retracted.get(1).payloadSha256());
      assertThat(h.chain(EvidenceKind.STUDY_SESSION, baselineSession.toString())).hasSize(1);
      Map<Long, List<String>> receipts = h.receipts(u);
      assertThat(receipts.get(1L)).containsExactly(x);
      assertThat(receipts.get(2L)).containsExactly(x, y);
      assertThat(receipts.get(3L)).containsExactly(y);
      assertThat(receipts.get(4L)).containsExactly(x);
      assertThat(receipts.get(5L)).containsExactly(x);
    }
  }

  @Test
  void aWrongAnswerReTopicReMergesTheOldAndTheNewConcept() {
    try (LearningShadowHarness h = LearningShadowHarness.ready()) {
      UUID u = UUID.randomUUID();
      LearningShadowConsumer c = readyLearner(h, u);
      List<String> topics = h.concepts.twoDisjointTopics();
      String a = topics.get(0);
      String b = topics.get(1);
      UUID conceptA = h.concepts.conceptsOf(a).get(0);
      UUID conceptB = h.concepts.conceptsOf(b).get(0);
      UUID wrong = UUID.randomUUID();
      UUID item = UUID.randomUUID();
      h.publish(
          LearningFacts.wrongAnswer(u, 1, wrong, h.concepts.subjectOf(a), a, "acik", "r"),
          LearningFacts.srItem(u, 2, item, "yanlis", null, wrong, 0, "2026-12-03", "aktif", 1));
      drain(c);
      assertThat(h.globalSr.find(u, conceptA)).isPresent();
      assertThat(h.globalSr.find(u, conceptB)).isEmpty();
      int auditsA = h.audits.audits(u, conceptA).size();
      assertThat(auditsA).isGreaterThanOrEqualTo(1);

      h.publish(LearningFacts.wrongAnswer(u, 3, wrong, h.concepts.subjectOf(b), b, "acik", "r"));
      LearningShadowResult r = drain(c);
      assertThat(r.incidents()).isZero();
      assertThat(h.globalSr.find(u, conceptA)).isEmpty();
      GlobalSrStore.GlobalSrRow moved = h.globalSr.find(u, conceptB).orElseThrow();
      assertThat(moved.nextReviewDate()).isEqualTo(LocalDate.parse("2026-12-03"));
      assertThat(h.audits.audits(u, conceptB)).hasSize(1);
      assertThat(h.audits.contributors(h.audits.audits(u, conceptB).get(0).auditId()))
          .singleElement()
          .satisfies(x -> assertThat(x.refType()).isEqualTo("yanlis"));
    }
  }

  @Test
  void aTombstoneOfTheAnchorPromotesTheNextEarliestDueContributor() {
    try (LearningShadowHarness h = LearningShadowHarness.ready()) {
      UUID u = UUID.randomUUID();
      LearningShadowConsumer c = readyLearner(h, u);
      String topic = h.concepts.oneToOneTopic();
      UUID concept = h.concepts.conceptsOf(topic).get(0);
      UUID first = UUID.randomUUID();
      UUID second = UUID.randomUUID();
      h.publish(
          LearningFacts.konuItem(u, 1, first, topic, "2026-12-01", 3, "aktif"),
          LearningFacts.konuItem(u, 2, second, topic, "2026-12-05", 7, "aktif"));
      drain(c);
      assertThat(h.globalSr.find(u, concept).orElseThrow().nextReviewDate()).isEqualTo(LocalDate.parse("2026-12-01"));
      h.publish(LearningFacts.srItemDeleted(u, 3, first));
      drain(c);
      GlobalSrStore.GlobalSrRow promoted = h.globalSr.find(u, concept).orElseThrow();
      assertThat(promoted.nextReviewDate()).isEqualTo(LocalDate.parse("2026-12-05"));
      assertThat(promoted.currentStep()).isEqualTo(7);
      assertThat(h.receipts(u).get(3L)).containsExactly(topic);
    }
  }

  // ------------------------------------------------------------------------------------------------ GLK / concept progress

  @Test
  void aMasteryChangeReDerivesGlkWithAFullContributorSetAndOneToManyRecordsTheFanOut() {
    try (LearningShadowHarness h = LearningShadowHarness.ready()) {
      UUID u = UUID.randomUUID();
      LearningShadowConsumer c = readyLearner(h, u);
      UUID concept = h.concepts.manyToOneConcept(2);
      List<String> keys = h.concepts.fanInKeys(concept);
      String k1 = keys.get(0);
      String k2 = keys.get(1);
      h.publish(
          LearningFacts.topicProgress(u, 1, k1, false, 60, true, "cron_mastery"),
          LearningFacts.topicProgress(u, 2, k2, false, 80, true, "cron_mastery"));
      drain(c);
      GlkStore.GlkRow before = h.glk.find(u, concept).orElseThrow();
      assertThat(before.masteryScore()).isEqualTo(70);
      assertThat(h.glk.contributors(before.derivationId()).stream().map(GlkStore.GlkContributorRow::legacyTopicKey).toList())
          .containsExactlyInAnyOrder(k1, k2);

      h.publish(LearningFacts.topicProgress(u, 3, k1, false, 40, true, "cron_mastery"));
      drain(c);
      GlkStore.GlkRow after = h.glk.find(u, concept).orElseThrow();
      assertThat(after.masteryScore()).isEqualTo(60);
      assertThat(after.derivationId()).isNotEqualTo(before.derivationId());
      List<GlkStore.GlkContributorRow> current = h.glk.contributors(after.derivationId());
      assertThat(current.stream().map(GlkStore.GlkContributorRow::legacyTopicKey).toList()).containsExactlyInAnyOrder(k1, k2);
      assertThat(current.stream().filter(x -> x.legacyTopicKey().equals(k1)).findFirst().orElseThrow().contributorMasteryScore()).isEqualTo(40);
      // the old derivation's rows stay (append-only)
      assertThat(h.glk.contributors(before.derivationId())).hasSize(2);

      String split = h.concepts.pureOneToManyTopic();
      List<UUID> splitConcepts = h.concepts.conceptsOf(split);
      h.publish(LearningFacts.topicProgress(u, 4, split, false, 50, true, "mastery_updated"));
      drain(c);
      for (UUID sc : splitConcepts) {
        GlkStore.GlkRow row = h.glk.find(u, sc).orElseThrow();
        assertThat(h.glk.contributors(row.derivationId()))
            .singleElement()
            .satisfies(x -> {
              assertThat(x.legacyTopicKey()).isEqualTo(split);
              assertThat(x.fanOut()).isEqualTo(splitConcepts.size());
            });
      }
    }
  }

  @Test
  void conceptProgressFlipsOnlyWithTheLastContributorAndAnUntouchedFanInTopicKeepsItFalse() {
    try (LearningShadowHarness h = LearningShadowHarness.ready()) {
      UUID u = UUID.randomUUID();
      UUID v = UUID.randomUUID();
      h.completeBackfill(RUN, u, 0);
      h.completeBackfill(RUN, v, 0);
      LearningShadowConsumer c = h.consumer();
      UUID concept = h.concepts.manyToOneConcept(3);
      List<String> keys = h.concepts.fanInKeys(concept);
      long seq = 0;
      for (String k : keys) {
        h.publish(LearningFacts.topicProgress(u, ++seq, k, false, 50, true, "cron_mastery"));
      }
      drain(c);
      for (int i = 0; i < keys.size(); i++) {
        h.publish(LearningFacts.topicProgress(u, ++seq, keys.get(i), true, 50, true, "topic_completed"));
        drain(c);
        PreparationProgressStore.ConceptProgressRow row = conceptProgress(h, concept, u);
        assertThat(row.isCompleted()).as("after completing %d of %d", i + 1, keys.size()).isEqualTo(i == keys.size() - 1);
      }

      // learner v: every fan-in topic but the last has a (completed) row; the last was never touched
      long vs = 0;
      for (String k : keys.subList(0, keys.size() - 1)) {
        h.publish(LearningFacts.topicProgress(v, ++vs, k, true, 70, true, "topic_completed"));
      }
      drain(c);
      PreparationProgressStore.ConceptProgressRow vRow = conceptProgress(h, concept, v);
      assertThat(vRow.isCompleted()).isFalse();
      UUID untouched = h.concepts.topicIdOf(keys.get(keys.size() - 1));
      assertThat(vRow.contributingTopicIds()).contains(untouched).hasSize(keys.size());
      GlkStore.GlkRow vGlk = h.glk.find(v, concept).orElseThrow();
      assertThat(h.glk.contributors(vGlk.derivationId()).stream().map(GlkStore.GlkContributorRow::curriculumTopicId)).doesNotContain(untouched);

      // a pure 1:N topic completion flips every one of its concepts
      String split = h.concepts.pureOneToManyTopic();
      h.publish(LearningFacts.topicProgress(u, ++seq, split, true, 50, true, "topic_completed"));
      drain(c);
      for (UUID sc : h.concepts.conceptsOf(split)) {
        assertThat(conceptProgress(h, sc, u).isCompleted()).isTrue();
      }
    }
  }

  private static PreparationProgressStore.ConceptProgressRow conceptProgress(LearningShadowHarness h, UUID concept, UUID user) {
    return h.progress.concepts(LearningShadowHarness.PREPARATION_ID).stream()
        .filter(r -> r.conceptId().equals(concept) && r.userId().equals(user))
        .findFirst()
        .orElseThrow();
  }

  @Test
  void aSealedButNotReadyMappingWritesZeroConceptRowsButTheTopicLevelRow() {
    try (LearningShadowHarness h = LearningShadowHarness.notReady()) {
      UUID u = UUID.randomUUID();
      LearningShadowConsumer c = readyLearner(h, u);
      String topic = h.concepts.fixture.topics().get(0).topicKey();
      h.publish(
          LearningFacts.topicProgress(u, 1, topic, true, 60, true, "cron_mastery"),
          LearningFacts.konuItem(u, 2, UUID.randomUUID(), topic, "2026-12-01", 1, "aktif"));
      LearningShadowResult r = drain(c);
      assertThat(r.applied()).isEqualTo(2);
      assertThat(h.parityReads().conceptsWithState(u)).isEmpty();
      assertThat(h.progress.concepts(LearningShadowHarness.PREPARATION_ID)).isEmpty();
      assertThat(h.progress.topics(LearningShadowHarness.PREPARATION_ID)).hasSize(1);
    }
  }

  // ------------------------------------------------------------------------------------------------ T22 / invalid

  @Test
  void aT22DegradedEnvelopeIsMirroredExactlyAndInvalidEnvelopesHaltTheirStream() {
    try (LearningShadowHarness h = LearningShadowHarness.ready()) {
      UUID u = UUID.randomUUID();
      UUID bad1 = UUID.randomUUID();
      UUID bad2 = UUID.randomUUID();
      UUID bad3 = UUID.randomUUID();
      for (UUID x : List.of(u, bad1, bad2, bad3)) {
        h.completeBackfill(RUN, x, 0);
      }
      LearningShadowConsumer c = h.consumer();
      UUID item = UUID.randomUUID();
      h.publish(LearningFacts.srItem(u, 1, item, "", "turev-yok", null, -5, "UNREPRESENTABLE", "bilinmeyen", 99));

      ObjectNode unknownProperty = LearningFacts.studySession(bad1, 1, UUID.randomUUID(), "2026-11-10", "s", "x", 1, null);
      ((ObjectNode) unknownProperty.path("payload").path("state")).put("updatedAt", "2026-11-10T00:00:00.000000Z");
      ObjectNode missingRequired = LearningFacts.studySession(bad2, 1, UUID.randomUUID(), "2026-11-10", "s", "x", 1, null);
      ((ObjectNode) missingRequired.path("payload").path("state")).remove("createdAt");
      ObjectNode tooLong = LearningFacts.srItem(bad3, 1, UUID.randomUUID(), "k".repeat(25), "x", null, 0, "2026-12-01", "aktif", 1);
      h.publish(unknownProperty, missingRequired, tooLong);
      h.publish(LearningFacts.studySession(bad1, 2, UUID.randomUUID(), "2026-11-11", "s", "x", 1, null));

      LearningShadowResult r = drain(c);
      LegacyMirrorStore.SrItem mirrored = (LegacyMirrorStore.SrItem) h.mirror(LearningDataset.SR_ITEM, u, item.toString()).orElseThrow();
      assertThat(mirrored.refType()).isEmpty();
      assertThat(mirrored.nextReviewDate()).isEqualTo("UNREPRESENTABLE");
      assertThat(mirrored.lapseCount()).isEqualTo(-5);
      assertThat(mirrored.status()).isEqualTo("bilinmeyen");
      assertThat(mirrored.currentStep()).isEqualTo(99);
      assertThat(h.incidents(u)).isEmpty();

      for (UUID x : List.of(bad1, bad2, bad3)) {
        assertThat(h.incidents(x)).singleElement().asString().startsWith("INVALID_FACT|1|INVALID_ENVELOPE: ");
        assertThat(h.cursor(x).status()).isEqualTo(ShadowCursorStore.CursorStatus.HALTED);
        assertThat(h.cursor(x).appliedSequence()).isZero();
      }
      assertThat(h.incidents(bad1).get(0)).contains("unknown property payload.state.updatedAt");
      assertThat(h.incidents(bad2).get(0)).contains("missing required property payload.state.createdAt");
      assertThat(h.incidents(bad3).get(0)).contains("payload.state.refType exceeds 24 code points");
      assertThat(r.haltedSkipped()).isGreaterThanOrEqualTo(1);
    }
  }

  @Test
  void aTombstoneOfAnUnknownItemIsATypedIncidentAndAnUnattributedLearnerIsRejected() {
    try (LearningShadowHarness h = LearningShadowHarness.ready()) {
      UUID u = UUID.randomUUID();
      UUID parked = UUID.randomUUID();
      h.completeBackfill(RUN, u, 0);
      h.completeBackfill(RUN, parked, 0);
      h.scopes.put(parked, new PreparationScope.NoBaseline());
      LearningShadowConsumer c = h.consumer();
      h.publish(
          LearningFacts.srItemDeleted(u, 1, UUID.randomUUID()),
          LearningFacts.studySession(parked, 1, UUID.randomUUID(), "2026-11-10", "s", "x", 1, null));
      drain(c);
      assertThat(h.incidents(u)).singleElement().asString().startsWith("STALE_PRIOR_STATE|1|");
      assertThat(h.incidents(parked)).singleElement().asString().startsWith("APPLY_REJECTED|1|");
      // a refused fact keeps none of its writes
      assertThat(h.mirrors.listForUser(LearningDataset.STUDY_SESSION, parked)).isEmpty();
    }
  }

  @Test
  void anInvalidEnvelopeWithoutAParseableAggregateIdIsADurableInvalidFactIncidentOnThePayloadLearner() {
    try (LearningShadowHarness h = LearningShadowHarness.ready()) {
      UUID stripped = UUID.randomUUID();
      UUID malformed = UUID.randomUUID();
      UUID numeric = UUID.randomUUID();
      UUID other = UUID.randomUUID();
      for (UUID x : List.of(stripped, malformed, numeric, other)) {
        h.completeBackfill(RUN, x, 0);
      }
      LearningShadowConsumer c = h.consumer(2);
      // three envelopes whose aggregateId is missing / not a UUID / not a string; payload.userId still names the learner
      ObjectNode a = LearningFacts.studySession(stripped, 1, UUID.randomUUID(), "2026-11-10", "s", "x", 1, null);
      a.remove("aggregateId");
      ObjectNode b = LearningFacts.studySession(malformed, 1, UUID.randomUUID(), "2026-11-10", "s", "x", 1, null);
      b.put("aggregateId", "not-a-uuid");
      ObjectNode n = LearningFacts.studySession(numeric, 1, UUID.randomUUID(), "2026-11-10", "s", "x", 1, null);
      n.put("aggregateId", 42);
      UUID otherSession = UUID.randomUUID();
      h.publish(a, b, n);
      h.publish(
          LearningFacts.studySession(other, 1, otherSession, "2026-11-10", "s", "x", 1, null),
          // a valid follower of the stripped learner: never applied past the halt
          LearningFacts.studySession(stripped, 2, UUID.randomUUID(), "2026-11-11", "s", "x", 1, null));

      LearningShadowResult first = c.drainOnce(500);
      assertThat(first.failed()).isZero();
      assertThat(first.unattributable()).isZero();
      assertThat(first.incidents()).isEqualTo(3);
      assertThat(c.unattributableEventIds()).isEmpty();
      assertThat(h.consumerIncidents()).as("every one names a learner: no consumer-level incident").isEmpty();
      for (UUID x : List.of(stripped, malformed, numeric)) {
        // the durable per-learner incident, at the fact's own position, naming the payload attribution
        assertThat(h.incidents(x))
            .singleElement()
            .asString()
            .startsWith("INVALID_FACT|1|INVALID_ENVELOPE: ")
            .contains(LearningShadowConsumer.ATTRIBUTED_THROUGH_PAYLOAD);
        assertThat(h.cursor(x).status()).isEqualTo(ShadowCursorStore.CursorStatus.HALTED);
        assertThat(h.cursor(x).haltedIncidentId()).isNotNull();
        assertThat(h.cursor(x).appliedSequence()).isZero();
        assertThat(h.mirrors.listForUser(LearningDataset.STUDY_SESSION, x)).isEmpty();
        assertThat(h.receipts(x)).isEmpty();
      }
      // the other learner is not starved
      assertThat(h.cursor(other).appliedSequence()).isEqualTo(1);
      assertThat(h.mirror(LearningDataset.STUDY_SESSION, other, otherSession.toString())).isPresent();
      assertThat(h.incidents(other)).isEmpty();

      // durable: a fresh consumer (restart, empty memory) re-reads the backbone, files nothing twice, applies nothing
      LearningShadowConsumer restarted = h.consumer(2);
      LearningShadowResult again = drain(restarted);
      assertThat(again.unattributable()).isZero();
      assertThat(again.incidents()).isZero();
      for (UUID x : List.of(stripped, malformed, numeric)) {
        assertThat(h.incidents(x)).hasSize(1);
        assertThat(h.cursor(x).status()).isEqualTo(ShadowCursorStore.CursorStatus.HALTED);
        assertThat(h.cursor(x).appliedSequence()).isZero();
      }
      assertThat(h.mirrors.listForUser(LearningDataset.STUDY_SESSION, stripped)).isEmpty();
    }
  }

  @Test
  void aValidAggregateIdWinsOverADifferentPayloadUserIdAndAPlainInvalidEnvelopeCarriesNoPayloadMarker() {
    try (LearningShadowHarness h = LearningShadowHarness.ready()) {
      UUID stream = UUID.randomUUID();
      UUID named = UUID.randomUUID();
      h.completeBackfill(RUN, stream, 0);
      h.completeBackfill(RUN, named, 0);
      LearningShadowConsumer c = h.consumer(2);
      ObjectNode mismatched = LearningFacts.studySession(named, 1, UUID.randomUUID(), "2026-11-10", "s", "x", 1, null);
      mismatched.put("aggregateId", stream.toString());
      h.publish(mismatched);
      drain(c);
      assertThat(h.incidents(stream))
          .singleElement()
          .asString()
          .startsWith("INVALID_FACT|1|INVALID_ENVELOPE: envelope.aggregateId differs from payload.userId")
          .doesNotContain(LearningShadowConsumer.ATTRIBUTED_THROUGH_PAYLOAD);
      assertThat(h.incidents(named)).isEmpty();
      assertThat(h.cursor(stream).status()).isEqualTo(ShadowCursorStore.CursorStatus.HALTED);
    }
  }

  @Test
  void anInvalidEnvelopeNamingNoLearnerNeverBlocksOtherLearnersAndItsOwnerFailsClosedAsASequenceGap() {
    try (LearningShadowHarness h = LearningShadowHarness.ready()) {
      UUID owner = UUID.randomUUID();
      UUID other = UUID.randomUUID();
      h.completeBackfill(RUN, owner, 0);
      h.completeBackfill(RUN, other, 0);
      LearningShadowConsumer c = h.consumer(2);
      // owner's fact 1 arrives with BOTH its aggregateId and payload.userId unusable: no learner stream to file it on
      ObjectNode orphan = LearningFacts.studySession(owner, 1, UUID.randomUUID(), "2026-11-10", "s", "x", 1, null);
      orphan.remove("aggregateId");
      ((ObjectNode) orphan.path("payload")).put("userId", "not-a-uuid");
      String orphanId = orphan.path("eventId").asText();
      h.publish(orphan);
      UUID otherSession = UUID.randomUUID();
      h.publish(
          LearningFacts.studySession(other, 1, otherSession, "2026-11-10", "s", "x", 1, null),
          LearningFacts.studySession(owner, 2, UUID.randomUUID(), "2026-11-11", "s", "x", 1, null));

      LearningShadowResult first = c.drainOnce(500);
      assertThat(first.failed()).isZero();
      assertThat(first.unattributable()).isEqualTo(1);
      assertThat(c.unattributableEventIds()).containsExactly(orphanId);
      // D-W7-F-incident-2: stored durably, keyed by its backbone row, on no learner stream
      assertThat(h.consumerIncidents()).singleElement().asString()
          .startsWith("INVALID_ENVELOPE|" + orphanId + "|")
          .contains(LearningShadowConsumer.NO_LEARNER);
      // the other learner is not starved
      assertThat(h.cursor(other).appliedSequence()).isEqualTo(1);
      assertThat(h.mirror(LearningDataset.STUDY_SESSION, other, otherSession.toString())).isPresent();
      assertThat(c.position()).isNotEqualTo(LearningBackboneCursor.START);

      // the owner's next fact waits behind the missing position, then becomes a durable SEQUENCE_GAP (never applied)
      for (int pass = 0; pass < 10 && h.incidents(owner).isEmpty(); pass++) {
        c.drainOnce(500);
      }
      assertThat(h.incidents(owner)).singleElement().asString().startsWith("SEQUENCE_GAP|2|");
      assertThat(h.cursor(owner).status()).isEqualTo(ShadowCursorStore.CursorStatus.HALTED);
      assertThat(h.cursor(owner).appliedSequence()).isZero();
      assertThat(h.mirrors.listForUser(LearningDataset.STUDY_SESSION, owner)).isEmpty();
      assertThat(h.incidents(other)).isEmpty();
    }
  }

  /**
   * Closes D-W7-F-incident-2 (WAVE7 §7): when the no-learner orphan is its owner's LAST fact, it is still stored durably
   * as a consumer-level INVALID_ENVELOPE incident keyed by its backbone row (the owner's cursor stays OPEN below its
   * stream head; the reconciliation reports the row as a global finding). A restarted consumer records it once only.
   */
  @Test
  void anInvalidEnvelopeNamingNoLearnerThatIsItsOwnersLastFactIsADurableConsumerIncidentRecordedOnce() {
    try (LearningShadowHarness h = LearningShadowHarness.ready()) {
      UUID owner = UUID.randomUUID();
      h.completeBackfill(RUN, owner, 0);
      LearningShadowConsumer c = h.consumer(2);
      UUID applied = UUID.randomUUID();
      ObjectNode orphan = LearningFacts.studySession(owner, 2, UUID.randomUUID(), "2026-11-11", "s", "x", 1, null);
      orphan.put("aggregateId", 42);
      ((ObjectNode) orphan.path("payload")).remove("userId");
      String orphanId = orphan.path("eventId").asText();
      h.publish(LearningFacts.studySession(owner, 1, applied, "2026-11-10", "s", "x", 1, null), orphan);

      for (int pass = 0; pass < 10; pass++) {
        assertThat(c.drainOnce(500).failed()).isZero();
      }
      assertThat(c.unattributableEventIds()).containsExactly(orphanId);
      List<String> durable = h.consumerIncidents();
      assertThat(durable).singleElement().asString()
          .startsWith("INVALID_ENVELOPE|" + orphanId + "|")
          .contains("INVALID_ENVELOPE: ")
          .contains(LearningShadowConsumer.NO_LEARNER);
      assertThat(h.owner().sql("SELECT payload_digest FROM learning.learning_consumer_incident").query(String.class).single())
          .as("keys and digests only: the digest of the backbone row's envelope")
          .matches("^[0-9a-f]{64}$");
      assertThat(h.incidents(owner)).as("no learner stream is named").isEmpty();
      assertThat(h.cursor(owner).status()).isEqualTo(ShadowCursorStore.CursorStatus.OPEN);
      assertThat(h.cursor(owner).appliedSequence()).isEqualTo(1);
      assertThat(h.mirror(LearningDataset.STUDY_SESSION, owner, applied.toString())).isPresent();

      // a fresh consumer (empty memory) re-reads the row from the backbone: counted again, recorded once, applied never
      LearningShadowConsumer restarted = h.consumer(2);
      LearningShadowResult again = drain(restarted);
      assertThat(again.unattributable()).isEqualTo(1);
      assertThat(again.applied()).isZero();
      assertThat(restarted.unattributableEventIds()).containsExactly(orphanId);
      assertThat(h.consumerIncidents()).isEqualTo(durable);
      assertThat(h.incidents(owner)).isEmpty();
      assertThat(h.cursor(owner).appliedSequence()).isEqualTo(1);

      // the reconciliation's read side sees it (W7-K reports it as a global finding)
      assertThat(h.parityReads().consumerIncidentCount(LearningShadowConsumer.CONSUMER_NAME)).isEqualTo(1);
      assertThat(h.parityReads().consumerIncidents(LearningShadowConsumer.CONSUMER_NAME, 10)).singleElement()
          .satisfies(v -> assertThat(v.backboneEventId()).hasToString(orphanId));
    }
  }

  /**
   * D-W7-F-incident-2: the scan never passes a no-learner row whose durable incident did not commit. A failing write
   * stops the pass before that row's backbone transaction; the next pass records it and moves on.
   */
  @Test
  void aConsumerIncidentThatFailsToCommitStopsThePassBeforeTheRowAndIsRecordedOnTheNextPass() {
    try (LearningShadowHarness h = LearningShadowHarness.ready()) {
      UUID owner = UUID.randomUUID();
      h.completeBackfill(RUN, owner, 0);
      ObjectNode orphan = LearningFacts.studySession(owner, 1, UUID.randomUUID(), "2026-11-10", "s", "x", 1, null);
      orphan.remove("aggregateId");
      ((ObjectNode) orphan.path("payload")).remove("userId");
      String orphanId = orphan.path("eventId").asText();
      h.publish(orphan);
      int[] failuresLeft = {1};
      ShadowCursorStore flaky = new FlakyConsumerIncidents(h.cursors, failuresLeft);
      LearningShadowConsumer c =
          new LearningShadowConsumer(h.reader(), h.runtime, h.operations(), flaky, LearningShadowConsumer.CONSUMER_NAME, 2);

      LearningShadowResult failed = c.drainOnce(500);
      assertThat(failed.failed()).isEqualTo(1);
      assertThat(failed.unattributable()).isZero();
      assertThat(c.position()).as("the scan did not pass the row").isEqualTo(LearningBackboneCursor.START);
      assertThat(h.consumerIncidents()).isEmpty();
      assertThat(c.unattributableEventIds()).isEmpty();

      LearningShadowResult next = c.drainOnce(500);
      assertThat(next.failed()).isZero();
      assertThat(next.unattributable()).isEqualTo(1);
      assertThat(c.position()).isNotEqualTo(LearningBackboneCursor.START);
      assertThat(h.consumerIncidents()).singleElement().asString().startsWith("INVALID_ENVELOPE|" + orphanId + "|");
    }
  }

  /** Delegates every write path, failing {@code recordConsumerIncident} while {@code failuresLeft[0] > 0}. */
  private record FlakyConsumerIncidents(ShadowCursorStore delegate, int[] failuresLeft) implements ShadowCursorStore {
    @Override
    public CursorRow open(String consumerName, UUID userId) {
      return delegate.open(consumerName, userId);
    }

    @Override
    public CursorRow claim(String consumerName, UUID userId) {
      return delegate.claim(consumerName, userId);
    }

    @Override
    public long recordApplied(String consumerName, UUID userId, AppliedFact fact) {
      return delegate.recordApplied(consumerName, userId, fact);
    }

    @Override
    public int recordHold(String consumerName, UUID userId) {
      return delegate.recordHold(consumerName, userId);
    }

    @Override
    public UUID recordIncident(String consumerName, UUID userId, Incident incident) {
      return delegate.recordIncident(consumerName, userId, incident);
    }

    @Override
    public UUID recordConsumerIncident(String consumerName, ConsumerIncident incident) {
      if (failuresLeft[0] > 0) {
        failuresLeft[0]--;
        throw new IllegalStateException("simulated store failure");
      }
      return delegate.recordConsumerIncident(consumerName, incident);
    }

    @Override
    public UUID recordParityReport(ParityReport report) {
      return delegate.recordParityReport(report);
    }

    @Override
    public java.util.Optional<CursorRow> find(String consumerName, UUID userId) {
      return delegate.find(consumerName, userId);
    }
  }

  // ------------------------------------------------------------------------------------------------ savepoint rollback

  @Test
  void aTypedRefusalAfterTheApplyWroteRollsEveryWriteBackToTheSavepoint() {
    try (LearningShadowHarness h = LearningShadowHarness.ready()) {
      UUID u = UUID.randomUUID();
      h.completeBackfill(RUN, u, 0);
      LearningOperationService real = h.operations();
      // the real operation writes (mirror + evidence + topic level), THEN the applier refuses
      LearningShadowConsumer c =
          h.consumer(
              (fact, pass) -> {
                assertThat(real.apply(fact, pass)).isInstanceOf(ApplyOutcome.Applied.class);
                return new ApplyOutcome.Rejected(IncidentKind.STALE_PRIOR_STATE, "refused after writing", List.of());
              },
              20);
      String topic = h.concepts.oneToOneTopic();
      UUID s = UUID.randomUUID();
      h.publish(
          LearningFacts.studySession(u, 1, s, "2026-11-10", h.concepts.subjectOf(topic), topic, 3, "metin"));
      LearningShadowResult r = drain(c);
      assertThat(r.incidents()).isEqualTo(1);
      assertThat(h.incidents(u)).singleElement().asString().startsWith("STALE_PRIOR_STATE|1|refused after writing");
      assertNothingKept(h, u, s);
    }
  }

  @Test
  void anExceptionEscapingTheApplyAfterItWroteIsAnUnexpectedFailureAndKeepsNoWrite() {
    try (LearningShadowHarness h = LearningShadowHarness.ready()) {
      UUID u = UUID.randomUUID();
      h.completeBackfill(RUN, u, 0);
      LearningOperationService real = h.operations();
      LearningShadowConsumer c =
          h.consumer(
              (fact, pass) -> {
                assertThat(real.apply(fact, pass)).isInstanceOf(ApplyOutcome.Applied.class);
                throw new IllegalStateException("synthetic failure after the writes");
              },
              20);
      String topic = h.concepts.oneToOneTopic();
      UUID s = UUID.randomUUID();
      h.publish(LearningFacts.studySession(u, 1, s, "2026-11-10", h.concepts.subjectOf(topic), topic, 3, "metin"));
      LearningShadowResult r = drain(c);
      assertThat(r.incidents()).isEqualTo(1);
      assertThat(r.failed()).isZero();
      assertThat(h.incidents(u)).singleElement().asString()
          .startsWith("UNEXPECTED_FAILURE|1|the apply escaped with java.lang.IllegalStateException");
      assertNothingKept(h, u, s);
    }
  }

  private static void assertNothingKept(LearningShadowHarness h, UUID u, UUID session) {
    assertThat(h.mirror(LearningDataset.STUDY_SESSION, u, session.toString())).isEmpty();
    assertThat(h.chain(EvidenceKind.STUDY_SESSION, session.toString())).isEmpty();
    assertThat(h.receipts(u)).isEmpty();
    assertThat(h.cursor(u).status()).isEqualTo(ShadowCursorStore.CursorStatus.HALTED);
    assertThat(h.cursor(u).appliedSequence()).isZero();
  }

  @Test
  void aStaleRetractionAfterTheMirrorDeleteKeepsTheMirrorRow() {
    try (LearningShadowHarness h = LearningShadowHarness.ready()) {
      UUID u = UUID.randomUUID();
      LearningShadowConsumer c = readyLearner(h, u);
      // a mirror row with NO evidence chain: the real operation deletes the mirror row, then refuses the retraction
      UUID s = UUID.randomUUID();
      Instant now = Instant.now();
      h.mirrors.upsert(
          new LegacyMirrorStore.StudySession(
              s, u, "2026-11-10", "s", "x", null, 1, 1, 0, 0, 25, null, CREATED,
              new LegacyMirrorStore.MirrorMeta(LearningFacts.sha256("seeded-row"), 0, LearningOrigin.LIVE_TAIL, null, now)));
      h.publish(LearningFacts.studySessionDeleted(u, 1, s));
      LearningShadowResult r = drain(c);
      assertThat(r.incidents()).isEqualTo(1);
      assertThat(h.incidents(u)).singleElement().asString()
          .startsWith("STALE_PRIOR_STATE|1|a delete names an evidence ref with no live revision");
      assertThat(h.mirror(LearningDataset.STUDY_SESSION, u, s.toString())).isPresent();
      assertThat(h.chain(EvidenceKind.STUDY_SESSION, s.toString())).isEmpty();
      assertThat(h.cursor(u).status()).isEqualTo(ShadowCursorStore.CursorStatus.HALTED);
    }
  }

  @Test
  void aConceptStageRejectionAfterTheMirrorAndTopicLevelWritesIsADomainRuleDivergenceAndKeepsNoWrite() {
    try (LearningShadowHarness h = LearningShadowHarness.ready()) {
      UUID u = UUID.randomUUID();
      h.completeBackfill(RUN, u, 0);
      SyntheticConceptResolution base = h.concepts;
      // a port whose fan-in contradicts the learner's pinned curriculum version: ConceptStage answers RULE_INPUT_REJECTED
      ConceptResolutionPort contradictory =
          new ConceptResolutionPort() {
            @Override
            public ConceptResolution resolve(UUID curriculumVersionId, String rawTopicRef) {
              return base.resolve(curriculumVersionId, rawTopicRef);
            }

            @Override
            public TopicRefResolution curriculumTopicId(UUID curriculumVersionId, String rawTopicRef) {
              return base.curriculumTopicId(curriculumVersionId, rawTopicRef);
            }

            @Override
            public ConceptFanInResult conceptFanIn(UUID mappingId) {
              ConceptFanIn real = ((ConceptFanInResult.Available) base.conceptFanIn(mappingId)).fanIn();
              return new ConceptFanInResult.Available(
                  new ConceptFanIn(real.mappingId(), UUID.fromString("00000000-0000-4000-8000-0000000bad01"), real.fanIn()));
            }
          };
      LearningOperationService operations =
          new LearningOperationService(
              h.mirrors, h.evidence, h.progress, h.glk, h.globalSr, h.audits, h.preparations, contradictory, ConceptStage.v1(),
              Clock.systemUTC());
      LearningShadowConsumer c = h.consumer(operations, 20);
      String topic = h.concepts.oneToOneTopic();
      h.publish(LearningFacts.topicProgress(u, 1, topic, true, 70, true, "cron_mastery"));
      LearningShadowResult r = drain(c);
      assertThat(r.incidents()).isEqualTo(1);
      assertThat(h.incidents(u)).singleElement().asString()
          .startsWith("DOMAIN_RULE_DIVERGENCE|1|the concept stage rejected its input: CURRICULUM_VERSION_MISMATCH");
      // the mirror upsert and the topic-level row were written before the stage refused: both rolled back
      assertThat(h.mirror(LearningDataset.TOPIC_PROGRESS, u, topic)).isEmpty();
      assertThat(h.progress.topics(LearningShadowHarness.PREPARATION_ID)).isEmpty();
      assertThat(h.parityReads().conceptsWithState(u)).isEmpty();
      assertThat(h.cursor(u).status()).isEqualTo(ShadowCursorStore.CursorStatus.HALTED);
      assertThat(h.cursor(u).appliedSequence()).isZero();
    }
  }

  // ------------------------------------------------------------------------------------------------ yanlis items

  @Test
  void aYanlisItemWithItsOwnTopicIdMergesThroughItsWrongAnswersTopicOnly() {
    try (LearningShadowHarness h = LearningShadowHarness.ready()) {
      UUID u = UUID.randomUUID();
      LearningShadowConsumer c = readyLearner(h, u);
      List<String> topics = h.concepts.twoDisjointTopics();
      String waTopic = topics.get(0);
      String ownTopic = topics.get(1);
      UUID conceptWa = h.concepts.conceptsOf(waTopic).get(0);
      UUID conceptOwn = h.concepts.conceptsOf(ownTopic).get(0);
      UUID wrong = UUID.randomUUID();
      UUID item = UUID.randomUUID();
      h.publish(
          LearningFacts.wrongAnswer(u, 1, wrong, h.concepts.subjectOf(waTopic), waTopic, "acik", "r"),
          // a yanlis row that ALSO carries a topic_id (createSrItem / importBackup can store one): the policy ignores it
          LearningFacts.srItem(u, 2, item, "yanlis", ownTopic, wrong, 0, "2026-12-03", "aktif", 1));
      drain(c);
      assertThat(h.globalSr.find(u, conceptWa).orElseThrow().nextReviewDate()).isEqualTo(LocalDate.parse("2026-12-03"));
      assertThat(h.globalSr.find(u, conceptOwn)).isEmpty();

      // a step / due change of that item re-merges the wrong answer's concept, never the item's own topic
      h.publish(LearningFacts.srItem(u, 3, item, "yanlis", ownTopic, wrong, 0, "2026-12-20", "aktif", 3));
      LearningShadowResult r = drain(c);
      assertThat(r.incidents()).isZero();
      GlobalSrStore.GlobalSrRow moved = h.globalSr.find(u, conceptWa).orElseThrow();
      assertThat(moved.nextReviewDate()).isEqualTo(LocalDate.parse("2026-12-20"));
      assertThat(moved.currentStep()).isEqualTo(3);
      assertThat(h.globalSr.find(u, conceptOwn)).isEmpty();
      assertThat(h.audits.audits(u, conceptOwn)).isEmpty();
      // a yanlis item is not a konu item: no T20 topic keys
      assertThat(h.receipts(u).get(2L)).isEmpty();
      assertThat(h.receipts(u).get(3L)).isEmpty();
    }
  }

  // ------------------------------------------------------------------------------------------------ recompute ordering

  @Test
  void tailWrittenSessionsAndKonuItemsReproduceLegacyTimestampsSoTheRecomputeOrdersAsLegacy() {
    try (LearningShadowHarness h = LearningShadowHarness.ready()) {
      UUID u = UUID.randomUUID();
      LearningShadowConsumer c = readyLearner(h, u);
      String topic = "w7f-recompute-topic";
      List<ObjectNode> facts = new ArrayList<>();
      List<LegacyMasteryRecompute.RecomputeSession> legacySessions = new ArrayList<>();
      long seq = 0;
      // 50 full sessions on one date, created_at 10:00:01 .. 10:00:50
      for (int i = 1; i <= 50; i++) {
        String createdAt = String.format("2026-11-10T10:00:%02d.000000Z", i);
        facts.add(session(u, ++seq, topic, "2026-11-10", createdAt, 10, 10));
        legacySessions.add(new LegacyMasteryRecompute.RecomputeSession(topic, "2026-11-10", createdAt, 10, 10));
      }
      // created_at DESC decides inside one date: the OLDEST created session of that date falls out of the window
      facts.add(session(u, ++seq, topic, "2026-11-10", "2026-11-10T10:00:00.000000Z", 10, 0));
      legacySessions.add(new LegacyMasteryRecompute.RecomputeSession(topic, "2026-11-10", "2026-11-10T10:00:00.000000Z", 10, 0));
      // date DESC decides first: the NEWEST created_at on an older date falls out too
      facts.add(session(u, ++seq, topic, "2026-11-09", "2026-11-10T23:59:59.000000Z", 10, 0));
      legacySessions.add(new LegacyMasteryRecompute.RecomputeSession(topic, "2026-11-09", "2026-11-10T23:59:59.000000Z", 10, 0));
      // konu items: the newest UPDATED one decides (its created_at is the OLDER one)
      facts.add(konu(u, ++seq, topic, 3, "2026-11-01T09:00:00.000000Z", "2026-11-03T12:00:00.000000Z"));
      facts.add(konu(u, ++seq, topic, 14, "2026-11-02T09:00:00.000000Z", "2026-11-03T11:00:00.000000Z"));
      List<LegacyMasteryRecompute.RecomputeSrItem> legacyItems =
          List.of(
              new LegacyMasteryRecompute.RecomputeSrItem("konu", topic, "2026-11-03T12:00:00.000000Z", 3, "aktif"),
              new LegacyMasteryRecompute.RecomputeSrItem("konu", topic, "2026-11-03T11:00:00.000000Z", 14, "aktif"));
      h.publish(facts.toArray(ObjectNode[]::new));
      LearningShadowResult r = drain(c);
      assertThat(r.applied()).isEqualTo(facts.size());

      List<LegacyMasteryRecompute.RecomputeSession> mirroredSessions = new ArrayList<>();
      for (LegacyMirrorStore.MirrorRow row : h.mirrors.listForUser(LearningDataset.STUDY_SESSION, u)) {
        LegacyMirrorStore.StudySession s = (LegacyMirrorStore.StudySession) row;
        mirroredSessions.add(new LegacyMasteryRecompute.RecomputeSession(s.topicId(), s.date(), s.createdAt(), s.questionCount(), s.correct()));
      }
      List<LegacyMasteryRecompute.RecomputeSrItem> mirroredItems = new ArrayList<>();
      for (LegacyMirrorStore.MirrorRow row : h.mirrors.listForUser(LearningDataset.SR_ITEM, u)) {
        LegacyMirrorStore.SrItem i = (LegacyMirrorStore.SrItem) row;
        mirroredItems.add(new LegacyMasteryRecompute.RecomputeSrItem(i.refType(), i.topicId(), i.updatedAt(), i.currentStep(), i.status()));
      }
      // the mirror carries legacy's created_at / updated_at exactly (not the fact's other timestamp)
      assertThat(mirroredSessions).containsExactlyInAnyOrderElementsOf(legacySessions);
      assertThat(mirroredItems).containsExactlyInAnyOrderElementsOf(legacyItems);

      LegacyMasteryRecompute.RecomputeResult overMirror = LegacyMasteryRecompute.recompute(topic, mirroredSessions, mirroredItems);
      LegacyMasteryRecompute.RecomputeResult overLegacy = LegacyMasteryRecompute.recompute(topic, legacySessions, legacyItems);
      assertThat(overMirror).isEqualTo(overLegacy);
      LegacyMasteryRecompute.Recomputed value = (LegacyMasteryRecompute.Recomputed) overMirror;
      // both zero-correct sessions are outside the 50-session window, and the newest-updated item (step 3) decides
      assertThat(value.last50AccuracyPct()).isEqualTo(100);
      assertThat(value.accumulatedQuestions()).isEqualTo(500);
      assertThat(value.srLevelScore()).isEqualTo(LegacySrLadder.levelScore(3, "aktif"));
    }
  }

  private static ObjectNode session(UUID u, long seq, String topic, String date, String createdAt, int questions, int correct) {
    ObjectNode e = LearningFacts.studySession(u, seq, UUID.randomUUID(), date, "s", topic, questions, null);
    ObjectNode state = (ObjectNode) e.path("payload").path("state");
    state.put("createdAt", createdAt);
    state.put("correct", correct);
    state.put("wrong", questions - correct);
    state.put("blank", 0);
    return e;
  }

  private static ObjectNode konu(UUID u, long seq, String topic, int step, String createdAt, String updatedAt) {
    ObjectNode e = LearningFacts.konuItem(u, seq, UUID.randomUUID(), topic, "2026-12-01", step, "aktif");
    ObjectNode state = (ObjectNode) e.path("payload").path("state");
    state.put("createdAt", createdAt);
    state.put("updatedAt", updatedAt);
    return e;
  }

  // ------------------------------------------------------------------------------------------------ not ready

  @Test
  void aLearnerWithoutACompletedCheckpointIsNotReadyUntilItsBackfillCompletes() {
    try (LearningShadowHarness h = LearningShadowHarness.ready()) {
      UUID u = UUID.randomUUID();
      LearningShadowConsumer c = h.consumer();
      UUID s = UUID.randomUUID();
      h.publish(LearningFacts.studySession(u, 1, s, "2026-11-10", "s", "x", 1, null));
      LearningShadowResult none = c.drainOnce(500);
      assertThat(none.notReady()).isEqualTo(1);
      assertThat(none.applied()).isZero();
      assertThat(c.cursor(u)).isEmpty();

      h.startBackfill(RUN, u, 0);
      LearningShadowResult running = c.drainOnce(500);
      assertThat(running.applied()).isZero();
      assertThat(c.cursor(u)).isEmpty();

      h.checkpoints.completeLearner(RUN, u, Instant.now());
      LearningShadowResult opened = drain(c);
      assertThat(opened.rescanScheduled()).isTrue();
      assertThat(opened.applied()).isEqualTo(1);
      assertThat(h.mirror(LearningDataset.STUDY_SESSION, u, s.toString())).isPresent();
    }
  }

}

package dev.kpssos.platform.learning.persistence;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.learning.LearningProvisioning;
import dev.kpssos.platform.learning.port.StreamWatermark;
import dev.kpssos.platform.learning.store.BackfillCheckpointStore;
import dev.kpssos.platform.learning.store.EvidenceKind;
import dev.kpssos.platform.learning.store.EvidenceStore.EvidenceRow;
import dev.kpssos.platform.learning.store.GlkStore;
import dev.kpssos.platform.learning.store.LearningOrigin;
import dev.kpssos.platform.learning.store.RevisionKind;
import dev.kpssos.platform.learning.store.ShadowCursorStore;
import dev.kpssos.platform.learning.store.ShadowCursorStore.AppliedFact;
import dev.kpssos.platform.learning.store.ShadowCursorStore.CursorStatus;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/**
 * W7-E — the JDBC stores on PostgreSQL 17 (V019): the shadow cursor store through the SECURITY DEFINER functions with
 * their SQLSTATE refusals (runtime role), evidence idempotency / conflict, the GLK "unchanged derivation" rule, and the
 * read-only parity reads W7-K consumes.
 */
class LearningStoresIT {

  static final UUID USER = UUID.fromString("30000000-0000-4000-8000-000000000001");
  static final String CONSUMER = "learning-shadow";
  static final String SHA_A = "a".repeat(64);
  static final String SHA_B = "b".repeat(64);

  @Test
  void the_cursor_store_drives_the_v019_functions_and_surfaces_their_refusals() {
    try (LearningProvisioning p = LearningProvisioning.migrated();
        ContextBoundDataSource backfill = p.newBackfillDataSource();
        ContextBoundDataSource runtime = p.newRuntimeDataSource()) {
      Instant now = Instant.now().truncatedTo(ChronoUnit.MICROS);
      LearningStores bf = LearningStores.over(backfill.dataSource());
      LearningStores rt = LearningStores.over(runtime.dataSource());

      // no completed checkpoint yet → LS001
      assertThatThrownBy(() -> rt.shadowCursors().open(CONSUMER, USER))
          .isInstanceOf(LearningStoreException.class)
          .satisfies(e -> assertThat(((LearningStoreException) e).sqlState()).isEqualTo("LS001"));

      bf.checkpoints().startOrResumeRun("s-run", now);
      bf.checkpoints().beginLearner("s-run", USER, new StreamWatermark(1, 2, 4), now);
      assertThat(bf.checkpoints().completeLearner("s-run", USER, now).status()).isEqualTo(BackfillCheckpointStore.CheckpointStatus.COMPLETED);
      assertThat(bf.checkpoints().beginLearner("s-run", USER, new StreamWatermark(9, 9, 9), now).status())
          .as("a completed checkpoint is never reopened").isEqualTo(BackfillCheckpointStore.CheckpointStatus.COMPLETED);
      assertThat(bf.checkpoints().latestCompleted(USER).orElseThrow().watermark()).isEqualTo(new StreamWatermark(1, 2, 4));

      ShadowCursorStore.CursorRow cursor = rt.shadowCursors().open(CONSUMER, USER);
      assertThat(cursor.baseWatermark()).isEqualTo(4);
      assertThat(cursor.appliedSequence()).isEqualTo(4);
      assertThat(rt.shadowCursors().claim(CONSUMER, USER).status()).isEqualTo(CursorStatus.OPEN);

      UUID e5 = UUID.randomUUID();
      assertThat(rt.shadowCursors().recordApplied(CONSUMER, USER,
          new AppliedFact(5, e5, "study.session.state.changed", SHA_A, List.of("turev", "limit"), now))).isEqualTo(5);
      assertThatThrownBy(() -> rt.shadowCursors().recordApplied(CONSUMER, USER,
              new AppliedFact(7, UUID.randomUUID(), "topic.progress.changed", SHA_A, List.of(), now)))
          .satisfies(e -> assertThat(((LearningStoreException) e).sqlState()).isEqualTo("LS005"));
      assertThat(rt.shadowCursors().recordHold(CONSUMER, USER)).isEqualTo(1);
      assertThat(rt.shadowCursors().find(CONSUMER, USER).orElseThrow().status()).isEqualTo(CursorStatus.HOLDING);
      rt.shadowCursors().recordApplied(CONSUMER, USER, new AppliedFact(6, UUID.randomUUID(), "sr.item.state.changed", SHA_B, List.of("turev"), now));
      assertThat(rt.shadowCursors().find(CONSUMER, USER).orElseThrow().status()).isEqualTo(CursorStatus.OPEN);

      assertThat(rt.parityReads().highestAffectingPositions(CONSUMER, USER)).isEqualTo(Map.of("turev", 6L, "limit", 5L));

      UUID incident = rt.shadowCursors().recordIncident(CONSUMER, USER,
          new ShadowCursorStore.Incident(ShadowCursorStore.IncidentKind.SEQUENCE_GAP, 8L, null, "wrong.answer.changed", "gap at 7",
              List.of("7"), null));
      ShadowCursorStore.CursorRow halted = rt.shadowCursors().find(CONSUMER, USER).orElseThrow();
      assertThat(halted.status()).isEqualTo(CursorStatus.HALTED);
      assertThat(halted.haltedIncidentId()).isEqualTo(incident);
      assertThatThrownBy(() -> rt.shadowCursors().recordApplied(CONSUMER, USER,
              new AppliedFact(7, UUID.randomUUID(), "topic.progress.changed", SHA_A, List.of(), now)))
          .satisfies(e -> assertThat(((LearningStoreException) e).sqlState()).isEqualTo("LS004"));
      assertThat(rt.parityReads().incident(incident)).hasValueSatisfying(v -> {
        assertThat(v.kind()).isEqualTo(ShadowCursorStore.IncidentKind.SEQUENCE_GAP);
        assertThat(v.streamPosition()).isEqualTo(8L);
        assertThat(v.eventType()).isEqualTo("wrong.answer.changed");
        assertThat(v.detailCode()).as("'gap at 7' carries no CODE: token").isNull();
      });
      assertThat(rt.parityReads().incident(UUID.randomUUID())).isEmpty();

      // D-W7-F-incident-2: a consumer-level incident (an invalid envelope naming no learner), once per backbone row
      assertThat(rt.parityReads().consumerIncidentCount(CONSUMER)).isZero();
      UUID backboneRow = UUID.randomUUID();
      ShadowCursorStore.ConsumerIncident orphan = new ShadowCursorStore.ConsumerIncident(
          ShadowCursorStore.ConsumerIncidentKind.INVALID_ENVELOPE, backboneRow, 4711L, null, "INVALID_ENVELOPE: unreadable", SHA_B);
      UUID consumerIncident = rt.shadowCursors().recordConsumerIncident(CONSUMER, orphan);
      assertThat(rt.shadowCursors().recordConsumerIncident(CONSUMER, orphan)).isEqualTo(consumerIncident);
      assertThat(rt.parityReads().consumerIncidentCount(CONSUMER)).isEqualTo(1);
      assertThat(rt.parityReads().consumerIncidents(CONSUMER, 10)).singleElement().satisfies(v -> {
        assertThat(v.id()).isEqualTo(consumerIncident);
        assertThat(v.backboneEventId()).isEqualTo(backboneRow);
        assertThat(v.backboneAppendXid()).isEqualTo(4711L);
        assertThat(v.payloadDigest()).isEqualTo(SHA_B);
      });
      assertThat(rt.shadowCursors().find(CONSUMER, USER).orElseThrow().haltedIncidentId()).as("no learner stream touched").isEqualTo(incident);
      assertThatThrownBy(() -> bf.shadowCursors().recordConsumerIncident(CONSUMER, new ShadowCursorStore.ConsumerIncident(
              ShadowCursorStore.ConsumerIncidentKind.INVALID_ENVELOPE, UUID.randomUUID(), 1L, null, "x", null)))
          .as("the backfill role has no EXECUTE on the write path")
          .isInstanceOf(RuntimeException.class);

      assertThat(rt.shadowCursors().recordParityReport(new ShadowCursorStore.ParityReport(
          ShadowCursorStore.ParityVerdict.NO_COMPARABLE_LEARNERS, 0, 3, 0, "{\"notCompared\":3}", null))).isNotNull();
      assertThat(rt.parityReads().learnerCursor(CONSUMER, USER).orElseThrow().appliedSequence()).isEqualTo(6);
      assertThat(rt.parityReads().latestCheckpoint(USER).orElseThrow().runKey()).isEqualTo("s-run");
    }
  }

  @Test
  void evidence_is_idempotent_and_glk_skips_an_unchanged_derivation() {
    try (LearningProvisioning p = LearningProvisioning.migrated();
        ContextBoundDataSource backfill = p.newBackfillDataSource()) {
      Instant now = Instant.now().truncatedTo(ChronoUnit.MICROS);
      LearningStores s = LearningStores.over(backfill.dataSource());
      EvidenceRow r1 = new EvidenceRow(UUID.randomUUID(), USER, UUID.randomUUID(), EvidenceKind.STUDY_SESSION, "ref-1", 1,
          RevisionKind.RECORDED, "turev", null, null, null, LearningOrigin.MIGRATION_BASELINE, now, "{\"sourceDate\":\"UNREPRESENTABLE\"}",
          "{\"id\":\"x\"}", SHA_A, now);
      assertThat(s.evidence().append(List.of(r1))).isEqualTo(1);
      assertThat(s.evidence().append(List.of(r1))).as("same digest: skipped").isZero();
      EvidenceRow conflicting = new EvidenceRow(UUID.randomUUID(), USER, null, EvidenceKind.STUDY_SESSION, "ref-1", 1,
          RevisionKind.RECORDED, null, null, null, null, LearningOrigin.MIGRATION_BASELINE, now, "{}", "{}", SHA_B, now);
      assertThatThrownBy(() -> s.evidence().append(List.of(conflicting)))
          .satisfies(e -> assertThat(((LearningStoreException) e).sqlState()).isEqualTo(LearningStoreException.CONFLICT));
      EvidenceRow retract = new EvidenceRow(UUID.randomUUID(), USER, null, EvidenceKind.STUDY_SESSION, "ref-1", 2,
          RevisionKind.RETRACTED, null, null, List.of(UUID.randomUUID()), null, LearningOrigin.LIVE_TAIL, null, "{}", "{}", SHA_A, now);
      s.evidence().append(List.of(retract));
      assertThat(s.evidence().latest(EvidenceKind.STUDY_SESSION, "ref-1").orElseThrow().revisionKind()).isEqualTo(RevisionKind.RETRACTED);
      assertThat(s.parityReads().retractedRefs(USER, EvidenceKind.STUDY_SESSION)).containsExactly("ref-1");
      assertThat(s.parityReads().latestEvidenceRevisions(USER, EvidenceKind.STUDY_SESSION).get("ref-1").sourceRevision()).isEqualTo(2);

      UUID concept = UUID.randomUUID();
      UUID mapping = UUID.randomUUID();
      UUID version = UUID.randomUUID();
      UUID topic = UUID.randomUUID();
      UUID d1 = UUID.randomUUID();
      GlkStore.GlkRow row = glk(concept, 70, mapping, version, d1, now);
      assertThat(s.glk().write(row, List.of(contributor(d1, concept, topic, 70, mapping, now)))).isEqualTo(GlkStore.WriteOutcome.INSERTED);
      UUID d2 = UUID.randomUUID();
      assertThat(s.glk().write(glk(concept, 70, mapping, version, d2, now), List.of(contributor(d2, concept, topic, 70, mapping, now))))
          .isEqualTo(GlkStore.WriteOutcome.UNCHANGED);
      assertThat(s.glk().find(USER, concept).orElseThrow().derivationId()).isEqualTo(d1);
      UUID d3 = UUID.randomUUID();
      assertThat(s.glk().write(glk(concept, 71, mapping, version, d3, now), List.of(contributor(d3, concept, topic, 71, mapping, now))))
          .isEqualTo(GlkStore.WriteOutcome.REWRITTEN);
      assertThat(s.glk().contributors(d1)).as("the old derivation's contributors stay (append-only)").hasSize(1);
      assertThat(s.parityReads().conceptPartition(USER, concept).currentContributors()).singleElement()
          .satisfies(c -> assertThat(c.contributorMasteryScore()).isEqualTo(71));
      assertThat(s.parityReads().conceptsWithState(USER)).containsExactly(concept);
    }
  }

  private static GlkStore.GlkRow glk(UUID concept, int score, UUID mapping, UUID version, UUID derivation, Instant now) {
    return new GlkStore.GlkRow(USER, concept, score, null, LearningOrigin.MIGRATION_BASELINE, now, GlkStore.Provenance.IMPORTED_AGGREGATE,
        GlkStore.Confidence.MIGRATION_ESTIMATE, "glk-baseline-v1", mapping, version, "{}", derivation, now);
  }

  private static GlkStore.GlkContributorRow contributor(UUID derivation, UUID concept, UUID topic, int score, UUID mapping, Instant now) {
    return new GlkStore.GlkContributorRow(derivation, USER, concept, "turev", topic, true, score, 1, "glk-baseline-v1", mapping,
        LearningOrigin.MIGRATION_BASELINE, now, now);
  }
}

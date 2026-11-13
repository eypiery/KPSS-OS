package dev.kpssos.platform.knowledgeengine.shadow;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.catchThrowableOfType;

import dev.kpssos.contracts.generated.KeAuthoringTable;
import dev.kpssos.platform.knowledgeengine.backfill.AuthoringBackfillService;
import dev.kpssos.platform.knowledgeengine.backfill.BackfillCheckpointStore;
import dev.kpssos.platform.knowledgeengine.backfill.BackfillRejectedException;
import dev.kpssos.platform.knowledgeengine.backfill.BackfillRejection;
import dev.kpssos.platform.knowledgeengine.query.PostgresConceptUsabilityReadModel;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/**
 * Real PostgreSQL 17 — the strict gapless global stream and the plan §2.3 recovery ("fix → re-backfill the slice →
 * resume from the receipt cursor", §M8), with the REAL W5-F {@code AuthoringBackfillService} importing a real snapshot
 * at the new watermark ({@link KeShadowSnapshot}: Core's state at W, from a reference datastore):
 *
 * <ul>
 *   <li>a GAP (the next settled fact is above {@code applied + 1}) writes a {@code SEQUENCE_GAP} incident and halts; the
 *       missing fact arriving late does not un-halt the stream (only a re-backfill does);
 *   <li>an IN-PLACE re-backfill over the halted mirror completes when the facts between the applied sequence and the new
 *       watermark only INSERT rows; the stream then REBASES onto it (the cursor moves to the new watermark, facts at or
 *       below it are snapshot-covered, the rest is applied) and the mirror ends equal to Core's recorded end state — for a
 *       gap, for a parity incident at an insert-only fact, and for an unreadable row (a run at the applied sequence);
 *   <li>a halt at a fact that UPDATES a row the halted mirror already holds (fact 12, {@code advance_rfc_stage}) can NOT be
 *       recovered in place: the insert-only backfill fails closed ({@code CONFLICTING_EXISTING_ROW}), its checkpoint stays
 *       {@code in_progress}, the stream and concept-usability readiness stay NOT READY (the operator signal; V018 has no
 *       halt-clear path). The supported recovery is a FRESH-MIRROR rebuild: a new datastore backfilled at the watermark,
 *       on which the stream opens at it and replays the backbone to Core's end state;
 *   <li>a newer completed backfill BELOW the applied sequence never rebases (the stream is not ready instead).
 * </ul>
 */
class KeShadowGapHaltAndResumeIT {

  @Test
  void a_gap_halts_and_a_real_rebackfill_resumes_the_stream_to_the_core_end_state() {
    int missing = 6; // review.submit_outcome — inserts one review_record
    KeShadowSnapshot snapshot = KeShadowSnapshot.w5g2At(missing).get(missing);
    try (KeShadowHarness h = KeShadowHarness.w5g2()) {
      int n = h.facts.size();
      h.publishRange(1, missing - 1);
      h.publishRange(missing + 1, n);

      KeShadowConsumer consumer = h.consumer();
      KeShadowResult halted = consumer.drainToQuiescence(500, 5);
      assertThat(halted.applied()).isEqualTo(missing - 1);
      assertThat(halted.incidents()).isEqualTo(1);
      assertThat(halted.streamHalted()).isTrue();
      KeShadowCursor cursor = h.cursor();
      assertThat(cursor.halted()).isTrue();
      assertThat(cursor.appliedSequence()).isEqualTo(missing - 1);
      Map<String, Object> gap = h.owner().sql("SELECT kind, sequence, detail FROM knowledge_engine.parity_incident").query().singleRow();
      assertThat(gap.get("kind")).isEqualTo("SEQUENCE_GAP");
      assertThat(gap.get("sequence")).isEqualTo((long) missing + 1);
      assertThat((String) gap.get("detail")).contains("expected sequence " + missing);

      // the missing fact arrives late: the stream stays halted (no apply, no new incident)
      h.publishSequences(missing);
      KeShadowResult stillHalted = consumer.drainToQuiescence(500, 5);
      assertThat(stillHalted.streamHalted()).isTrue();
      assertThat(stillHalted.applied()).isZero();
      assertThat(stillHalted.incidents()).isZero();
      assertThat(h.count(KeShadowSchema.PARITY_INCIDENT)).isEqualTo(1);

      // the REAL re-backfill at the missing sequence, in place: every row the mirror holds is verified, fact 6's row inserted
      AuthoringBackfillService.BackfillResult run = h.rebackfill(snapshot, "w5h-rebackfill-1");
      assertThat(run.outcome()).isEqualTo(AuthoringBackfillService.Outcome.COMPLETED);
      assertThat(run.watermark()).isEqualTo(missing);
      assertThat(run.rowsInserted()).as(run.toString()).isEqualTo(1);
      assertThat(run.contentVersionsMinted()).as("nothing was published between the watermarks").isZero();

      KeShadowResult resumed = consumer.drainToQuiescence(500, 10);
      assertThat(resumed.incidents()).as(resumed.toString()).isZero();
      assertThat(resumed.applied()).isEqualTo(n - missing);
      assertThat(resumed.snapshotCovered()).as("the late fact is inside the re-imported snapshot").isEqualTo(1);
      KeShadowCursor rebased = h.cursor();
      assertThat(rebased.status()).isEqualTo(KeShadowCursor.ACTIVE);
      assertThat(rebased.baseRunKey()).isEqualTo("w5h-rebackfill-1");
      assertThat(rebased.baseWatermark()).isEqualTo(missing);
      assertThat(rebased.appliedSequence()).isEqualTo(n);
      assertThat(rebased.rebaseCount()).isEqualTo(1);
      assertThat(rebased.haltedIncidentId()).isNull();
      assertThat(h.count(KeShadowSchema.RECEIPT)).as("facts inside a snapshot are never receipted").isEqualTo(n - 1);
      assertThat(h.count(KeShadowSchema.PARITY_INCIDENT)).as("the incident stays as evidence").isEqualTo(1);
      assertThat(h.mirrorRows()).isEqualTo(h.corpus.finalRows());

      // a restart re-scans: covered facts stay covered, applied facts are duplicates
      KeShadowResult replay = h.consumer().drainToQuiescence(500, 5);
      assertThat(replay.applied()).isZero();
      assertThat(replay.incidents()).isZero();
      assertThat(replay.duplicates()).isEqualTo(n - missing);
      assertThat(replay.snapshotCovered()).isEqualTo(missing);
    }
  }

  @Test
  void a_parity_incident_at_an_insert_only_fact_resumes_after_a_real_rebackfill() {
    int k = 7; // review.submit_outcome — inserts one review_record
    KeShadowSnapshot snapshot = KeShadowSnapshot.w5g2At(k).get(k);
    try (KeShadowHarness h = KeShadowHarness.w5g2()) {
      int n = h.facts.size();
      h.publishRange(1, k - 1);
      h.publish(List.of(KeShadowCorpus.forgedHash(h.texts.get(k - 1))));
      h.publishRange(k + 1, n);
      KeShadowConsumer consumer = h.consumer();
      consumer.drainToQuiescence(500, 5);
      assertThat(h.cursor().halted()).isTrue();
      assertThat(h.cursor().appliedSequence()).isEqualTo(k - 1);

      assertThat(h.rebackfill(snapshot, "w5h-rebackfill-incident").outcome()).isEqualTo(AuthoringBackfillService.Outcome.COMPLETED);
      KeShadowResult resumed = consumer.drainToQuiescence(500, 10);
      assertThat(resumed.incidents()).isZero();
      assertThat(resumed.snapshotCovered()).as("the forged fact is skipped as covered, never re-applied").isEqualTo(1);
      assertThat(resumed.applied()).isEqualTo(n - k);
      assertThat(h.cursor().appliedSequence()).isEqualTo(n);
      assertThat(h.mirrorRows()).isEqualTo(h.corpus.finalRows());
    }
  }

  @Test
  void a_halt_at_an_update_fact_is_not_recoverable_in_place_and_resumes_on_a_fresh_mirror() {
    int k = 12; // governance.advance_rfc_stage — UPDATES the rfc facts 10 and 11 already wrote
    KeShadowSnapshot snapshot = KeShadowSnapshot.w5g2At(k).get(k);
    String inPlaceRun = "w5h-inplace-rebackfill-12";
    try (KeShadowHarness h = KeShadowHarness.w5g2()) {
      int n = h.facts.size();
      h.publishRange(1, k - 1);
      h.publish(List.of(KeShadowCorpus.forgedHash(h.texts.get(k - 1))));
      h.publishRange(k + 1, n);
      KeShadowConsumer consumer = h.consumer();
      consumer.drainToQuiescence(500, 5);
      assertThat(h.cursor().halted()).isTrue();
      assertThat(h.cursor().appliedSequence()).isEqualTo(k - 1);

      // the in-place re-backfill fails closed on the row fact 12 changed: append-only rows are never rewritten
      BackfillRejectedException rejected = catchThrowableOfType(BackfillRejectedException.class, () -> h.rebackfill(snapshot, inPlaceRun));
      assertThat(rejected).as("the insert-only backfill refuses a key holding different content").isNotNull();
      assertThat(rejected.rejections())
          .anySatisfy(
              r -> {
                assertThat(r.unit()).isEqualTo(KeAuthoringTable.Rfc.wireValue());
                assertThat(r.reason()).isEqualTo(BackfillRejection.Reason.CONFLICTING_EXISTING_ROW);
              });
      BackfillCheckpointStore.Checkpoint checkpoint = h.checkpoint(inPlaceRun).orElseThrow();
      assertThat(checkpoint.completed()).isFalse();
      assertThat(checkpoint.status()).isEqualTo("in_progress");

      // the operator signal: the stream is NOT READY (KS001) and so is concept-usability readiness — nothing moves
      KeShadowResult notReady = consumer.drainOnce(500);
      assertThat(notReady.notReady()).isTrue();
      assertThat(notReady.applied()).isZero();
      KeShadowCursor cursor = h.cursor();
      assertThat(cursor.halted()).isTrue();
      assertThat(cursor.appliedSequence()).isEqualTo(k - 1);
      assertThat(cursor.baseRunKey()).isEqualTo(KeShadowHarness.BASELINE_RUN);
      assertThat(new PostgresConceptUsabilityReadModel(h.runtime.dataSource()).read(Set.of())).isEmpty();
      // re-running the same run key does not help: it resumes at the refused unit and is refused again
      assertThat(catchThrowableOfType(BackfillRejectedException.class, () -> h.rebackfill(snapshot, inPlaceRun))).isNotNull();
    }

    // the supported recovery: a FRESH datastore backfilled at the watermark; the stream opens there and replays
    try (KeShadowHarness fresh = KeShadowHarness.w5g2EmptyMirror()) {
      int n = fresh.facts.size();
      assertThat(fresh.rebackfill(snapshot, "w5h-fresh-mirror-12").outcome()).isEqualTo(AuthoringBackfillService.Outcome.COMPLETED);
      fresh.publishRange(1, k - 1);
      fresh.publish(List.of(KeShadowCorpus.forgedHash(fresh.texts.get(k - 1)))); // the forged fact stays on the backbone
      fresh.publishRange(k + 1, n);
      KeShadowResult replayed = fresh.consumer().drainToQuiescence(500, 10);
      assertThat(replayed.incidents()).as(replayed.toString()).isZero();
      assertThat(replayed.snapshotCovered()).isEqualTo(k);
      assertThat(replayed.applied()).isEqualTo(n - k);
      KeShadowCursor cursor = fresh.cursor();
      assertThat(cursor.baseRunKey()).isEqualTo("w5h-fresh-mirror-12");
      assertThat(cursor.baseWatermark()).isEqualTo(k);
      assertThat(cursor.appliedSequence()).isEqualTo(n);
      assertThat(cursor.rebaseCount()).isZero();
      assertThat(fresh.mirrorRows()).isEqualTo(fresh.corpus.finalRows());
      assertThat(new PostgresConceptUsabilityReadModel(fresh.runtime.dataSource()).read(Set.of())).isPresent();
    }
  }

  @Test
  void an_unreadable_row_that_halted_the_stream_is_acknowledged_by_a_real_rebackfill_at_the_applied_sequence() {
    KeShadowSnapshot snapshot = KeShadowSnapshot.w5g2At(2).get(2);
    try (KeShadowHarness h = KeShadowHarness.w5g2()) {
      h.publishRange(1, 2);
      String id = UUID.randomUUID().toString();
      h.publishRaw(id, "{\"not\":\"a fact\"}");
      h.publishRange(3, 5);
      KeShadowConsumer consumer = h.consumer();
      consumer.drainToQuiescence(500, 5);
      assertThat(h.cursor().halted()).isTrue();
      assertThat(h.cursor().appliedSequence()).isEqualTo(2);

      // nothing missing: the snapshot at the applied sequence only verifies what the mirror holds
      AuthoringBackfillService.BackfillResult run = h.rebackfill(snapshot, "w5h-rebackfill-ack");
      assertThat(run.outcome()).isEqualTo(AuthoringBackfillService.Outcome.COMPLETED);
      assertThat(run.rowsInserted()).isZero();
      KeShadowResult resumed = consumer.drainToQuiescence(500, 10);
      assertThat(resumed.incidents()).isZero();
      assertThat(resumed.applied()).isEqualTo(3);
      assertThat(h.cursor().appliedSequence()).isEqualTo(5);
      assertThat(h.count(KeShadowSchema.PARITY_INCIDENT)).isEqualTo(1);
    }
  }

  @Test
  void a_newer_backfill_below_the_applied_sequence_never_rebases() {
    KeShadowSnapshot snapshot = KeShadowSnapshot.w5g2At(3).get(3);
    try (KeShadowHarness h = KeShadowHarness.w5g2()) {
      h.publishRange(1, 5);
      KeShadowConsumer consumer = h.consumer();
      assertThat(consumer.drainToQuiescence(500, 5).applied()).isEqualTo(5);
      // the highest watermark, yet below the applied sequence (the insert-only run cannot see the newer rows: it completes)
      assertThat(h.rebackfill(snapshot, "w5h-older-snapshot").outcome()).isEqualTo(AuthoringBackfillService.Outcome.COMPLETED);
      h.publishRange(6, 7);
      KeShadowResult refused = consumer.drainOnce(500);
      assertThat(refused.notReady()).isTrue();
      assertThat(refused.applied()).isZero();
      KeShadowCursor cursor = h.cursor();
      assertThat(cursor.baseRunKey()).isEqualTo(KeShadowHarness.BASELINE_RUN);
      assertThat(cursor.appliedSequence()).isEqualTo(5);
      assertThat(cursor.rebaseCount()).isZero();
    }
  }
}

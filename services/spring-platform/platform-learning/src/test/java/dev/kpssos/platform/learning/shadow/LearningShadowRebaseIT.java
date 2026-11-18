package dev.kpssos.platform.learning.shadow;

import static org.assertj.core.api.Assertions.assertThat;

import dev.kpssos.platform.learning.port.LearnerBaseline;
import dev.kpssos.platform.learning.port.StreamWatermark;
import dev.kpssos.platform.learning.store.LearningDataset;
import dev.kpssos.platform.learning.store.ShadowCursorStore;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/**
 * W7-F — cursor rebase after a re-baseline (WAVE7_EXECUTION_BRIEF §1 C24, §2 T5, §4 W7-F "LearningShadowRebaseIT"): a
 * halted learner stream resumes only after W7-E's REAL {@code rebaselineUser} writes a newer completed checkpoint; the
 * consumer re-opens the stream ({@code learning_shadow_open_cursor} rebases it onto the new watermark), re-scans the
 * backbone and applies only the facts above it. A checkpoint below the applied sequence is refused (LS002) and the
 * stream stays not ready.
 */
class LearningShadowRebaseIT {

  @Test
  void aHaltedStreamResumesAboveTheWatermarkOfARealRebaseline() {
    try (LearningShadowHarness h = LearningShadowHarness.ready()) {
      UUID u = UUID.randomUUID();
      h.completeBackfill("w7f-run-1", u, 0);
      LearningShadowConsumer c = h.consumer();
      LearnerBaseline.StudySessionRow s1 =
          new LearnerBaseline.StudySessionRow(UUID.randomUUID(), "2026-11-10", "matematik", "x", null, 4, 2, 1, 1, 30, "kaynak", LearningFacts.CREATED);
      LearnerBaseline.StudySessionRow s3 =
          new LearnerBaseline.StudySessionRow(UUID.randomUUID(), "2026-11-12", "matematik", "y", null, 6, 3, 2, 1, null, null, LearningFacts.CREATED);
      // fact 2 contradicts the mirror (a tombstone of an item it never held): the stream halts there
      h.publish(
          LegacyRowFacts.fact(u, 1, s1),
          LearningFacts.srItemDeleted(u, 2, UUID.randomUUID()),
          LegacyRowFacts.fact(u, 3, s3));
      c.drainToQuiescence(500, 10);
      assertThat(h.cursor(u).status()).isEqualTo(ShadowCursorStore.CursorStatus.HALTED);
      assertThat(h.cursor(u).appliedSequence()).isEqualTo(1);
      assertThat(h.mirror(LearningDataset.STUDY_SESSION, u, s3.id().toString())).isEmpty();

      // the operator re-baselines the learner at watermark 2 (the legacy state after fact 2)
      LegacyRowFacts.FakeBaseline baseline =
          new LegacyRowFacts.FakeBaseline()
              .put(new LearnerBaseline(u, new StreamWatermark(0, 0, 2), List.of(s1), List.of(), List.of(), List.of(), List.of()));
      h.backfillService(baseline).rebaselineUser("w7f-rebase-" + u, u);

      LearningShadowResult resumed = c.drainToQuiescence(500, 10);
      assertThat(resumed.rescanScheduled()).isTrue();
      assertThat(resumed.applied()).isEqualTo(1);
      ShadowCursorStore.CursorRow cursor = h.cursor(u);
      assertThat(cursor.status()).isEqualTo(ShadowCursorStore.CursorStatus.OPEN);
      assertThat(cursor.baseRunKey()).isEqualTo("w7f-rebase-" + u);
      assertThat(cursor.baseWatermark()).isEqualTo(2);
      assertThat(cursor.appliedSequence()).isEqualTo(3);
      assertThat(cursor.rebaseCount()).isEqualTo(1);
      assertThat(h.mirror(LearningDataset.STUDY_SESSION, u, s3.id().toString())).isPresent();
      // the re-baseline restored the raw text of s1; the tail never re-applied fact 1
      assertThat(((dev.kpssos.platform.learning.store.LegacyMirrorStore.StudySession)
                  h.mirror(LearningDataset.STUDY_SESSION, u, s1.id().toString()).orElseThrow())
              .source()
              .raw())
          .isEqualTo("kaynak");
      assertThat(h.incidents(u)).hasSize(1);
    }
  }

  @Test
  void aCheckpointBelowTheAppliedSequenceIsRefusedAndTheStreamStaysNotReady() {
    try (LearningShadowHarness h = LearningShadowHarness.ready()) {
      UUID u = UUID.randomUUID();
      h.completeBackfill("w7f-run-1", u, 0);
      LearningShadowConsumer c = h.consumer();
      for (long seq = 1; seq <= 3; seq++) {
        h.publish(LearningFacts.studySession(u, seq, UUID.randomUUID(), "2026-11-10", "matematik", "x", 1, null));
      }
      assertThat(c.drainToQuiescence(500, 10).applied()).isEqualTo(3);

      // a newer run whose watermark (1) is below the applied sequence (3): open refuses the rebase (LS002)
      h.completeBackfill("w7f-run-old", u, 1);
      h.publish(LearningFacts.studySession(u, 4, UUID.randomUUID(), "2026-11-11", "matematik", "x", 1, null));
      LearningShadowResult r = c.drainToQuiescence(500, 3);
      assertThat(r.applied()).isZero();
      assertThat(r.notReady()).isGreaterThanOrEqualTo(1);
      ShadowCursorStore.CursorRow cursor = h.cursor(u);
      assertThat(cursor.baseRunKey()).isEqualTo("w7f-run-1");
      assertThat(cursor.appliedSequence()).isEqualTo(3);
      assertThat(h.incidents(u)).isEmpty();
    }
  }
}

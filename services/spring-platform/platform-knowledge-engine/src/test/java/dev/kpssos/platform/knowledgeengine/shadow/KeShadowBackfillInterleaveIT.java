package dev.kpssos.platform.knowledgeengine.shadow;

import static org.assertj.core.api.Assertions.assertThat;

import dev.kpssos.platform.knowledgeengine.application.apply.KnowledgeEngineApplyService;
import java.util.concurrent.atomic.AtomicBoolean;
import org.junit.jupiter.api.Test;

/**
 * Real PostgreSQL 17 — the backfill state is re-checked PER FACT ({@code shadow_claim_cursor} and
 * {@code shadow_record_applied} call {@code shadow_require_backfill_settled}), not only when a pass opens the stream: a
 * backfill that starts — or completes — while a pass is running stops that pass at the next fact (KS001 → not ready,
 * nothing of that fact committed, no incident), and the next pass opens / rebases the stream.
 */
class KeShadowBackfillInterleaveIT {

  @Test
  void a_backfill_started_mid_pass_stops_the_pass_and_its_completion_rebases_the_stream() {
    try (KeShadowHarness h = KeShadowHarness.w5g2()) {
      h.publishRange(1, 3);
      KnowledgeEngineApplyService service = h.applyService();
      AtomicBoolean started = new AtomicBoolean();
      KeShadowApplyPort port =
          fact -> {
            if (fact.sequence() == 2 && started.compareAndSet(false, true)) {
              h.startBackfill("w5h-interleave", 1); // committed by the backfill role while fact 2 is being applied
            }
            return service.apply(fact);
          };
      KeShadowConsumer consumer = h.consumer(port, h.store());

      KeShadowResult pass = consumer.drainOnce(500);
      assertThat(pass.applied()).isEqualTo(1);
      assertThat(pass.notReady()).as(pass.toString()).isTrue();
      assertThat(pass.failed()).isZero();
      assertThat(pass.incidents()).isZero();
      assertThat(h.cursor().appliedSequence()).as("fact 2's apply was rolled back with its refused receipt").isEqualTo(1);
      assertThat(h.count(KeShadowSchema.RECEIPT)).isEqualTo(1);
      assertThat(h.count(KeShadowSchema.PARITY_INCIDENT)).isZero();

      // the claim refuses too while the run is in progress (the open refuses first)
      assertThat(consumer.drainOnce(500).notReady()).isTrue();

      h.completeBackfill("w5h-interleave", 1);
      KeShadowResult resumed = consumer.drainToQuiescence(500, 5);
      assertThat(resumed.incidents()).isZero();
      assertThat(resumed.applied()).isEqualTo(2);
      KeShadowCursor cursor = h.cursor();
      assertThat(cursor.baseRunKey()).isEqualTo("w5h-interleave");
      assertThat(cursor.rebaseCount()).isEqualTo(1);
      assertThat(cursor.appliedSequence()).isEqualTo(3);
    }
  }

  @Test
  void a_newer_backfill_completed_mid_pass_stops_the_pass_until_the_stream_is_rebased() {
    try (KeShadowHarness h = KeShadowHarness.w5g2()) {
      h.publishRange(1, 3);
      KnowledgeEngineApplyService service = h.applyService();
      AtomicBoolean completed = new AtomicBoolean();
      KeShadowApplyPort port =
          fact -> {
            if (fact.sequence() == 2 && completed.compareAndSet(false, true)) {
              h.completeBackfill("w5h-newer-mid-pass", 1);
            }
            return service.apply(fact);
          };
      KeShadowConsumer consumer = h.consumer(port, h.store());

      KeShadowResult pass = consumer.drainOnce(500);
      assertThat(pass.applied()).isEqualTo(1);
      assertThat(pass.notReady()).isTrue();
      assertThat(h.cursor().baseRunKey()).isEqualTo(KeShadowHarness.BASELINE_RUN);
      assertThat(h.cursor().appliedSequence()).isEqualTo(1);

      KeShadowResult resumed = consumer.drainToQuiescence(500, 5);
      assertThat(resumed.incidents()).isZero();
      assertThat(resumed.applied()).isEqualTo(2);
      assertThat(h.cursor().baseRunKey()).isEqualTo("w5h-newer-mid-pass");
      assertThat(h.cursor().appliedSequence()).isEqualTo(3);
    }
  }
}

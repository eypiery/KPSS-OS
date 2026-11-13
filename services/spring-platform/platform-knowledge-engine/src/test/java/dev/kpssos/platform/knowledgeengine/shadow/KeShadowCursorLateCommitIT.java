package dev.kpssos.platform.knowledgeengine.shadow;

import static org.assertj.core.api.Assertions.assertThat;

import java.sql.Connection;
import org.junit.jupiter.api.Test;

/**
 * Real PostgreSQL 17 — the backbone visibility horizon (the Account {@code CursorLateCommitIT} precedent): a fact whose
 * backbone transaction started first but commits last is never overtaken nor permanently skipped; while it is in flight
 * the consumer reads nothing past it and the backlog is truthful; a batch size of 1 never skips a position.
 */
class KeShadowCursorLateCommitIT {

  @Test
  void a_fact_committed_late_by_an_earlier_backbone_transaction_is_applied_first_and_never_skipped() throws Exception {
    try (KeShadowHarness h = KeShadowHarness.w5g2()) {
      KeShadowConsumer consumer = h.consumer();
      Connection t1 = h.holdOpen(h.texts.get(0)); // sequence 1: the LOWEST append_xid, still open
      h.publishSequences(2); // sequence 2: a later append_xid, committed now

      KeShadowResult blocked = consumer.drainOnce(10);
      assertThat(blocked.examined()).as("nothing crosses an in-flight earlier backbone transaction").isZero();
      assertThat(consumer.backlog()).as("the committed sequence 2 is owed").isGreaterThanOrEqualTo(1);
      assertThat(h.cursor().appliedSequence()).isZero();
      assertThat(h.count(KeShadowSchema.PARITY_INCIDENT)).as("no gap is ever reported for a not-yet-settled fact").isZero();

      t1.commit();
      t1.close();

      KeShadowResult drained = consumer.drainToQuiescence(10, 10);
      assertThat(drained.incidents()).isZero();
      assertThat(drained.applied()).isEqualTo(2);
      assertThat(h.cursor().appliedSequence()).isEqualTo(2);
      assertThat(consumer.backlog()).isZero();
    }
  }

  @Test
  void a_batch_size_of_one_never_skips_a_position() {
    try (KeShadowHarness h = KeShadowHarness.w5g2()) {
      h.publishRange(1, 6);
      KeShadowConsumer consumer = h.consumer();
      for (int i = 1; i <= 6; i++) {
        KeShadowResult pass = consumer.drainOnce(1);
        assertThat(pass.applied()).as("pass " + i).isEqualTo(1);
        assertThat(pass.appliedSequence()).isEqualTo(i);
      }
      assertThat(consumer.drainOnce(1).examined()).isZero();
      assertThat(consumer.backlog()).isZero();
    }
  }
}

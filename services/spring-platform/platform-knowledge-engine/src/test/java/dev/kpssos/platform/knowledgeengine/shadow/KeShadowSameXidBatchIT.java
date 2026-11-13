package dev.kpssos.platform.knowledgeengine.shadow;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.kpssos.platform.knowledgeengine.application.graph.LegacyMutationFact;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/**
 * Real PostgreSQL 17 — several facts written by ONE backbone transaction share one {@code append_xid} and are ordered by
 * the random {@code event_id} on the backbone (the Account {@code SameXidBatchIT} precedent). The consumer applies them
 * in FACT-SEQUENCE order, a page boundary inside the transaction never strands a sibling (the reader completes the
 * transaction), and nothing is skipped or halted. One poll returns at most {@code MAX_BATCH} rows in total: a transaction
 * whose completion would exceed it is left whole for the next poll, and a single transaction above it fails closed.
 */
class KeShadowSameXidBatchIT {

  @Test
  void facts_of_one_backbone_transaction_are_applied_in_sequence_order_even_across_a_page_boundary() throws Exception {
    try (KeShadowHarness h = KeShadowHarness.w5g2()) {
      h.publishRange(1, 2);
      // sequences 3..8 in ONE backbone transaction, published in reverse
      List<String> group = new ArrayList<>();
      for (int s = 8; s >= 3; s--) {
        group.add(h.texts.get(s - 1));
      }
      // precondition: the keyset (event_id) order inside the transaction is NOT the sequence order
      List<LegacyMutationFact> byEventId =
          group.stream().map(LegacyMutationFact::parse).sorted(Comparator.comparing(f -> UUID.fromString(f.eventId()))).toList();
      assertThat(byEventId.stream().map(LegacyMutationFact::sequence).toList()).isNotEqualTo(List.of(3L, 4L, 5L, 6L, 7L, 8L));
      h.publishInOneTransaction(group);
      h.publishRange(9, 10);

      KeShadowConsumer consumer = h.consumer();
      KeShadowResult first = consumer.drainOnce(3); // the page ends inside the 6-row transaction
      assertThat(first.incidents()).as(first.toString()).isZero();
      assertThat(first.examined()).as("the reader completed the backbone transaction").isEqualTo(8);
      assertThat(first.applied()).isEqualTo(8);
      assertThat(h.cursor().appliedSequence()).isEqualTo(8);

      KeShadowResult rest = consumer.drainToQuiescence(3, 10);
      assertThat(rest.applied()).isEqualTo(2);
      assertThat(rest.incidents()).isZero();
      assertThat(h.cursor().appliedSequence()).isEqualTo(10);
      assertThat(consumer.backlog()).isZero();
      List<Long> order =
          h.owner().sql("SELECT sequence FROM knowledge_engine.knowledge_engine_shadow_receipt ORDER BY consumed_at, sequence").query(Long.class).list();
      assertThat(order).containsExactly(1L, 2L, 3L, 4L, 5L, 6L, 7L, 8L, 9L, 10L);
    }
  }

  @Test
  void a_batch_size_of_one_inside_a_shared_transaction_strands_no_sibling() throws Exception {
    try (KeShadowHarness h = KeShadowHarness.w5g2()) {
      h.publishInOneTransaction(List.of(h.texts.get(2), h.texts.get(0), h.texts.get(1)));
      KeShadowConsumer consumer = h.consumer();
      KeShadowResult pass = consumer.drainOnce(1);
      assertThat(pass.applied()).isEqualTo(3);
      assertThat(pass.incidents()).isZero();
      assertThat(consumer.drainOnce(1).examined()).isZero();
      assertThat(h.cursor().appliedSequence()).isEqualTo(3);
    }
  }

  @Test
  void a_poll_stays_within_max_batch_and_leaves_an_over_budget_transaction_whole_for_the_next_poll() throws Exception {
    try (KeShadowHarness h = KeShadowHarness.w5g2()) {
      h.publishRaw(UUID.randomUUID().toString(), "{\"raw\":\"a\"}");
      h.publishRaw(UUID.randomUUID().toString(), "{\"raw\":\"b\"}");
      h.publishRawInOneTransaction(KeBackboneReader.MAX_BATCH - 1); // 2 + 499 rows > MAX_BATCH
      KeBackboneReader reader = h.reader();

      List<KeBackboneMessage> first = reader.poll(KeBackboneCursor.START, KeBackboneReader.MAX_BATCH);
      assertThat(first).as("the 499-row transaction would push the poll past MAX_BATCH: it is left whole").hasSize(2);
      assertThat(first.get(0).appendXid()).isNotEqualTo(first.get(1).appendXid());

      List<KeBackboneMessage> second = reader.poll(first.get(1).position(), KeBackboneReader.MAX_BATCH);
      assertThat(second).hasSize(KeBackboneReader.MAX_BATCH - 1);
      assertThat(second.stream().map(KeBackboneMessage::appendXid).distinct()).hasSize(1);
      assertThat(reader.poll(second.get(second.size() - 1).position(), KeBackboneReader.MAX_BATCH)).isEmpty();

      // a small batch inside the big transaction still returns it whole (within MAX_BATCH)
      assertThat(reader.poll(first.get(1).position(), 3)).hasSize(KeBackboneReader.MAX_BATCH - 1);
    }
  }

  @Test
  void a_single_transaction_above_max_batch_fails_closed_and_the_consumer_never_advances_past_it() throws Exception {
    try (KeShadowHarness h = KeShadowHarness.w5g2()) {
      h.publishRawInOneTransaction(KeBackboneReader.MAX_BATCH + 1);
      assertThatThrownBy(() -> h.reader().poll(KeBackboneCursor.START, KeBackboneReader.MAX_BATCH))
          .isInstanceOf(KeBackboneTransactionTooLargeException.class);

      KeShadowConsumer consumer = h.consumer();
      KeShadowResult pass = consumer.drainOnce(KeBackboneReader.MAX_BATCH);
      assertThat(pass.failed()).isEqualTo(1);
      assertThat(pass.examined()).isZero();
      assertThat(pass.incidents()).isZero();
      assertThat(consumer.position()).isEqualTo(KeBackboneCursor.START);
      assertThat(h.cursor().appliedSequence()).isZero();
      assertThat(h.count(KeShadowSchema.RECEIPT)).isZero();
    }
  }
}

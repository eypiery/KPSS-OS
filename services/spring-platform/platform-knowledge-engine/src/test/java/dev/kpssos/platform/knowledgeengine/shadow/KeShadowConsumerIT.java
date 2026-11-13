package dev.kpssos.platform.knowledgeengine.shadow;

import static org.assertj.core.api.Assertions.assertThat;

import dev.kpssos.contracts.generated.KeAuthoringOp;
import dev.kpssos.platform.knowledgeengine.application.apply.KnowledgeEngineApplyService;
import dev.kpssos.platform.knowledgeengine.application.graph.LegacyMutationFact;
import java.util.ArrayList;
import java.util.EnumSet;
import java.util.List;
import java.util.Set;
import java.util.concurrent.Callable;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;

/**
 * Real PostgreSQL 17 — the W5-H shadow consumer end to end over the REAL W5-G2 Core fact corpus (all ten review /
 * validation / governance ops, the graph ops of their scenario, three unresolved-actor facts) published to a REAL
 * platform backbone the way the W5-E relay publishes it: every fact is applied through {@link KnowledgeEngineApplyService}
 * in strict sequence order, receipted in the same transaction, the cursor advances to the last sequence, the mirror ends
 * equal to Core's recorded end state row for row, the unresolved-actor facts are applied AND counted (brief §7 W3-4),
 * redelivery after a restart is a no-op, two concurrent consumers never apply a fact twice, and the stream does not open
 * before a backfill completes.
 */
class KeShadowConsumerIT {

  private static final Set<KeAuthoringOp> UNGATED = EnumSet.of(KeAuthoringOp.ValidationRun, KeAuthoringOp.ReviewAssertExit, KeAuthoringOp.GovernanceRecordAuditLog);

  @Test
  void the_whole_corpus_is_applied_in_order_receipted_and_reproduces_the_core_end_state() {
    try (KeShadowHarness h = KeShadowHarness.w5g2()) {
      int n = h.facts.size();
      assertThat(h.facts.stream().map(LegacyMutationFact::op).distinct().toList()).containsAll(KnowledgeEngineApplyService.reviewAndGovernanceOps());
      long unresolvedInCorpus = h.facts.stream().filter(f -> "unresolved".equals(f.actorSource())).count();
      assertThat(unresolvedInCorpus).isEqualTo(3);
      h.publish(h.texts);

      KeShadowConsumer consumer = h.consumer();
      assertThat(consumer.backlog()).isEqualTo(n);
      KeShadowResult result = consumer.drainToQuiescence(5, 50);

      assertThat(result.incidents()).as(result.toString()).isZero();
      assertThat(result.failed()).isZero();
      assertThat(result.streamHalted()).isFalse();
      assertThat(result.applied()).isEqualTo(n);
      assertThat(result.actorUnresolved()).isEqualTo(3);
      assertThat(result.appliedSequence()).isEqualTo(n);
      assertThat(consumer.backlog()).isZero();

      KeShadowCursor cursor = h.cursor();
      assertThat(cursor.status()).isEqualTo(KeShadowCursor.ACTIVE);
      assertThat(cursor.baseRunKey()).isEqualTo(KeShadowHarness.BASELINE_RUN);
      assertThat(cursor.baseWatermark()).isZero();
      assertThat(cursor.appliedSequence()).isEqualTo(n);
      assertThat(cursor.lastEventId().toString()).isEqualTo(h.facts.get(n - 1).eventId());
      assertThat(cursor.appliedCount()).isEqualTo(n);
      assertThat(cursor.unresolvedActorCount()).isEqualTo(3);

      // one receipt per fact, in sequence, with the exact effect counts; the unresolved ones flagged
      assertThat(h.count(KeShadowSchema.RECEIPT)).isEqualTo(n);
      List<Long> sequences =
          h.owner().sql("SELECT sequence FROM knowledge_engine.knowledge_engine_shadow_receipt ORDER BY sequence").query(Long.class).list();
      assertThat(sequences).hasSize(n).first().isEqualTo(1L);
      assertThat(sequences.get(n - 1)).isEqualTo((long) n);
      for (LegacyMutationFact fact : h.facts) {
        var row =
            h.owner()
                .sql(
                    "SELECT op, verified_effects, minted_versions, actor_unresolved, payload_digest FROM knowledge_engine.knowledge_engine_shadow_receipt"
                        + " WHERE event_id = ?::uuid")
                .param(fact.eventId())
                .query()
                .singleRow();
        assertThat(row.get("op")).isEqualTo(fact.op().wireValue());
        assertThat(row.get("verified_effects")).isEqualTo(fact.effects().size());
        assertThat(row.get("minted_versions")).isEqualTo(fact.publication() == null ? 0 : 1);
        assertThat(row.get("actor_unresolved")).isEqualTo("unresolved".equals(fact.actorSource()));
        if ("unresolved".equals(fact.actorSource())) {
          assertThat(UNGATED).contains(fact.op());
        }
      }
      assertThat(h.count(KeShadowSchema.PARITY_INCIDENT)).isZero();
      assertThat(h.owner().sql("SELECT count(*)::int FROM knowledge_engine.content_version WHERE origin = 'LEGACY_SHADOW'").query(Integer.class).single())
          .isEqualTo(1);

      // END STATE: the mirror equals Core's recorded end state, row for row
      assertThat(h.mirrorRows()).isEqualTo(h.corpus.finalRows());

      // REDELIVERY after a restart: a fresh consumer re-scans everything — every fact is a receipted duplicate
      KeShadowConsumer restarted = h.consumer();
      KeShadowResult replay = restarted.drainToQuiescence(7, 50);
      assertThat(replay.duplicates()).isEqualTo(n);
      assertThat(replay.applied()).isZero();
      assertThat(replay.incidents()).isZero();
      assertThat(h.count(KeShadowSchema.RECEIPT)).isEqualTo(n);
      assertThat(h.mirrorRows()).isEqualTo(h.corpus.finalRows());

      // and the same consumer, reset, too
      consumer.resetPosition();
      assertThat(consumer.drainToQuiescence(500, 5).duplicates()).isEqualTo(n);
      assertThat(h.cursor().appliedSequence()).isEqualTo(n);
    }
  }

  @Test
  void facts_published_incrementally_are_applied_as_they_settle() {
    try (KeShadowHarness h = KeShadowHarness.w5g2()) {
      KeShadowConsumer consumer = h.consumer();
      assertThat(consumer.drainOnce(10).examined()).isZero();
      assertThat(h.cursor().appliedSequence()).as("the stream opened at the backfill watermark").isZero();
      h.publishRange(1, 4);
      assertThat(consumer.drainOnce(10).applied()).isEqualTo(4);
      h.publishRange(5, 9);
      KeShadowResult second = consumer.drainOnce(2);
      assertThat(second.applied()).isEqualTo(2);
      assertThat(consumer.drainToQuiescence(2, 20).applied()).isEqualTo(3);
      assertThat(h.cursor().appliedSequence()).isEqualTo(9);
      assertThat(consumer.backlog()).isZero();
    }
  }

  @Test
  void the_stream_does_not_open_before_a_backfill_completes_nor_while_one_is_in_progress() {
    try (KeShadowHarness h = KeShadowHarness.w5g2WithoutCheckpoint()) {
      h.publishRange(1, 3);
      KeShadowConsumer consumer = h.consumer();
      KeShadowResult none = consumer.drainOnce(10);
      assertThat(none.notReady()).isTrue();
      assertThat(none.applied()).isZero();
      assertThat(consumer.cursor()).isEmpty();
      assertThat(h.count(KeShadowSchema.RECEIPT)).isZero();

      h.startBackfill("w5h-in-flight", 0);
      assertThat(consumer.drainOnce(10).notReady()).isTrue();
      new dev.kpssos.platform.knowledgeengine.backfill.BackfillCheckpointStore(h.backfill.jdbc()).complete("w5h-in-flight", java.time.Instant.now());

      KeShadowResult opened = consumer.drainToQuiescence(10, 5);
      assertThat(opened.notReady()).isFalse();
      assertThat(opened.applied()).isEqualTo(3);
      assertThat(h.cursor().baseRunKey()).isEqualTo("w5h-in-flight");

      // a backfill started later turns the consumer not-ready again (fail closed while rows are mid-import)
      h.startBackfill("w5h-second", 3);
      h.publishRange(4, 5);
      assertThat(consumer.drainOnce(10).notReady()).isTrue();
      assertThat(h.cursor().appliedSequence()).isEqualTo(3);
    }
  }

  @Test
  void two_concurrent_consumers_never_apply_a_fact_twice() throws Exception {
    try (KeShadowHarness h = KeShadowHarness.w5g2()) {
      h.publish(h.texts);
      int n = h.facts.size();
      ExecutorService pool = Executors.newFixedThreadPool(2);
      try {
        List<Callable<KeShadowResult>> drains = new ArrayList<>();
        for (int i = 0; i < 2; i++) {
          KeShadowConsumer c = h.consumer();
          drains.add(() -> c.drainToQuiescence(3, 100));
        }
        List<Future<KeShadowResult>> results = pool.invokeAll(drains, 5, TimeUnit.MINUTES);
        int applied = 0;
        int duplicates = 0;
        for (Future<KeShadowResult> f : results) {
          KeShadowResult r = f.get();
          assertThat(r.incidents()).as(r.toString()).isZero();
          assertThat(r.failed()).as(r.toString()).isZero();
          applied += r.applied();
          duplicates += r.duplicates();
        }
        assertThat(applied).isEqualTo(n);
        assertThat(applied + duplicates).isEqualTo(2 * n);
      } finally {
        pool.shutdownNow();
      }
      assertThat(h.count(KeShadowSchema.RECEIPT)).isEqualTo(n);
      assertThat(h.cursor().appliedSequence()).isEqualTo(n);
      assertThat(h.mirrorRows()).isEqualTo(h.corpus.finalRows());
    }
  }
}

package dev.kpssos.platform.knowledgeengine.shadow;

import static org.assertj.core.api.Assertions.assertThat;

import dev.kpssos.contracts.generated.KeAuthoringTable;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.Test;

/**
 * Real PostgreSQL 17 — the crash / retry matrix. A failure at any point of the per-fact transaction (before the claim,
 * after the apply but before the receipt, after the receipt but before the commit) commits NOTHING of that fact: no
 * mirror row, no receipt, no cursor advance, no incident. The pass stops before the fact, a later pass applies it exactly
 * once, and a post-commit replay is a no-op.
 */
class KeShadowCrashRetryIT {

  /** Which store call fails once, and whether it fails before or after delegating. */
  private enum Fault {
    CLAIM_BEFORE,
    RECORD_APPLIED_BEFORE,
    RECORD_APPLIED_AFTER
  }

  private static final class FlakyStore implements KeShadowStore {
    private final KeShadowStore delegate;
    private final Fault fault;
    private final long failAtSequence;
    final AtomicInteger thrown = new AtomicInteger();

    FlakyStore(KeShadowStore delegate, Fault fault, long failAtSequence) {
      this.delegate = delegate;
      this.fault = fault;
      this.failAtSequence = failAtSequence;
    }

    private void maybeFail(Fault at, long sequence) {
      if (fault == at && sequence == failAtSequence && thrown.getAndIncrement() == 0) {
        throw new IllegalStateException("synthetic crash at " + at);
      }
    }

    @Override
    public KeShadowCursor open(ShadowConsumerName consumer, String streamKey) {
      return delegate.open(consumer, streamKey);
    }

    @Override
    public KeShadowCursor claim(ShadowConsumerName consumer, String streamKey) {
      KeShadowCursor current = delegate.find(consumer, streamKey).orElseThrow();
      maybeFail(Fault.CLAIM_BEFORE, current.appliedSequence() + 1);
      return delegate.claim(consumer, streamKey);
    }

    @Override
    public Optional<KeShadowCursor> find(ShadowConsumerName consumer, String streamKey) {
      return delegate.find(consumer, streamKey);
    }

    @Override
    public Optional<Receipt> receiptByEventId(ShadowConsumerName consumer, UUID eventId) {
      return delegate.receiptByEventId(consumer, eventId);
    }

    @Override
    public Optional<Receipt> receiptBySequence(ShadowConsumerName consumer, String streamKey, long sequence) {
      return delegate.receiptBySequence(consumer, streamKey, sequence);
    }

    @Override
    public boolean incidentRecorded(ShadowConsumerName consumer, UUID eventId, KeShadowIncidentKind kind) {
      return delegate.incidentRecorded(consumer, eventId, kind);
    }

    @Override
    public void recordApplied(ShadowConsumerName consumer, String streamKey, AppliedFact fact) {
      maybeFail(Fault.RECORD_APPLIED_BEFORE, fact.sequence());
      delegate.recordApplied(consumer, streamKey, fact);
      maybeFail(Fault.RECORD_APPLIED_AFTER, fact.sequence());
    }

    @Override
    public UUID recordIncident(ShadowConsumerName consumer, String streamKey, IncidentRecord incident) {
      return delegate.recordIncident(consumer, streamKey, incident);
    }
  }

  @Test
  void a_crash_before_the_claim_commits_nothing_and_a_retry_applies_once() {
    crashThenRetry(Fault.CLAIM_BEFORE);
  }

  @Test
  void a_crash_after_the_apply_before_the_receipt_rolls_the_apply_back() {
    crashThenRetry(Fault.RECORD_APPLIED_BEFORE);
  }

  @Test
  void a_crash_after_the_receipt_before_the_commit_rolls_receipt_and_apply_back() {
    crashThenRetry(Fault.RECORD_APPLIED_AFTER);
  }

  private static void crashThenRetry(Fault fault) {
    try (KeShadowHarness h = KeShadowHarness.w5g2()) {
      int n = h.facts.size();
      int crashAt = 9; // block.promote_update_version: a publishing fact (mirror rows, content_version, outbox row)
      assertThat(h.facts.get(crashAt - 1).publication()).isNotNull();
      h.publish(h.texts);

      FlakyStore flaky = new FlakyStore(h.store(), fault, crashAt);
      KeShadowConsumer consumer = h.consumer(KeShadowApplyPort.of(h.applyService()), flaky);

      Map<KeAuthoringTable, Map<String, String>> before = null;
      KeShadowResult first = consumer.drainOnce(500);
      assertThat(flaky.thrown.get()).isEqualTo(1);
      assertThat(first.failed()).isEqualTo(1);
      assertThat(first.applied()).isEqualTo(crashAt - 1);
      assertThat(first.incidents()).isZero();
      assertThat(first.streamHalted()).as("a transient failure never halts the stream").isFalse();

      // nothing of the crashed fact was committed
      KeShadowCursor cursor = h.cursor();
      assertThat(cursor.appliedSequence()).isEqualTo(crashAt - 1);
      assertThat(cursor.status()).isEqualTo(KeShadowCursor.ACTIVE);
      assertThat(h.count(KeShadowSchema.RECEIPT)).isEqualTo(crashAt - 1);
      assertThat(h.count(KeShadowSchema.PARITY_INCIDENT)).isZero();
      assertThat(h.owner().sql("SELECT count(*)::int FROM knowledge_engine.content_version WHERE origin = 'LEGACY_SHADOW'").query(Integer.class).single())
          .isZero();
      before = h.mirrorRows();

      // the position did not pass the crashed fact: a retry applies it (exactly once) and the rest
      KeShadowResult retry = consumer.drainToQuiescence(500, 10);
      assertThat(retry.incidents()).isZero();
      assertThat(retry.failed()).isZero();
      assertThat(retry.applied()).isEqualTo(n - (crashAt - 1));
      assertThat(h.cursor().appliedSequence()).isEqualTo(n);
      assertThat(h.count(KeShadowSchema.RECEIPT)).isEqualTo(n);
      assertThat(h.owner().sql("SELECT count(*)::int FROM knowledge_engine.content_version WHERE origin = 'LEGACY_SHADOW'").query(Integer.class).single())
          .isEqualTo(1);
      assertThat(h.mirrorRows()).isNotEqualTo(before).isEqualTo(h.corpus.finalRows());

      // a post-commit "crash" (restart) replays everything as duplicates
      KeShadowResult replay = h.consumer().drainToQuiescence(500, 5);
      assertThat(replay.duplicates()).isEqualTo(n);
      assertThat(replay.applied()).isZero();
      assertThat(h.mirrorRows()).isEqualTo(h.corpus.finalRows());
    }
  }
}

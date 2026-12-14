package dev.kpssos.platform.assessment.pinning;

import static dev.kpssos.platform.assessment.pinning.PinningFakes.envelope;
import static dev.kpssos.platform.assessment.pinning.PinningFakes.hash;
import static dev.kpssos.platform.assessment.pinning.PinningFakes.message;
import static dev.kpssos.platform.assessment.pinning.PinningFakes.uuid;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.node.ObjectNode;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.Test;

/**
 * W9-S (WAVE9_EXECUTION_BRIEF §2.1 T5, §4 W9-S) — the pinning consumer's rules on in-memory fakes: dedupe by
 * {@code questionVersionId} (never {@code eventId}), cursor movement per WHOLE backbone transaction, and fail-closed
 * halts (one durable incident, nothing pinned, cursor kept) for every refusal.
 */
class QuestionPinningConsumerTest {

  private final PinningFakes.FakeBackbone backbone = new PinningFakes.FakeBackbone();
  private final PinningFakes.FakeLedger ledger = new PinningFakes.FakeLedger();
  private final PinningFakes.FakeSupplier supplier = new PinningFakes.FakeSupplier();
  private final AtomicInteger incidentSeq = new AtomicInteger();
  private final Clock clock = Clock.fixed(Instant.parse("2026-11-20T00:00:00Z"), ZoneOffset.UTC);

  private QuestionPinningConsumer consumer() {
    return new QuestionPinningConsumer(
        backbone, ledger, supplier, PinningFakes.JSON, clock, () -> uuid(800 + incidentSeq.incrementAndGet()),
        QuestionPinningConsumer.CONSUMER_KEY, QuestionPinningConsumer.DEFAULT_BATCH);
  }

  /** Version n: id uuid(n), question uuid(100+n), sequence 1, hash hash("v"+n), key uuid(500+n); one row at xid. */
  private UUID publish(int n, long xid, UUID eventId) {
    UUID qv = uuid(n);
    supplier.know(qv, uuid(100 + n), 1, hash("v" + n), uuid(500 + n));
    backbone.rows.add(message(eventId, xid, envelope(eventId, qv, uuid(100 + n), 1, hash("v" + n))));
    return qv;
  }

  @Test
  void pinsEveryNewVersionAndAdvancesTheCursorToTheLastTransaction() {
    publish(1, 10, uuid(201));
    publish(2, 11, uuid(202));
    publish(3, 12, uuid(203));

    PinningPassResult r = consumer().runOnce();

    assertThat(r).isEqualTo(new PinningPassResult(3, 3, 0, 12, false, null));
    assertThat(ledger.pinned).containsOnlyKeys(uuid(1), uuid(2), uuid(3));
    assertThat(ledger.gradingKeys).containsEntry(uuid(2), uuid(502));
    assertThat(ledger.cursors).containsEntry(QuestionPinningConsumer.CONSUMER_KEY, 12L);
    assertThat(ledger.incidents).isEmpty();
  }

  @Test
  void aRedeliveryUnderANewEventIdWritesNothingButMovesTheCursor() {
    publish(1, 10, uuid(201));
    QuestionPinningConsumer c = consumer();
    c.runOnce();
    int suppliesBefore = supplier.calls;
    // same version, same hash, NEW event id, later transaction
    backbone.rows.add(message(uuid(299), 20, envelope(uuid(299), uuid(1), uuid(101), 1, hash("v1"))));

    PinningPassResult r = c.runOnce();

    assertThat(r).isEqualTo(new PinningPassResult(1, 0, 1, 20, false, null));
    assertThat(ledger.pinned).hasSize(1);
    assertThat(supplier.calls).as("dedupe is decided before any derivation").isEqualTo(suppliesBefore);
  }

  @Test
  void theCursorMovesOnlyAtTheLastRowOfABackboneTransaction() {
    publish(1, 10, uuid(201));
    publish(2, 10, uuid(202));
    // the second row of xid 10 is refused: the first row is pinned, but the cursor stays before xid 10
    supplier.known.remove(uuid(2));

    PinningPassResult r = consumer().runOnce();

    assertThat(r.halted()).isTrue();
    assertThat(r.incident()).isEqualTo(PinningIncidentCode.QUESTION_VERSION_NOT_FOUND);
    assertThat(ledger.pinned).containsOnlyKeys(uuid(1));
    assertThat(ledger.cursors).containsEntry(QuestionPinningConsumer.CONSUMER_KEY, 0L);

    // a restarted consumer re-reads xid 10 whole; the pinned first row is absorbed by the dedupe
    supplier.know(uuid(2), uuid(102), 1, hash("v2"), uuid(502));
    PinningPassResult again = consumer().runOnce();
    assertThat(again).isEqualTo(new PinningPassResult(2, 1, 1, 10, false, null));
  }

  @Test
  void aSupplierHashMismatchRaisesOneIncidentPinsNothingAndHalts() {
    publish(1, 10, uuid(201));
    publish(2, 11, uuid(202));
    supplier.refuseAll = new PinnableQuestionSupplier.Refused(PinningIncidentCode.CONTENT_HASH_MISMATCH, "mismatch");
    QuestionPinningConsumer c = consumer();

    PinningPassResult r = c.runOnce();

    assertThat(r).isEqualTo(new PinningPassResult(1, 0, 0, 0, true, PinningIncidentCode.CONTENT_HASH_MISMATCH));
    assertThat(ledger.pinned).isEmpty();
    assertThat(ledger.gradingKeys).isEmpty();
    assertThat(ledger.incidents).singleElement().satisfies(i -> {
      assertThat(i.code()).isEqualTo(PinningIncidentCode.CONTENT_HASH_MISMATCH);
      assertThat(i.questionVersionId()).isEqualTo(uuid(1));
      assertThat(i.eventId()).isEqualTo(uuid(201).toString());
    });
    // halted: no further poll, no second incident
    supplier.refuseAll = null;
    assertThat(c.runOnce()).isEqualTo(PinningPassResult.haltedAlready(0, PinningIncidentCode.CONTENT_HASH_MISMATCH));
    assertThat(c.haltedOn()).contains(PinningIncidentCode.CONTENT_HASH_MISMATCH);
    assertThat(ledger.incidents).hasSize(1);
    assertThat(ledger.pinned).isEmpty();
  }

  @Test
  void anUnconfiguredSecureReaderIsSecureReaderUnavailableWithZeroRows() {
    publish(1, 10, uuid(201));
    supplier.refuseAll = new PinnableQuestionSupplier.Refused(PinningIncidentCode.SECURE_READER_UNAVAILABLE, "no secure reader");

    PinningPassResult r = consumer().runOnce();

    assertThat(r.incident()).isEqualTo(PinningIncidentCode.SECURE_READER_UNAVAILABLE);
    assertThat(ledger.pinned).isEmpty();
    assertThat(ledger.incidents).extracting(PinIncident::code).containsExactly(PinningIncidentCode.SECURE_READER_UNAVAILABLE);
  }

  @Test
  void theConsumerReChecksTheSuppliedHashAndIdentityBeforeAnyWrite() {
    publish(1, 10, uuid(201));
    // a supplier that (wrongly) returns a copy under another hash is still refused by the consumer
    supplier.know(uuid(1), uuid(101), 1, hash("tampered"), uuid(501));
    PinningPassResult r = consumer().runOnce();
    assertThat(r.incident()).isEqualTo(PinningIncidentCode.CONTENT_HASH_MISMATCH);
    assertThat(ledger.pinned).isEmpty();

    ledger.incidents.clear();
    supplier.know(uuid(1), uuid(777), 1, hash("v1"), uuid(501));
    PinningPassResult wrongQuestion = consumer().runOnce();
    assertThat(wrongQuestion.incident()).isEqualTo(PinningIncidentCode.IDENTITY_MISMATCH);
    assertThat(ledger.pinned).isEmpty();
  }

  @Test
  void aPinnedVersionUnderAnotherHashIsAConflictNotADedupe() {
    publish(1, 10, uuid(201));
    QuestionPinningConsumer c = consumer();
    c.runOnce();
    backbone.rows.add(message(uuid(299), 20, envelope(uuid(299), uuid(1), uuid(101), 1, hash("other"))));

    PinningPassResult r = c.runOnce();

    assertThat(r.incident()).isEqualTo(PinningIncidentCode.PINNED_HASH_CONFLICT);
    assertThat(r.cursor()).isEqualTo(10);
    assertThat(ledger.cursors).containsEntry(QuestionPinningConsumer.CONSUMER_KEY, 10L);
    assertThat(ledger.pinned.get(uuid(1)).contentHash()).isEqualTo(hash("v1"));
  }

  @Test
  void aConcurrentWriterUnderTheSameHashIsADedupeAndUnderAnotherHashIsAConflict() {
    publish(1, 10, uuid(201));
    ledger.racer = id -> hash("v1");
    PinningPassResult same = consumer().runOnce();
    assertThat(same).isEqualTo(new PinningPassResult(1, 0, 1, 10, false, null));

    PinningFakes.FakeLedger fresh = new PinningFakes.FakeLedger();
    fresh.racer = id -> hash("racer");
    QuestionPinningConsumer c =
        new QuestionPinningConsumer(backbone, fresh, supplier, PinningFakes.JSON, clock, UUID::randomUUID, "k", 10);
    PinningPassResult conflict = c.runOnce();
    assertThat(conflict.incident()).isEqualTo(PinningIncidentCode.PINNED_HASH_CONFLICT);
    assertThat(fresh.cursors).as("the cursor never moves past a conflicting row").containsEntry("k", 0L);
  }

  @Test
  void aMalformedEnvelopeIsAnInvalidEventIncident() {
    ObjectNode broken = envelope(uuid(201), uuid(1), uuid(101), 1, hash("v1"));
    ((ObjectNode) broken.get("payload")).put("contentHash", "NOT-A-HASH");
    backbone.rows.add(message(uuid(201), 10, broken));

    PinningPassResult r = consumer().runOnce();

    assertThat(r.incident()).isEqualTo(PinningIncidentCode.INVALID_EVENT);
    assertThat(ledger.incidents).singleElement().satisfies(i -> {
      assertThat(i.questionVersionId()).isNull();
      assertThat(i.eventId()).isEqualTo(uuid(201).toString());
    });
    assertThat(supplier.calls).isZero();
  }

  @Test
  void anOversizedBackboneTransactionIsAnIncidentAndAHalt() {
    backbone.failNext = new PinningBackboneTransactionTooLargeException(42, uuid(242).toString(), PinningBackboneReader.MAX_BATCH);

    PinningPassResult r = consumer().runOnce();

    assertThat(r.incident()).isEqualTo(PinningIncidentCode.BACKBONE_TRANSACTION_TOO_LARGE);
    assertThat(ledger.incidents).singleElement().satisfies(i -> {
      assertThat(i.eventId()).isEqualTo(uuid(242).toString());
      assertThat(i.questionVersionId()).isNull();
    });
  }

  @Test
  void anInfrastructureErrorPropagatesWithoutAnIncidentOrAHalt() {
    backbone.failNext = new IllegalStateException("backbone down");
    QuestionPinningConsumer c = consumer();

    assertThatThrownBy(c::runOnce).isInstanceOf(IllegalStateException.class);
    assertThat(c.halted()).isFalse();
    assertThat(ledger.incidents).isEmpty();

    publish(1, 10, uuid(201));
    assertThat(c.runOnce().pinned()).isEqualTo(1);
  }

  @Test
  void anUnreachableSupplierSourceIsRetriedWithoutAnIncidentOrAHalt() {
    publish(1, 10, uuid(201));
    publish(2, 11, uuid(202));
    AtomicBoolean qbDown = new AtomicBoolean(false);
    PinnableQuestionSupplier flaky = event -> {
      if (qbDown.get() && event.questionVersionId().equals(uuid(2))) {
        throw new PinnableQuestionSupplierUnavailableException("the question bank is unreachable: X", new RuntimeException());
      }
      return supplier.supply(event);
    };
    QuestionPinningConsumer c = new QuestionPinningConsumer(
        backbone, ledger, flaky, PinningFakes.JSON, clock, UUID::randomUUID, QuestionPinningConsumer.CONSUMER_KEY, 10);
    qbDown.set(true);

    assertThatThrownBy(c::runOnce).isInstanceOf(PinnableQuestionSupplierUnavailableException.class);
    assertThat(c.halted()).isFalse();
    assertThat(ledger.incidents).isEmpty();
    assertThat(ledger.pinned).containsOnlyKeys(uuid(1));
    assertThat(ledger.cursors).as("the cursor stays before the failing transaction").containsEntry(QuestionPinningConsumer.CONSUMER_KEY, 10L);

    qbDown.set(false);
    PinningPassResult r = c.runOnce();
    assertThat(r).isEqualTo(new PinningPassResult(1, 1, 0, 11, false, null));
    assertThat(ledger.pinned).containsOnlyKeys(uuid(1), uuid(2));
    assertThat(ledger.incidents).isEmpty();
  }

  @Test
  void aSupplierThatThrowsIsADerivationFailedIncident() {
    publish(1, 10, uuid(201));
    PinnableQuestionSupplier throwing = event -> {
      throw new IllegalStateException("boom");
    };
    QuestionPinningConsumer c =
        new QuestionPinningConsumer(backbone, ledger, throwing, PinningFakes.JSON, clock, UUID::randomUUID, "k", 10);

    PinningPassResult r = c.runOnce();

    assertThat(r.incident()).isEqualTo(PinningIncidentCode.DERIVATION_FAILED);
    assertThat(ledger.incidents.get(0).detail()).doesNotContain("boom").contains("IllegalStateException");
    assertThat(ledger.pinned).isEmpty();
  }
}

package dev.kpssos.platform.assessment.pinning;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.Clock;
import java.util.ArrayList;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;
import java.util.function.Supplier;

/**
 * The Assessment question-pinning consumer (WAVE9_EXECUTION_BRIEF §2.1 T5 = the D-W9-2 transport, §4 W9-S). It reads
 * {@code question_bank.question_version.published} v1 rows from the platform event backbone (relayed there by W6-R) and,
 * for each new version, writes the Assessment-owned {@code pinned_question} + {@code grading_key} rows obtained from the
 * {@link PinnableQuestionSupplier} (the in-process Question Bank deriver, behind the composition root).
 *
 * <ul>
 *   <li><b>Dedupe</b> is by {@code questionVersionId}, never by {@code eventId} (WAVE6 C25): a redelivery of a pinned
 *       version under a new event id writes nothing; the same version under ANOTHER content hash is an incident.
 *   <li><b>Cursor</b> = the {@code append_xid} of the last FULLY consumed backbone transaction. It advances, by UPDATE, in
 *       the same transaction that pins the transaction's LAST row (or alone when that row was a redelivery), so a crash
 *       mid-transaction re-reads the whole transaction and the dedupe absorbs the rows already pinned.
 *   <li><b>Fail closed:</b> a malformed envelope, a supplier refusal (secure reader unavailable, hash or identity
 *       mismatch, unknown version, derivation failure), a pinned-hash conflict or an oversized backbone transaction raises
 *       ONE durable {@code pin_incident} and HALTS this consumer: nothing of the failing event is pinned and the cursor
 *       stays before its transaction. A halted consumer never polls again; a restart re-meets the same row.
 *   <li>Infrastructure errors (backbone or Assessment DB unavailable, or the supplier's source unreachable, signalled by
 *       {@link PinnableQuestionSupplierUnavailableException}) propagate without an incident and without a halt; the
 *       driving lifecycle retries later. Any OTHER exception from the supplier is a {@code DERIVATION_FAILED} incident.
 * </ul>
 *
 * Attempt-time code never reaches this class or any {@code questionbank} class; this module names no {@code
 * questionbank} type at all.
 */
public final class QuestionPinningConsumer {

  /** The {@code pin_cursor.consumer_key} of the production consumer. */
  public static final String CONSUMER_KEY = "assessment.pinning.question-version-published.v1";

  public static final int DEFAULT_BATCH = 200;

  private final PinningBackbone backbone;
  private final PinningLedger ledger;
  private final PinnableQuestionSupplier supplier;
  private final ObjectMapper json;
  private final Clock clock;
  private final Supplier<UUID> ids;
  private final String consumerKey;
  private final int batchSize;
  private volatile PinningIncidentCode haltedOn;

  public QuestionPinningConsumer(
      PinningBackbone backbone, PinningLedger ledger, PinnableQuestionSupplier supplier, ObjectMapper json, Clock clock) {
    this(backbone, ledger, supplier, json, clock, UUID::randomUUID, CONSUMER_KEY, DEFAULT_BATCH);
  }

  public QuestionPinningConsumer(
      PinningBackbone backbone,
      PinningLedger ledger,
      PinnableQuestionSupplier supplier,
      ObjectMapper json,
      Clock clock,
      Supplier<UUID> incidentIds,
      String consumerKey,
      int batchSize) {
    this.backbone = Objects.requireNonNull(backbone, "backbone");
    this.ledger = Objects.requireNonNull(ledger, "ledger");
    this.supplier = Objects.requireNonNull(supplier, "supplier");
    this.json = Objects.requireNonNull(json, "json");
    this.clock = Objects.requireNonNull(clock, "clock");
    this.ids = Objects.requireNonNull(incidentIds, "incidentIds");
    this.consumerKey = Objects.requireNonNull(consumerKey, "consumerKey");
    if (consumerKey.isBlank()) throw new IllegalArgumentException("consumerKey must be non-blank");
    if (batchSize < 1) throw new IllegalArgumentException("batchSize must be >= 1");
    this.batchSize = batchSize;
  }

  public String consumerKey() {
    return consumerKey;
  }

  /** True once an incident halted this consumer. */
  public boolean halted() {
    return haltedOn != null;
  }

  /** The incident code that halted this consumer, if any. */
  public Optional<PinningIncidentCode> haltedOn() {
    return Optional.ofNullable(haltedOn);
  }

  /** One bounded pass over the next page of settled backbone rows. */
  public synchronized PinningPassResult runOnce() {
    long cursor = ledger.cursor(consumerKey);
    if (haltedOn != null) {
      return PinningPassResult.haltedAlready(cursor, haltedOn);
    }
    List<PinningBackboneMessage> page;
    try {
      page = backbone.poll(cursor, batchSize);
    } catch (PinningBackboneTransactionTooLargeException tooLarge) {
      return halt(0, 0, 0, cursor, null, tooLarge.firstEventId(), PinningIncidentCode.BACKBONE_TRANSACTION_TOO_LARGE,
          "backbone transaction " + tooLarge.appendXid() + " does not fit one bounded page");
    }
    int pinned = 0;
    int deduplicated = 0;
    int read = 0;
    for (List<PinningBackboneMessage> group : byTransaction(page)) {
      for (int i = 0; i < group.size(); i++) {
        PinningBackboneMessage message = group.get(i);
        read++;
        PinningLedger.CursorAdvance advance =
            i == group.size() - 1 ? new PinningLedger.CursorAdvance(consumerKey, cursor, message.appendXid()) : null;

        PublishedQuestionEvent event;
        try {
          event = PublishedQuestionEvent.parse(message, json);
        } catch (InvalidPinningEventException | IllegalArgumentException invalid) {
          return halt(read, pinned, deduplicated, cursor, null, message.eventId(), PinningIncidentCode.INVALID_EVENT, invalid.getMessage());
        }

        Optional<String> pinnedHash = ledger.pinnedContentHash(event.questionVersionId());
        if (pinnedHash.isPresent()) {
          if (!pinnedHash.get().equals(event.contentHash())) {
            return halt(read, pinned, deduplicated, cursor, event.questionVersionId(), message.eventId(),
                PinningIncidentCode.PINNED_HASH_CONFLICT, "the version is already pinned under another content hash");
          }
          deduplicated++;
          if (advance != null) {
            ledger.advance(advance);
            cursor = advance.to();
          }
          continue;
        }

        PinnableQuestionSupplier.Outcome outcome;
        try {
          outcome = supplier.supply(event);
        } catch (PinnableQuestionSupplierUnavailableException unavailable) {
          // infrastructure (source unreachable): no incident, no halt; the cursor stays before this transaction
          throw unavailable;
        } catch (RuntimeException unexpected) {
          outcome = new PinnableQuestionSupplier.Refused(PinningIncidentCode.DERIVATION_FAILED,
              "the question artifact supplier failed: " + unexpected.getClass().getSimpleName());
        }
        if (outcome instanceof PinnableQuestionSupplier.Refused refused) {
          return halt(read, pinned, deduplicated, cursor, event.questionVersionId(), message.eventId(), refused.code(), refused.detail());
        }
        PinnableQuestion question = ((PinnableQuestionSupplier.Supplied) outcome).question();
        // defence in depth: the supplier verified these, the consumer re-checks before any write
        if (!question.questionVersionId().equals(event.questionVersionId())
            || !question.questionId().equals(event.questionId())
            || question.publishSequence() != event.publishSequence()) {
          return halt(read, pinned, deduplicated, cursor, event.questionVersionId(), message.eventId(),
              PinningIncidentCode.IDENTITY_MISMATCH, "the supplied copy is not the event's question version");
        }
        if (!question.contentHash().equals(event.contentHash())) {
          return halt(read, pinned, deduplicated, cursor, event.questionVersionId(), message.eventId(),
              PinningIncidentCode.CONTENT_HASH_MISMATCH, "the supplied content hash differs from the event content hash");
        }

        PinningLedger.PinWrite write = ledger.pin(question, advance);
        if (write == PinningLedger.PinWrite.PINNED) {
          pinned++;
        } else {
          // a concurrent writer pinned it first: still a dedupe, but only under the same hash
          String stored = ledger.pinnedContentHash(event.questionVersionId()).orElse(null);
          if (!event.contentHash().equals(stored)) {
            return halt(read, pinned, deduplicated, cursor, event.questionVersionId(),
                message.eventId(), PinningIncidentCode.PINNED_HASH_CONFLICT, "the version is already pinned under another content hash");
          }
          deduplicated++;
          if (advance != null) {
            ledger.advance(advance);
          }
        }
        if (advance != null) {
          cursor = advance.to();
        }
      }
    }
    return new PinningPassResult(read, pinned, deduplicated, cursor, false, null);
  }

  private PinningPassResult halt(
      int read, int pinned, int deduplicated, long cursor, UUID questionVersionId, String eventId, PinningIncidentCode code, String detail) {
    String text = detail == null || detail.isBlank() ? code.name() : detail;
    ledger.raiseIncident(new PinIncident(ids.get(), questionVersionId, eventId, code, text, clock.instant()));
    haltedOn = code;
    return new PinningPassResult(read, pinned, deduplicated, cursor, true, code);
  }

  private static List<List<PinningBackboneMessage>> byTransaction(List<PinningBackboneMessage> page) {
    List<List<PinningBackboneMessage>> groups = new ArrayList<>();
    List<PinningBackboneMessage> current = null;
    long xid = -1;
    for (PinningBackboneMessage m : page) {
      if (current == null || m.appendXid() != xid) {
        current = new ArrayList<>();
        groups.add(current);
        xid = m.appendXid();
      }
      current.add(m);
    }
    return groups;
  }
}

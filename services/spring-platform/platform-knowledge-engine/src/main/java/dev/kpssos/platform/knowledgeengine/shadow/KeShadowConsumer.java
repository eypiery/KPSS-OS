package dev.kpssos.platform.knowledgeengine.shadow;

import dev.kpssos.platform.foundation.outbox.OutboxStore;
import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.knowledgeengine.KnowledgeEngineModule;
import dev.kpssos.platform.knowledgeengine.application.apply.KnowledgeEngineApplyService;
import dev.kpssos.platform.knowledgeengine.application.graph.GraphApplyOutcome;
import dev.kpssos.platform.knowledgeengine.application.graph.InvalidLegacyFactException;
import dev.kpssos.platform.knowledgeengine.application.graph.LegacyMutationFact;
import dev.kpssos.platform.knowledgeengine.application.graph.ParityIncident;
import dev.kpssos.platform.knowledgeengine.canonical.KeCanonicalJson;
import dev.kpssos.platform.knowledgeengine.canonical.KeContentHash;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * The Knowledge Engine SHADOW CONSUMER (W5-H; WAVE5_EXECUTION_BRIEF §4 "W5-H"; WAVE5_KE_QB_PLAN §2.3). NON-AUTHORITATIVE:
 * it mirrors Core's ordered authoring facts ({@code knowledge_engine.legacy.mutation_recorded}, one global gapless
 * stream) from the platform event backbone into the Spring {@code knowledge_engine} mirror, and transfers no authority.
 * It is NOT wired into the application (brief): an operator entry point or a test assembles it.
 *
 * <p>Per fact, ONE transaction on the Knowledge Engine runtime DataSource:
 *
 * <ol>
 *   <li>lock the stream's V018 apply cursor ({@code shadow_claim_cursor}) — one writer per stream; the claim (and the
 *       receipt) re-check the backfill state, so a backfill that starts — or completes — after the pass opened the stream
 *       stops the pass before the next fact ({@link KeShadowResult#notReady()}), and the next pass opens / rebases;
 *   <li>STRICT SEQUENCE CHECK against the cursor: at or below the backfill watermark = already in the snapshot (skip);
 *       at or below the applied sequence = a redelivery, a no-op only when the receipt has the same event id and payload
 *       digest (else {@link KeShadowIncidentKind#REPLAY_CONFLICT}); above {@code applied + 1} =
 *       {@link KeShadowIncidentKind#SEQUENCE_GAP} (a gap halts);
 *   <li>{@code applied + 1}: the apply ({@link KnowledgeEngineApplyService}, in a savepoint) with its inline parity
 *       (every effect post-state hash, and the published body hash vs {@code content_hash});
 *   <li>applied: receipt + cursor advance ({@code shadow_record_applied}); any incident — a typed apply incident, an
 *       exception escaping the apply ({@code UNEXPECTED_FAILURE}, brief §7 W4-3), an unparseable envelope — is persisted
 *       ({@code shadow_record_incident}) and HALTS the stream; the apply's writes were rolled back to the savepoint.
 * </ol>
 *
 * A store / transaction failure rolls the whole transaction back (no receipt, no partial apply, no incident), stops the
 * pass before that fact and leaves it to a later pass (at-least-once + durable idempotency). Facts Core recorded with
 * {@code actorSource = "unresolved"} are applied and counted (brief §7 W3-4).
 *
 * <p><b>Recovery (plan §2.3 = §M8) and its limits.</b> A halted stream resumes only after a re-backfill:
 * {@code shadow_open_cursor} rebases it onto a newer COMPLETED backfill run whose watermark is at or above the applied
 * sequence. The W5-F backfill is insert-only ({@code ON CONFLICT DO NOTHING} + a row-hash read-back), so the rebase is
 * sound only for what that backfill can prove:
 *
 * <ul>
 *   <li>IN PLACE over the halted mirror it completes only when every row the halted mirror holds is unchanged between the
 *       applied sequence and the new watermark (e.g. a halt at a fact that only INSERTS rows). A fact in that window
 *       that UPDATES a row the mirror already holds makes the in-place run fail closed
 *       ({@code CONFLICTING_EXISTING_ROW}); its checkpoint stays {@code in_progress}, so the stream stays NOT READY
 *       (KS001) — that is the operator signal, and V018 has no halt-clear / abandon path;
 *   <li>the supported recovery for that case is a FRESH-MIRROR rebuild: a new Knowledge Engine datastore backfilled at
 *       the new watermark, on which the stream opens at that watermark (the old datastore keeps the incident evidence);
 *   <li>an insert-only backfill never REMOVES a mirror row the newer snapshot no longer has (a row Core deleted after the
 *       halt), and a run whose watermark equals the applied sequence clears a halt without importing anything (that is
 *       how an unreadable row is acknowledged). The rebase rule therefore trusts the operator to re-backfill only a
 *       mirror that equals the snapshot (fresh, or reset); stop the consumer before re-backfilling. Pinned by
 *       {@code KeShadowGapHaltAndResumeIT} with the REAL backfill.
 * </ul>
 *
 * <p>Backbone order: the {@code (append_xid, event_id)} keyset below the visibility horizon ({@link KeBackboneReader});
 * the rows of one backbone transaction are applied in fact-sequence order, and the scan position passes a transaction
 * only after all of its rows were handled.
 */
public final class KeShadowConsumer {

  /** The one stream Core writes ({@code aggregateId = "global"}). */
  public static final String GLOBAL_STREAM = "global";

  private enum Step {
    APPLIED,
    APPLIED_UNRESOLVED,
    DUPLICATE,
    SNAPSHOT_COVERED,
    INCIDENT,
    HALTED
  }

  private record Item(KeBackboneMessage message, LegacyMutationFact fact, String parseError, String digest) {}

  private final KeBackboneReader reader;
  private final KeShadowApplyPort applier;
  private final KeShadowStore store;
  private final ShadowConsumerName consumerName;
  private final TransactionTemplate tx;
  private final TransactionTemplate savepoint;

  private volatile KeBackboneCursor position = KeBackboneCursor.START;

  /**
   * @param reader the backbone reader (a narrow read-only backbone role)
   * @param runtime the Knowledge Engine runtime DataSource (the apply, the store and this consumer's transactions share it)
   * @param applier the per-fact apply
   * @param store the V018 state over {@code runtime}
   * @param consumerName the consumer identity (the canonical one in production)
   */
  public KeShadowConsumer(
      KeBackboneReader reader, ContextBoundDataSource runtime, KeShadowApplyPort applier, KeShadowStore store, ShadowConsumerName consumerName) {
    this.reader = Objects.requireNonNull(reader, "reader");
    Objects.requireNonNull(runtime, "runtime");
    if (!KnowledgeEngineModule.CONTEXT_NAME.equals(runtime.contextName())) {
      throw new IllegalArgumentException("the shadow consumer runs only on the " + KnowledgeEngineModule.CONTEXT_NAME + " DataSource");
    }
    this.applier = Objects.requireNonNull(applier, "applier");
    this.store = Objects.requireNonNull(store, "store");
    this.consumerName = Objects.requireNonNull(consumerName, "consumerName");
    DataSourceTransactionManager manager = new DataSourceTransactionManager(runtime.dataSource());
    this.tx = new TransactionTemplate(manager);
    this.tx.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
    this.savepoint = new TransactionTemplate(manager);
    this.savepoint.setPropagationBehavior(TransactionDefinition.PROPAGATION_NESTED);
  }

  /** The production assembly: {@link KnowledgeEngineApplyService} + {@link PostgresKeShadowStore}, the canonical name. */
  public static KeShadowConsumer create(KeBackboneReader reader, ContextBoundDataSource runtime, OutboxStore outbox) {
    return new KeShadowConsumer(
        reader,
        runtime,
        KeShadowApplyPort.of(new KnowledgeEngineApplyService(runtime, outbox)),
        new PostgresKeShadowStore(runtime),
        ShadowConsumerName.KNOWLEDGE_ENGINE_SHADOW);
  }

  public ShadowConsumerName consumerName() {
    return consumerName;
  }

  /** The in-memory backbone scan position. */
  public KeBackboneCursor position() {
    return position;
  }

  /** Restart semantics: re-scan from the beginning (receipts and the apply cursor make it safe). */
  public void resetPosition() {
    this.position = KeBackboneCursor.START;
  }

  /** Visible fact rows after the scan position (settled or not). */
  public long backlog() {
    return reader.backlog(position);
  }

  /** The stream's durable cursor, if it was opened. */
  public Optional<KeShadowCursor> cursor() {
    return store.find(consumerName, GLOBAL_STREAM);
  }

  /** Drains one bounded batch of settled facts. */
  public KeShadowResult drainOnce(int batchSize) {
    KeShadowCursor opened;
    try {
      opened = store.open(consumerName, GLOBAL_STREAM);
    } catch (KeShadowNotReadyException notReady) {
      return new KeShadowResult(0, 0, 0, 0, 0, 0, 0, false, true, appliedSequence(), position);
    } catch (RuntimeException unavailable) {
      return new KeShadowResult(0, 0, 0, 0, 0, 0, 1, false, false, appliedSequence(), position);
    }
    if (opened.halted()) {
      return new KeShadowResult(0, 0, 0, 0, 0, 0, 0, true, false, opened.appliedSequence(), position);
    }

    List<KeBackboneMessage> batch;
    try {
      batch = reader.poll(position, batchSize);
    } catch (RuntimeException backboneFailure) {
      // the backbone is unreadable, or one transaction is too large to read whole (fail closed): never advance
      return new KeShadowResult(0, 0, 0, 0, 0, 0, 1, false, false, opened.appliedSequence(), position);
    }
    int applied = 0;
    int unresolved = 0;
    int duplicates = 0;
    int covered = 0;
    int incidents = 0;
    int failed = 0;
    boolean halted = false;
    boolean notReady = false;
    KeBackboneCursor working = position;

    groups:
    for (List<KeBackboneMessage> group : byTransaction(batch)) {
      for (Item item : inSequenceOrder(group)) {
        Step step;
        try {
          step = tx.execute(status -> handle(item));
        } catch (KeShadowNotReadyException backfillStarted) {
          // a backfill started (or completed) after this pass opened the stream: nothing of this fact was committed;
          // stop, and let the next pass open / rebase the stream
          notReady = true;
          break groups;
        } catch (RuntimeException transientFailure) {
          failed++;
          break groups;
        }
        switch (Objects.requireNonNull(step)) {
          case APPLIED -> applied++;
          case APPLIED_UNRESOLVED -> {
            applied++;
            unresolved++;
          }
          case DUPLICATE -> duplicates++;
          case SNAPSHOT_COVERED -> covered++;
          case INCIDENT -> {
            incidents++;
            halted = true;
            break groups;
          }
          case HALTED -> {
            halted = true;
            break groups;
          }
        }
      }
      // every row of this backbone transaction is handled: move past its last row (keyset order)
      working = group.get(group.size() - 1).position();
    }
    this.position = working;
    return new KeShadowResult(batch.size(), applied, unresolved, duplicates, covered, incidents, failed, halted, notReady, appliedSequence(), working);
  }

  /**
   * Drains until the backlog is empty, the stream halts, a pass fails or is not ready, or {@code maxPasses} is reached.
   * A pass that finds nothing settled while a backlog remains (an in-flight backbone transaction holds the horizon)
   * waits a bounded moment and retries.
   */
  public KeShadowResult drainToQuiescence(int batchSize, int maxPasses) {
    int examined = 0;
    int applied = 0;
    int unresolved = 0;
    int duplicates = 0;
    int covered = 0;
    int incidents = 0;
    int failed = 0;
    KeShadowResult last = null;
    for (int pass = 0; pass < Math.max(1, maxPasses); pass++) {
      last = drainOnce(batchSize);
      examined += last.examined();
      applied += last.applied();
      unresolved += last.actorUnresolved();
      duplicates += last.duplicates();
      covered += last.snapshotCovered();
      incidents += last.incidents();
      failed += last.failed();
      if (last.stopped() || backlog() == 0) {
        break;
      }
      if (last.examined() == 0) {
        sleepQuietly(25);
      }
    }
    return new KeShadowResult(
        examined, applied, unresolved, duplicates, covered, incidents, failed, last.streamHalted(), last.notReady(), last.appliedSequence(), last.position());
  }

  // -------------------------------------------------------------------------------------------------------------------

  private Step handle(Item item) {
    KeShadowCursor cursor = store.claim(consumerName, GLOBAL_STREAM);
    if (cursor.halted()) {
      return Step.HALTED;
    }
    LegacyMutationFact fact = item.fact();
    if (fact == null) {
      UUID rowId = uuidOrNull(item.message().eventId());
      if (rowId != null && store.incidentRecorded(consumerName, rowId, KeShadowIncidentKind.INVALID_FACT)) {
        // this unreadable row already halted the stream once and the operator re-backfilled past it (the stream is
        // active again): it carries no readable sequence, so the rebase is its only acknowledgement
        return Step.SNAPSHOT_COVERED;
      }
      incident(KeShadowIncidentKind.INVALID_FACT, null, rowId, null, item.parseError(), List.of(), item.digest());
      return Step.INCIDENT;
    }
    long sequence = fact.sequence();
    UUID eventId = UUID.fromString(fact.eventId());
    if (sequence <= cursor.baseWatermark()) {
      return Step.SNAPSHOT_COVERED;
    }
    Optional<KeShadowStore.Receipt> receipted = store.receiptByEventId(consumerName, eventId);
    if (sequence <= cursor.appliedSequence()) {
      if (receipted.isPresent() && receipted.get().sequence() == sequence && receipted.get().payloadDigest().equals(item.digest())) {
        return Step.DUPLICATE;
      }
      incident(
          KeShadowIncidentKind.REPLAY_CONFLICT,
          sequence,
          eventId,
          fact.op().wireValue(),
          receipted.isPresent()
              ? "a receipted event id was redelivered with a different payload or sequence"
              : "sequence " + sequence + " is already applied under another event id",
          List.of(),
          item.digest());
      return Step.INCIDENT;
    }
    if (receipted.isPresent()) {
      incident(
          KeShadowIncidentKind.REPLAY_CONFLICT,
          sequence,
          eventId,
          fact.op().wireValue(),
          "the event id is already receipted under sequence " + receipted.get().sequence(),
          List.of(),
          item.digest());
      return Step.INCIDENT;
    }
    if (sequence > cursor.appliedSequence() + 1) {
      incident(
          KeShadowIncidentKind.SEQUENCE_GAP,
          sequence,
          eventId,
          fact.op().wireValue(),
          "expected sequence " + (cursor.appliedSequence() + 1) + ", the next settled fact is " + sequence,
          List.of(),
          item.digest());
      return Step.INCIDENT;
    }

    GraphApplyOutcome outcome = applyInSavepoint(fact);
    if (outcome instanceof GraphApplyOutcome.Applied ok) {
      store.recordApplied(
          consumerName,
          GLOBAL_STREAM,
          new KeShadowStore.AppliedFact(
              sequence, eventId, fact.op().wireValue(), item.digest(), ok.verifiedEffects(), ok.minted().size(), ok.actorUnresolved(), fact.occurredAt()));
      return ok.actorUnresolved() ? Step.APPLIED_UNRESOLVED : Step.APPLIED;
    }
    ParityIncident parity = ((GraphApplyOutcome.Incident) outcome).incident();
    incident(KeShadowIncidentKind.of(parity.kind()), sequence, eventId, fact.op().wireValue(), parity.detail(), parity.rows(), item.digest());
    return Step.INCIDENT;
  }

  /** The apply in its own savepoint: any exception rolls back to it and becomes an UNEXPECTED_FAILURE incident. */
  private GraphApplyOutcome applyInSavepoint(LegacyMutationFact fact) {
    try {
      return Objects.requireNonNull(savepoint.execute(status -> applier.apply(fact)), "the apply returned no outcome");
    } catch (RuntimeException escaped) {
      return new GraphApplyOutcome.Incident(
          new ParityIncident(
              dev.kpssos.platform.knowledgeengine.application.graph.ParityIncidentKind.UNEXPECTED_FAILURE,
              fact.op(),
              fact.sequence(),
              fact.eventId(),
              "the apply escaped with " + escaped.getClass().getName(),
              List.of()));
    }
  }

  private void incident(KeShadowIncidentKind kind, Long sequence, UUID eventId, String op, String detail, List<String> rows, String digest) {
    store.recordIncident(consumerName, GLOBAL_STREAM, new KeShadowStore.IncidentRecord(kind, sequence, eventId, op, detail, rows, digest));
  }

  private long appliedSequence() {
    try {
      return store.find(consumerName, GLOBAL_STREAM).map(KeShadowCursor::appliedSequence).orElse(-1L);
    } catch (RuntimeException unavailable) {
      return -1L;
    }
  }

  /** Consecutive rows of one backbone transaction (equal {@code append_xid}), in keyset order. */
  static List<List<KeBackboneMessage>> byTransaction(List<KeBackboneMessage> batch) {
    List<List<KeBackboneMessage>> groups = new ArrayList<>();
    List<KeBackboneMessage> current = null;
    for (KeBackboneMessage message : batch) {
      if (current == null || current.get(0).appendXid() != message.appendXid()) {
        current = new ArrayList<>();
        groups.add(current);
      }
      current.add(message);
    }
    return groups;
  }

  /** The rows of one backbone transaction, parsed, in fact-sequence order (unparseable rows last). */
  private static List<Item> inSequenceOrder(List<KeBackboneMessage> group) {
    List<Item> items = new ArrayList<>();
    for (KeBackboneMessage message : group) {
      items.add(parse(message));
    }
    items.sort(Comparator.comparing((Item i) -> i.fact() == null).thenComparingLong(i -> i.fact() == null ? 0L : i.fact().sequence()));
    return items;
  }

  private static Item parse(KeBackboneMessage message) {
    String digest = digest(message.envelopeJson());
    try {
      LegacyMutationFact fact = LegacyMutationFact.parse(message.envelopeJson());
      if (!fact.eventId().equals(message.eventId())) {
        return new Item(message, null, "the backbone event_id differs from the envelope eventId", digest);
      }
      return new Item(message, fact, null, digest);
    } catch (InvalidLegacyFactException invalid) {
      // a fixed category, never the parser's message: it may quote envelope fragments (V018: no values or bodies)
      return new Item(message, null, "the envelope is not a valid legacy mutation fact", digest);
    } catch (RuntimeException unexpected) {
      return new Item(message, null, "the envelope could not be read (" + unexpected.getClass().getName() + ")", digest);
    }
  }

  /** sha256 of the canonical envelope (of the raw text when it has no canonical form). */
  static String digest(String envelopeJson) {
    if (envelopeJson == null) {
      return KeContentHash.sha256Hex("");
    }
    try {
      return KeContentHash.sha256Hex(KeCanonicalJson.canonicalizeText(envelopeJson));
    } catch (RuntimeException notCanonical) {
      return KeContentHash.sha256Hex(envelopeJson);
    }
  }

  private static UUID uuidOrNull(String value) {
    try {
      return value == null ? null : UUID.fromString(value);
    } catch (IllegalArgumentException e) {
      return null;
    }
  }

  private static void sleepQuietly(long millis) {
    try {
      Thread.sleep(millis);
    } catch (InterruptedException e) {
      Thread.currentThread().interrupt();
    }
  }
}

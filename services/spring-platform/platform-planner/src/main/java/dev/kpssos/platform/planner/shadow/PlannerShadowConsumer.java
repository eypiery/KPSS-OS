package dev.kpssos.platform.planner.shadow;

import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.planner.PlannerModule;
import dev.kpssos.platform.planner.PlannerProperties;
import dev.kpssos.platform.planner.application.PlannerApplyOutcome;
import dev.kpssos.platform.planner.application.PlannerApplyPass;
import dev.kpssos.platform.planner.application.PlannerFact;
import dev.kpssos.platform.planner.application.PlannerShadowApplier;
import dev.kpssos.platform.planner.store.PlannerShadowCursorStore;
import dev.kpssos.platform.planner.store.PlannerShadowCursorStore.CursorRow;
import dev.kpssos.platform.planner.store.PlannerShadowCursorStore.CursorStatus;
import dev.kpssos.platform.planner.store.PlannerShadowCursorStore.IncidentKind;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.TreeMap;
import java.util.UUID;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * W8-F — the Planner SHADOW CONSUMER (WAVE8_EXECUTION_BRIEF §2 T4 / T5 / T7 / T12, §4 W8-F; the W7-F {@code
 * LearningShadowConsumer} method). NON-AUTHORITATIVE: it mirrors the planner-api {@code learner_planner_facts} facts
 * from the platform event backbone into the Spring {@code planner} schema and transfers no authority. It is NEVER wired
 * into the application (T12, {@code the_composition_never_wires_the_planner_shadow_consumer}): tests and the W8-X driver
 * assemble it.
 *
 * <p>ONE cursor per learner ({@code stream_key} = the learner id, consumer {@value #CONSUMER_NAME}), opened at the
 * learner's latest COMPLETED backfill checkpoint ({@code plannerFactStream}, derived server-side by {@code
 * planner_shadow_open_cursor}). Per fact, ONE transaction on the Planner runtime DataSource:
 *
 * <ol>
 *   <li>claim the learner's cursor ({@code planner_shadow_claim_cursor}; it re-checks the checkpoint, so a backfill that
 *       starts or completes mid-pass stops that learner before the next fact: {@code PS001} → not ready);
 *   <li>sequence check: {@code <= base_watermark} = snapshot-covered (skipped, counted); {@code <= applied} = a duplicate
 *       only when the receipt at that position has the same event id and payload digest, else {@code REPLAY_CONFLICT};
 *       an event id already receipted elsewhere = {@code REPLAY_CONFLICT}; {@code > applied + 1} = HOLD: the fact is
 *       parked in memory and the learner's stream records one hold pass ({@code planner_shadow_record_hold}) per
 *       consumer pass; past {@code kpss.platform.planner.shadow.max-hold-passes} (default 20) the gap is filed as {@code
 *       SEQUENCE_GAP}, which HALTS that learner only — every other learner continues;
 *   <li>{@code applied + 1}: the full-state upsert, T7 record or post-seal row ({@link PlannerShadowApplier}) in a
 *       SAVEPOINT; applied = receipt + cursor advance ({@code planner_shadow_record_applied}); a typed refusal, an invalid
 *       envelope (filed as {@code INVALID_FACT}) or an exception escaping the apply ({@code UNEXPECTED_FAILURE}) is
 *       persisted ({@code planner_shadow_record_incident}) and HALTS the learner's stream without advancing its cursor;
 *       the apply's writes roll back to the savepoint. No fact is ever dropped.
 * </ol>
 *
 * An invalid envelope is filed on its learner's stream (read from {@code envelope.aggregateId}, or {@code
 * payload.userId} when the {@code aggregateId} is missing or not a UUID). An envelope from which NO learner can be
 * derived has no V020 stream to hold an incident, so it is never applied and never skipped: the pass STOPS at it and the
 * scan position never moves past its backbone transaction ({@link PlannerShadowResult#unattributable()}, {@link
 * #unattributableEventIds()}) until an operator removes the cause (fail closed; the real relay publishes only
 * materializer-validated envelopes, so this is unreachable with it).
 *
 * <p>A store / transaction failure rolls that fact's transaction back, stops the pass before it and leaves it (and the
 * rest of its backbone transaction) to a later pass. Backbone order: the {@code (append_xid, event_id)} keyset below the
 * visibility horizon ({@link PlannerBackboneReader}); the facts of one backbone transaction are applied per learner in
 * {@code aggregateVersion} order; the scan position passes a backbone transaction only once all of its rows were
 * handled. The producer identity is not checked beyond the registered type (T4).
 *
 * <p><b>Rebase and re-scan.</b> A halted or not-yet-ready learner is revisited at the start of every pass ({@code
 * planner_shadow_open_cursor}): once its stream opens for the first time or rebases onto a newer completed checkpoint
 * (after a re-baseline), the consumer resets its scan position to the start, so the facts above the new base are
 * re-read; facts at or below it are snapshot-covered or receipted, never applied twice.
 */
public final class PlannerShadowConsumer {

  /** The canonical consumer identity (V020 {@code consumer_name}). */
  public static final String CONSUMER_NAME = "planner-shadow";

  /** The V020 refusal codes that mean "the learner's backfill is not settled" (not ready, never an incident). */
  static final String NOT_SETTLED = "PS001";

  static final String REBASE_BACKWARDS = "PS002";

  /** The incident-detail marker of an invalid envelope filed on the learner named by {@code payload.userId}. */
  public static final String ATTRIBUTED_THROUGH_PAYLOAD =
      "attributed through payload.userId: envelope.aggregateId is missing or not a UUID";

  static final int MAX_UNATTRIBUTABLE_IDS = 1000;

  private enum Step {
    APPLIED,
    DUPLICATE,
    SNAPSHOT_COVERED,
    HELD,
    HOLD_BUFFERED,
    INCIDENT,
    HALTED
  }

  private enum LearnerState {
    READY,
    HELD,
    HALTED,
    NOT_READY,
    RESCAN
  }

  /** One backbone row of the pass: validated, or invalid with its fixed reason. */
  private record Item(PlannerBackboneMessage message, PlannerFact fact, String invalidReason) {
    UUID user() {
      return fact != null ? fact.userId() : PlannerFactEnvelopeValidator.attributableUser(message);
    }

    long order() {
      if (fact != null) {
        return fact.sequence();
      }
      Long seq = PlannerFactEnvelopeValidator.attributableSequence(message);
      return seq == null ? Long.MAX_VALUE : seq;
    }
  }

  /** A learner stream could not be claimed because its backfill is not settled (PS001 / PS002). */
  private static final class NotReadySignal extends RuntimeException {
    private static final long serialVersionUID = 1L;

    NotReadySignal() {
      super(null, null, false, false);
    }
  }

  /** The outcome of one handled fact: the step plus what the apply wrote. */
  private record Handled(Step step, PlannerApplyOutcome.Applied applied) {
    static Handled of(Step step) {
      return new Handled(step, null);
    }
  }

  private final PlannerBackboneReader reader;
  private final PlannerFactEnvelopeValidator validator;
  private final PlannerShadowApplier applier;
  private final PlannerShadowCursorStore store;
  private final PlannerShadowReceiptReader receipts;
  private final String consumerName;
  private final int maxHoldPasses;
  private final TransactionTemplate tx;
  private final TransactionTemplate savepoint;

  private volatile PlannerBackboneCursor position = PlannerBackboneCursor.START;
  /** Facts parked behind a sequence gap, per learner, by sequence. */
  private final Map<UUID, TreeMap<Long, Item>> pending = new HashMap<>();
  /** Learners whose stream is halted or not ready, revisited at the start of every pass. */
  private final Set<UUID> parked = new HashSet<>();
  /** The base run key last seen per learner (a change = a rebase = a re-scan). */
  private final Map<UUID, String> knownBase = new HashMap<>();
  /** Backbone row ids of invalid envelopes that name no learner (bounded; the pass stops at each). */
  private final Set<String> unattributable = new LinkedHashSet<>();

  /**
   * @param reader the backbone reader (a narrow read-only backbone role)
   * @param runtime the Planner runtime DataSource (the apply, the stores and this consumer's transactions share it)
   * @param applier the per-fact operation
   * @param store the V020 cursor / receipt / incident write paths over {@code runtime}
   * @param consumerName the consumer identity ({@link #CONSUMER_NAME} in production)
   * @param maxHoldPasses the HOLD bound ({@code kpss.platform.planner.shadow.max-hold-passes})
   */
  public PlannerShadowConsumer(
      PlannerBackboneReader reader,
      ContextBoundDataSource runtime,
      PlannerShadowApplier applier,
      PlannerShadowCursorStore store,
      String consumerName,
      int maxHoldPasses) {
    this.reader = Objects.requireNonNull(reader, "reader");
    Objects.requireNonNull(runtime, "runtime");
    if (!PlannerModule.CONTEXT_NAME.equals(runtime.contextName())) {
      throw new IllegalArgumentException("the shadow consumer runs only on the " + PlannerModule.CONTEXT_NAME + " DataSource");
    }
    this.validator = new PlannerFactEnvelopeValidator();
    this.applier = Objects.requireNonNull(applier, "applier");
    this.store = Objects.requireNonNull(store, "store");
    this.receipts = new PlannerShadowReceiptReader(runtime);
    this.consumerName = Objects.requireNonNull(consumerName, "consumerName");
    if (maxHoldPasses < 0) {
      throw new IllegalArgumentException("maxHoldPasses is never negative");
    }
    this.maxHoldPasses = maxHoldPasses;
    DataSourceTransactionManager manager = new DataSourceTransactionManager(runtime.dataSource());
    this.tx = new TransactionTemplate(manager);
    this.tx.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
    this.savepoint = new TransactionTemplate(manager);
    this.savepoint.setPropagationBehavior(TransactionDefinition.PROPAGATION_NESTED);
  }

  /** The canonical assembly: consumer {@value #CONSUMER_NAME}, the configured hold bound. */
  public static PlannerShadowConsumer create(
      PlannerBackboneReader reader,
      ContextBoundDataSource runtime,
      PlannerShadowApplier applier,
      PlannerShadowCursorStore store,
      PlannerProperties.Shadow shadow) {
    return new PlannerShadowConsumer(reader, runtime, applier, store, CONSUMER_NAME, shadow.maxHoldPasses());
  }

  public String consumerName() {
    return consumerName;
  }

  /** The in-memory backbone scan position. */
  public PlannerBackboneCursor position() {
    return position;
  }

  /** Restart semantics: re-scan from the beginning (receipts and the apply cursors make it safe). */
  public synchronized void resetPosition() {
    this.position = PlannerBackboneCursor.START;
    this.pending.clear();
  }

  /** Visible fact rows after the scan position (settled or not). */
  public long backlog() {
    return reader.backlog(position);
  }

  /** How many facts are parked behind a sequence gap. */
  public synchronized int pendingCount() {
    return pending.values().stream().mapToInt(Map::size).sum();
  }

  /**
   * The backbone row ids of the invalid envelopes this consumer instance stopped at because they name no learner, in
   * first-seen order, bounded to {@value #MAX_UNATTRIBUTABLE_IDS}.
   */
  public synchronized List<String> unattributableEventIds() {
    return List.copyOf(unattributable);
  }

  /** The learner's durable cursor, if open. */
  public Optional<CursorRow> cursor(UUID userId) {
    return store.find(consumerName, userId);
  }

  /** Drains one bounded batch of settled facts. */
  public synchronized PlannerShadowResult drainOnce(int batchSize) {
    Pass pass = new Pass();
    revisitParked(pass);
    if (pass.rescan) {
      position = PlannerBackboneCursor.START;
      pending.clear();
    }

    List<PlannerBackboneMessage> batch;
    try {
      batch = reader.poll(position, batchSize);
    } catch (RuntimeException backboneFailure) {
      // the backbone is unreadable, or one transaction is too large to read whole (fail closed): never advance
      pass.failed++;
      return pass.result(position);
    }
    pass.examined = batch.size();
    PlannerBackboneCursor working = position;

    groups:
    for (List<PlannerBackboneMessage> group : byTransaction(batch)) {
      for (Item item : inStreamOrder(group)) {
        if (!process(item, pass)) {
          break groups;
        }
      }
      // every row of this backbone transaction is handled: move past its last row (keyset order)
      working = group.get(group.size() - 1).position();
    }
    if (!pass.stopped()) {
      retryPending(pass);
    }
    if (pass.rescanAfter) {
      // a stream rebased in the middle of this pass: re-read from the start (covered / receipted facts are no-ops)
      working = PlannerBackboneCursor.START;
      pending.clear();
    }
    this.position = working;
    return pass.result(working);
  }

  /**
   * Drains until nothing is visible after the scan position and nothing is parked, a pass stops (a failure or an
   * unattributable row), or {@code maxPasses} is reached. A pass that finds nothing settled while a backlog remains
   * waits a bounded moment and retries.
   */
  public PlannerShadowResult drainToQuiescence(int batchSize, int maxPasses) {
    PlannerShadowResult total = PlannerShadowResult.empty(position);
    for (int i = 0; i < Math.max(1, maxPasses); i++) {
      PlannerShadowResult last = drainOnce(batchSize);
      total = total.plus(last);
      if (last.stopped()) {
        break;
      }
      if (!last.rescanScheduled() && backlog() == 0 && pendingCount() == 0) {
        break;
      }
      if (last.examined() == 0 && !last.rescanScheduled()) {
        sleepQuietly(25);
      }
    }
    return total;
  }

  // -------------------------------------------------------------------------------------------------------------------

  /** Per-pass bookkeeping. */
  private final class Pass {
    final PlannerApplyPass applyPass = new PlannerApplyPass();
    final Map<UUID, LearnerState> states = new LinkedHashMap<>();
    final Set<UUID> heldThisPass = new HashSet<>();
    int examined;
    int applied;
    int duplicates;
    int covered;
    int held;
    int incidents;
    int haltedSkipped;
    int notReady;
    int sealedRecords;
    int postSealChanges;
    int unattributable;
    int failed;
    /** A stream opened / rebased: reported; the scan was (or will be) reset to the start. */
    boolean rescan;
    /** A stream rebased mid-pass: reset the scan to the start AFTER this pass. */
    boolean rescanAfter;

    boolean stopped() {
      return failed > 0 || unattributable > 0;
    }

    PlannerShadowResult result(PlannerBackboneCursor at) {
      return new PlannerShadowResult(
          examined, applied, duplicates, covered, held, incidents, haltedSkipped, notReady, sealedRecords, postSealChanges,
          unattributable, failed, rescan, at);
    }
  }

  /** Re-opens every halted / not-ready learner; a first open or a rebase schedules a re-scan. */
  private void revisitParked(Pass pass) {
    for (UUID user : new ArrayList<>(parked)) {
      CursorRow cursor;
      try {
        cursor = store.open(consumerName, user);
      } catch (RuntimeException e) {
        if (isNotSettled(e)) {
          pass.states.put(user, LearnerState.NOT_READY);
          continue;
        }
        pass.failed++;
        continue;
      }
      String previous = knownBase.put(user, cursor.baseRunKey());
      if (cursor.status() == CursorStatus.HALTED) {
        pass.states.put(user, LearnerState.HALTED);
        continue;
      }
      parked.remove(user);
      if (previous == null || !previous.equals(cursor.baseRunKey())) {
        // reset BEFORE this pass polls: the learner's facts above its new base are re-read in this pass
        pass.rescan = true;
      }
    }
  }

  /** The learner's state for this pass (opened once per pass, on its first fact). */
  private LearnerState stateOf(UUID user, Pass pass) {
    LearnerState known = pass.states.get(user);
    if (known != null) {
      return known;
    }
    LearnerState state;
    try {
      CursorRow cursor = store.open(consumerName, user);
      String previous = knownBase.put(user, cursor.baseRunKey());
      if (previous != null && !previous.equals(cursor.baseRunKey())) {
        // the stream rebased onto a newer checkpoint since this consumer last saw it: re-read from the start
        pass.rescan = true;
        pass.rescanAfter = true;
        state = LearnerState.RESCAN;
      } else if (cursor.status() == CursorStatus.HALTED) {
        parked.add(user);
        state = LearnerState.HALTED;
      } else {
        state = LearnerState.READY;
      }
    } catch (RuntimeException e) {
      if (!isNotSettled(e)) {
        throw e;
      }
      parked.add(user);
      state = LearnerState.NOT_READY;
    }
    pass.states.put(user, state);
    return state;
  }

  /**
   * Handles one row; {@code false} = stop the pass here, without moving the scan position past this row's backbone
   * transaction (a transient failure, or an invalid envelope that names no learner).
   */
  private boolean process(Item item, Pass pass) {
    UUID user = item.user();
    if (user == null) {
      // no learner stream can hold an incident for it: never applied, never skipped — the pass stops here (fail closed)
      pass.unattributable++;
      rememberUnattributable(item.message().eventId());
      return false;
    }
    LearnerState state;
    try {
      state = stateOf(user, pass);
    } catch (RuntimeException transientFailure) {
      pass.failed++;
      return false;
    }
    switch (state) {
      case HALTED -> {
        pass.haltedSkipped++;
        return true;
      }
      case NOT_READY -> {
        pass.notReady++;
        return true;
      }
      case RESCAN -> {
        return true;
      }
      case READY, HELD -> {
        // a HELD learner still takes its gap filler (applied + 1); a gapped fact is parked without another hold pass
        return handleReady(item, user, pass);
      }
    }
    return true;
  }

  private boolean handleReady(Item item, UUID user, Pass pass) {
    Handled handled;
    try {
      handled = tx.execute(status -> handle(item, user, pass));
    } catch (NotReadySignal notReady) {
      markNotReady(user, pass);
      return true;
    } catch (RuntimeException transientFailure) {
      if (isNotSettled(transientFailure)) {
        markNotReady(user, pass);
        return true;
      }
      pass.failed++;
      return false;
    }
    switch (Objects.requireNonNull(handled).step()) {
      case APPLIED -> {
        pass.applied++;
        if (handled.applied().sealedRecord() != null) {
          pass.sealedRecords++;
        }
        if (handled.applied().postSealChange()) {
          pass.postSealChanges++;
        }
        pass.states.put(user, LearnerState.READY);
        return drainPendingAfter(user, item.fact().sequence(), pass);
      }
      case DUPLICATE -> pass.duplicates++;
      case SNAPSHOT_COVERED -> pass.covered++;
      case HELD -> {
        pass.heldThisPass.add(user);
        pass.states.put(user, LearnerState.HELD);
        park(user, item);
        pass.held++;
      }
      case HOLD_BUFFERED -> {
        park(user, item);
        pass.held++;
      }
      case INCIDENT -> {
        pass.incidents++;
        haltLocally(user, pass);
      }
      case HALTED -> {
        pass.haltedSkipped++;
        haltLocally(user, pass);
      }
    }
    return true;
  }

  private void markNotReady(UUID user, Pass pass) {
    parked.add(user);
    pass.states.put(user, LearnerState.NOT_READY);
    pass.notReady++;
  }

  /** After applying {@code sequence}, applies the learner's parked facts that are now next in line. */
  private boolean drainPendingAfter(UUID user, long sequence, Pass pass) {
    long next = sequence + 1;
    while (true) {
      TreeMap<Long, Item> parkedFacts = pending.get(user);
      if (parkedFacts == null || parkedFacts.isEmpty()) {
        return true;
      }
      Map.Entry<Long, Item> first = parkedFacts.firstEntry();
      if (first.getKey() > next) {
        return true;
      }
      parkedFacts.remove(first.getKey());
      if (parkedFacts.isEmpty()) {
        pending.remove(user);
      }
      if (pass.states.get(user) == LearnerState.HELD) {
        pass.states.put(user, LearnerState.READY);
      }
      int appliedBefore = pass.applied;
      boolean go = handleReady(first.getValue(), user, pass);
      if (!go) {
        return false;
      }
      if (pass.applied == appliedBefore) {
        // not applied (duplicate / covered / incident / held): the chain stops here
        return true;
      }
      next = first.getKey() + 1;
    }
  }

  /** At the end of a pass: every learner with parked facts not yet retried in this pass gets one retry (one HOLD pass). */
  private void retryPending(Pass pass) {
    for (UUID user : new ArrayList<>(pending.keySet())) {
      if (pass.heldThisPass.contains(user)) {
        continue;
      }
      LearnerState state = pass.states.get(user);
      if (state == LearnerState.HALTED || state == LearnerState.NOT_READY || state == LearnerState.RESCAN) {
        continue;
      }
      TreeMap<Long, Item> parkedFacts = pending.get(user);
      if (parkedFacts == null || parkedFacts.isEmpty()) {
        pending.remove(user);
        continue;
      }
      Map.Entry<Long, Item> first = parkedFacts.pollFirstEntry();
      if (parkedFacts.isEmpty()) {
        pending.remove(user);
      }
      if (state == LearnerState.HELD) {
        pass.states.put(user, LearnerState.READY);
      }
      if (!process(first.getValue(), pass)) {
        // transient: put it back for the next pass
        park(user, first.getValue());
        return;
      }
      if (pass.states.get(user) == LearnerState.READY && !pass.heldThisPass.contains(user)) {
        drainPendingAfter(user, first.getKey(), pass);
      }
    }
  }

  private void rememberUnattributable(String eventId) {
    if (unattributable.size() < MAX_UNATTRIBUTABLE_IDS || unattributable.contains(eventId)) {
      unattributable.add(eventId);
    }
  }

  private void park(UUID user, Item item) {
    pending.computeIfAbsent(user, u -> new TreeMap<>()).putIfAbsent(item.order(), item);
  }

  private void haltLocally(UUID user, Pass pass) {
    pass.states.put(user, LearnerState.HALTED);
    parked.add(user);
    pending.remove(user);
  }

  /** One fact, inside its own transaction. */
  private Handled handle(Item item, UUID user, Pass pass) {
    CursorRow cursor;
    try {
      cursor = store.claim(consumerName, user);
    } catch (RuntimeException e) {
      if (isNotSettled(e)) {
        throw new NotReadySignal();
      }
      throw e;
    }
    if (cursor.status() == CursorStatus.HALTED) {
      return Handled.of(Step.HALTED);
    }
    PlannerFact fact = item.fact();
    if (fact == null) {
      Long seq = PlannerFactEnvelopeValidator.attributableSequence(item.message());
      if (seq != null && seq <= cursor.baseWatermark()) {
        // an unreadable row at or below the learner's snapshot: the backfill already holds that state
        return Handled.of(Step.SNAPSHOT_COVERED);
      }
      UUID rowId = uuidOrNull(item.message().eventId());
      String type = PlannerShadowCursorStore.EVENT_TYPES.contains(item.message().eventType()) ? item.message().eventType() : null;
      PlannerFactEnvelopeValidator.Attribution by = PlannerFactEnvelopeValidator.attribution(item.message());
      String attributed =
          by != null && by.source() == PlannerFactEnvelopeValidator.AttributionSource.PAYLOAD_USER_ID
              ? " [" + ATTRIBUTED_THROUGH_PAYLOAD + "]"
              : "";
      incident(
          user, IncidentKind.INVALID_FACT, seq, rowId, type, "INVALID_ENVELOPE: " + item.invalidReason() + attributed, List.of(), digestOf(item));
      return Handled.of(Step.INCIDENT);
    }
    long sequence = fact.sequence();
    if (sequence <= cursor.baseWatermark()) {
      return Handled.of(Step.SNAPSHOT_COVERED);
    }
    if (sequence <= cursor.appliedSequence()) {
      Optional<PlannerShadowReceiptReader.Receipt> at = receipts.atPosition(consumerName, user, sequence);
      if (at.isPresent() && at.get().eventId().equals(fact.eventId()) && at.get().payloadDigest().equals(fact.payloadDigest())) {
        return Handled.of(Step.DUPLICATE);
      }
      incident(
          user,
          IncidentKind.REPLAY_CONFLICT,
          sequence,
          fact.eventId(),
          fact.eventType(),
          at.isPresent() && at.get().eventId().equals(fact.eventId())
              ? "a receipted event id was redelivered with a different payload digest"
              : "sequence " + sequence + " is already applied under another event id",
          List.of(),
          fact.payloadDigest());
      return Handled.of(Step.INCIDENT);
    }
    Optional<PlannerShadowReceiptReader.Receipt> byId = receipts.byEventId(consumerName, fact.eventId());
    if (byId.isPresent()) {
      incident(
          user,
          IncidentKind.REPLAY_CONFLICT,
          sequence,
          fact.eventId(),
          fact.eventType(),
          "the event id is already receipted under sequence " + byId.get().streamPosition(),
          List.of(),
          fact.payloadDigest());
      return Handled.of(Step.INCIDENT);
    }
    if (sequence > cursor.appliedSequence() + 1) {
      if (pass.heldThisPass.contains(user)) {
        return Handled.of(Step.HOLD_BUFFERED);
      }
      if (cursor.holdPasses() >= maxHoldPasses) {
        incident(
            user,
            IncidentKind.SEQUENCE_GAP,
            sequence,
            fact.eventId(),
            fact.eventType(),
            "expected sequence " + (cursor.appliedSequence() + 1) + ", the next settled fact is " + sequence + " after "
                + cursor.holdPasses() + " hold passes",
            List.of(),
            fact.payloadDigest());
        return Handled.of(Step.INCIDENT);
      }
      store.recordHold(consumerName, user);
      return Handled.of(Step.HELD);
    }

    PlannerApplyOutcome outcome = applyInSavepoint(fact, pass);
    if (outcome instanceof PlannerApplyOutcome.Applied ok) {
      store.recordApplied(
          consumerName,
          user,
          new PlannerShadowCursorStore.AppliedFact(sequence, fact.eventId(), fact.eventType(), fact.payloadDigest(), fact.occurredAt()));
      return new Handled(Step.APPLIED, ok);
    }
    PlannerApplyOutcome.Rejected rejected = (PlannerApplyOutcome.Rejected) outcome;
    incident(user, rejected.kind(), sequence, fact.eventId(), fact.eventType(), rejected.detail(), boundedRefs(rejected.refs()), fact.payloadDigest());
    return Handled.of(Step.INCIDENT);
  }

  /** The apply in its own savepoint: any exception rolls back to it and becomes an UNEXPECTED_FAILURE incident. */
  private PlannerApplyOutcome applyInSavepoint(PlannerFact fact, Pass pass) {
    try {
      return Objects.requireNonNull(
          savepoint.execute(
              status -> {
                PlannerApplyOutcome outcome = applier.apply(fact, pass.applyPass);
                if (!(outcome instanceof PlannerApplyOutcome.Applied)) {
                  // a typed refusal keeps none of the operation's writes: roll back to the savepoint
                  status.setRollbackOnly();
                }
                return outcome;
              }),
          "the apply returned no outcome");
    } catch (RuntimeException escaped) {
      return new PlannerApplyOutcome.Rejected(
          IncidentKind.UNEXPECTED_FAILURE, "the apply escaped with " + escaped.getClass().getName(), List.of());
    }
  }

  private void incident(UUID user, IncidentKind kind, Long sequence, UUID eventId, String eventType, String detail, List<String> refs, String digest) {
    String bounded = detail.length() > 2000 ? detail.substring(0, 2000) : detail;
    store.recordIncident(consumerName, user, new PlannerShadowCursorStore.Incident(kind, sequence, eventId, eventType, bounded, refs, digest));
  }

  private static List<String> boundedRefs(List<String> refs) {
    return refs.size() <= 200 ? refs : refs.subList(0, 200);
  }

  private static String digestOf(Item item) {
    return PlannerFactEnvelopeValidator.digest(item.message().envelopeJson());
  }

  /** Consecutive rows of one backbone transaction (equal {@code append_xid}), in keyset order. */
  static List<List<PlannerBackboneMessage>> byTransaction(List<PlannerBackboneMessage> batch) {
    List<List<PlannerBackboneMessage>> groups = new ArrayList<>();
    List<PlannerBackboneMessage> current = null;
    for (PlannerBackboneMessage message : batch) {
      if (current == null || current.get(0).appendXid() != message.appendXid()) {
        current = new ArrayList<>();
        groups.add(current);
      }
      current.add(message);
    }
    return groups;
  }

  /** The rows of one backbone transaction, validated, ordered by learner then {@code aggregateVersion}. */
  private List<Item> inStreamOrder(List<PlannerBackboneMessage> group) {
    List<Item> items = new ArrayList<>();
    for (PlannerBackboneMessage message : group) {
      try {
        items.add(new Item(message, validator.validate(message), null));
      } catch (InvalidPlannerEnvelopeException invalid) {
        items.add(new Item(message, null, invalid.reason()));
      } catch (RuntimeException unexpected) {
        items.add(new Item(message, null, "the envelope could not be read (" + unexpected.getClass().getName() + ")"));
      }
    }
    items.sort(Comparator.comparing((Item i) -> i.user() == null ? "" : i.user().toString()).thenComparingLong(Item::order));
    return items;
  }

  /** True iff the failure is a V020 "not settled" refusal (PS001: no completed checkpoint / backfill running; PS002). */
  static boolean isNotSettled(Throwable failure) {
    String state = sqlState(failure);
    return NOT_SETTLED.equals(state) || REBASE_BACKWARDS.equals(state);
  }

  /** The first SQLSTATE in the cause chain (a store exception's {@code sqlState()}, or a {@link SQLException}). */
  static String sqlState(Throwable failure) {
    Set<Throwable> seen = new HashSet<>();
    for (Throwable t = failure; t != null && seen.add(t); t = t.getCause()) {
      if (t instanceof dev.kpssos.platform.planner.persistence.PlannerStoreException store && store.sqlState() != null) {
        return store.sqlState();
      }
      if (t instanceof SQLException sql && sql.getSQLState() != null) {
        return sql.getSQLState();
      }
    }
    return null;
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

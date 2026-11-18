package dev.kpssos.platform.learning.shadow;

import dev.kpssos.platform.foundation.persistence.ContextBoundDataSource;
import dev.kpssos.platform.learning.LearningModule;
import dev.kpssos.platform.learning.LearningProperties;
import dev.kpssos.platform.learning.application.ApplyOutcome;
import dev.kpssos.platform.learning.application.ApplyPass;
import dev.kpssos.platform.learning.application.LearningFact;
import dev.kpssos.platform.learning.application.LearningShadowApplier;
import dev.kpssos.platform.learning.store.ShadowCursorStore;
import dev.kpssos.platform.learning.store.ShadowCursorStore.CursorRow;
import dev.kpssos.platform.learning.store.ShadowCursorStore.CursorStatus;
import dev.kpssos.platform.learning.store.ShadowCursorStore.IncidentKind;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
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
 * The Learning SHADOW CONSUMER (WAVE7_EXECUTION_BRIEF §2 T4 / T5 / T20, §4 W7-F). NON-AUTHORITATIVE: it mirrors the
 * progress-api {@code learning_fact_stream} facts from the platform event backbone into the Spring {@code learning}
 * schema and transfers no authority. It is NEVER wired into the application (T12, {@code
 * the_composition_never_wires_the_learning_shadow_consumer}): tests and the W7-X driver assemble it.
 *
 * <p>ONE cursor per learner ({@code stream_key} = the learner id, consumer {@value #CONSUMER_NAME}), based on the
 * learner's latest COMPLETED backfill checkpoint ({@code learningFactStream}, C5). Per fact, ONE transaction on the
 * Learning runtime DataSource:
 *
 * <ol>
 *   <li>claim the learner's cursor ({@code learning_shadow_claim_cursor}; it re-checks the checkpoint, so a backfill
 *       that starts or completes mid-pass stops that learner before the next fact: {@code SHADOW_NOT_READY});
 *   <li>sequence check: {@code <= base_watermark} = snapshot-covered (skip); {@code <= applied} = a duplicate only when
 *       the receipt at that position has the same event id and payload digest, else {@code REPLAY_CONFLICT}; an event id
 *       already receipted elsewhere = {@code REPLAY_CONFLICT}; {@code > applied + 1} = HOLD: the fact is parked in memory
 *       and the learner's stream records one hold pass ({@code learning_shadow_record_hold}) per consumer pass; past
 *       {@code kpss.platform.learning.shadow.max-hold-passes} (default 20) the gap is filed as {@code SEQUENCE_GAP} and
 *       halts THAT learner only — every other learner continues;
 *   <li>{@code applied + 1}: the §C5 operation ({@link LearningShadowApplier}) in a SAVEPOINT; applied = receipt + cursor
 *       advance ({@code learning_shadow_record_applied}) with the T20 {@code affected_topic_keys}; a typed refusal, an
 *       invalid envelope ({@code INVALID_ENVELOPE}, filed as the V019 kind {@code INVALID_FACT}) or an exception escaping
 *       the apply ({@code UNEXPECTED_FAILURE}) is persisted ({@code learning_shadow_record_incident}) and HALTS the
 *       learner's stream; the apply's writes roll back to the savepoint. No fact is ever dropped.
 * </ol>
 *
 * An invalid envelope is filed on its learner's stream as a durable {@code INVALID_FACT} incident: the learner is read
 * from {@code envelope.aggregateId}, or from {@code payload.userId} when the {@code aggregateId} is missing or not a UUID
 * (the incident detail then carries {@value #ATTRIBUTED_THROUGH_PAYLOAD}). An envelope from which NO learner can be
 * derived (neither field a UUID) has no learner stream to file on, so it is stored DURABLY as a consumer-level {@code
 * INVALID_ENVELOPE} incident keyed by its backbone row ({@code learning_consumer_incident} through {@code
 * learning_shadow_record_consumer_incident}; lead decision D-W7-F-incident-2): at most one row per backbone event id, so
 * a re-scan or a restarted consumer records nothing twice. It is never applied and never blocks the other learners (see
 * {@code process}); the scan position moves past its backbone transaction only after that incident is committed, so a
 * failed write leaves the row to a later pass. The reconciliation (W7-K) reports every such row as a global finding (the
 * run is never CLEAN while one exists), also when the orphan was its owner's LAST fact. When a later fact of the owning
 * learner arrives above the missing position, that learner additionally fails closed through a durable {@code
 * SEQUENCE_GAP}. {@link #unattributableEventIds()} is a per-instance convenience view of the same rows.
 *
 * A store / transaction failure rolls that fact's transaction back, stops the pass before it and leaves it (and the
 * rest of its backbone transaction) to a later pass. Backbone order: the {@code (append_xid, event_id)} keyset below the
 * visibility horizon ({@link LearningBackboneReader}); the facts of one backbone transaction are applied per learner in
 * {@code aggregateVersion} order; the scan position passes a backbone transaction only once all of its rows were
 * handled.
 *
 * <p><b>Rebase and re-scan.</b> A halted or not-yet-ready learner is revisited at the start of every pass ({@code
 * learning_shadow_open_cursor}): once its stream opens for the first time or rebases onto a newer completed checkpoint
 * (after {@code rebaselineUser}, C24), the consumer resets its scan position to the start, so the facts above the new
 * base are re-read; facts at or below it are snapshot-covered or receipted, never applied twice.
 */
public final class LearningShadowConsumer {

  /** The canonical consumer identity (V019 {@code consumer_name}). */
  public static final String CONSUMER_NAME = "learning-shadow";

  /** The fixed V019 refusal codes this consumer reacts to. */
  static final String NOT_SETTLED = "LS001";

  static final String REBASE_BACKWARDS = "LS002";

  /** The incident-detail marker of an invalid envelope filed on the learner named by {@code payload.userId}. */
  public static final String ATTRIBUTED_THROUGH_PAYLOAD =
      "attributed through payload.userId: envelope.aggregateId is missing or not a UUID";

  /** The consumer-incident detail marker of an invalid envelope that names no learner (D-W7-F-incident-2). */
  public static final String NO_LEARNER = "no learner: neither envelope.aggregateId nor payload.userId is a UUID";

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
  private record Item(LearningBackboneMessage message, LearningFact fact, String invalidReason) {
    UUID user() {
      return fact != null ? fact.userId() : LearningFactEnvelopeValidator.attributableUser(message);
    }

    long order() {
      if (fact != null) {
        return fact.sequence();
      }
      Long seq = LearningFactEnvelopeValidator.attributableSequence(message);
      return seq == null ? Long.MAX_VALUE : seq;
    }
  }

  /** A learner stream could not open / be claimed because its backfill is not settled (LS001 / LS002). */
  private static final class NotReadySignal extends RuntimeException {
    private static final long serialVersionUID = 1L;

    NotReadySignal() {
      super(null, null, false, false);
    }
  }

  private final LearningBackboneReader reader;
  private final LearningFactEnvelopeValidator validator;
  private final LearningShadowApplier applier;
  private final ShadowCursorStore store;
  private final LearningShadowReceiptReader receipts;
  private final String consumerName;
  private final int maxHoldPasses;
  private final TransactionTemplate tx;
  private final TransactionTemplate savepoint;

  private volatile LearningBackboneCursor position = LearningBackboneCursor.START;
  /** Facts parked behind a sequence gap, per learner, by sequence. */
  private final Map<UUID, TreeMap<Long, Item>> pending = new HashMap<>();
  /** Learners whose stream is halted or not ready, revisited at the start of every pass. */
  private final Set<UUID> parked = new HashSet<>();
  /** The base run key last seen per learner (a change = a rebase = a re-scan). */
  private final Map<UUID, String> knownBase = new HashMap<>();
  /** Backbone row ids of invalid envelopes that name no learner, durably recorded (bounded; a convenience view). */
  private final Set<String> unattributable = new java.util.LinkedHashSet<>();

  static final int MAX_UNATTRIBUTABLE_IDS = 1000;

  /**
   * @param reader the backbone reader (a narrow read-only backbone role)
   * @param runtime the Learning runtime DataSource (the apply, the stores and this consumer's transactions share it)
   * @param applier the per-fact §C5 operation
   * @param store the V019 cursor / receipt / incident write paths over {@code runtime}
   * @param consumerName the consumer identity ({@link #CONSUMER_NAME} in production)
   * @param maxHoldPasses the HOLD bound ({@code kpss.platform.learning.shadow.max-hold-passes})
   */
  public LearningShadowConsumer(
      LearningBackboneReader reader,
      ContextBoundDataSource runtime,
      LearningShadowApplier applier,
      ShadowCursorStore store,
      String consumerName,
      int maxHoldPasses) {
    this.reader = Objects.requireNonNull(reader, "reader");
    Objects.requireNonNull(runtime, "runtime");
    if (!LearningModule.CONTEXT_NAME.equals(runtime.contextName())) {
      throw new IllegalArgumentException("the shadow consumer runs only on the " + LearningModule.CONTEXT_NAME + " DataSource");
    }
    this.validator = new LearningFactEnvelopeValidator();
    this.applier = Objects.requireNonNull(applier, "applier");
    this.store = Objects.requireNonNull(store, "store");
    this.receipts = new LearningShadowReceiptReader(runtime);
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
  public static LearningShadowConsumer create(
      LearningBackboneReader reader,
      ContextBoundDataSource runtime,
      LearningShadowApplier applier,
      ShadowCursorStore store,
      LearningProperties.Shadow shadow) {
    return new LearningShadowConsumer(reader, runtime, applier, store, CONSUMER_NAME, shadow.maxHoldPasses());
  }

  public String consumerName() {
    return consumerName;
  }

  /** The in-memory backbone scan position. */
  public LearningBackboneCursor position() {
    return position;
  }

  /** Restart semantics: re-scan from the beginning (receipts and the apply cursors make it safe). */
  public synchronized void resetPosition() {
    this.position = LearningBackboneCursor.START;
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
   * The backbone row ids of the invalid envelopes this consumer instance read that name no learner (neither {@code
   * aggregateId} nor {@code payload.userId} is a UUID), in first-seen order, bounded to {@value #MAX_UNATTRIBUTABLE_IDS}.
   * A convenience view only: the durable record is {@code learning_consumer_incident} (D-W7-F-incident-2), written before
   * an id is listed here.
   */
  public synchronized List<String> unattributableEventIds() {
    return List.copyOf(unattributable);
  }

  /** The learner's durable cursor, if open. */
  public Optional<CursorRow> cursor(UUID userId) {
    return store.find(consumerName, userId);
  }

  /** Drains one bounded batch of settled facts. */
  public synchronized LearningShadowResult drainOnce(int batchSize) {
    Pass pass = new Pass();
    revisitParked(pass);
    if (pass.rescan) {
      position = LearningBackboneCursor.START;
      pending.clear();
    }

    List<LearningBackboneMessage> batch;
    try {
      batch = reader.poll(position, batchSize);
    } catch (RuntimeException backboneFailure) {
      // the backbone is unreadable, or one transaction is too large to read whole (fail closed): never advance
      pass.failed++;
      return pass.result(position);
    }
    pass.examined = batch.size();
    LearningBackboneCursor working = position;

    groups:
    for (List<LearningBackboneMessage> group : byTransaction(batch)) {
      for (Item item : inStreamOrder(group)) {
        if (!process(item, pass)) {
          break groups;
        }
      }
      // every row of this backbone transaction is handled: move past its last row (keyset order)
      working = group.get(group.size() - 1).position();
    }
    if (pass.failed == 0) {
      retryPending(pass);
    }
    if (pass.rescanAfter) {
      // a stream rebased in the middle of this pass: re-read from the start (covered / receipted facts are no-ops)
      working = LearningBackboneCursor.START;
      pending.clear();
    }
    this.position = working;
    return pass.result(working);
  }

  /**
   * Drains until nothing is visible after the scan position and nothing is parked, a pass fails, or {@code maxPasses}
   * is reached. A pass that finds nothing settled while a backlog remains waits a bounded moment and retries.
   */
  public LearningShadowResult drainToQuiescence(int batchSize, int maxPasses) {
    LearningShadowResult total = LearningShadowResult.empty(position);
    for (int i = 0; i < Math.max(1, maxPasses); i++) {
      LearningShadowResult last = drainOnce(batchSize);
      total = total.plus(last);
      if (last.failed() > 0) {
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
    final ApplyPass applyPass = new ApplyPass();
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
    int unattributable;
    int failed;
    /** A stream opened / rebased: reported; the scan was (or will be) reset to the start. */
    boolean rescan;
    /** A stream rebased mid-pass: reset the scan to the start AFTER this pass. */
    boolean rescanAfter;

    LearningShadowResult result(LearningBackboneCursor at) {
      return new LearningShadowResult(
          examined, applied, duplicates, covered, held, incidents, haltedSkipped, notReady, unattributable, failed, rescan, at);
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
        // reset BEFORE this pass polls (drainOnce): the learner's facts above its new base are re-read in this pass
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
   * Handles one row; {@code false} = stop the pass here (a transient failure), without moving the scan position past
   * this row's backbone transaction.
   *
   * <p>An invalid envelope with neither a parseable {@code aggregateId} nor a parseable {@code payload.userId} names no
   * learner stream (one with either is filed on that learner as {@code INVALID_FACT} in {@code handle}). It is stored
   * durably as a consumer-level {@code INVALID_ENVELOPE} incident keyed by its backbone row (D-W7-F-incident-2), in its
   * own transaction, idempotently (a re-read of the same backbone row records nothing new). Only once that write has
   * committed is the row counted ({@link LearningShadowResult#unattributable()}), listed ({@link
   * #unattributableEventIds()}) and passed (the scan position may then move past its backbone transaction); a failed
   * write stops the pass before the row. It is never applied and never blocks the other learners. If the row was a real
   * fact of some learner and a later fact of that learner arrives, that fact sits behind the missing position and becomes
   * a durable {@code SEQUENCE_GAP} incident after the hold bound.
   */
  private boolean process(Item item, Pass pass) {
    UUID user = item.user();
    if (user == null) {
      try {
        tx.execute(status -> recordConsumerIncident(item));
      } catch (RuntimeException transientFailure) {
        // nothing committed: stop the pass before this row (its backbone transaction is re-read by a later pass)
        pass.failed++;
        return false;
      }
      pass.unattributable++;
      rememberUnattributable(item.message().eventId());
      return true;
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
    Step step;
    try {
      step = tx.execute(status -> handle(item, user, pass));
    } catch (NotReadySignal notReady) {
      parked.add(user);
      pass.states.put(user, LearnerState.NOT_READY);
      pass.notReady++;
      return true;
    } catch (RuntimeException transientFailure) {
      if (isNotSettled(transientFailure)) {
        parked.add(user);
        pass.states.put(user, LearnerState.NOT_READY);
        pass.notReady++;
        return true;
      }
      pass.failed++;
      return false;
    }
    switch (Objects.requireNonNull(step)) {
      case APPLIED -> {
        pass.applied++;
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
  private Step handle(Item item, UUID user, Pass pass) {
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
      return Step.HALTED;
    }
    LearningFact fact = item.fact();
    if (fact == null) {
      Long seq = LearningFactEnvelopeValidator.attributableSequence(item.message());
      if (seq != null && seq <= cursor.baseWatermark()) {
        // an unreadable row at or below the learner's snapshot: the re-baseline is its acknowledgement
        return Step.SNAPSHOT_COVERED;
      }
      UUID rowId = uuidOrNull(item.message().eventId());
      String type = ShadowCursorStore.EVENT_TYPES.contains(item.message().eventType()) ? item.message().eventType() : null;
      LearningFactEnvelopeValidator.Attribution by = LearningFactEnvelopeValidator.attribution(item.message());
      String attributed =
          by != null && by.source() == LearningFactEnvelopeValidator.AttributionSource.PAYLOAD_USER_ID
              ? " [" + ATTRIBUTED_THROUGH_PAYLOAD + "]"
              : "";
      incident(
          user, IncidentKind.INVALID_FACT, seq, rowId, type, "INVALID_ENVELOPE: " + item.invalidReason() + attributed, List.of(), digestOf(item));
      return Step.INCIDENT;
    }
    long sequence = fact.sequence();
    if (sequence <= cursor.baseWatermark()) {
      return Step.SNAPSHOT_COVERED;
    }
    if (sequence <= cursor.appliedSequence()) {
      Optional<LearningShadowReceiptReader.Receipt> at = receipts.atPosition(consumerName, user, sequence);
      if (at.isPresent() && at.get().eventId().equals(fact.eventId()) && at.get().payloadDigest().equals(fact.payloadDigest())) {
        return Step.DUPLICATE;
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
      return Step.INCIDENT;
    }
    Optional<LearningShadowReceiptReader.Receipt> byId = receipts.byEventId(consumerName, fact.eventId());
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
      return Step.INCIDENT;
    }
    if (sequence > cursor.appliedSequence() + 1) {
      if (pass.heldThisPass.contains(user)) {
        return Step.HOLD_BUFFERED;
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
        return Step.INCIDENT;
      }
      store.recordHold(consumerName, user);
      return Step.HELD;
    }

    ApplyOutcome outcome = applyInSavepoint(fact, pass);
    if (outcome instanceof ApplyOutcome.Applied ok) {
      store.recordApplied(
          consumerName,
          user,
          new ShadowCursorStore.AppliedFact(sequence, fact.eventId(), fact.eventType(), fact.payloadDigest(), ok.affectedTopicKeys(), fact.occurredAt()));
      return Step.APPLIED;
    }
    ApplyOutcome.Rejected rejected = (ApplyOutcome.Rejected) outcome;
    incident(user, rejected.kind(), sequence, fact.eventId(), fact.eventType(), rejected.detail(), boundedRefs(rejected.refs()), fact.payloadDigest());
    return Step.INCIDENT;
  }

  /** The apply in its own savepoint: any exception rolls back to it and becomes an UNEXPECTED_FAILURE incident. */
  private ApplyOutcome applyInSavepoint(LearningFact fact, Pass pass) {
    try {
      return Objects.requireNonNull(
          savepoint.execute(
              status -> {
                ApplyOutcome outcome = applier.apply(fact, pass.applyPass);
                if (!(outcome instanceof ApplyOutcome.Applied)) {
                  // a typed refusal keeps none of the operation's writes: roll back to the savepoint
                  status.setRollbackOnly();
                }
                return outcome;
              }),
          "the apply returned no outcome");
    } catch (RuntimeException escaped) {
      return new ApplyOutcome.Rejected(
          IncidentKind.UNEXPECTED_FAILURE, "the apply escaped with " + escaped.getClass().getName(), List.of());
    }
  }

  /**
   * The durable record of an invalid envelope that names no learner (D-W7-F-incident-2): one {@code
   * learning_consumer_incident} row per backbone row, keys / codes / digests only.
   */
  private UUID recordConsumerIncident(Item item) {
    LearningBackboneMessage m = item.message();
    String type = ShadowCursorStore.EVENT_TYPES.contains(m.eventType()) ? m.eventType() : null;
    String detail = "INVALID_ENVELOPE: " + item.invalidReason() + " [" + NO_LEARNER + "]";
    return store.recordConsumerIncident(
        consumerName,
        new ShadowCursorStore.ConsumerIncident(
            ShadowCursorStore.ConsumerIncidentKind.INVALID_ENVELOPE,
            UUID.fromString(m.eventId()),
            m.appendXid(),
            type,
            detail.length() > 2000 ? detail.substring(0, 2000) : detail,
            digestOf(item)));
  }

  private void incident(UUID user, IncidentKind kind, Long sequence, UUID eventId, String eventType, String detail, List<String> refs, String digest) {
    String bounded = detail.length() > 2000 ? detail.substring(0, 2000) : detail;
    store.recordIncident(consumerName, user, new ShadowCursorStore.Incident(kind, sequence, eventId, eventType, bounded, refs, digest));
  }

  private static List<String> boundedRefs(List<String> refs) {
    return refs.size() <= 200 ? refs : refs.subList(0, 200);
  }

  private static String digestOf(Item item) {
    return LearningFactEnvelopeValidator.digest(item.message().envelopeJson());
  }

  /** Consecutive rows of one backbone transaction (equal {@code append_xid}), in keyset order. */
  static List<List<LearningBackboneMessage>> byTransaction(List<LearningBackboneMessage> batch) {
    List<List<LearningBackboneMessage>> groups = new ArrayList<>();
    List<LearningBackboneMessage> current = null;
    for (LearningBackboneMessage message : batch) {
      if (current == null || current.get(0).appendXid() != message.appendXid()) {
        current = new ArrayList<>();
        groups.add(current);
      }
      current.add(message);
    }
    return groups;
  }

  /** The rows of one backbone transaction, validated, ordered by learner then {@code aggregateVersion}. */
  private List<Item> inStreamOrder(List<LearningBackboneMessage> group) {
    List<Item> items = new ArrayList<>();
    for (LearningBackboneMessage message : group) {
      try {
        items.add(new Item(message, validator.validate(message), null));
      } catch (InvalidLearningEnvelopeException invalid) {
        items.add(new Item(message, null, invalid.reason()));
      } catch (RuntimeException unexpected) {
        items.add(new Item(message, null, "the envelope could not be read (" + unexpected.getClass().getName() + ")"));
      }
    }
    items.sort(
        Comparator.comparing((Item i) -> i.user() == null ? "" : i.user().toString()).thenComparingLong(Item::order));
    return items;
  }

  /** True iff the failure is a V019 "not settled" refusal (LS001: no completed checkpoint / backfill running; LS002). */
  static boolean isNotSettled(Throwable failure) {
    String state = sqlState(failure);
    return NOT_SETTLED.equals(state) || REBASE_BACKWARDS.equals(state);
  }

  /** The first SQLSTATE in the cause chain (a {@link SQLException}, or a store exception exposing {@code sqlState()}). */
  static String sqlState(Throwable failure) {
    Set<Throwable> seen = new HashSet<>();
    for (Throwable t = failure; t != null && seen.add(t); t = t.getCause()) {
      if (t instanceof SQLException sql && sql.getSQLState() != null) {
        return sql.getSQLState();
      }
      try {
        java.lang.reflect.Method m = t.getClass().getMethod("sqlState");
        Object state = m.invoke(t);
        if (state instanceof String s && !s.isEmpty()) {
          return s;
        }
      } catch (ReflectiveOperationException | RuntimeException ignored) {
        // not a store exception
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

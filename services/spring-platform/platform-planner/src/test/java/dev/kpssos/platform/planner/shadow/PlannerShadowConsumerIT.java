package dev.kpssos.platform.planner.shadow;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.node.ObjectNode;
import dev.kpssos.platform.planner.port.PlannerPreparationScope;
import dev.kpssos.platform.planner.shadow.PlannerFacts.Day;
import dev.kpssos.platform.planner.shadow.PlannerFacts.Task;
import dev.kpssos.platform.planner.store.PlannerMirrorStore.TaskMirror;
import dev.kpssos.platform.planner.store.PlannerOrigin;
import dev.kpssos.platform.planner.store.PlannerShadowCursorStore.CursorRow;
import dev.kpssos.platform.planner.store.PlannerShadowCursorStore.CursorStatus;
import dev.kpssos.platform.planner.store.SealedDayStore.ChangeCause;
import dev.kpssos.platform.planner.store.SealedDayStore.PostSealChange;
import dev.kpssos.platform.planner.store.SealedDayStore.SealOrigin;
import dev.kpssos.platform.planner.store.SealedDayStore.SealedDayRecord;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.stream.LongStream;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * W8-F — the Planner shadow consumer on real PostgreSQL 17 ({@link PlannerShadowHarness}; WAVE8_EXECUTION_BRIEF §4 W8-F
 * tests): W8-E's real backfill opens each learner's stream at its watermark, facts travel through the REAL {@code
 * platform_event_backbone} table, and every write runs as the runtime role through W8-E's stores and the V020 SECURITY
 * DEFINER functions. Synthetic learners only.
 */
class PlannerShadowConsumerIT {

  private static final UUID A = UUID.fromString("00000000-0000-4000-8000-0000008f0a01");
  private static final UUID B = UUID.fromString("00000000-0000-4000-8000-0000008f0b01");
  private static final String TS1 = "2026-07-15T18:00:00.000000Z";
  private static final String TS2 = "2026-07-16T00:05:00.000000Z";

  private PlannerShadowHarness h;

  @BeforeEach
  void setUp() {
    h = new PlannerShadowHarness();
  }

  @AfterEach
  void tearDown() {
    h.close();
  }

  /** A learner with one day of {@code tasks} pending tasks. */
  private static PlannerFacts learner(UUID user, int tasks) {
    PlannerFacts m = new PlannerFacts(user);
    Day d = m.day("2026-07-15", 1);
    for (int i = 0; i < tasks; i++) {
      m.task(d, i, "Synthetic task " + i);
    }
    return m;
  }

  private static Task task(PlannerFacts m, int index) {
    return new ArrayList<>(m.tasks.values()).get(index);
  }

  private static Day day(PlannerFacts m, int index) {
    return new ArrayList<>(m.days.values()).get(index);
  }

  /** One {@code task_status_set} fact for {@code t} with status {@code status}. */
  private static ObjectNode statusFact(PlannerFacts m, Task t, String status) {
    t.status = status;
    t.completedAt = "tamamlandi".equals(status) ? TS1 : null;
    t.updatedAt = TS1;
    return single(m.write("task_status_set").task(t).facts());
  }

  private static ObjectNode single(List<ObjectNode> facts) {
    assertThat(facts).hasSize(1);
    return facts.get(0);
  }

  // ==================================================================================================== in order

  @Test
  void an_in_order_apply_equals_the_final_baseline_mirror_row_by_row() throws Exception {
    PlannerFacts m = new PlannerFacts(A);
    Day d1 = m.day("2026-07-15", 1);
    Day d2 = m.day("2026-07-16", 2);
    Day d3 = m.day("2026-07-17", 3);
    Task t1 = m.task(d1, 0, "Turev tekrar");
    Task t2 = m.task(d1, 1, "Turev soru");
    Task t3 = m.task(d1, 2, "Limit soru");
    Task t4 = m.task(d1, 3, "Bilinmeyen konu");
    t4.topic = "unknown-legacy-topic";
    Task t5 = m.task(d2, 0, "Integral soru");
    Task t6 = m.task(d2, 1, "Integral konu");
    t6.type = "konu_calisma";
    t6.target = null;
    m.sequence = 10; // the facts 1..10 are already in the baseline the backfill reads
    m.dayStream = 3;
    String t3AtBaseline = m.rowSha(t3);
    h.backfill("run-1", m.baseline());

    List<List<ObjectNode>> writes = new ArrayList<>();
    // w1 setTaskStatus
    t1.status = "tamamlandi";
    t1.completedAt = TS1;
    t1.updatedAt = TS1;
    writes.add(m.write("task_status_set").task(t1).facts());
    // w2 carryover: the source keeps its count, the child gets count + 1 and the remainder as its target
    t2.status = "devredildi";
    t2.updatedAt = TS1;
    Task carried = m.child(t2, d2, 2, 1);
    carried.target = 30;
    writes.add(m.write("carryover").carrySource(t2, 10, 0, 40).task(carried).facts());
    // w3 appendTask with a key that does not resolve
    Task appended = m.task(d2, 3, "Ek gorev");
    appended.topic = "unknown-appended-topic";
    writes.add(m.write("appended").task(appended).facts());
    // w4 reconcile
    t5.status = "tamamlandi";
    t5.completedAt = TS1;
    t5.updatedAt = TS1;
    writes.add(m.write("reconciled").reconciled(t5, 45).facts());
    // w5 sealDay d1
    d1.closedAt = TS2;
    d1.updatedAt = TS2;
    writes.add(m.write("sealed").day(d1).facts());
    long sealPosition = m.sequence;
    String d1SealedSet = m.taskSetSha(d1);
    String d1SealedRow = m.rowSha(d1);
    // w6 post-seal setTaskStatus (C7)
    t3.status = "iptal";
    t3.cancelNote = "Vazgecildi";
    t3.updatedAt = TS2;
    writes.add(m.write("task_status_set").task(t3).facts());
    long postSealPosition = m.sequence;
    // w7 declareRestDay d2: every pending task moves, children at carry_count 0 (C19), the day becomes a rest day
    t6.status = "devredildi";
    t6.updatedAt = TS2;
    appended.status = "devredildi";
    appended.updatedAt = TS2;
    Task rest1 = m.child(t6, d3, 0, 0);
    Task rest2 = m.child(appended, d3, 1, 0);
    d2.rest = true;
    d2.updatedAt = TS2;
    writes.add(m.write("rest_day").task(t6).task(appended).task(rest1).task(rest2).day(d2).facts());
    // w8 importProgram with an already-sealed day (C7): its task facts precede its day fact (T4)
    Day d4 = m.day("2026-07-18", 4);
    d4.closedAt = TS2;
    d4.note = "Ice aktarilan not";
    Task i1 = m.task(d4, 0, "Aktarilan 1");
    Task i2 = m.task(d4, 1, "Aktarilan 2");
    writes.add(m.write("imported").task(i1).task(i2).day(d4).facts());

    int total = 0;
    for (List<ObjectNode> w : writes) {
      h.publishInOneTransaction(w);
      total += w.size();
    }
    PlannerShadowConsumer consumer = h.consumer();
    PlannerShadowResult r = consumer.drainToQuiescence(100, 20);

    assertThat(r.applied()).isEqualTo(total);
    assertThat(r.incidents()).isZero();
    assertThat(r.sealedRecords()).isEqualTo(2);
    assertThat(r.postSealChanges()).isEqualTo(1);
    assertThat(h.incidents(A)).isEmpty();
    CursorRow cursor = h.cursor(A);
    assertThat(cursor.status()).isEqualTo(CursorStatus.OPEN);
    assertThat(cursor.baseWatermark()).isEqualTo(10);
    assertThat(cursor.appliedSequence()).isEqualTo(m.sequence);
    assertThat(h.receipts(A)).containsExactlyElementsOf(LongStream.rangeClosed(11, m.sequence).boxed().toList());

    // the mirror equals the final legacy state, row by row
    assertThat(h.mirrorRowShas(A)).isEqualTo(m.rowShas());
    // ... and equals what W8-E's real backfill of that final state holds (a fresh datastore: one provisioning at a time,
    // because the context roles are cluster-wide)
    var shadowShas = h.mirrorRowShas(A);
    SealedDayRecord shadowImport = h.runtimeStores.sealedDays().find(d4.id).orElseThrow();
    SealedDayRecord shadowSeal = h.runtimeStores.sealedDays().find(d1.id).orElseThrow();
    List<PostSealChange> post = h.runtimeStores.sealedDays().postSealChangesOf(d1.id);
    TaskMirror tail = h.runtimeStores.mirrors().findTask(t3.id).orElseThrow();
    TaskMirror untouched = h.runtimeStores.mirrors().findTask(t4.id).orElseThrow();
    TaskMirror child = h.runtimeStores.mirrors().findTask(carried.id).orElseThrow();
    TaskMirror restChild = h.runtimeStores.mirrors().findTask(rest1.id).orElseThrow();
    TaskMirror appendedRow = h.runtimeStores.mirrors().findTask(appended.id).orElseThrow();
    var unmapped = h.runtimeStores.mirrors().unmappedOf("planner-shadow");
    var importedDay = h.runtimeStores.mirrors().findDay(d4.id).orElseThrow();
    var restDay = h.runtimeStores.mirrors().findDay(d2.id).orElseThrow();
    boolean d2Record = h.runtimeStores.sealedDays().find(d2.id).isPresent();
    h.close();
    h = new PlannerShadowHarness();
    h.backfill("run-final", m.baseline());
    assertThat(shadowShas).isEqualTo(h.mirrorRowShas(A));
    SealedDayRecord backfilledImport = h.backfillStores.sealedDays().find(d4.id).orElseThrow();
    assertThat(shadowImport.taskCount()).isEqualTo(backfilledImport.taskCount()).isEqualTo(2);
    assertThat(shadowImport.taskSetSha256()).isEqualTo(backfilledImport.taskSetSha256());
    assertThat(shadowImport.dayRowSha256()).isEqualTo(backfilledImport.dayRowSha256());

    // T7: the live seal records the state at the seal point; the import records IMPORTED_SEALED
    SealedDayRecord sealed = shadowSeal;
    assertThat(sealed.sealOrigin()).isEqualTo(SealOrigin.LIVE_TAIL);
    assertThat(sealed.origin()).isEqualTo(PlannerOrigin.LIVE_TAIL);
    assertThat(sealed.taskCount()).isEqualTo(4);
    assertThat(sealed.taskSetSha256()).isEqualTo(d1SealedSet).isNotEqualTo(m.taskSetSha(d1));
    assertThat(sealed.dayRowSha256()).isEqualTo(d1SealedRow);
    assertThat(sealed.closedAtToken()).isEqualTo(TS2);
    assertThat(sealed.sourcePosition()).isEqualTo(sealPosition);
    assertThat(sealed.preparationId()).isEqualTo(PlannerShadowHarness.preparationOf(A));
    assertThat(shadowImport.sealOrigin()).isEqualTo(SealOrigin.IMPORTED_SEALED);
    assertThat(d2Record).isFalse();
    assertThat(post).hasSize(1);
    assertThat(post.get(0).legacyTaskId()).isEqualTo(t3.id);
    assertThat(post.get(0).cause()).isEqualTo(ChangeCause.TASK_STATUS_SET);
    assertThat(post.get(0).sourcePosition()).isEqualTo(postSealPosition);
    assertThat(post.get(0).rowSha256Before()).isEqualTo(t3AtBaseline);
    assertThat(post.get(0).rowSha256After()).isEqualTo(m.rowSha(t3));
    assertThat(post.get(0).origin()).isEqualTo(PlannerOrigin.LIVE_TAIL);

    // tail rows keep digests only (T19); untouched rows keep their baseline form; attribution and T9 are applied
    assertThat(tail.origin()).isEqualTo(PlannerOrigin.LIVE_TAIL);
    assertThat(tail.title()).isNull();
    assertThat(tail.titleDigest().sha256()).isEqualTo(PlannerFacts.utf8Sha("Limit soru"));
    assertThat(tail.cancelNote()).isNull();
    assertThat(tail.cancelNoteDigest().sha256()).isEqualTo(PlannerFacts.utf8Sha("Vazgecildi"));
    assertThat(tail.curriculumTopicId()).isEqualTo(PlannerShadowHarness.topicId("matematik", "turev"));
    assertThat(tail.sourcePosition()).isEqualTo(postSealPosition);
    assertThat(untouched.origin()).isEqualTo(PlannerOrigin.MIGRATION_BASELINE);
    assertThat(untouched.title()).isEqualTo("Bilinmeyen konu");
    assertThat(untouched.sourcePosition()).isEqualTo(10);
    assertThat(child.preparationId()).isEqualTo(PlannerShadowHarness.preparationOf(A));
    assertThat(child.curriculumTopicId()).isEqualTo(PlannerShadowHarness.topicId("matematik", "turev"));
    assertThat(child.carryCount()).isEqualTo(1);
    assertThat(restChild.carryCount()).isZero();
    assertThat(appendedRow.curriculumTopicId()).isNull();
    assertThat(unmapped)
        .extracting(u -> u.legacyTaskId())
        .containsExactlyInAnyOrder(appended.id, rest2.id);
    assertThat(importedDay.note()).isNull();
    assertThat(importedDay.noteDigest().sha256()).isEqualTo(PlannerFacts.utf8Sha("Ice aktarilan not"));
    assertThat(restDay.isRestDay()).isTrue();
  }

  // ==================================================================================================== gaps

  @Test
  void a_shuffled_delivery_with_a_gap_holds_then_resumes_in_order() {
    PlannerFacts m = learner(A, 3);
    h.backfill("run-1", m.baseline());
    ObjectNode f1 = statusFact(m, task(m, 0), "tamamlandi");
    ObjectNode f2 = statusFact(m, task(m, 1), "iptal");
    ObjectNode f3 = statusFact(m, task(m, 2), "tamamlandi");
    ObjectNode f4 = statusFact(m, task(m, 0), "bekliyor");
    h.publish(f1, f4, f3); // f2 is late; f4 arrives before f3
    PlannerShadowConsumer consumer = h.consumer();

    PlannerShadowResult first = consumer.drainOnce(100);
    assertThat(first.applied()).isEqualTo(1);
    assertThat(first.held()).isEqualTo(2);
    CursorRow holding = h.cursor(A);
    assertThat(holding.status()).isEqualTo(CursorStatus.HOLDING);
    assertThat(holding.appliedSequence()).isEqualTo(1);
    assertThat(holding.holdPasses()).isEqualTo(1);
    assertThat(consumer.pendingCount()).isEqualTo(2);

    PlannerShadowResult second = consumer.drainOnce(100); // nothing new: one more hold pass, still nothing applied
    assertThat(second.applied()).isZero();
    assertThat(h.cursor(A).holdPasses()).isEqualTo(2);

    h.publish(f2);
    PlannerShadowResult resumed = consumer.drainToQuiescence(100, 10);
    assertThat(resumed.applied()).isEqualTo(3);
    assertThat(resumed.incidents()).isZero();
    CursorRow open = h.cursor(A);
    assertThat(open.status()).isEqualTo(CursorStatus.OPEN);
    assertThat(open.appliedSequence()).isEqualTo(4);
    assertThat(open.holdPasses()).isZero();
    assertThat(h.receipts(A)).containsExactly(1L, 2L, 3L, 4L);
    assertThat(h.mirrorRowShas(A)).isEqualTo(m.rowShas());
  }

  @Test
  void a_gap_past_the_hold_bound_halts_only_that_learner_with_a_sequence_gap_incident() {
    PlannerFacts a = learner(A, 2);
    PlannerFacts b = learner(B, 2);
    h.backfill("run-1", a.baseline(), b.baseline());
    ObjectNode a1 = statusFact(a, task(a, 0), "tamamlandi");
    statusFact(a, task(a, 1), "iptal"); // a2 is never delivered
    ObjectNode a3 = statusFact(a, task(a, 0), "bekliyor");
    h.publish(a1, a3);
    PlannerShadowConsumer consumer = h.consumer(2);

    consumer.drainOnce(100); // a1 applied, a3 held (pass 1)
    consumer.drainOnce(100); // pass 2
    h.publish(statusFact(b, task(b, 0), "tamamlandi"));
    PlannerShadowResult third = consumer.drainOnce(100); // bound reached: SEQUENCE_GAP, A halts; B applies
    assertThat(third.incidents()).isEqualTo(1);
    assertThat(h.cursor(A).status()).isEqualTo(CursorStatus.HALTED);
    assertThat(h.cursor(A).appliedSequence()).isEqualTo(1);
    assertThat(h.incidents(A)).singleElement().asString().startsWith("SEQUENCE_GAP|3|expected sequence 2");
    assertThat(h.cursor(B).status()).isEqualTo(CursorStatus.OPEN);
    assertThat(h.cursor(B).appliedSequence()).isEqualTo(1);
    h.publish(statusFact(b, task(b, 1), "tamamlandi"));
    consumer.drainToQuiescence(100, 5);
    assertThat(h.cursor(B).appliedSequence()).isEqualTo(2);
    assertThat(h.receipts(A)).containsExactly(1L);
  }

  // ==================================================================================================== duplicates

  @Test
  void a_duplicate_delivery_leaves_one_receipt_and_a_conflicting_redelivery_halts() {
    PlannerFacts m = learner(A, 2);
    h.backfill("run-1", m.baseline());
    ObjectNode f1 = statusFact(m, task(m, 0), "tamamlandi");
    ObjectNode f2 = statusFact(m, task(m, 1), "tamamlandi");
    h.publish(f1, f2);
    PlannerShadowConsumer consumer = h.consumer();
    assertThat(consumer.drainToQuiescence(100, 5).applied()).isEqualTo(2);

    consumer.resetPosition(); // a restart re-reads every row
    PlannerShadowResult again = consumer.drainToQuiescence(100, 5);
    assertThat(again.applied()).isZero();
    assertThat(again.duplicates()).isEqualTo(2);
    assertThat(h.receipts(A)).containsExactly(1L, 2L);
    assertThat(h.cursor(A).appliedCount()).isEqualTo(2);
    assertThat(h.incidents(A)).isEmpty();

    // the same position under ANOTHER event id is not a duplicate: REPLAY_CONFLICT halts the learner
    ObjectNode conflicting = f2.deepCopy();
    conflicting.put("eventId", UUID.randomUUID().toString());
    h.publish(conflicting);
    PlannerShadowResult conflict = consumer.drainToQuiescence(100, 5);
    assertThat(conflict.incidents()).isEqualTo(1);
    assertThat(h.incidents(A)).singleElement().asString().startsWith("REPLAY_CONFLICT|2|");
    assertThat(h.cursor(A).status()).isEqualTo(CursorStatus.HALTED);
    assertThat(h.receipts(A)).containsExactly(1L, 2L);
  }

  // ==================================================================================================== watermark

  @Test
  void a_fact_at_or_below_the_backfill_watermark_is_skipped_and_counted() {
    PlannerFacts m = learner(A, 3);
    ObjectNode f1 = statusFact(m, task(m, 0), "tamamlandi");
    ObjectNode f2 = statusFact(m, task(m, 1), "iptal");
    ObjectNode f3 = statusFact(m, task(m, 2), "tamamlandi");
    h.backfill("run-1", m.baseline()); // the baseline already holds f1..f3 (watermark 3)
    ObjectNode f4 = statusFact(m, task(m, 0), "bekliyor");
    h.publish(f1, f2, f3, f4);

    PlannerShadowResult r = h.consumer().drainToQuiescence(100, 5);
    assertThat(r.snapshotCovered()).isEqualTo(3);
    assertThat(r.applied()).isEqualTo(1);
    assertThat(h.cursor(A).baseWatermark()).isEqualTo(3);
    assertThat(h.receipts(A)).containsExactly(4L);
    assertThat(h.mirrorRowShas(A)).isEqualTo(m.rowShas());
    assertThat(h.runtimeStores.mirrors().findTask(task(m, 1).id).orElseThrow().origin()).isEqualTo(PlannerOrigin.MIGRATION_BASELINE);
  }

  // ==================================================================================================== malformed

  @Test
  void a_malformed_envelope_becomes_an_incident_and_the_cursor_does_not_advance() {
    PlannerFacts m = learner(A, 3);
    h.backfill("run-1", m.baseline());
    ObjectNode f1 = statusFact(m, task(m, 0), "tamamlandi");
    String t1AfterF1 = m.rowSha(task(m, 1));
    ObjectNode f2 = statusFact(m, task(m, 1), "iptal");
    ((ObjectNode) f2.get("payload")).put("preparationId", UUID.randomUUID().toString()); // closed payload: unknown property
    ObjectNode f3 = statusFact(m, task(m, 2), "tamamlandi");
    h.publish(f1, f2, f3);
    PlannerShadowConsumer consumer = h.consumer();

    PlannerShadowResult r = consumer.drainToQuiescence(100, 5);
    assertThat(r.applied()).isEqualTo(1);
    assertThat(r.incidents()).isEqualTo(1);
    assertThat(r.haltedSkipped()).isEqualTo(1);
    assertThat(h.incidents(A))
        .singleElement()
        .asString()
        .isEqualTo("INVALID_FACT|2|INVALID_ENVELOPE: unknown property payload.preparationId");
    CursorRow cursor = h.cursor(A);
    assertThat(cursor.status()).isEqualTo(CursorStatus.HALTED);
    assertThat(cursor.appliedSequence()).isEqualTo(1);
    assertThat(cursor.haltedIncidentId()).isNotNull();
    assertThat(h.receipts(A)).containsExactly(1L);
    assertThat(h.runtimeStores.mirrors().findTask(task(m, 1).id).orElseThrow().rowSha256()).isEqualTo(t1AfterF1);

    PlannerShadowResult later = consumer.drainOnce(100); // still halted: nothing applied until a re-baseline
    assertThat(later.applied()).isZero();
    assertThat(h.cursor(A).appliedSequence()).isEqualTo(1);
  }

  @Test
  void an_envelope_naming_no_learner_stops_the_pass_and_the_scan_never_passes_it() {
    PlannerFacts m = learner(A, 2);
    h.backfill("run-1", m.baseline());
    ObjectNode f1 = statusFact(m, task(m, 0), "tamamlandi");
    ObjectNode f2 = statusFact(m, task(m, 1), "tamamlandi");
    h.publish(f1);
    String orphan = UUID.randomUUID().toString();
    h.publishRaw(orphan, PlannerFactEnvelopeValidator.TASK_STATE_CHANGED, "{\"eventId\":\"" + orphan + "\",\"payload\":{}}");
    h.publish(f2);
    PlannerShadowConsumer consumer = h.consumer();

    PlannerShadowResult first = consumer.drainOnce(100);
    assertThat(first.applied()).isEqualTo(1);
    assertThat(first.unattributable()).isEqualTo(1);
    assertThat(first.stopped()).isTrue();
    PlannerBackboneCursor stoppedAt = consumer.position();
    PlannerShadowResult second = consumer.drainToQuiescence(100, 3);
    assertThat(second.applied()).isZero();
    assertThat(second.unattributable()).isEqualTo(1);
    assertThat(consumer.position()).isEqualTo(stoppedAt);
    assertThat(consumer.unattributableEventIds()).containsExactly(orphan);
    assertThat(h.receipts(A)).containsExactly(1L);
    assertThat(h.incidents(A)).isEmpty();
  }

  // ==================================================================================================== sealed days

  @Test
  void a_seal_then_a_post_seal_edit_leaves_one_unchanged_record_and_one_post_seal_row() {
    PlannerFacts m = learner(A, 2);
    Day d = day(m, 0);
    h.backfill("run-1", m.baseline());
    d.closedAt = TS2;
    d.updatedAt = TS2;
    h.publishEach(m.write("sealed").day(d).facts());
    PlannerShadowConsumer consumer = h.consumer();
    consumer.drainToQuiescence(100, 5);
    SealedDayRecord atSeal = h.runtimeStores.sealedDays().find(d.id).orElseThrow();
    assertThat(atSeal.sealOrigin()).isEqualTo(SealOrigin.LIVE_TAIL);
    assertThat(atSeal.taskCount()).isEqualTo(2);
    assertThat(atSeal.taskSetSha256()).isEqualTo(m.taskSetSha(d));
    assertThat(atSeal.sourcePosition()).isEqualTo(1);

    Task t = task(m, 0);
    String before = m.rowSha(t);
    ObjectNode edit = statusFact(m, t, "tamamlandi");
    h.publish(edit);
    PlannerShadowResult r = consumer.drainToQuiescence(100, 5);
    assertThat(r.postSealChanges()).isEqualTo(1);
    assertThat(r.sealedRecords()).isZero();

    assertThat(h.runtimeStores.sealedDays().find(d.id).orElseThrow()).isEqualTo(atSeal);
    assertThat(h.runtimeStores.sealedDays().sealedOf(A)).hasSize(1);
    List<PostSealChange> post = h.runtimeStores.sealedDays().postSealChangesOf(d.id);
    assertThat(post).singleElement().satisfies(c -> {
      assertThat(c.legacyTaskId()).isEqualTo(t.id);
      assertThat(c.cause()).isEqualTo(ChangeCause.TASK_STATUS_SET);
      assertThat(c.sourcePosition()).isEqualTo(2);
      assertThat(c.rowSha256Before()).isEqualTo(before);
      assertThat(c.rowSha256After()).isEqualTo(m.rowSha(t));
    });
    assertThat(h.mirrorRowShas(A)).isEqualTo(m.rowShas());

    consumer.resetPosition(); // a redelivery writes no second post-seal row
    assertThat(consumer.drainToQuiescence(100, 5).duplicates()).isEqualTo(2);
    assertThat(h.runtimeStores.sealedDays().postSealChangesOf(d.id)).hasSize(1);
  }

  @Test
  void an_import_with_a_sealed_day_records_it_as_imported_sealed_at_the_backfill_seal_point() throws Exception {
    PlannerFacts m = new PlannerFacts(A);
    h.backfill("run-1", m.baseline()); // a provisioned-later learner: no rows at the watermark
    Day sealedDay = m.day("2026-07-15", 1);
    sealedDay.closedAt = TS2;
    sealedDay.note = "Gecmis gun";
    Day open = m.day("2026-07-16", 2);
    m.task(sealedDay, 0, "Aktarilan 1");
    m.task(sealedDay, 1, "Aktarilan 2");
    m.task(sealedDay, 2, "Aktarilan 3");
    m.task(open, 0, "Aktarilan 4");
    List<ObjectNode> facts = m.write("imported").task(task(m, 0)).task(task(m, 1)).task(task(m, 2)).task(task(m, 3)).day(sealedDay).day(open).facts();
    h.publishInOneTransaction(facts);

    PlannerShadowResult r = h.consumer().drainToQuiescence(100, 5);
    assertThat(r.applied()).isEqualTo(6);
    assertThat(r.sealedRecords()).isEqualTo(1);
    SealedDayRecord record = h.runtimeStores.sealedDays().find(sealedDay.id).orElseThrow();
    assertThat(record.sealOrigin()).isEqualTo(SealOrigin.IMPORTED_SEALED);
    assertThat(record.taskCount()).isEqualTo(3).isEqualTo(m.taskCount(sealedDay));
    assertThat(record.taskSetSha256()).isEqualTo(m.taskSetSha(sealedDay));
    assertThat(record.sourcePosition()).isEqualTo(5);
    assertThat(record.migratedAt()).isNull();
    assertThat(h.runtimeStores.sealedDays().find(open.id)).isEmpty();
    assertThat(h.runtimeStores.sealedDays().postSealChangesOf(sealedDay.id)).isEmpty();
    assertThat(h.mirrorRowShas(A)).isEqualTo(m.rowShas());
  }

  @Test
  void a_day_first_seen_sealed_by_another_writer_is_a_domain_rule_divergence() {
    PlannerFacts m = learner(A, 1);
    Day d = day(m, 0);
    h.backfill("run-1", m.baseline());
    d.closedAt = TS2;
    h.publishEach(m.write("rest_day").day(d).facts());
    PlannerShadowResult r = h.consumer().drainToQuiescence(100, 5);
    assertThat(r.applied()).isZero();
    assertThat(h.incidents(A)).singleElement().asString().startsWith("DOMAIN_RULE_DIVERGENCE|1|");
    assertThat(h.runtimeStores.sealedDays().find(d.id)).isEmpty();
    assertThat(h.runtimeStores.mirrors().findDay(d.id).orElseThrow().closedAt()).isNull(); // rolled back to the savepoint
  }

  // ==================================================================================================== volume

  @Test
  void twelve_hundred_facts_are_applied_in_bounded_batches() throws Exception {
    PlannerFacts m = new PlannerFacts(A);
    h.backfill("run-1", m.baseline());
    PlannerFacts.Write provision = m.write("provisioned");
    for (int d = 0; d < 12; d++) {
      Day day = m.day(String.format("2026-07-%02d", 15 + d), d + 1);
      provision.day(day);
      for (int i = 0; i < 99; i++) {
        provision.task(m.task(day, i, "Gorev " + d + "-" + i));
      }
    }
    List<ObjectNode> facts = provision.facts();
    assertThat(facts).hasSize(1200);
    // the relay publishes at most 500 envelopes per backbone transaction (T5)
    h.publishInOneTransaction(facts.subList(0, 500));
    h.publishInOneTransaction(facts.subList(500, 1000));
    h.publishInOneTransaction(facts.subList(1000, 1200));
    assertThat(h.backboneTransactionSizes()).containsExactly(500L, 500L, 200L);

    PlannerShadowConsumer consumer = h.consumer();
    int passes = 0;
    int applied = 0;
    while (consumer.backlog() > 0 && passes < 10) {
      PlannerShadowResult r = consumer.drainOnce(PlannerBackboneReader.MAX_BATCH);
      assertThat(r.examined()).isLessThanOrEqualTo(PlannerBackboneReader.MAX_BATCH);
      assertThat(r.stopped()).isFalse();
      applied += r.applied();
      passes++;
    }
    assertThat(applied).isEqualTo(1200);
    assertThat(passes).isGreaterThanOrEqualTo(3);
    assertThat(h.cursor(A).appliedSequence()).isEqualTo(1200);
    assertThat(h.receipts(A)).hasSize(1200);
    assertThat(h.mirrorRowShas(A)).isEqualTo(m.rowShas());
  }

  @Test
  void one_backbone_transaction_above_the_batch_bound_fails_closed() throws Exception {
    PlannerFacts m = new PlannerFacts(B);
    PlannerFacts.Write provision = m.write("provisioned");
    Day day = m.day("2026-07-15", 1);
    for (int i = 0; i < PlannerBackboneReader.MAX_BATCH + 1; i++) {
      provision.task(m.task(day, i, "Gorev " + i));
    }
    h.publishInOneTransaction(provision.facts());
    assertThatThrownBy(() -> h.reader().poll(PlannerBackboneCursor.START, PlannerBackboneReader.MAX_BATCH))
        .isInstanceOf(PlannerBackboneTransactionTooLargeException.class);
    PlannerShadowResult r = h.consumer().drainOnce(PlannerBackboneReader.MAX_BATCH);
    assertThat(r.failed()).isEqualTo(1);
    assertThat(r.position()).isEqualTo(PlannerBackboneCursor.START);
  }

  // ==================================================================================================== readiness

  @Test
  void a_learner_whose_backfill_is_in_progress_is_not_ready_until_it_completes() {
    PlannerFacts m = learner(A, 1);
    h.startBackfill("run-1", A, 0);
    h.publish(statusFact(m, task(m, 0), "tamamlandi"));
    PlannerShadowConsumer consumer = h.consumer();
    PlannerShadowResult r = consumer.drainOnce(100);
    assertThat(r.notReady()).isEqualTo(1);
    assertThat(r.applied()).isZero();
    assertThat(consumer.cursor(A)).isEmpty();

    h.backfillStores.backfill().completeLearner("run-1", A, Instant.now());
    PlannerShadowResult after = consumer.drainToQuiescence(100, 5);
    assertThat(after.rescanScheduled()).isTrue();
    assertThat(after.applied()).isEqualTo(1);
    assertThat(h.receipts(A)).containsExactly(1L);
  }

  @Test
  void a_learner_that_lost_its_attribution_halts_with_apply_rejected_and_nothing_mirrored() {
    PlannerFacts m = learner(A, 1);
    h.backfill("run-1", m.baseline());
    String before = m.rowSha(task(m, 0));
    h.scopes.put(A, new PlannerPreparationScope.NoBaseline());
    h.publish(statusFact(m, task(m, 0), "tamamlandi"));
    PlannerShadowResult r = h.consumer().drainToQuiescence(100, 5);
    assertThat(r.incidents()).isEqualTo(1);
    assertThat(h.incidents(A)).singleElement().asString().startsWith("APPLY_REJECTED|1|the learner is no longer attributed");
    assertThat(h.runtimeStores.mirrors().findTask(task(m, 0).id).orElseThrow().rowSha256()).isEqualTo(before);
    assertThat(h.cursor(A).status()).isEqualTo(CursorStatus.HALTED);
  }
}

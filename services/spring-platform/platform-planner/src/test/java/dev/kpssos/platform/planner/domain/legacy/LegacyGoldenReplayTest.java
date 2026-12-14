package dev.kpssos.platform.planner.domain.legacy;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import dev.kpssos.platform.planner.domain.LegacyGoldenState;
import dev.kpssos.platform.planner.domain.W8dRepoFiles;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.TreeSet;
import org.junit.jupiter.api.Test;

/**
 * W8-D — the Java ports reproduce the W8-L legacy golden (real planner-api, unmodified) step by step: every write the
 * port plans is exactly the row change the golden recorded, and nothing else changed.
 *
 * <ul>
 *   <li>{@link LegacyRestDayMove}: step S05 (children at {@code carry_count 0}, targets unchanged, sources
 *       {@code devredildi}, the day {@code is_rest_day});</li>
 *   <li>{@link LegacyCarryoverMove}: S06a (soru remainder), S06b (already-carried re-run), S06c (blocked at count 2),
 *       S06e (partial carry into a 96-task day), S06f (partial re-run), each with the legacy {@code carriedCount};</li>
 *   <li>{@link LegacyReconcileDecision}: every reconcile step (S03a reached, S03b not reached) plus the rule table;</li>
 *   <li>{@link LegacySealTransition}: S07 (seal, then the same seal again).</li>
 * </ul>
 * Ties in ({@code sort_order}, {@code id}) are ordered by the golden's alias, not by the real uuid; every replay asserts
 * that no capacity cut separates two tasks of one {@code sort_order}, so the alias order cannot change the outcome.
 */
class LegacyGoldenReplayTest {

  private static final String A = W8dRepoFiles.legacyLearner("A");

  // ---------------------------------------------------------------------------------------------------------------
  // Rest day

  @Test
  void rest_day_step_s05_reproduced_exactly() {
    JsonNode step = W8dRepoFiles.legacyStep("S05");
    JsonNode call = onlyCall(step, "/v1/planner/program-days/:id/rest");
    LegacyGoldenState before = LegacyGoldenState.of(W8dRepoFiles.legacyStepBefore("S05"), A);
    LegacyGoldenState after = LegacyGoldenState.of(step, A);

    String dayId = call.get("target").textValue();
    JsonNode day = before.days.get(dayId);
    JsonNode nextDay = before.dayByNumber(day.get("day_number").intValue() + 1);

    LegacyRestDayMove.Outcome outcome = LegacyRestDayMove.plan(
        day.get("is_rest_day").booleanValue(), before.legacyRowsOfDay(dayId), before.targetDay(nextDay));
    assertThat(outcome).isInstanceOf(LegacyRestDayMove.RestDayPlan.class);
    LegacyRestDayMove.RestDayPlan plan = (LegacyRestDayMove.RestDayPlan) outcome;

    assertThat(plan.children()).hasSize(5);
    assertThat(plan.children()).allSatisfy(c -> assertThat(c.carryCount()).isZero());
    assertThat(plan.remainBekliyor()).isEmpty();
    assertMoveMatchesGolden(before, after, plan.children(), plan.markedDevredildi(), nextDay.get("id").textValue());

    // The children's targets are the sources' targets, unchanged (no progress input).
    for (CarriedChild c : plan.children()) {
      assertThat(c.targetQuestions()).isEqualTo(LegacyGoldenState.legacyRow(before.tasks.get(c.carriedFromTaskId())).targetQuestions());
    }
    // The only day change is is_rest_day false -> true on the rest day.
    Map<String, JsonNode[]> dayChanges = before.changedDays(after);
    assertThat(dayChanges).containsOnlyKeys(dayId);
    ObjectNode expectedDay = ((ObjectNode) day).deepCopy();
    expectedDay.put("is_rest_day", plan.dayBecomesRestDay());
    assertThat(dayChanges.get(dayId)[1]).isEqualTo(expectedDay);
    assertThat(plan.nextDayChanged()).isTrue();
  }

  @Test
  void rest_day_capacity_remainder_stays_bekliyor_and_counts_reset() {
    List<LegacyTaskRow> dayTasks = List.of(
        row("t5", "soru_cozumu", 40, "bekliyor", 2, 5),
        row("t1", "konu_calisma", null, "bekliyor", 1, 1),
        row("t2", "soru_cozumu", 30, "bekliyor", 2, 2),
        row("t3", "tekrar", null, "bekliyor", 0, 3),
        row("t4", "deneme", null, "bekliyor", 0, 4),
        row("t6", "konu_calisma", null, "tamamlandi", 0, 6),
        row("t7", "konu_calisma", null, "iptal", 0, 7),
        row("t8", "konu_calisma", null, "devredildi", 0, 8));
    // Next day holds 98 tasks, one of them already a copy of t1.
    TargetDayState next = TargetDayState.of(98, List.of("T1", "other"));
    LegacyRestDayMove.RestDayPlan plan = (LegacyRestDayMove.RestDayPlan) LegacyRestDayMove.plan(false, dayTasks, next);

    assertThat(plan.markedDevredildi()).containsExactly("t1", "t2", "t3");
    assertThat(plan.children()).extracting(CarriedChild::carriedFromTaskId).containsExactly("t2", "t3");
    assertThat(plan.remainBekliyor()).containsExactly("t4", "t5");
    CarriedChild fromCount2 = plan.children().get(0);
    assertThat(fromCount2.carryCount()).isZero(); // C19: a count-2 source moves again, at count 0
    assertThat(fromCount2.targetQuestions()).isEqualTo(30); // unchanged target, no remainder
    assertThat(fromCount2.sortOrder()).isEqualTo(2);
    assertThat(fromCount2.status()).isEqualTo("bekliyor");

    // A full next day: only the already-carried source is re-marked.
    LegacyRestDayMove.RestDayPlan full = (LegacyRestDayMove.RestDayPlan) LegacyRestDayMove.plan(false, dayTasks, TargetDayState.of(100, List.of("t1")));
    assertThat(full.markedDevredildi()).containsExactly("t1");
    assertThat(full.children()).isEmpty();
    assertThat(full.nextDayChanged()).isFalse();
    assertThat(full.remainBekliyor()).containsExactly("t2", "t3", "t4", "t5");

    // No pending task: the day still becomes a rest day, nothing moves.
    LegacyRestDayMove.RestDayPlan none = (LegacyRestDayMove.RestDayPlan) LegacyRestDayMove.plan(false, List.of(), TargetDayState.of(0, List.of()));
    assertThat(none.dayBecomesRestDay()).isTrue();
    assertThat(none.markedDevredildi()).isEmpty();
  }

  @Test
  void rest_day_rejections_write_nothing() {
    assertThat(LegacyRestDayMove.plan(true, List.of(), TargetDayState.of(0, List.of())))
        .isEqualTo(new LegacyRestDayMove.Rejected(LegacyRestDayMove.RejectionReason.DAY_ALREADY_REST_DAY));
    assertThat(LegacyRestDayMove.plan(false, List.of(row("t1", "tekrar", null, "bekliyor", 0, 1)), null))
        .isEqualTo(new LegacyRestDayMove.Rejected(LegacyRestDayMove.RejectionReason.NEXT_DAY_MISSING));
  }

  // ---------------------------------------------------------------------------------------------------------------
  // Carryover

  @Test
  void carryover_s06a_soru_remainder() {
    CarryoverReplay r = replayCarryover("S06a", null);
    assertThat(r.plan.carriedCount()).isEqualTo(4);
    // The soru task with 12 of 30 done carries a child targeting the remainder 18 and records the input it used.
    String source = "task:2026-07-15:5:0";
    assertThat(r.plan.children()).filteredOn(c -> c.carriedFromTaskId().equals(source))
        .singleElement().satisfies(c -> {
          assertThat(c.targetQuestions()).isEqualTo(18);
          assertThat(c.carryCount()).isEqualTo(1);
        });
    assertThat(r.plan.carryInputs().get(source)).isEqualTo(new LegacyCarryoverMove.CarryInput(12, 0, 30));
  }

  @Test
  void carryover_s06b_already_carried_rerun_re_marks_without_a_child() {
    // S06b is two calls: the source goes back to bekliyor, then carryover runs again. Rebuild the state between them.
    JsonNode step = W8dRepoFiles.legacyStep("S06b");
    JsonNode statusCall = step.get("calls").get(0);
    assertThat(statusCall.get("route").textValue()).isEqualTo("/v1/planner/tasks/:id/status");
    String source = statusCall.get("target").textValue();
    String newStatus = statusCall.at("/body/status").textValue();
    assertThat(newStatus).isEqualTo("bekliyor");
    CarryoverReplay r = replayCarryover("S06b", s -> s.withTaskStatus(source, newStatus));
    assertThat(r.plan.children()).isEmpty();
    assertThat(r.plan.markedDevredildi()).containsExactly(source);
    assertThat(r.plan.carriedCount()).isEqualTo(1);
  }

  @Test
  void carryover_s06c_blocked_at_count_2() {
    CarryoverReplay r = replayCarryover("S06c", null);
    assertThat(r.plan.carriedCount()).isEqualTo(9);
    assertThat(r.plan.children()).extracting(CarriedChild::carryCount).contains(1, 2);
    // The remainder child reached its target (18 of 18): no carry.
    assertThat(r.plan.noCarry()).contains("task:2026-07-16:5:1");
  }

  @Test
  void carryover_s06e_partial_into_a_96_task_day_and_s06f_rerun() {
    CarryoverReplay e = replayCarryover("S06e", null);
    assertThat(e.plan.carriedCount()).isEqualTo(4);
    assertThat(e.plan.children()).hasSize(4);
    assertThat(e.plan.remainBekliyor()).isNotEmpty();
    CarryoverReplay f = replayCarryover("S06f", null);
    assertThat(f.plan.carriedCount()).isZero();
    assertThat(f.plan.children()).isEmpty();
    assertThat(f.plan.markedDevredildi()).isEmpty();
    assertThat(f.plan.remainBekliyor()).isNotEmpty();
  }

  @Test
  void carryover_without_a_closing_or_next_day_or_pending_task_returns_zero() {
    assertThat(LegacyCarryoverMove.plan(null, TargetDayState.of(0, List.of()), Map.of()))
        .isEqualTo(new LegacyCarryoverMove.Nothing(LegacyCarryoverMove.NothingReason.CLOSING_DAY_MISSING));
    assertThat(LegacyCarryoverMove.plan(List.of(row("t", "tekrar", null, "bekliyor", 0, 1)), null, Map.of()))
        .isEqualTo(new LegacyCarryoverMove.Nothing(LegacyCarryoverMove.NothingReason.NEXT_DAY_MISSING));
    assertThat(LegacyCarryoverMove.plan(List.of(row("t", "tekrar", null, "iptal", 0, 1)), TargetDayState.of(0, List.of()), Map.of()))
        .isEqualTo(new LegacyCarryoverMove.Nothing(LegacyCarryoverMove.NothingReason.NO_PENDING_TASK));
  }

  // ---------------------------------------------------------------------------------------------------------------
  // Reconcile

  @Test
  void reconcile_rule_table() {
    record Row(String type, Integer target, String status, long total, LegacyReconcileDecision.Outcome expected) {}
    List<Row> table = List.of(
        new Row("soru_cozumu", 30, "bekliyor", 30, LegacyReconcileDecision.Outcome.COMPLETE),
        new Row("soru_cozumu", 30, "bekliyor", 31, LegacyReconcileDecision.Outcome.COMPLETE),
        new Row("soru_cozumu", 30, "bekliyor", 29, LegacyReconcileDecision.Outcome.UNCHANGED),
        new Row("soru_cozumu", 30, "tamamlandi", 30, LegacyReconcileDecision.Outcome.UNCHANGED),
        new Row("soru_cozumu", 30, "tamamlandi", 29, LegacyReconcileDecision.Outcome.REVERT),
        new Row("soru_cozumu", 30, "devredildi", 30, LegacyReconcileDecision.Outcome.COMPLETE),
        new Row("soru_cozumu", 30, "iptal", 30, LegacyReconcileDecision.Outcome.COMPLETE),
        new Row("soru_cozumu", 30, "iptal", 0, LegacyReconcileDecision.Outcome.UNCHANGED),
        new Row("soru_cozumu", 0, "bekliyor", 0, LegacyReconcileDecision.Outcome.COMPLETE),
        new Row("soru_cozumu", null, "bekliyor", 99, LegacyReconcileDecision.Outcome.NOT_RECONCILED),
        new Row("konu_calisma", 30, "bekliyor", 99, LegacyReconcileDecision.Outcome.NOT_RECONCILED),
        new Row("konu_calisma", null, "tamamlandi", 0, LegacyReconcileDecision.Outcome.NOT_RECONCILED));
    for (Row r : table) {
      assertThat(LegacyReconcileDecision.decide(r.type(), r.target(), r.status(), r.total())).as(r.toString()).isEqualTo(r.expected());
    }
    assertThat(LegacyReconcileDecision.statusAfter(LegacyReconcileDecision.Outcome.COMPLETE, "iptal")).isEqualTo("tamamlandi");
    assertThat(LegacyReconcileDecision.statusAfter(LegacyReconcileDecision.Outcome.REVERT, "tamamlandi")).isEqualTo("bekliyor");
    assertThat(LegacyReconcileDecision.statusAfter(LegacyReconcileDecision.Outcome.UNCHANGED, "iptal")).isEqualTo("iptal");
  }

  @Test
  void every_reconcile_step_of_the_golden_reproduced() {
    int steps = 0;
    for (JsonNode step : W8dRepoFiles.legacySteps()) {
      for (JsonNode call : step.get("calls")) {
        if (!"/v1/planner/tasks/reconcile".equals(call.get("route").textValue())) {
          continue;
        }
        assertThat(step.get("calls")).as(step.get("id") + " has one call").hasSize(1);
        assertThat(call.get("learner").textValue()).isEqualTo("A");
        LegacyGoldenState before = LegacyGoldenState.of(W8dRepoFiles.legacyStepBefore(step.get("id").textValue()), A);
        LegacyGoldenState after = LegacyGoldenState.of(step, A);
        Map<String, Long> totals = LegacyGoldenState.progressTotals(step);
        Set<String> written = new TreeSet<>();
        for (JsonNode rec : call.at("/body/reconciled")) {
          String id = rec.get("taskId").textValue();
          JsonNode row = before.tasks.get(id);
          LegacyTaskRow t = LegacyGoldenState.legacyRow(row);
          long total = totals.getOrDefault(id, 0L);
          LegacyReconcileDecision.Outcome o = LegacyReconcileDecision.decide(t.type(), t.targetQuestions(), t.status(), total);
          assertThat(o.writes()).as(id + " changed").isEqualTo(rec.get("changed").booleanValue());
          assertThat(LegacyReconcileDecision.statusAfter(o, t.status())).as(id + " status").isEqualTo(rec.get("status").textValue());
          JsonNode afterRow = after.tasks.get(id);
          assertThat(afterRow.get("status").textValue()).isEqualTo(LegacyReconcileDecision.statusAfter(o, t.status()));
          if (o == LegacyReconcileDecision.Outcome.COMPLETE) {
            assertThat(afterRow.get("completed_at").isNull()).isFalse();
          } else if (o == LegacyReconcileDecision.Outcome.REVERT) {
            assertThat(afterRow.get("completed_at").isNull()).isTrue();
          }
          if (o.writes()) {
            written.add(id);
          }
        }
        assertThat(before.changedTasks(after).keySet()).as(step.get("id") + " changed rows").isEqualTo(written);
        assertThat(before.newTasks(after)).isEmpty();
        assertThat(before.changedDays(after)).isEmpty();
        steps++;
      }
    }
    assertThat(steps).isEqualTo(2);
  }

  // ---------------------------------------------------------------------------------------------------------------
  // Seal

  @Test
  void seal_step_s07_twice() {
    JsonNode step = W8dRepoFiles.legacyStep("S07");
    LegacyGoldenState before = LegacyGoldenState.of(W8dRepoFiles.legacyStepBefore("S07"), A);
    LegacyGoldenState after = LegacyGoldenState.of(step, A);
    JsonNode first = step.get("calls").get(0);
    JsonNode second = step.get("calls").get(1);
    String date = first.get("target").textValue();
    assertThat(second.get("target").textValue()).isEqualTo(date);
    JsonNode day = before.dayByDate(date);

    LegacySealTransition.Outcome o1 = LegacySealTransition.decide(day != null, LegacyGoldenState.text(day.get("closed_at")));
    assertThat(o1).isEqualTo(LegacySealTransition.Outcome.SEAL);
    assertThat(o1.writes()).isEqualTo(first.at("/body/sealed").booleanValue());
    JsonNode sealedDay = after.dayByDate(date);
    LegacySealTransition.Outcome o2 = LegacySealTransition.decide(true, LegacyGoldenState.text(sealedDay.get("closed_at")));
    assertThat(o2).isEqualTo(LegacySealTransition.Outcome.ALREADY_SEALED);
    assertThat(o2.writes()).isEqualTo(second.at("/body/sealed").booleanValue());

    // Only the day row changed (closed_at); its tasks are untouched.
    assertThat(before.changedDays(after)).containsOnlyKeys(day.get("id").textValue());
    assertThat(before.changedTasks(after)).isEmpty();
    assertThat(LegacySealTransition.decide(false, null)).isEqualTo(LegacySealTransition.Outcome.DAY_ABSENT);
  }

  // ---------------------------------------------------------------------------------------------------------------

  private record CarryoverReplay(LegacyCarryoverMove.CarryoverPlan plan) {}

  private static CarryoverReplay replayCarryover(String stepId, java.util.function.UnaryOperator<LegacyGoldenState> between) {
    JsonNode step = W8dRepoFiles.legacyStep(stepId);
    JsonNode call = lastCall(step, "/v1/internal/planner/closing/:date/carryover");
    assertThat(call.get("learner").textValue()).isEqualTo("A");
    LegacyGoldenState before = LegacyGoldenState.of(W8dRepoFiles.legacyStepBefore(stepId), A);
    if (between != null) {
      before = between.apply(before);
    }
    LegacyGoldenState after = LegacyGoldenState.of(step, A);

    JsonNode closing = before.dayByDate(call.get("target").textValue());
    JsonNode next = before.dayByNumber(closing.get("day_number").intValue() + 1);
    List<LegacyTaskRow> closingTasks = before.legacyRowsOfDay(closing.get("id").textValue());

    // The progress provider is asked only for the closing day's pending soru_cozumu tasks with a target.
    Map<String, Long> totals = LegacyGoldenState.progressTotals(step);
    Map<String, Long> counts = new TreeMap<>();
    for (LegacyTaskRow t : closingTasks) {
      if ("bekliyor".equals(t.status()) && "soru_cozumu".equals(t.type()) && t.targetQuestions() != null
          && totals.containsKey(t.id())) {
        counts.put(t.id(), totals.get(t.id()));
      }
    }
    LegacyCarryoverMove.Outcome outcome = LegacyCarryoverMove.plan(closingTasks, before.targetDay(next), counts);
    assertThat(outcome).isInstanceOf(LegacyCarryoverMove.CarryoverPlan.class);
    LegacyCarryoverMove.CarryoverPlan plan = (LegacyCarryoverMove.CarryoverPlan) outcome;
    assertThat(plan.carriedCount()).as(stepId + " carriedCount").isEqualTo(call.at("/body/carriedCount").intValue());
    assertMoveMatchesGolden(before, after, plan.children(), plan.markedDevredildi(), next.get("id").textValue());
    assertThat(before.changedDays(after)).as(stepId + " day rows").isEmpty();
    assertNoTieAtTheCut(closingTasks, plan.children(), plan.remainBekliyor());
    assertThat(plan.carryInputs().keySet()).containsExactlyElementsOf(plan.markedDevredildi());
    return new CarryoverReplay(plan);
  }

  /** The golden's new rows are exactly the planned children, and its changed rows exactly the marked sources. */
  private static void assertMoveMatchesGolden(
      LegacyGoldenState before, LegacyGoldenState after, List<CarriedChild> children, List<String> marked, String nextDayId) {
    Map<String, JsonNode> added = before.newTasks(after);
    Map<String, JsonNode> addedBySource = new LinkedHashMap<>();
    for (JsonNode t : added.values()) {
      assertThat(addedBySource.put(t.get("carried_from_task_id").textValue(), t)).isNull();
    }
    assertThat(addedBySource.keySet()).as("children (by source)")
        .isEqualTo(new TreeSet<>(children.stream().map(CarriedChild::carriedFromTaskId).toList()));
    for (CarriedChild c : children) {
      JsonNode t = addedBySource.get(c.carriedFromTaskId());
      assertThat(t.get("program_day_id").textValue()).isEqualTo(nextDayId);
      assertThat(t.get("status").textValue()).isEqualTo(c.status());
      assertThat(LegacyGoldenState.text(t.get("subject_key"))).isEqualTo(c.subjectKey());
      assertThat(LegacyGoldenState.text(t.get("topic_key"))).isEqualTo(c.topicKey());
      assertThat(t.get("type").textValue()).isEqualTo(c.type());
      assertThat(t.get("title").textValue()).isEqualTo(c.title());
      assertThat(t.get("target_questions").isNull() ? null : t.get("target_questions").intValue()).isEqualTo(c.targetQuestions());
      assertThat(t.get("carry_count").intValue()).isEqualTo(c.carryCount());
      assertThat(t.get("sort_order").intValue()).isEqualTo(c.sortOrder());
      assertThat(t.get("completed_at").isNull()).isTrue();
      assertThat(t.get("cancel_note").isNull()).isTrue();
    }
    Map<String, JsonNode[]> changed = before.changedTasks(after);
    assertThat(changed.keySet()).as("marked devredildi").isEqualTo(new TreeSet<>(marked));
    for (Map.Entry<String, JsonNode[]> e : changed.entrySet()) {
      ObjectNode expected = ((ObjectNode) e.getValue()[0]).deepCopy();
      expected.put("status", "devredildi");
      assertThat(e.getValue()[1]).as(e.getKey()).isEqualTo(expected);
    }
  }

  /** No capacity cut separates two tasks of one sort_order (alias order vs uuid order cannot matter). */
  private static void assertNoTieAtTheCut(List<LegacyTaskRow> dayTasks, List<CarriedChild> children, List<String> remain) {
    if (children.isEmpty() || remain.isEmpty()) {
      return;
    }
    Map<String, Integer> sortOf = new TreeMap<>();
    dayTasks.forEach(t -> sortOf.put(t.id(), t.sortOrder()));
    int lastCarried = children.stream().mapToInt(CarriedChild::sortOrder).max().orElseThrow();
    int firstRemain = remain.stream().mapToInt(sortOf::get).min().orElseThrow();
    assertThat(lastCarried).as("capacity cut between sort orders").isLessThan(firstRemain);
  }

  private static JsonNode onlyCall(JsonNode step, String route) {
    assertThat(step.get("calls")).hasSize(1);
    JsonNode call = step.get("calls").get(0);
    assertThat(call.get("route").textValue()).isEqualTo(route);
    assertThat(call.get("status").intValue()).isEqualTo(200);
    return call;
  }

  private static JsonNode lastCall(JsonNode step, String route) {
    List<JsonNode> calls = new ArrayList<>();
    step.get("calls").forEach(calls::add);
    JsonNode call = calls.get(calls.size() - 1);
    assertThat(call.get("route").textValue()).isEqualTo(route);
    assertThat(call.get("status").intValue()).isEqualTo(200);
    return call;
  }

  private static LegacyTaskRow row(String id, String type, Integer target, String status, int carryCount, int sortOrder) {
    return new LegacyTaskRow(id, "turkce", "k-" + id, type, "title " + id, target, status, carryCount, sortOrder);
  }
}

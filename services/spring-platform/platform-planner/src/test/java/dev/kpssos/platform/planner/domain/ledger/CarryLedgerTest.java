package dev.kpssos.platform.planner.domain.ledger;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import dev.kpssos.platform.planner.domain.LegacyGoldenState;
import dev.kpssos.platform.planner.domain.W8dRepoFiles;
import dev.kpssos.platform.planner.domain.ledger.CarryLedger.AnomalyKind;
import dev.kpssos.platform.planner.domain.ledger.CarryLedger.Ledger;
import dev.kpssos.platform.planner.domain.ledger.CarryLedger.LedgerDay;
import dev.kpssos.platform.planner.domain.ledger.CarryLedger.LedgerTask;
import dev.kpssos.platform.planner.domain.ledger.CarryLedger.Link;
import dev.kpssos.platform.planner.domain.ledger.CarryLedger.LinkKind;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.Set;
import java.util.TreeSet;
import org.junit.jupiter.api.Test;

/**
 * W8-D — {@link CarryLedger} (T11): the W8-L final state is clean (its step-5 rest-day links classify
 * {@code REST_DAY}, its step-6 carryover links {@code CARRYOVER}); the C19 bypass is counted as {@code restDayResets},
 * never as an anomaly; legacy violations are {@code LEGACY_LEDGER_ANOMALY} with exact per-kind counts; the result is
 * permutation independent.
 */
class CarryLedgerTest {

  private static final LocalDate AS_OF = LocalDate.of(2026, 7, 20);

  @Test
  void the_legacy_golden_final_state_is_clean_for_both_learners() {
    List<JsonNode> steps = W8dRepoFiles.legacySteps();
    JsonNode last = steps.get(steps.size() - 1);
    assertThat(last.get("asOf").textValue()).isEqualTo(AS_OF.toString());

    Ledger a = ledgerOf(LegacyGoldenState.of(last, W8dRepoFiles.legacyLearner("A")), AS_OF);
    assertThat(a.verdict()).isEqualTo(CarryLedger.Verdict.CLEAN);
    assertThat(a.anomalies()).isEmpty();
    assertThat(a.restDayResets()).isZero(); // the step-5 rest day moved count-0 tasks only
    assertThat(a.carriedOut()).hasSize(distinctParents(a));

    // Step 5 (rest day) created exactly the REST_DAY links; step 6 (carryover S06a..S06f) exactly the CARRYOVER ones.
    Set<String> restDayChildren = createdTaskIds("S05", "A");
    Set<String> carryoverChildren = new TreeSet<>();
    for (String s : List.of("S06a", "S06b", "S06c", "S06d", "S06e", "S06f")) {
      carryoverChildren.addAll(createdTaskIdsWithParent(s, "A"));
    }
    assertThat(restDayChildren).hasSize(5);
    assertThat(childIds(a.linksOfKind(LinkKind.REST_DAY))).isEqualTo(restDayChildren);
    assertThat(childIds(a.linksOfKind(LinkKind.CARRYOVER))).isEqualTo(carryoverChildren);
    assertThat(a.links()).hasSize(restDayChildren.size() + carryoverChildren.size());

    // `blocked` equals what legacy's /carry-blocked-tasks returned at the same asOf.
    Set<String> legacyBlocked = new TreeSet<>();
    last.at("/reads/A/GET ~1v1~1planner~1carry-blocked-tasks/tasks").forEach(t -> legacyBlocked.add(t.get("id").textValue()));
    assertThat(legacyBlocked).isNotEmpty();
    assertThat(a.blocked()).isEqualTo(legacyBlocked);

    // Learner B: the imported sealed day carries one devredildi parent and its CARRYOVER child.
    Ledger b = ledgerOf(LegacyGoldenState.of(last, W8dRepoFiles.legacyLearner("B")), AS_OF);
    assertThat(b.verdict()).isEqualTo(CarryLedger.Verdict.CLEAN);
    assertThat(b.links()).singleElement().extracting(Link::kind).isEqualTo(LinkKind.CARRYOVER);
    assertThat(b.carriedOut()).hasSize(1);
  }

  @Test
  void a_rest_day_child_of_a_count_2_parent_is_clean_and_counted_as_a_reset() {
    List<LedgerDay> days = List.of(day("d1", "2026-07-15", true), day("d2", "2026-07-16", false));
    List<LedgerTask> tasks = List.of(
        task("p", "d1", "devredildi", null, 2),
        task("c", "d2", "bekliyor", "p", 0));
    Ledger l = CarryLedger.compute(days, tasks, AS_OF);
    assertThat(l.verdict()).isEqualTo(CarryLedger.Verdict.CLEAN);
    assertThat(l.restDayResets()).isEqualTo(1);
    assertThat(l.links()).containsExactly(new Link("p", "c", LinkKind.REST_DAY));
  }

  @Test
  void legacy_violations_are_anomalies_with_exact_counts() {
    List<LedgerDay> days = List.of(
        day("rest", "2026-07-15", true), day("plain", "2026-07-16", false), day("next", "2026-07-17", false));
    List<LedgerTask> tasks = List.of(
        // a devredildi task without a child
        task("orphan", "plain", "devredildi", null, 0),
        // a child at parent + 2
        task("p2", "plain", "devredildi", null, 0),
        task("c2", "next", "bekliyor", "p2", 2),
        // a count-0 child whose parent day is not a rest day
        task("p0", "plain", "devredildi", null, 1),
        task("c0", "next", "bekliyor", "p0", 0),
        // a clean CARRYOVER link and a clean REST_DAY link alongside
        task("ok", "plain", "devredildi", null, 0),
        task("okc", "next", "bekliyor", "ok", 1),
        task("r", "rest", "devredildi", null, 0),
        task("rc", "next", "bekliyor", "r", 0));
    Ledger l = CarryLedger.compute(days, tasks, AS_OF);
    assertThat(l.verdict()).isEqualTo(CarryLedger.Verdict.LEGACY_LEDGER_ANOMALY);
    assertThat(l.anomalyCount()).isEqualTo(3);
    Map<AnomalyKind, Integer> counts = l.anomalyCounts();
    assertThat(counts.get(AnomalyKind.CARRIED_OUT_WITHOUT_CHILD)).isEqualTo(1);
    assertThat(counts.get(AnomalyKind.LINK_OF_NEITHER_KIND)).isEqualTo(2);
    assertThat(counts.get(AnomalyKind.LINK_PARENT_MISSING)).isZero();
    assertThat(counts.get(AnomalyKind.PARENT_NOT_CARRIED_OUT)).isZero();
    assertThat(counts.get(AnomalyKind.TASK_DAY_MISSING)).isZero();
    assertThat(CarryLedger.anomalyIds(l, AnomalyKind.CARRIED_OUT_WITHOUT_CHILD)).containsExactly("orphan");
    assertThat(CarryLedger.anomalyIds(l, AnomalyKind.LINK_OF_NEITHER_KIND)).containsExactly("c0", "c2");
    assertThat(l.links()).containsExactly(new Link("ok", "okc", LinkKind.CARRYOVER), new Link("r", "rc", LinkKind.REST_DAY));
    assertThat(l.restDayResets()).isZero();
  }

  @Test
  void a_parent_not_carried_out_and_a_dangling_parent_are_anomalies() {
    List<LedgerDay> days = List.of(day("d1", "2026-07-15", false), day("d2", "2026-07-16", false));
    List<LedgerTask> tasks = List.of(
        task("p", "d1", "tamamlandi", null, 0),
        task("c", "d2", "bekliyor", "p", 1),
        task("x", "d2", "bekliyor", "gone", 1),
        task("y", "nowhere", "bekliyor", null, 0));
    Ledger l = CarryLedger.compute(days, tasks, AS_OF);
    Map<AnomalyKind, Integer> counts = l.anomalyCounts();
    assertThat(counts.get(AnomalyKind.PARENT_NOT_CARRIED_OUT)).isEqualTo(1);
    assertThat(counts.get(AnomalyKind.LINK_PARENT_MISSING)).isEqualTo(1);
    assertThat(counts.get(AnomalyKind.TASK_DAY_MISSING)).isEqualTo(1);
    assertThat(l.anomalyCount()).isEqualTo(3);
  }

  @Test
  void blocked_uses_the_explicit_as_of_and_never_guesses_an_unrepresentable_date() {
    List<LedgerDay> days = List.of(
        day("past", "2026-07-19", false), day("today", "2026-07-20", false), new LedgerDay("inf", null, false));
    List<LedgerTask> tasks = List.of(
        task("b1", "past", "bekliyor", null, 2),
        task("b2", "today", "bekliyor", null, 2),
        task("b3", "inf", "bekliyor", null, 2),
        task("b4", "past", "bekliyor", null, 1),
        task("b5", "past", "iptal", null, 2));
    Ledger l = CarryLedger.compute(days, tasks, AS_OF);
    assertThat(l.blocked()).containsExactly("b1");
    assertThat(l.blockedDateUnknown()).containsExactly("b3");
    assertThat(CarryLedger.compute(days, tasks, AS_OF.plusDays(1)).blocked()).containsExactly("b1", "b2");
  }

  @Test
  void the_ledger_is_permutation_independent() {
    JsonNode last = W8dRepoFiles.legacySteps().get(W8dRepoFiles.legacySteps().size() - 1);
    LegacyGoldenState a = LegacyGoldenState.of(last, W8dRepoFiles.legacyLearner("A"));
    List<LedgerDay> days = ledgerDays(a);
    List<LedgerTask> tasks = ledgerTasks(a);
    Ledger reference = CarryLedger.compute(days, tasks, AS_OF);
    Random random = new Random(8); // fixed seed: deterministic shuffles
    for (int i = 0; i < 5; i++) {
      List<LedgerDay> d = new ArrayList<>(days);
      List<LedgerTask> t = new ArrayList<>(tasks);
      Collections.shuffle(d, random);
      Collections.shuffle(t, random);
      Ledger shuffled = CarryLedger.compute(d, t, AS_OF);
      assertThat(shuffled).isEqualTo(reference);
      assertThat(shuffled.sameSets(reference)).isTrue();
    }
    // Removing one link breaks set equality (the K2 comparison bites).
    List<LedgerTask> minusOne = new ArrayList<>();
    boolean dropped = false;
    for (LedgerTask t : tasks) {
      if (!dropped && t.carriedFromTaskId() != null) {
        minusOne.add(new LedgerTask(t.id(), t.dayId(), t.status(), null, t.carryCount()));
        dropped = true;
      } else {
        minusOne.add(t);
      }
    }
    assertThat(CarryLedger.compute(days, minusOne, AS_OF).sameSets(reference)).isFalse();
  }

  // ---------------------------------------------------------------------------------------------------------------

  private static Ledger ledgerOf(LegacyGoldenState s, LocalDate asOf) {
    return CarryLedger.compute(ledgerDays(s), ledgerTasks(s), asOf);
  }

  private static List<LedgerDay> ledgerDays(LegacyGoldenState s) {
    List<LedgerDay> out = new ArrayList<>();
    for (JsonNode d : s.days.values()) {
      out.add(new LedgerDay(d.get("id").textValue(), LocalDate.parse(d.get("date").textValue()), d.get("is_rest_day").booleanValue()));
    }
    return out;
  }

  private static List<LedgerTask> ledgerTasks(LegacyGoldenState s) {
    List<LedgerTask> out = new ArrayList<>();
    for (JsonNode t : s.tasks.values()) {
      out.add(new LedgerTask(t.get("id").textValue(), t.get("program_day_id").textValue(), t.get("status").textValue(),
          LegacyGoldenState.text(t.get("carried_from_task_id")), t.get("carry_count").intValue()));
    }
    return out;
  }

  private static Set<String> createdTaskIds(String stepId, String learner) {
    String user = W8dRepoFiles.legacyLearner(learner);
    LegacyGoldenState before = LegacyGoldenState.of(W8dRepoFiles.legacyStepBefore(stepId), user);
    LegacyGoldenState after = LegacyGoldenState.of(W8dRepoFiles.legacyStep(stepId), user);
    return new TreeSet<>(before.newTasks(after).keySet());
  }

  private static Set<String> createdTaskIdsWithParent(String stepId, String learner) {
    String user = W8dRepoFiles.legacyLearner(learner);
    LegacyGoldenState before = LegacyGoldenState.of(W8dRepoFiles.legacyStepBefore(stepId), user);
    LegacyGoldenState after = LegacyGoldenState.of(W8dRepoFiles.legacyStep(stepId), user);
    Set<String> out = new TreeSet<>();
    before.newTasks(after).forEach((id, row) -> {
      if (!row.get("carried_from_task_id").isNull()) {
        out.add(id);
      }
    });
    return out;
  }

  private static Set<String> childIds(Set<Link> links) {
    Set<String> out = new TreeSet<>();
    links.forEach(l -> out.add(l.childId()));
    return out;
  }

  private static int distinctParents(Ledger l) {
    Set<String> parents = new TreeSet<>();
    l.links().forEach(x -> parents.add(x.parentId()));
    return parents.size();
  }

  private static LedgerDay day(String id, String date, boolean rest) {
    return new LedgerDay(id, LocalDate.parse(date), rest);
  }

  private static LedgerTask task(String id, String dayId, String status, String parent, int count) {
    return new LedgerTask(id, dayId, status, parent, count);
  }
}

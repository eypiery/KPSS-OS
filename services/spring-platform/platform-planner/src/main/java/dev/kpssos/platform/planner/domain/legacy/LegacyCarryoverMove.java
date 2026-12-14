package dev.kpssos.platform.planner.domain.legacy;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;

/**
 * W8-D — bit-exact port of planner-api {@code PostgresPlannerRepository.carryOverPendingTasks} (the nightly closing
 * carry; WAVE8_EXECUTION_BRIEF §2 T10/T4 {@code carryInput}).
 *
 * <p>Legacy behaviour, reproduced exactly: no closing day, no next day ({@code day_number + 1}) or no {@code bekliyor}
 * task -> returns 0, writes nothing. Otherwise each {@code bekliyor} task of the closing day, in ({@code sort_order},
 * {@code id}) order, is decided by {@link LegacyCarryDecision} with {@code completedQuestions = questionCounts.get(id)
 * ?? 0}; on {@code carry}: an already-carried source is re-marked {@code devredildi} (counted, no child, no capacity);
 * otherwise, while capacity remains (D6), one child is inserted (same subject / topic / type / title / sort order,
 * {@code target_questions} = the decision's target, {@code carry_count = source + 1}) and the source is marked
 * {@code devredildi}; with no capacity left the task stays {@code bekliyor} and is NOT counted. {@code no_carry} and
 * {@code carry_blocked} leave the task untouched. Pure and deterministic.
 */
public final class LegacyCarryoverMove {

  private LegacyCarryoverMove() {}

  /** Why the call returned 0 without writing. */
  public enum NothingReason {
    CLOSING_DAY_MISSING,
    NEXT_DAY_MISSING,
    NO_PENDING_TASK
  }

  /** The T4 {@code carryInput} of a carried source task's fact (the inputs legacy really used). */
  public record CarryInput(long completedQuestions, int carryCountBefore, Integer targetQuestionsBefore) {}

  /** The outcome of one {@code carryOverPendingTasks} call. */
  public sealed interface Outcome permits Nothing, CarryoverPlan {
    /** The value the legacy call returns. */
    int carriedCount();
  }

  /** Returns 0, writes nothing. */
  public record Nothing(NothingReason reason) implements Outcome {
    public Nothing {
      Objects.requireNonNull(reason, "reason");
    }

    @Override
    public int carriedCount() {
      return 0;
    }
  }

  /**
   * The writes of one call.
   *
   * @param children the inserted children, in insertion order
   * @param markedDevredildi the source ids set to {@code devredildi}, in ({@code sort_order}, {@code id}) order
   * @param carryInputs the recorded input per marked source (same order)
   * @param blocked {@code carry_blocked} ids (untouched)
   * @param noCarry {@code no_carry} ids (untouched)
   * @param remainBekliyor {@code carry} ids left {@code bekliyor} because the next day was full (not counted)
   * @param carriedCount the legacy return value
   */
  public record CarryoverPlan(
      List<CarriedChild> children,
      List<String> markedDevredildi,
      Map<String, CarryInput> carryInputs,
      List<String> blocked,
      List<String> noCarry,
      List<String> remainBekliyor,
      int carriedCount) implements Outcome {
    public CarryoverPlan {
      children = List.copyOf(children);
      markedDevredildi = List.copyOf(markedDevredildi);
      carryInputs = java.util.Collections.unmodifiableMap(new LinkedHashMap<>(carryInputs));
      blocked = List.copyOf(blocked);
      noCarry = List.copyOf(noCarry);
      remainBekliyor = List.copyOf(remainBekliyor);
    }

    /** Whether the closing day changed (a source was marked {@code devredildi}). */
    public boolean closingDayChanged() {
      return !markedDevredildi.isEmpty();
    }

    /** Whether the next day changed (a child was really inserted). */
    public boolean nextDayChanged() {
      return !children.isEmpty();
    }
  }

  /**
   * Plans one {@code carryOverPendingTasks}.
   *
   * @param closingDayTasks every task of the closing day (any status), or {@code null} when the closing day is absent
   * @param nextDay the state of the day with {@code day_number + 1}, or {@code null} when it does not exist
   * @param questionCounts what the progress provider returned for the closing day's {@code soru_cozumu} tasks with a
   *     target (legacy fetches nothing else); a missing id counts as 0
   */
  public static Outcome plan(
      List<LegacyTaskRow> closingDayTasks, TargetDayState nextDay, Map<String, Long> questionCounts) {
    Objects.requireNonNull(questionCounts, "questionCounts");
    if (closingDayTasks == null) {
      return new Nothing(NothingReason.CLOSING_DAY_MISSING);
    }
    if (nextDay == null) {
      return new Nothing(NothingReason.NEXT_DAY_MISSING);
    }
    List<LegacyTaskRow> pending = new ArrayList<>();
    for (LegacyTaskRow t : closingDayTasks) {
      if (LegacyCarryDecision.STATUS_BEKLIYOR.equals(t.status())) {
        pending.add(t);
      }
    }
    if (pending.isEmpty()) {
      return new Nothing(NothingReason.NO_PENDING_TASK);
    }
    pending.sort(LegacyTaskRow.LEGACY_ORDER);

    List<CarriedChild> children = new ArrayList<>();
    List<String> marked = new ArrayList<>();
    Map<String, CarryInput> inputs = new LinkedHashMap<>();
    List<String> blocked = new ArrayList<>();
    List<String> noCarry = new ArrayList<>();
    List<String> remain = new ArrayList<>();
    int carriedCount = 0;
    int capacity = nextDay.capacity();

    for (LegacyTaskRow t : pending) {
      Long counted = questionCounts.get(t.id());
      long completed = counted == null ? 0L : counted;
      LegacyCarryDecision.CarryDecision decision = LegacyCarryDecision.decide(
          t.status(), t.type(), t.carryCount(), t.targetQuestions(), completed);
      switch (decision) {
        case LegacyCarryDecision.NoCarry n -> noCarry.add(t.id());
        case LegacyCarryDecision.CarryBlocked b -> blocked.add(t.id());
        case LegacyCarryDecision.Carry carry -> {
          if (nextDay.alreadyCarried(t.id())) {
            marked.add(t.id());
            inputs.put(t.id(), new CarryInput(completed, t.carryCount(), t.targetQuestions()));
            carriedCount++;
          } else if (capacity == 0) {
            remain.add(t.id());
          } else {
            children.add(new CarriedChild(t.id(), t.subjectKey(), t.topicKey(), t.type(), t.title(),
                carry.targetQuestions(), t.carryCount() + 1, t.sortOrder()));
            capacity--;
            marked.add(t.id());
            inputs.put(t.id(), new CarryInput(completed, t.carryCount(), t.targetQuestions()));
            carriedCount++;
          }
        }
      }
    }
    return new CarryoverPlan(children, marked, inputs, blocked, noCarry, remain, carriedCount);
  }
}

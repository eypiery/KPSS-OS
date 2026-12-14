package dev.kpssos.platform.planner.domain.legacy;

import java.util.ArrayList;
import java.util.List;
import java.util.Objects;

/**
 * W8-D — bit-exact port of planner-api {@code PostgresPlannerRepository.declareRestDay} (WAVE8_EXECUTION_BRIEF §1 C19,
 * §2 T10).
 *
 * <p>Legacy behaviour, reproduced exactly (never "fixed"):
 * <ol>
 *   <li>the day must exist and must not already be a rest day, and the day with {@code day_number + 1} must exist —
 *       otherwise the call throws and writes nothing ({@link Rejected});</li>
 *   <li>the day becomes {@code is_rest_day = true};</li>
 *   <li>EVERY {@code bekliyor} task of the day (no {@code decideTaskCarry}, no progress read), in
 *       ({@code sort_order}, {@code id}) order, is considered: a task already copied into the next day is re-marked
 *       {@code devredildi} without a new child and without using capacity; otherwise, while capacity remains
 *       (D6, {@link LegacyDayCapacity}), one child is inserted — same subject / topic / type / title,
 *       <b>unchanged</b> {@code target_questions}, {@code carried_from_task_id} = source, <b>{@code carry_count = 0}</b>
 *       (C19: a rest day resets the count), same {@code sort_order} — and the source becomes {@code devredildi};
 *       when capacity is exhausted the remaining tasks stay {@code bekliyor} in the rest day.</li>
 * </ol>
 * A rest-day move has no progress input; its T4 facts carry {@code carryInput = null}. Pure and deterministic.
 */
public final class LegacyRestDayMove {

  private LegacyRestDayMove() {}

  /** Why legacy throws (and writes nothing). */
  public enum RejectionReason {
    /** "Bu gün zaten dinlenme günü olarak ilan edilmiş." */
    DAY_ALREADY_REST_DAY,
    /** "Ertesi gün program takviminde bulunamadı." */
    NEXT_DAY_MISSING
  }

  /** The outcome of one {@code declareRestDay} call. */
  public sealed interface Outcome permits Rejected, RestDayPlan {}

  /** Legacy throws; no row changes. */
  public record Rejected(RejectionReason reason) implements Outcome {
    public Rejected {
      Objects.requireNonNull(reason, "reason");
    }
  }

  /**
   * The writes of a successful call. The day always changes ({@code is_rest_day} false -> true); the next day changes
   * only when a child was inserted.
   *
   * @param children the inserted children, in insertion order
   * @param markedDevredildi the source ids set to {@code devredildi}, in ({@code sort_order}, {@code id}) order
   *     (inserted-child sources and already-carried sources)
   * @param remainBekliyor the {@code bekliyor} ids left in the rest day because the next day was full
   */
  public record RestDayPlan(List<CarriedChild> children, List<String> markedDevredildi, List<String> remainBekliyor)
      implements Outcome {
    public RestDayPlan {
      children = List.copyOf(children);
      markedDevredildi = List.copyOf(markedDevredildi);
      remainBekliyor = List.copyOf(remainBekliyor);
    }

    /** The day row always changes: {@code is_rest_day = true}. */
    public boolean dayBecomesRestDay() {
      return true;
    }

    /** Whether the next day changed (a child was really inserted). */
    public boolean nextDayChanged() {
      return !children.isEmpty();
    }
  }

  /**
   * Plans one {@code declareRestDay}.
   *
   * @param dayIsRestDay the day's current {@code is_rest_day}
   * @param dayTasks every task of the day (any status; only {@code bekliyor} ones move)
   * @param nextDay the state of the day with {@code day_number + 1}, or {@code null} when it does not exist
   */
  public static Outcome plan(boolean dayIsRestDay, List<LegacyTaskRow> dayTasks, TargetDayState nextDay) {
    Objects.requireNonNull(dayTasks, "dayTasks");
    if (dayIsRestDay) {
      return new Rejected(RejectionReason.DAY_ALREADY_REST_DAY);
    }
    if (nextDay == null) {
      return new Rejected(RejectionReason.NEXT_DAY_MISSING);
    }

    List<LegacyTaskRow> pending = new ArrayList<>();
    for (LegacyTaskRow t : dayTasks) {
      if (LegacyCarryDecision.shouldMoveForRestDay(t.status())) {
        pending.add(t);
      }
    }
    pending.sort(LegacyTaskRow.LEGACY_ORDER);

    List<CarriedChild> children = new ArrayList<>();
    List<String> marked = new ArrayList<>();
    List<String> remain = new ArrayList<>();
    int capacity = nextDay.capacity();
    for (LegacyTaskRow t : pending) {
      if (nextDay.alreadyCarried(t.id())) {
        marked.add(t.id());
        continue;
      }
      if (capacity == 0) {
        remain.add(t.id());
        continue;
      }
      children.add(new CarriedChild(
          t.id(), t.subjectKey(), t.topicKey(), t.type(), t.title(), t.targetQuestions(), 0, t.sortOrder()));
      capacity--;
      marked.add(t.id());
    }
    return new RestDayPlan(children, marked, remain);
  }
}

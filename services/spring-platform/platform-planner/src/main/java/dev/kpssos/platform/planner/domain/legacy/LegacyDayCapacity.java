package dev.kpssos.platform.planner.domain.legacy;

/**
 * W8-D — bit-exact port of planner-api {@code domain/day-task-capacity.ts} (W4-L D6; WAVE8 §2 T10): at most 100 tasks
 * per program day, over ALL of the day's tasks whatever their status. Carry-over and rest-day moves carry only as many
 * tasks as fit; the remainder stays {@code bekliyor} in its own day.
 */
public final class LegacyDayCapacity {

  /** {@code PLANNER_DAY_TASK_LIMIT} (= the contract's {@code PLANNER_DAY_MAX_TASKS}). */
  public static final int DAY_TASK_LIMIT = 100;

  private LegacyDayCapacity() {}

  /** {@code remainingDayTaskCapacity(currentTaskCount)} = {@code max(0, 100 - currentTaskCount)}. */
  public static int remaining(int currentTaskCount) {
    return Math.max(0, DAY_TASK_LIMIT - currentTaskCount);
  }

  /** {@code exceedsDayTaskLimit(taskCount)} = {@code taskCount > 100}. */
  public static boolean exceeds(int taskCount) {
    return taskCount > DAY_TASK_LIMIT;
  }
}

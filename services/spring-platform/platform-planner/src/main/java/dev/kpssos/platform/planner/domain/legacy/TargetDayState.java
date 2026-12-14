package dev.kpssos.platform.planner.domain.legacy;

import java.util.Collection;
import java.util.Locale;
import java.util.Objects;
import java.util.Set;
import java.util.TreeSet;

/**
 * W8-D — the state of the day a move carries INTO (planner-api {@code carryPlanInto}): the number of tasks it holds
 * (all statuses, {@code lockDayAndCountTasks}) and the {@code carried_from_task_id} values of its tasks. A source whose
 * id is among them is "already carried": it is re-marked {@code devredildi} without a new child and without using
 * capacity. Ids are compared case-insensitively (the TS lowercases both sides). Immutable.
 */
public record TargetDayState(int currentTaskCount, Set<String> carriedFromTaskIds) {

  public TargetDayState {
    if (currentTaskCount < 0) {
      throw new IllegalArgumentException("currentTaskCount must be >= 0");
    }
    Objects.requireNonNull(carriedFromTaskIds, "carriedFromTaskIds");
    TreeSet<String> lower = new TreeSet<>();
    for (String id : carriedFromTaskIds) {
      lower.add(Objects.requireNonNull(id, "carriedFromTaskId").toLowerCase(Locale.ROOT));
    }
    carriedFromTaskIds = Set.copyOf(lower);
  }

  public static TargetDayState of(int currentTaskCount, Collection<String> carriedFromTaskIds) {
    return new TargetDayState(currentTaskCount, Set.copyOf(carriedFromTaskIds));
  }

  /** {@code remainingDayTaskCapacity(currentTaskCount)}. */
  public int capacity() {
    return LegacyDayCapacity.remaining(currentTaskCount);
  }

  /** Whether the target day already holds a copy of {@code sourceTaskId}. */
  public boolean alreadyCarried(String sourceTaskId) {
    return carriedFromTaskIds.contains(sourceTaskId.toLowerCase(Locale.ROOT));
  }
}

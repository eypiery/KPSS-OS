package dev.kpssos.platform.planner.domain.ledger;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.EnumMap;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.SortedSet;
import java.util.TreeSet;

/**
 * W8-D — the per-learner carryover ledger (WAVE8_EXECUTION_BRIEF §2 T11, §1 C19).
 *
 * <ul>
 *   <li>{@code carriedOut} = the ids of {@code devredildi} tasks;</li>
 *   <li>{@code links} = one {@code (carried_from_task_id -> id, kind)} triple per task with a non-null
 *       {@code carried_from_task_id}; {@link LinkKind#CARRYOVER} when child {@code carry_count} = parent
 *       {@code carry_count} + 1, else {@link LinkKind#REST_DAY} when child {@code carry_count} = 0 and the parent's day has
 *       {@code is_rest_day = true} (no writer ever resets that flag); a link of neither kind is a legacy anomaly;</li>
 *   <li>{@code blocked} = past-day (day date before {@code asOf}) {@code bekliyor} tasks with {@code carry_count >= 2}
 *       (= 2 for every row the legacy CHECK {@code carry_count <= 2} admits; the legacy {@code getCarryBlockedTasks}
 *       filter is {@code >= 2});</li>
 *   <li>{@code restDayResets} = REST_DAY links whose parent count is &gt; 0 (the C19 bypass) — informational, never
 *       drift and never an anomaly.</li>
 * </ul>
 * Invariants (a violation is {@link Verdict#LEGACY_LEDGER_ANOMALY}, counted per {@link AnomalyKind}, never drift):
 * every {@code devredildi} task has at least one child; every link is CARRYOVER or REST_DAY; the parent of every link
 * exists and is {@code devredildi} (so {@code |carriedOut|} = the number of distinct parents).
 *
 * <p>Pure, deterministic and order independent: every collection in the result is sorted, so any permutation of the
 * input yields an equal {@link Ledger}. Time enters only through the explicit {@code asOf}.
 */
public final class CarryLedger {

  public static final String STATUS_DEVREDILDI = "devredildi";
  public static final String STATUS_BEKLIYOR = "bekliyor";
  public static final int BLOCK_COUNT = 2;

  private CarryLedger() {}

  /** One legacy day as the ledger sees it; {@code date} is null when its T22 token is {@code UNREPRESENTABLE}. */
  public record LedgerDay(String id, LocalDate date, boolean isRestDay) {
    public LedgerDay {
      Objects.requireNonNull(id, "id");
    }
  }

  /** One legacy task as the ledger sees it. */
  public record LedgerTask(String id, String dayId, String status, String carriedFromTaskId, int carryCount) {
    public LedgerTask {
      Objects.requireNonNull(id, "id");
      Objects.requireNonNull(dayId, "dayId");
      Objects.requireNonNull(status, "status");
    }
  }

  public enum LinkKind {
    CARRYOVER,
    REST_DAY
  }

  /** A classified link (only CARRYOVER / REST_DAY links are links; anomalous ones are counted instead). */
  public record Link(String parentId, String childId, LinkKind kind) implements Comparable<Link> {
    public Link {
      Objects.requireNonNull(parentId, "parentId");
      Objects.requireNonNull(childId, "childId");
      Objects.requireNonNull(kind, "kind");
    }

    @Override
    public int compareTo(Link o) {
      int c = parentId.compareTo(o.parentId);
      if (c != 0) {
        return c;
      }
      c = childId.compareTo(o.childId);
      return c != 0 ? c : kind.compareTo(o.kind);
    }
  }

  public enum AnomalyKind {
    /** A {@code devredildi} task with no child. */
    CARRIED_OUT_WITHOUT_CHILD,
    /** A child whose count is neither parent + 1 nor 0-under-a-rest-day parent. */
    LINK_OF_NEITHER_KIND,
    /** A {@code carried_from_task_id} naming no task of this learner. */
    LINK_PARENT_MISSING,
    /** A parent (with a child) that is not {@code devredildi}. */
    PARENT_NOT_CARRIED_OUT,
    /** A task whose {@code day_id} names no day of this learner (the rest-day kind cannot be decided). */
    TASK_DAY_MISSING
  }

  /** One anomaly occurrence (the task it is reported on). */
  public record Anomaly(AnomalyKind kind, String taskId) implements Comparable<Anomaly> {
    @Override
    public int compareTo(Anomaly o) {
      int c = kind.compareTo(o.kind);
      return c != 0 ? c : taskId.compareTo(o.taskId);
    }
  }

  public enum Verdict {
    CLEAN,
    LEGACY_LEDGER_ANOMALY
  }

  /**
   * The ledger. Two ledgers are set-equal (kind included) iff {@code carriedOut}, {@code links} and {@code blocked} are
   * equal ({@link #sameSets}).
   *
   * @param blockedDateUnknown {@code bekliyor} tasks with {@code carry_count >= 2} whose day date is unrepresentable,
   *     so "past" cannot be decided (kept out of {@code blocked}; informational)
   */
  public record Ledger(
      SortedSet<String> carriedOut,
      SortedSet<Link> links,
      SortedSet<String> blocked,
      SortedSet<String> blockedDateUnknown,
      int restDayResets,
      SortedSet<Anomaly> anomalies) {

    public Ledger {
      carriedOut = Collections.unmodifiableSortedSet(new TreeSet<>(carriedOut));
      links = Collections.unmodifiableSortedSet(new TreeSet<>(links));
      blocked = Collections.unmodifiableSortedSet(new TreeSet<>(blocked));
      blockedDateUnknown = Collections.unmodifiableSortedSet(new TreeSet<>(blockedDateUnknown));
      anomalies = Collections.unmodifiableSortedSet(new TreeSet<>(anomalies));
    }

    public Verdict verdict() {
      return anomalies.isEmpty() ? Verdict.CLEAN : Verdict.LEGACY_LEDGER_ANOMALY;
    }

    /** Anomaly counts per kind (every kind present, 0 when none). */
    public Map<AnomalyKind, Integer> anomalyCounts() {
      Map<AnomalyKind, Integer> counts = new EnumMap<>(AnomalyKind.class);
      for (AnomalyKind k : AnomalyKind.values()) {
        counts.put(k, 0);
      }
      for (Anomaly a : anomalies) {
        counts.merge(a.kind(), 1, Integer::sum);
      }
      return Collections.unmodifiableMap(counts);
    }

    public int anomalyCount() {
      return anomalies.size();
    }

    /** Links of one kind. */
    public SortedSet<Link> linksOfKind(LinkKind kind) {
      TreeSet<Link> out = new TreeSet<>();
      for (Link l : links) {
        if (l.kind() == kind) {
          out.add(l);
        }
      }
      return Collections.unmodifiableSortedSet(out);
    }

    /** The T11 parity comparison: carried-out set, link set (kind included) and blocked set equal. */
    public boolean sameSets(Ledger other) {
      return carriedOut.equals(other.carriedOut) && links.equals(other.links) && blocked.equals(other.blocked);
    }
  }

  /**
   * Builds one learner's ledger.
   *
   * @param days every day of the learner
   * @param tasks every task of the learner
   * @param asOf the explicit "today" for {@code blocked} (no wall clock)
   */
  public static Ledger compute(Collection<LedgerDay> days, Collection<LedgerTask> tasks, LocalDate asOf) {
    Objects.requireNonNull(days, "days");
    Objects.requireNonNull(tasks, "tasks");
    Objects.requireNonNull(asOf, "asOf");

    Map<String, LedgerDay> dayById = new HashMap<>();
    for (LedgerDay d : days) {
      if (dayById.put(d.id(), d) != null) {
        throw new IllegalArgumentException("duplicate day id " + d.id());
      }
    }
    Map<String, LedgerTask> taskById = new HashMap<>();
    for (LedgerTask t : tasks) {
      if (taskById.put(t.id(), t) != null) {
        throw new IllegalArgumentException("duplicate task id " + t.id());
      }
    }

    TreeSet<String> carriedOut = new TreeSet<>();
    TreeSet<Link> links = new TreeSet<>();
    TreeSet<String> blocked = new TreeSet<>();
    TreeSet<String> blockedDateUnknown = new TreeSet<>();
    TreeSet<Anomaly> anomalies = new TreeSet<>();
    Set<String> parentsWithChild = new TreeSet<>();
    int restDayResets = 0;

    for (LedgerTask t : taskById.values()) {
      LedgerDay day = dayById.get(t.dayId());
      if (day == null) {
        anomalies.add(new Anomaly(AnomalyKind.TASK_DAY_MISSING, t.id()));
      }
      if (STATUS_DEVREDILDI.equals(t.status())) {
        carriedOut.add(t.id());
      }
      if (STATUS_BEKLIYOR.equals(t.status()) && t.carryCount() >= BLOCK_COUNT && day != null) {
        if (day.date() == null) {
          blockedDateUnknown.add(t.id());
        } else if (day.date().isBefore(asOf)) {
          blocked.add(t.id());
        }
      }
      if (t.carriedFromTaskId() == null) {
        continue;
      }
      LedgerTask parent = taskById.get(t.carriedFromTaskId());
      if (parent == null) {
        anomalies.add(new Anomaly(AnomalyKind.LINK_PARENT_MISSING, t.id()));
        continue;
      }
      parentsWithChild.add(parent.id());
      LedgerDay parentDay = dayById.get(parent.dayId());
      if ((long) t.carryCount() == (long) parent.carryCount() + 1) {
        links.add(new Link(parent.id(), t.id(), LinkKind.CARRYOVER));
      } else if (t.carryCount() == 0 && parentDay != null && parentDay.isRestDay()) {
        links.add(new Link(parent.id(), t.id(), LinkKind.REST_DAY));
        if (parent.carryCount() > 0) {
          restDayResets++;
        }
      } else {
        anomalies.add(new Anomaly(AnomalyKind.LINK_OF_NEITHER_KIND, t.id()));
      }
    }

    for (String id : carriedOut) {
      if (!parentsWithChild.contains(id)) {
        anomalies.add(new Anomaly(AnomalyKind.CARRIED_OUT_WITHOUT_CHILD, id));
      }
    }
    for (String parentId : parentsWithChild) {
      if (!carriedOut.contains(parentId)) {
        anomalies.add(new Anomaly(AnomalyKind.PARENT_NOT_CARRIED_OUT, parentId));
      }
    }
    return new Ledger(carriedOut, links, blocked, blockedDateUnknown, restDayResets, anomalies);
  }

  /** Convenience: the anomaly ids of one kind, sorted. */
  public static List<String> anomalyIds(Ledger ledger, AnomalyKind kind) {
    List<String> out = new ArrayList<>();
    for (Anomaly a : ledger.anomalies()) {
      if (a.kind() == kind) {
        out.add(a.taskId());
      }
    }
    return List.copyOf(out);
  }
}

package dev.kpssos.platform.knowledgeengine.domain;

import java.util.ArrayList;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Port of the Content Spec §17.1 content state machine from {@code
 * src/domain/knowledge-engine/lifecycle-invariants.ts} ({@code allowedNextStates}, {@code
 * isAllowedTransition}, {@code isTerminalState}, {@code PUBLISHABLE_STATUSES} / {@code
 * isPublishableStatus}, {@code allAllowedTransitions}).
 *
 * <pre>
 * draft → review → approved → published → deprecated → archived
 *    ▲       │
 *    └───────┘
 * </pre>
 *
 * Inputs are raw wire strings, as Core's are at runtime: an unknown status has no successor (so
 * {@link #isTerminalState} is {@code true} for it, exactly like Core's {@code ?? []}).
 */
public final class ContentLifecycle {

  private static final Map<KeStatus, List<KeStatus>> TRANSITIONS = new EnumMap<>(KeStatus.class);

  static {
    TRANSITIONS.put(KeStatus.DRAFT, List.of(KeStatus.REVIEW));
    TRANSITIONS.put(KeStatus.REVIEW, List.of(KeStatus.APPROVED, KeStatus.DRAFT));
    TRANSITIONS.put(KeStatus.APPROVED, List.of(KeStatus.PUBLISHED));
    TRANSITIONS.put(KeStatus.PUBLISHED, List.of(KeStatus.DEPRECATED));
    TRANSITIONS.put(KeStatus.DEPRECATED, List.of(KeStatus.ARCHIVED));
    TRANSITIONS.put(KeStatus.ARCHIVED, List.of());
  }

  /** Content Spec §10.3: only approved / published blocks may be referenced or composed. */
  public static final Set<KeStatus> PUBLISHABLE_STATUSES = Set.of(KeStatus.APPROVED, KeStatus.PUBLISHED);

  private ContentLifecycle() {}

  /** The states reachable from {@code from} in one step, in Core order; empty for an unknown status. */
  public static List<String> allowedNextStates(String from) {
    return KeStatus.fromWire(from).map(s -> TRANSITIONS.get(s).stream().map(KeStatus::wire).toList()).orElse(List.of());
  }

  /** {@code from → to} is one of the six allowed transitions (no skipping, AP-26). */
  public static boolean isAllowedTransition(String from, String to) {
    return allowedNextStates(from).contains(to);
  }

  /** No outgoing transition ({@code archived}, or any unknown status). */
  public static boolean isTerminalState(String state) {
    return allowedNextStates(state).isEmpty();
  }

  /** {@code PUBLISHABLE_STATUSES.has(status)} over a raw status string. */
  public static boolean isPublishableStatus(String status) {
    return KeStatus.fromWire(status).map(PUBLISHABLE_STATUSES::contains).orElse(false);
  }

  /** Every allowed {@code [from, to]} pair, in {@link KeStatus} then successor order. */
  public static List<List<String>> allAllowedTransitions() {
    List<List<String>> pairs = new ArrayList<>();
    for (KeStatus from : KeStatus.values()) {
      for (KeStatus to : TRANSITIONS.get(from)) pairs.add(List.of(from.wire(), to.wire()));
    }
    return List.copyOf(pairs);
  }
}

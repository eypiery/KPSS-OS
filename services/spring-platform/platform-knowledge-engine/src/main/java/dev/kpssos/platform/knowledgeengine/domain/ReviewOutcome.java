package dev.kpssos.platform.knowledgeengine.domain;

import java.util.Arrays;
import java.util.List;
import java.util.Optional;

/**
 * Review §17 outcome ({@code REVIEW_OUTCOME_VALUES}, {@code src/domain/knowledge-engine/shared/enums.ts}).
 * Constant order is the Core array order, proven by the differential corpus ({@code Enums.values}).
 */
public enum ReviewOutcome {
  APPROVE("approve"),
  REWORK("rework"),
  REJECT("reject");

  private static final List<String> WIRE_VALUES =
      Arrays.stream(values()).map(ReviewOutcome::wire).toList();

  private final String wire;

  ReviewOutcome(String wire) {
    this.wire = wire;
  }

  /** The Core wire value (the exact TypeScript literal). */
  public String wire() {
    return wire;
  }

  /** Exact, case-sensitive lookup of a Core wire value. */
  public static Optional<ReviewOutcome> fromWire(String value) {
    for (ReviewOutcome candidate : values()) {
      if (candidate.wire.equals(value)) return Optional.of(candidate);
    }
    return Optional.empty();
  }

  /** Every wire value, in Core order. */
  public static List<String> wireValues() {
    return WIRE_VALUES;
  }
}

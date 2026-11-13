package dev.kpssos.platform.knowledgeengine.domain;

import java.util.Arrays;
import java.util.List;
import java.util.Optional;

/**
 * Content Spec §17.6 duplicate-check outcome ({@code DUPLICATE_CHECK_OUTCOME_VALUES}, {@code src/domain/knowledge-engine/shared/enums.ts}).
 * Constant order is the Core array order, proven by the differential corpus ({@code Enums.values}).
 */
public enum DuplicateCheckOutcome {
  NONE("none"),
  EXACT("exact"),
  SEMANTIC_SOFT_GATE("semantic_soft_gate"),
  CONCEPT_ALIAS("concept_alias");

  private static final List<String> WIRE_VALUES =
      Arrays.stream(values()).map(DuplicateCheckOutcome::wire).toList();

  private final String wire;

  DuplicateCheckOutcome(String wire) {
    this.wire = wire;
  }

  /** The Core wire value (the exact TypeScript literal). */
  public String wire() {
    return wire;
  }

  /** Exact, case-sensitive lookup of a Core wire value. */
  public static Optional<DuplicateCheckOutcome> fromWire(String value) {
    for (DuplicateCheckOutcome candidate : values()) {
      if (candidate.wire.equals(value)) return Optional.of(candidate);
    }
    return Optional.empty();
  }

  /** Every wire value, in Core order. */
  public static List<String> wireValues() {
    return WIRE_VALUES;
  }
}

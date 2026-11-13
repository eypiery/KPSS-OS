package dev.kpssos.platform.knowledgeengine.domain;

import java.util.Arrays;
import java.util.List;
import java.util.Optional;

/**
 * Validation §4.1 level ({@code VALIDATION_LEVEL_VALUES}, {@code src/domain/knowledge-engine/shared/validation-report.ts}).
 * Constant order is the Core array order, proven by the differential corpus ({@code Enums.values}).
 */
public enum ValidationLevel {
  L1_SYNTAX("L1_SYNTAX"),
  L2_STRUCTURE("L2_STRUCTURE"),
  L3_SEMANTIC("L3_SEMANTIC"),
  L4_REFERENCE("L4_REFERENCE"),
  L5_GRAPH("L5_GRAPH"),
  L6_PEDAGOGICAL("L6_PEDAGOGICAL"),
  L7_EDITORIAL("L7_EDITORIAL"),
  L8_AI("L8_AI"),
  L9_GOVERNANCE("L9_GOVERNANCE");

  private static final List<String> WIRE_VALUES =
      Arrays.stream(values()).map(ValidationLevel::wire).toList();

  private final String wire;

  ValidationLevel(String wire) {
    this.wire = wire;
  }

  /** The Core wire value (the exact TypeScript literal). */
  public String wire() {
    return wire;
  }

  /** Exact, case-sensitive lookup of a Core wire value. */
  public static Optional<ValidationLevel> fromWire(String value) {
    for (ValidationLevel candidate : values()) {
      if (candidate.wire.equals(value)) return Optional.of(candidate);
    }
    return Optional.empty();
  }

  /** Every wire value, in Core order. */
  public static List<String> wireValues() {
    return WIRE_VALUES;
  }
}

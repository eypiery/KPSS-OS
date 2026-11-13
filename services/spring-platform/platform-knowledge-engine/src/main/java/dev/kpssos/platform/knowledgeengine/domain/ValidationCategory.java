package dev.kpssos.platform.knowledgeengine.domain;

import java.util.Arrays;
import java.util.List;
import java.util.Optional;

/**
 * Validation §6 category ({@code VALIDATION_CATEGORY_VALUES}, {@code src/domain/knowledge-engine/shared/validation-report.ts}).
 * Constant order is the Core array order, proven by the differential corpus ({@code Enums.values}).
 */
public enum ValidationCategory {
  MANDATORY("mandatory"),
  WARNING("warning"),
  INFORMATIONAL("informational");

  private static final List<String> WIRE_VALUES =
      Arrays.stream(values()).map(ValidationCategory::wire).toList();

  private final String wire;

  ValidationCategory(String wire) {
    this.wire = wire;
  }

  /** The Core wire value (the exact TypeScript literal). */
  public String wire() {
    return wire;
  }

  /** Exact, case-sensitive lookup of a Core wire value. */
  public static Optional<ValidationCategory> fromWire(String value) {
    for (ValidationCategory candidate : values()) {
      if (candidate.wire.equals(value)) return Optional.of(candidate);
    }
    return Optional.empty();
  }

  /** Every wire value, in Core order. */
  public static List<String> wireValues() {
    return WIRE_VALUES;
  }
}

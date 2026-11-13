package dev.kpssos.platform.knowledgeengine.domain;

import java.util.Arrays;
import java.util.List;
import java.util.Optional;

/**
 * Validation §6 result kind ({@code VALIDATION_RESULT_KIND_VALUES}, {@code src/domain/knowledge-engine/shared/enums.ts}).
 * Constant order is the Core array order, proven by the differential corpus ({@code Enums.values}).
 */
public enum ValidationResultKind {
  PASS("pass"),
  WARN("warn"),
  FAIL("fail"),
  NOT_EVALUATED("not_evaluated");

  private static final List<String> WIRE_VALUES =
      Arrays.stream(values()).map(ValidationResultKind::wire).toList();

  private final String wire;

  ValidationResultKind(String wire) {
    this.wire = wire;
  }

  /** The Core wire value (the exact TypeScript literal). */
  public String wire() {
    return wire;
  }

  /** Exact, case-sensitive lookup of a Core wire value. */
  public static Optional<ValidationResultKind> fromWire(String value) {
    for (ValidationResultKind candidate : values()) {
      if (candidate.wire.equals(value)) return Optional.of(candidate);
    }
    return Optional.empty();
  }

  /** Every wire value, in Core order. */
  public static List<String> wireValues() {
    return WIRE_VALUES;
  }
}

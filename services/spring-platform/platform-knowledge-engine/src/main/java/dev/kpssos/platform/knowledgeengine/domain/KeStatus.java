package dev.kpssos.platform.knowledgeengine.domain;

import java.util.Arrays;
import java.util.List;
import java.util.Optional;

/**
 * Content Spec §17.1 content lifecycle status ({@code KE_STATUS_VALUES}, {@code src/domain/knowledge-engine/shared/enums.ts}).
 * Constant order is the Core array order, proven by the differential corpus ({@code Enums.values}).
 */
public enum KeStatus {
  DRAFT("draft"),
  REVIEW("review"),
  APPROVED("approved"),
  PUBLISHED("published"),
  DEPRECATED("deprecated"),
  ARCHIVED("archived");

  private static final List<String> WIRE_VALUES =
      Arrays.stream(values()).map(KeStatus::wire).toList();

  private final String wire;

  KeStatus(String wire) {
    this.wire = wire;
  }

  /** The Core wire value (the exact TypeScript literal). */
  public String wire() {
    return wire;
  }

  /** Exact, case-sensitive lookup of a Core wire value. */
  public static Optional<KeStatus> fromWire(String value) {
    for (KeStatus candidate : values()) {
      if (candidate.wire.equals(value)) return Optional.of(candidate);
    }
    return Optional.empty();
  }

  /** Every wire value, in Core order. */
  public static List<String> wireValues() {
    return WIRE_VALUES;
  }
}

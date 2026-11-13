package dev.kpssos.platform.knowledgeengine.domain;

import java.util.Arrays;
import java.util.List;
import java.util.Optional;

/**
 * Governance §17.1 release type ({@code RELEASE_TYPE_VALUES}, {@code src/domain/knowledge-engine/shared/enums.ts}).
 * Constant order is the Core array order, proven by the differential corpus ({@code Enums.values}).
 */
public enum ReleaseType {
  INDEPENDENT("independent"),
  COORDINATED("coordinated");

  private static final List<String> WIRE_VALUES =
      Arrays.stream(values()).map(ReleaseType::wire).toList();

  private final String wire;

  ReleaseType(String wire) {
    this.wire = wire;
  }

  /** The Core wire value (the exact TypeScript literal). */
  public String wire() {
    return wire;
  }

  /** Exact, case-sensitive lookup of a Core wire value. */
  public static Optional<ReleaseType> fromWire(String value) {
    for (ReleaseType candidate : values()) {
      if (candidate.wire.equals(value)) return Optional.of(candidate);
    }
    return Optional.empty();
  }

  /** Every wire value, in Core order. */
  public static List<String> wireValues() {
    return WIRE_VALUES;
  }
}

package dev.kpssos.platform.knowledgeengine.domain;

import java.util.Arrays;
import java.util.List;
import java.util.Optional;

/**
 * Content Spec §19.5 fact volatility tier ({@code VOLATILITY_TIER_VALUES}, {@code src/domain/knowledge-engine/shared/enums.ts}).
 * Constant order is the Core array order, proven by the differential corpus ({@code Enums.values}).
 */
public enum VolatilityTier {
  STABLE("stable"),
  SLOW("slow"),
  FAST("fast");

  private static final List<String> WIRE_VALUES =
      Arrays.stream(values()).map(VolatilityTier::wire).toList();

  private final String wire;

  VolatilityTier(String wire) {
    this.wire = wire;
  }

  /** The Core wire value (the exact TypeScript literal). */
  public String wire() {
    return wire;
  }

  /** Exact, case-sensitive lookup of a Core wire value. */
  public static Optional<VolatilityTier> fromWire(String value) {
    for (VolatilityTier candidate : values()) {
      if (candidate.wire.equals(value)) return Optional.of(candidate);
    }
    return Optional.empty();
  }

  /** Every wire value, in Core order. */
  public static List<String> wireValues() {
    return WIRE_VALUES;
  }
}

package dev.kpssos.platform.knowledgeengine.domain;

import java.util.Arrays;
import java.util.List;
import java.util.Optional;

/**
 * Content Spec §3.3 edge taxonomy tier ({@code EDGE_TAXONOMY_TIER_VALUES}, {@code src/domain/knowledge-engine/shared/enums.ts}).
 * Constant order is the Core array order, proven by the differential corpus ({@code Enums.values}).
 */
public enum EdgeTaxonomyTier {
  CORE("core"),
  EXTENDED("extended");

  private static final List<String> WIRE_VALUES =
      Arrays.stream(values()).map(EdgeTaxonomyTier::wire).toList();

  private final String wire;

  EdgeTaxonomyTier(String wire) {
    this.wire = wire;
  }

  /** The Core wire value (the exact TypeScript literal). */
  public String wire() {
    return wire;
  }

  /** Exact, case-sensitive lookup of a Core wire value. */
  public static Optional<EdgeTaxonomyTier> fromWire(String value) {
    for (EdgeTaxonomyTier candidate : values()) {
      if (candidate.wire.equals(value)) return Optional.of(candidate);
    }
    return Optional.empty();
  }

  /** Every wire value, in Core order. */
  public static List<String> wireValues() {
    return WIRE_VALUES;
  }
}

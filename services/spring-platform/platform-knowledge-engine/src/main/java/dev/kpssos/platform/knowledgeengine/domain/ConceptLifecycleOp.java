package dev.kpssos.platform.knowledgeengine.domain;

import java.util.Arrays;
import java.util.List;
import java.util.Optional;

/**
 * Content Spec §7.5 concept lifecycle operation ({@code CONCEPT_LIFECYCLE_OP_VALUES}, {@code src/domain/knowledge-engine/shared/enums.ts}).
 * Constant order is the Core array order, proven by the differential corpus ({@code Enums.values}).
 */
public enum ConceptLifecycleOp {
  RENAME("rename"),
  ALIAS("alias"),
  MERGE("merge"),
  SPLIT("split"),
  DEPRECATE("deprecate"),
  REDIRECT("redirect");

  private static final List<String> WIRE_VALUES =
      Arrays.stream(values()).map(ConceptLifecycleOp::wire).toList();

  private final String wire;

  ConceptLifecycleOp(String wire) {
    this.wire = wire;
  }

  /** The Core wire value (the exact TypeScript literal). */
  public String wire() {
    return wire;
  }

  /** Exact, case-sensitive lookup of a Core wire value. */
  public static Optional<ConceptLifecycleOp> fromWire(String value) {
    for (ConceptLifecycleOp candidate : values()) {
      if (candidate.wire.equals(value)) return Optional.of(candidate);
    }
    return Optional.empty();
  }

  /** Every wire value, in Core order. */
  public static List<String> wireValues() {
    return WIRE_VALUES;
  }
}

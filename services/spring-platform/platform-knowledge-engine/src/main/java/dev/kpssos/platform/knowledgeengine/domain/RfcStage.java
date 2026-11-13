package dev.kpssos.platform.knowledgeengine.domain;

import java.util.Arrays;
import java.util.List;
import java.util.Optional;

/**
 * Governance §11 RFC stage ({@code RFC_STAGE_VALUES}, {@code src/domain/knowledge-engine/shared/enums.ts}).
 * Constant order is the Core array order, proven by the differential corpus ({@code Enums.values}).
 */
public enum RfcStage {
  DRAFT("draft"),
  REVIEW("review"),
  CONSISTENCY_CHECK("consistency_check"),
  DECISION("decision"),
  ADR("adr"),
  APPLY_FAN_OUT("apply_fan_out"),
  RELEASE("release");

  private static final List<String> WIRE_VALUES =
      Arrays.stream(values()).map(RfcStage::wire).toList();

  private final String wire;

  RfcStage(String wire) {
    this.wire = wire;
  }

  /** The Core wire value (the exact TypeScript literal). */
  public String wire() {
    return wire;
  }

  /** Exact, case-sensitive lookup of a Core wire value. */
  public static Optional<RfcStage> fromWire(String value) {
    for (RfcStage candidate : values()) {
      if (candidate.wire.equals(value)) return Optional.of(candidate);
    }
    return Optional.empty();
  }

  /** Every wire value, in Core order. */
  public static List<String> wireValues() {
    return WIRE_VALUES;
  }
}

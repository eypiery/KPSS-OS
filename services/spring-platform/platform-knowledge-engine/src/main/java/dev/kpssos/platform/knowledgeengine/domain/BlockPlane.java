package dev.kpssos.platform.knowledgeengine.domain;

import java.util.Arrays;
import java.util.List;
import java.util.Optional;

/**
 * Block Types §5.10 plane ({@code BLOCK_PLANE_VALUES}, {@code src/domain/knowledge-engine/shared/enums.ts}).
 * Constant order is the Core array order, proven by the differential corpus ({@code Enums.values}).
 */
public enum BlockPlane {
  KNOWLEDGE("knowledge"),
  META_CONTENT("meta_content");

  private static final List<String> WIRE_VALUES =
      Arrays.stream(values()).map(BlockPlane::wire).toList();

  private final String wire;

  BlockPlane(String wire) {
    this.wire = wire;
  }

  /** The Core wire value (the exact TypeScript literal). */
  public String wire() {
    return wire;
  }

  /** Exact, case-sensitive lookup of a Core wire value. */
  public static Optional<BlockPlane> fromWire(String value) {
    for (BlockPlane candidate : values()) {
      if (candidate.wire.equals(value)) return Optional.of(candidate);
    }
    return Optional.empty();
  }

  /** Every wire value, in Core order. */
  public static List<String> wireValues() {
    return WIRE_VALUES;
  }
}

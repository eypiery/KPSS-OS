package dev.kpssos.platform.knowledgeengine.domain;

import java.util.Arrays;
import java.util.List;
import java.util.Optional;

/**
 * Governance §4 authoring role ({@code ROLE_VALUES}, {@code src/domain/knowledge-engine/shared/roles.ts}). Named for the Spring mirror table {@code knowledge_engine_role_grant} (brief T2).
 * Constant order is the Core array order, proven by the differential corpus ({@code Enums.values}).
 */
public enum AuthoringRole {
  AUTHOR("author"),
  AI_AGENT("ai_agent"),
  REVIEWER("reviewer"),
  UNIT_OWNER("unit_owner"),
  DOMAIN_OWNER("domain_owner"),
  KNOWLEDGE_ARCHITECT("knowledge_architect"),
  DOCUMENT_OWNER("document_owner"),
  RELEASE_MANAGER("release_manager"),
  AUDITOR("auditor"),
  GOVERNANCE_BOARD("governance_board");

  private static final List<String> WIRE_VALUES =
      Arrays.stream(values()).map(AuthoringRole::wire).toList();

  private final String wire;

  AuthoringRole(String wire) {
    this.wire = wire;
  }

  /** The Core wire value (the exact TypeScript literal). */
  public String wire() {
    return wire;
  }

  /** Exact, case-sensitive lookup of a Core wire value. */
  public static Optional<AuthoringRole> fromWire(String value) {
    for (AuthoringRole candidate : values()) {
      if (candidate.wire.equals(value)) return Optional.of(candidate);
    }
    return Optional.empty();
  }

  /** Every wire value, in Core order. */
  public static List<String> wireValues() {
    return WIRE_VALUES;
  }
}

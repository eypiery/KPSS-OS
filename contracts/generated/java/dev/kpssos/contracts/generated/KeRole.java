/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// KE governance role (Core `ROLE_VALUES`, Governance §4), in order. In Wave 5 Core resolves it from the single nullable KE-role column of the Core `profiles` table; the Spring mirror is the multi-row `knowledge_engine_role_grant`.
public enum KeRole {
    Author("author"),
    AiAgent("ai_agent"),
    Reviewer("reviewer"),
    UnitOwner("unit_owner"),
    DomainOwner("domain_owner"),
    KnowledgeArchitect("knowledge_architect"),
    DocumentOwner("document_owner"),
    ReleaseManager("release_manager"),
    Auditor("auditor"),
    GovernanceBoard("governance_board");

    private final String wireValue;

    KeRole(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static KeRole fromWire(String value) {
        for (KeRole v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown KeRole wire value: " + value);
    }
}

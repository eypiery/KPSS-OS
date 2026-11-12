/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The one global authoring stream.
public enum KeLegacyMutationAggregateType {
    KnowledgeEngineAuthoring("knowledge_engine_authoring");

    private final String wireValue;

    KeLegacyMutationAggregateType(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static KeLegacyMutationAggregateType fromWire(String value) {
        for (KeLegacyMutationAggregateType v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown KeLegacyMutationAggregateType wire value: " + value);
    }
}

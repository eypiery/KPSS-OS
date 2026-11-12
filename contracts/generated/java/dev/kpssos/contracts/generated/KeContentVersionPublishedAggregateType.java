/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The aggregate is one KE artifact (its ContentVersion stream).
public enum KeContentVersionPublishedAggregateType {
    KnowledgeEngineArtifact("knowledge_engine_artifact");

    private final String wireValue;

    KeContentVersionPublishedAggregateType(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static KeContentVersionPublishedAggregateType fromWire(String value) {
        for (KeContentVersionPublishedAggregateType v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown KeContentVersionPublishedAggregateType wire value: " + value);
    }
}

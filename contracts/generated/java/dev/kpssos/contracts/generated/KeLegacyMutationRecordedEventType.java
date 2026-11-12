/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// Discriminant literal for this event contract.
public enum KeLegacyMutationRecordedEventType {
    KnowledgeEngineLegacyMutationRecorded("knowledge_engine.legacy.mutation_recorded");

    private final String wireValue;

    KeLegacyMutationRecordedEventType(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static KeLegacyMutationRecordedEventType fromWire(String value) {
        for (KeLegacyMutationRecordedEventType v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown KeLegacyMutationRecordedEventType wire value: " + value);
    }
}

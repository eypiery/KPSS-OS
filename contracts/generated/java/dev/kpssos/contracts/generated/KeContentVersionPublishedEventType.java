/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// Discriminant literal for this event contract.
public enum KeContentVersionPublishedEventType {
    KnowledgeEngineContentVersionPublished("knowledge_engine.content_version.published");

    private final String wireValue;

    KeContentVersionPublishedEventType(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static KeContentVersionPublishedEventType fromWire(String value) {
        for (KeContentVersionPublishedEventType v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown KeContentVersionPublishedEventType wire value: " + value);
    }
}

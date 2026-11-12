/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The one global authoring stream has the fixed id `global`.
public enum KeLegacyMutationAggregateId {
    Global("global");

    private final String wireValue;

    KeLegacyMutationAggregateId(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static KeLegacyMutationAggregateId fromWire(String value) {
        for (KeLegacyMutationAggregateId v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown KeLegacyMutationAggregateId wire value: " + value);
    }
}

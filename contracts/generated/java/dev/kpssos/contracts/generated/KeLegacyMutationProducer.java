/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The only producer: the Core monolith (it is the KE authority until the §M15.4 cutover).
public enum KeLegacyMutationProducer {
    KpssCore("kpss-core");

    private final String wireValue;

    KeLegacyMutationProducer(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static KeLegacyMutationProducer fromWire(String value) {
        for (KeLegacyMutationProducer v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown KeLegacyMutationProducer wire value: " + value);
    }
}

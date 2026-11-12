/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// Fail-closed outcomes. Producer side (the op rolls back): `ENVELOPE_OVERSIZE` (UTF-8 bytes of JSON.stringify(envelope) > 262144), `NON_CANONICAL_JSON` (the envelope is not RFC 8785-canonicalizable), `INVALID_ENVELOPE`, `INVALID_PAYLOAD`. Consumer side (halt, never skip): `SEQUENCE_GAP` (aggregateVersion > last applied + 1), `SEQUENCE_CONFLICT` (an already-applied aggregateVersion arrives with a different eventId).
public enum KeLegacyFactFailureCode {
    ENVELOPEOVERSIZE("ENVELOPE_OVERSIZE"),
    NONCANONICALJSON("NON_CANONICAL_JSON"),
    INVALIDENVELOPE("INVALID_ENVELOPE"),
    INVALIDPAYLOAD("INVALID_PAYLOAD"),
    SEQUENCEGAP("SEQUENCE_GAP"),
    SEQUENCECONFLICT("SEQUENCE_CONFLICT");

    private final String wireValue;

    KeLegacyFactFailureCode(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static KeLegacyFactFailureCode fromWire(String value) {
        for (KeLegacyFactFailureCode v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown KeLegacyFactFailureCode wire value: " + value);
    }
}

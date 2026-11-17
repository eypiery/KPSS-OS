/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The typed failures, carried as the stable `code` of the repository's canonical error taxonomy. `NOT_FOUND` — no ContentVersion with that id. `NOT_DELIVERABLE` — the ContentVersion exists but the `ke-delivery-v1` projection refuses it (T9: `question_type`, `worked_example`, `common_mistake`, a plane mismatch, an unknown block type, a forbidden key/value scan hit, or a page whose pin cannot be resolved unambiguously); a consumer records a HELD entry and never serves it (T5) — not an incident. `INTEGRITY_FAILURE` — the stored body does not hash to `content_version.content_hash` (fail closed; never served). `FORBIDDEN` — the caller is not the allowlisted `content-api` workload (same answer for every other caller).
public enum KeContentVersionDeliveryFailureCode {
    NOTFOUND("NOT_FOUND"),
    NOTDELIVERABLE("NOT_DELIVERABLE"),
    INTEGRITYFAILURE("INTEGRITY_FAILURE"),
    FORBIDDEN("FORBIDDEN");

    private final String wireValue;

    KeContentVersionDeliveryFailureCode(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static KeContentVersionDeliveryFailureCode fromWire(String value) {
        for (KeContentVersionDeliveryFailureCode v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown KeContentVersionDeliveryFailureCode wire value: " + value);
    }
}

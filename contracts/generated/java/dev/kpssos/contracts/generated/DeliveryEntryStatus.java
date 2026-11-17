/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// `READY` — DELIVERY_READY (T5): fetched from the owner, hash-verified, leak-scan clean and (for a page) closed over its resolved blocks; only a READY public entry is ever served. `HELD` — recorded but never served (a per-artifact `publishSequence` gap, a page waiting for a block, or an owner answer NOT_DELIVERABLE), with `heldReason`.
public enum DeliveryEntryStatus {
    READY("READY"),
    HELD("HELD");

    private final String wireValue;

    DeliveryEntryStatus(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static DeliveryEntryStatus fromWire(String value) {
        for (DeliveryEntryStatus v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown DeliveryEntryStatus wire value: " + value);
    }
}

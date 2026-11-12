/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// Discriminant literal for this event contract. It is a CANCELLATION of a pending request — never `account.reactivated` / `account.restored` of a terminated account.
public enum AccountDeletionCancelledEventType {
    AccountDeletionCancelled("account.deletion_cancelled");

    private final String wireValue;

    AccountDeletionCancelledEventType(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static AccountDeletionCancelledEventType fromWire(String value) {
        for (AccountDeletionCancelledEventType v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown AccountDeletionCancelledEventType wire value: " + value);
    }
}

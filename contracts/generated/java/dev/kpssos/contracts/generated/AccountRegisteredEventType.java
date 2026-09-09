/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// Discriminant literal for this event contract (MIGRATION_ROADMAP §M12.2 exact wire name).
public enum AccountRegisteredEventType {
    AccountRegistered("account.registered");

    private final String wireValue;

    AccountRegisteredEventType(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static AccountRegisteredEventType fromWire(String value) {
        for (AccountRegisteredEventType v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown AccountRegisteredEventType wire value: " + value);
    }
}

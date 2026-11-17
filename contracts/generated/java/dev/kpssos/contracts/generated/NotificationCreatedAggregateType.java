/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The aggregate kind: the producer-side fact that caused the notification, identified by `sourceKey`.
public enum NotificationCreatedAggregateType {
    NotificationSource("notification-source");

    private final String wireValue;

    NotificationCreatedAggregateType(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static NotificationCreatedAggregateType fromWire(String value) {
        for (NotificationCreatedAggregateType v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown NotificationCreatedAggregateType wire value: " + value);
    }
}

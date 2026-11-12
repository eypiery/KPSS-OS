/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// Fact Node volatility tier (Core `VOLATILITY_TIER_VALUES`, Content Spec §19.5).
public enum KeVolatilityTier {
    Stable("stable"),
    Slow("slow"),
    Fast("fast");

    private final String wireValue;

    KeVolatilityTier(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static KeVolatilityTier fromWire(String value) {
        for (KeVolatilityTier v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown KeVolatilityTier wire value: " + value);
    }
}

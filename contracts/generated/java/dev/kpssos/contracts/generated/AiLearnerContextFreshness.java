/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The freshness of one source for this learner, mapped from `projection_checkpoints.stream_state`: `LIVE` → `fresh`; `GAP` / `QUARANTINED` → `stale` (the last applied state is served, §R5.1); `WARMING` → `warming` (no baseline applied yet).
public enum AiLearnerContextFreshness {
    Fresh("fresh"),
    Stale("stale"),
    Warming("warming");

    private final String wireValue;

    AiLearnerContextFreshness(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static AiLearnerContextFreshness fromWire(String value) {
        for (AiLearnerContextFreshness v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown AiLearnerContextFreshness wire value: " + value);
    }
}

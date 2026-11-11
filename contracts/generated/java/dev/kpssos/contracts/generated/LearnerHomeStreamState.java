/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The learner's stream state of one source in read-api (`projection_checkpoints.stream_state`). WARMING: no baseline applied yet — the dependent tiles are `warming` (§R5.1). LIVE: applied in order. GAP / QUARANTINED: the last applied state is served (a last-known projection, §R5.1) while the stream reconciles.
public enum LearnerHomeStreamState {
    WARMING("WARMING"),
    LIVE("LIVE"),
    GAP("GAP"),
    QUARANTINED("QUARANTINED");

    private final String wireValue;

    LearnerHomeStreamState(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static LearnerHomeStreamState fromWire(String value) {
        for (LearnerHomeStreamState v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown LearnerHomeStreamState wire value: " + value);
    }
}

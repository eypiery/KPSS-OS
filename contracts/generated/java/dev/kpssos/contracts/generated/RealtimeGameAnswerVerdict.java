/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// Server-computed verdict for the learner's already-locked submission (`right` | `wrong` | `timeout`). Never names the correct option.
public enum RealtimeGameAnswerVerdict {
    Right("right"),
    Wrong("wrong"),
    Timeout("timeout");

    private final String wireValue;

    RealtimeGameAnswerVerdict(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static RealtimeGameAnswerVerdict fromWire(String value) {
        for (RealtimeGameAnswerVerdict v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown RealtimeGameAnswerVerdict wire value: " + value);
    }
}

/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// `ready`: the tile carries its `value`. `warming`: a source the tile depends on is WARMING (or the Preparation is not yet resolved) — the tile carries no value and the caller shows a warming state or its own fallback (§R5.1).
public enum LearnerHomeTileStatus {
    Ready("ready"),
    Warming("warming");

    private final String wireValue;

    LearnerHomeTileStatus(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static LearnerHomeTileStatus fromWire(String value) {
        for (LearnerHomeTileStatus v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown LearnerHomeTileStatus wire value: " + value);
    }
}

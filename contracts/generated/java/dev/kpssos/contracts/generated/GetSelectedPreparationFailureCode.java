/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The typed failure of this query, carried as the stable `code` of the repository's canonical error taxonomy (Spring PlatformException / ApiError; Node ServiceError detail code) under the `NOT_FOUND` category. `NO_SELECTED_PREPARATION`: the caller has no resolvable selected Preparation (no pointer, or a pointer that does not target a Preparation the caller owns). Never an empty success, never a deterministic-baseline / first / newest Preparation fallback.
public enum GetSelectedPreparationFailureCode {
    NOSELECTEDPREPARATION("NO_SELECTED_PREPARATION");

    private final String wireValue;

    GetSelectedPreparationFailureCode(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static GetSelectedPreparationFailureCode fromWire(String value) {
        for (GetSelectedPreparationFailureCode v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown GetSelectedPreparationFailureCode wire value: " + value);
    }
}

/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The typed failures of this query, carried as the stable `code` of the repository's canonical error taxonomy (Spring PlatformException / ApiError; Node ServiceError detail code). `NO_MIGRATED_BASELINE_PREPARATION` (NOT_FOUND): the authoritative migration state proves there is no migrated baseline for this user — never a fallback to the selected, oldest, newest or any other Preparation, never a deterministic-id calculation. `MIGRATION_BASELINE_INTEGRITY_VIOLATION` (CONFLICT): the persisted Preparation / migration records contradict the §M13.4 invariants (a missing or disagreeing compatibility record, a non-baseline target, more than one baseline, or provenance that does not match the accepted baseline definition) — fail closed: the caller MUST NOT retry as if transient and MUST NOT pick a candidate. A malformed `userId` and authentication/authorization failures are NOT contract failure codes: they use the shared VALIDATION and auth taxonomy.
public enum GetMigratedBaselinePreparationFailureCode {
    NOMIGRATEDBASELINEPREPARATION("NO_MIGRATED_BASELINE_PREPARATION"),
    MIGRATIONBASELINEINTEGRITYVIOLATION("MIGRATION_BASELINE_INTEGRITY_VIOLATION");

    private final String wireValue;

    GetMigratedBaselinePreparationFailureCode(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static GetMigratedBaselinePreparationFailureCode fromWire(String value) {
        for (GetMigratedBaselinePreparationFailureCode v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown GetMigratedBaselinePreparationFailureCode wire value: " + value);
    }
}

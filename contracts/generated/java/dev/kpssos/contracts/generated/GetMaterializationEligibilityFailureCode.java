/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The typed failures of this query, carried as the stable `code` of the repository's canonical error taxonomy (Spring PlatformException / ApiError; Node ServiceError detail code). `MATERIALIZATION_NOT_ELIGIBLE` (CONFLICT): the authoritative standing is one the owner policy does not allow to be materialized (today: pending_deletion and terminated — the deletion tombstone is set); it does NOT reveal which. The caller MUST NOT materialize, backfill or resurrect, and MUST NOT retry as if transient. `MATERIALIZATION_ELIGIBILITY_NOT_ESTABLISHED` (NOT_FOUND): the owner holds NO authoritative standing for this learner (never initialized, or unknown) — fail closed; it does NOT assert that the learner does not exist or is not deleted, and the owner never creates or infers one. The caller MUST NOT materialize; it may re-ask later, after Account Lifecycle has established a standing. A malformed `userId` and authentication / authorization failures are NOT contract failure codes: they use the shared VALIDATION and auth taxonomy.
public enum GetMaterializationEligibilityFailureCode {
    MATERIALIZATIONNOTELIGIBLE("MATERIALIZATION_NOT_ELIGIBLE"),
    MATERIALIZATIONELIGIBILITYNOTESTABLISHED("MATERIALIZATION_ELIGIBILITY_NOT_ESTABLISHED");

    private final String wireValue;

    GetMaterializationEligibilityFailureCode(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static GetMaterializationEligibilityFailureCode fromWire(String value) {
        for (GetMaterializationEligibilityFailureCode v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown GetMaterializationEligibilityFailureCode wire value: " + value);
    }
}

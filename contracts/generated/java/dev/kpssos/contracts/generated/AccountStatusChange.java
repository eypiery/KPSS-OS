/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The exact §FTA6 discriminator set for `account.status.changed` — the kinds of standing transition a security projection distinguishes. Exact wire literals; MUST NOT be renamed or extended in v1. `deletion_requested` here is the projection-facing discriminator for the transition into `pending_deletion`; the dedicated `account.deletion_requested` event (which also triggers the §M40 deletion workflow and is the migration deletion tombstone) is a separate contract.
public enum AccountStatusChange {
    Suspended("suspended"),
    Reactivated("reactivated"),
    DeletionRequested("deletion_requested"),
    Terminated("terminated");

    private final String wireValue;

    AccountStatusChange(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static AccountStatusChange fromWire(String value) {
        for (AccountStatusChange v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown AccountStatusChange wire value: " + value);
    }
}

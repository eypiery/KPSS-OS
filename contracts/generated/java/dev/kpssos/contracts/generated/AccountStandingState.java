/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The canonical account-standing state machine values (PLATFORM_ARCHITECTURE §FTA6, MIGRATION_ROADMAP §M12.1). These are exact wire literals and MUST NOT be renamed or extended in v1: `active` = the account operates normally; `suspended` = a platform-global suspension (an admin action; §M12.3); `pending_deletion` = a `RequestAccountDeletion` has been accepted and the deletion tombstone is set (§M12.1 / §M40.1) — the owner-by-owner deletion workflow (§FTA35 / §M40) runs separately and is NOT part of W2-A; `terminated` = the deletion workflow has finalized / tombstoned the account (§FTA35). The concrete transition rules, cancellation semantics, and who may terminate directly are Account Lifecycle domain rules that W2-A does NOT lock (§M12.4).
public enum AccountStandingState {
    Active("active"),
    Suspended("suspended"),
    PendingDeletion("pending_deletion"),
    Terminated("terminated");

    private final String wireValue;

    AccountStandingState(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static AccountStandingState fromWire(String value) {
        for (AccountStandingState v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown AccountStandingState wire value: " + value);
    }
}

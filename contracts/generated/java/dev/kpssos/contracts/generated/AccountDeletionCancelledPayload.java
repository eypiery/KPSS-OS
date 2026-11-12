/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// Bounded payload: stable identifiers + the restored standing only (§C9.1). The cancellation time is the envelope `occurredAt`. No profile data, no credentials, no actor identity.
public final class AccountDeletionCancelledPayload {
    // required — The Supabase Auth `sub` whose deletion request was cancelled. Plain UUID value; not a foreign key.
    private String userId;
    // required — The standing the account returned to: the standing it had immediately before the deletion request (`active` or `suspended` under the W2-OWN-1 matrix).
    private AccountStandingState restoredStanding;

    public String getUserId() {
        return userId;
    }

    public void setUserId(String userId) {
        this.userId = userId;
    }

    public AccountStandingState getRestoredStanding() {
        return restoredStanding;
    }

    public void setRestoredStanding(AccountStandingState restoredStanding) {
        this.restoredStanding = restoredStanding;
    }
}

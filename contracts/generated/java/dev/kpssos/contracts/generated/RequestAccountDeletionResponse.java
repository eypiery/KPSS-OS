/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The command result: the account's `standing` after the request is accepted (expected to be `pending_deletion`), echoed for read-your-writes (§R6). Accepting the request does NOT mean any data was deleted or that the deletion workflow finished.
public final class RequestAccountDeletionResponse {
    // required — The authenticated principal's Supabase Auth `sub`, echoed by the server. Plain UUID value; not a foreign key.
    private String userId;
    // required
    private AccountStandingState standing;

    public String getUserId() {
        return userId;
    }

    public void setUserId(String userId) {
        this.userId = userId;
    }

    public AccountStandingState getStanding() {
        return standing;
    }

    public void setStanding(AccountStandingState standing) {
        this.standing = standing;
    }
}

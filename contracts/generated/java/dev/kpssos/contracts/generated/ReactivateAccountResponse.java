/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The command result: the target account's `standing` after reactivation (expected to be `active`), echoed for read-your-writes (§R6).
public final class ReactivateAccountResponse {
    // required — The target account's Supabase Auth `sub`, echoed by the server.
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

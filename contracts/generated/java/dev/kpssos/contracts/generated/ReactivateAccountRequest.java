/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The account to reactivate. Carries no credential, no admin-role string, and no Supabase-specific storage detail — only the target identity.
public final class ReactivateAccountRequest {
    // required — The target account's Supabase Auth `sub`. Plain UUID value; not a foreign key. Whether the caller may act on this account is decided by the Account Lifecycle context against a scoped staff capability (§SEC13 / §FTA6), not by trusting this field.
    private String userId;

    public String getUserId() {
        return userId;
    }

    public void setUserId(String userId) {
        this.userId = userId;
    }
}

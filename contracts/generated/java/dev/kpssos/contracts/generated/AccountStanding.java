/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The current application-level standing of one account, keyed by the Supabase Auth `sub`. The minimum semantically-complete standing fact: who the account is and whether it is allowed to operate. Carries no credentials, no profile data, no Knowledge Engine role (`profiles.ke_role` stays outside this context — §FTA6 / §M12.1), and no email.
public final class AccountStanding {
    // required — The account's canonical identity: the Supabase Auth JWT `sub` as a plain UUID value. NOT a foreign key, NOT a cascade target (§D2.1 / §SEC4). Supabase Auth remains the identity authority (§FTA7).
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

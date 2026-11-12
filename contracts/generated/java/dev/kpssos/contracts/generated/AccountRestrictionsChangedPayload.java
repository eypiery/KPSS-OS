/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// Bounded payload (§C9.1): sufficient for a downstream security projection to update WITHOUT a synchronous Account Lifecycle lookup. `restriction` + `change` name the one change; `restrictions` is the COMPLETE set of restrictions in force AFTER it (a projection sets its local set to exactly this value).
public final class AccountRestrictionsChangedPayload {
    // required — The Supabase Auth `sub` whose restrictions changed. Plain UUID value; not a foreign key.
    private String userId;
    // required
    private AccountRestriction restriction;
    // required
    private AccountRestrictionChange change;
    // required — Every restriction in force after this change, in the canonical order of the AccountRestriction enum (empty when none).
    private java.util.List<AccountRestriction> restrictions;

    public String getUserId() {
        return userId;
    }

    public void setUserId(String userId) {
        this.userId = userId;
    }

    public AccountRestriction getRestriction() {
        return restriction;
    }

    public void setRestriction(AccountRestriction restriction) {
        this.restriction = restriction;
    }

    public AccountRestrictionChange getChange() {
        return change;
    }

    public void setChange(AccountRestrictionChange change) {
        this.change = change;
    }

    public java.util.List<AccountRestriction> getRestrictions() {
        return restrictions;
    }

    public void setRestrictions(java.util.List<AccountRestriction> restrictions) {
        this.restrictions = restrictions;
    }
}

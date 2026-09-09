/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// Bounded payload (§C9.1): sufficient for a downstream local account-standing security projection to update WITHOUT a synchronous Account Lifecycle lookup (§FTA6). Carries only canonical standing semantics. `standing` is the account's state AFTER this transition (a projection sets its local state to exactly this value); `change` is the canonical §FTA6 discriminator for which transition occurred. `change` and `standing` are not cross-validated by this contract — the concrete transition matrix is an Account Lifecycle domain rule W2-A does not lock (§M12.4).
public final class AccountStatusChangedPayload {
    // required — The Supabase Auth `sub` whose account standing changed. Plain UUID value; not a foreign key.
    private String userId;
    // required
    private AccountStandingState standing;
    // required
    private AccountStatusChange change;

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

    public AccountStatusChange getChange() {
        return change;
    }

    public void setChange(AccountStatusChange change) {
        this.change = change;
    }
}

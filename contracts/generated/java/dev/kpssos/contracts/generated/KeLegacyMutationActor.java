/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The Core-resolved actor of the op.
public final class KeLegacyMutationActor {
    // required — The authenticated user (Supabase Auth `sub`) the Core action ran for.
    private String userId;
    // required — The KE role Core authorized the op with. Spring re-checks it against its role-grant mirror; a Spring denial of a Core-accepted op is itself a parity incident.
    private KeRole role;

    public String getUserId() {
        return userId;
    }

    public void setUserId(String userId) {
        this.userId = userId;
    }

    public KeRole getRole() {
        return role;
    }

    public void setRole(KeRole role) {
        this.role = role;
    }
}

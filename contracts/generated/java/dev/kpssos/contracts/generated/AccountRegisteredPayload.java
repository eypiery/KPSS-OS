/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// Bounded payload: stable identifiers only (§C9.1). The registration time is the envelope `occurredAt`.
public final class AccountRegisteredPayload {
    // required — The Supabase Auth `sub` of the newly-registered identity. Plain UUID value; not a foreign key. This event does not give Account Lifecycle any authority over the identity record (§FTA6 / §FTA7).
    private String userId;

    public String getUserId() {
        return userId;
    }

    public void setUserId(String userId) {
        this.userId = userId;
    }
}

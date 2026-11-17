/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// Bounded, CLOSED payload (§C9.1).
public final class NotificationCreatedPayload {
    // required
    private NotificationSourceContext sourceContext;
    // required
    private String sourceKey;
    // required — The user to notify (Supabase Auth `sub`); a plain value, not a foreign key.
    private String recipientUserId;
    // required
    private NotificationKind kind;
    // required
    private NotificationParams params;
    // required — When the causing fact happened (the producer's committing transaction time).
    private String occurredAt;

    public NotificationSourceContext getSourceContext() {
        return sourceContext;
    }

    public void setSourceContext(NotificationSourceContext sourceContext) {
        this.sourceContext = sourceContext;
    }

    public String getSourceKey() {
        return sourceKey;
    }

    public void setSourceKey(String sourceKey) {
        this.sourceKey = sourceKey;
    }

    public String getRecipientUserId() {
        return recipientUserId;
    }

    public void setRecipientUserId(String recipientUserId) {
        this.recipientUserId = recipientUserId;
    }

    public NotificationKind getKind() {
        return kind;
    }

    public void setKind(NotificationKind kind) {
        this.kind = kind;
    }

    public NotificationParams getParams() {
        return params;
    }

    public void setParams(NotificationParams params) {
        this.params = params;
    }

    public String getOccurredAt() {
        return occurredAt;
    }

    public void setOccurredAt(String occurredAt) {
        this.occurredAt = occurredAt;
    }
}

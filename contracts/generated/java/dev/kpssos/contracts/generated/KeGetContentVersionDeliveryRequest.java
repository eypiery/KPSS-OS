/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The ContentVersion to deliver (on the wire: the `{contentVersionId}` path segment).
public final class KeGetContentVersionDeliveryRequest {
    // required — The immutable ContentVersion id (`content_version.id`, = the event payload `contentVersionId`).
    private String contentVersionId;

    public String getContentVersionId() {
        return contentVersionId;
    }

    public void setContentVersionId(String contentVersionId) {
        this.contentVersionId = contentVersionId;
    }
}

/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// One `platform_event_backbone` keyset position `(append_xid, event_id)` (the `KeBackboneReader` order). CLOSED.
public final class DeliveryBackboneCursor {
    // required — The `append_xid` of the last consumed row as a DECIMAL string (a PostgreSQL xid8 exceeds the JSON safe-integer range).
    private String appendXid;
    // required — The `event_id` of the last consumed row (same-xid continuation key).
    private String eventId;

    public String getAppendXid() {
        return appendXid;
    }

    public void setAppendXid(String appendXid) {
        this.appendXid = appendXid;
    }

    public String getEventId() {
        return eventId;
    }

    public void setEventId(String eventId) {
        this.eventId = eventId;
    }
}

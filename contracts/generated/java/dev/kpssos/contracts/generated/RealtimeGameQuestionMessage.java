/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// Server -> client question prompt (D-W12-7). `item` never carries an answer key.
public final class RealtimeGameQuestionMessage {
    // required — Message type discriminant (`question`).
    private String type;
    // required — Zero-based item index within the session.
    private long index;
    // required — Sanitized learner-safe question item.
    private RealtimeGameQuestionItem item;

    public String getType() {
        return type;
    }

    public void setType(String type) {
        this.type = type;
    }

    public long getIndex() {
        return index;
    }

    public void setIndex(long index) {
        this.index = index;
    }

    public RealtimeGameQuestionItem getItem() {
        return item;
    }

    public void setItem(RealtimeGameQuestionItem item) {
        this.item = item;
    }
}

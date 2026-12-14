/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// Client -> server submission for the current question item (D-W12-7). `choiceIndex` is `null` for a timeout.
public final class RealtimeGameAnswerMessage {
    // required — Message type discriminant (`answer`).
    private String type;
    // required — Session item identifier.
    private String itemId;
    // required, nullable — Zero-based chosen option index, or `null` for timeout.
    private Long choiceIndex;
    // required — Monotonic client sequence number (>= 0).
    private long clientSeq;

    public String getType() {
        return type;
    }

    public void setType(String type) {
        this.type = type;
    }

    public String getItemId() {
        return itemId;
    }

    public void setItemId(String itemId) {
        this.itemId = itemId;
    }

    public Long getChoiceIndex() {
        return choiceIndex;
    }

    public void setChoiceIndex(Long choiceIndex) {
        this.choiceIndex = choiceIndex;
    }

    public long getClientSeq() {
        return clientSeq;
    }

    public void setClientSeq(long clientSeq) {
        this.clientSeq = clientSeq;
    }
}

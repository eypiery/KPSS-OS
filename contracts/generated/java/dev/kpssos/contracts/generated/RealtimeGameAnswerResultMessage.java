/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// Server -> client advisory feedback for an already-accepted answer (D-W12-7). Never exposes the correct option index/id or explanation; durable score is authoritative only after Game Core finalize (§RT6/§RT23).
public final class RealtimeGameAnswerResultMessage {
    // required — Message type discriminant (`answer-result`).
    private String type;
    // required
    private String itemId;
    // required
    private RealtimeGameAnswerVerdict verdict;
    // required
    private long points;
    // required
    private long comboAfter;
    // required — Always `true`: Game Core recomputes authoritative results at finalize.
    private boolean advisory;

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

    public RealtimeGameAnswerVerdict getVerdict() {
        return verdict;
    }

    public void setVerdict(RealtimeGameAnswerVerdict verdict) {
        this.verdict = verdict;
    }

    public long getPoints() {
        return points;
    }

    public void setPoints(long points) {
        this.points = points;
    }

    public long getComboAfter() {
        return comboAfter;
    }

    public void setComboAfter(long comboAfter) {
        this.comboAfter = comboAfter;
    }

    public boolean getAdvisory() {
        return advisory;
    }

    public void setAdvisory(boolean advisory) {
        this.advisory = advisory;
    }
}

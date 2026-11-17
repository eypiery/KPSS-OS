/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// One answer of the evidence. It carries the CHOICE only, never a correctness flag, points, combo or the answer key: correctness is recomputed by the server from its stored session items. CLOSED.
public final class GameCoreFinalizeEvidenceAnswer {
    // required — The session item answered (`game_answers.item_id VARCHAR(64)`); must be an item of the session, else `EVIDENCE_INVALID`.
    private String itemId;
    // required, nullable — The selected option index, or `null` for a timeout. The `game_answers.selected_index SMALLINT` domain; an index outside the item's options is simply a wrong answer.
    private Long selectedIndex;
    // required — Milliseconds the learner spent on the item (`game_answers.elapsed_ms INTEGER`, >= 0).
    private long elapsedMs;

    public String getItemId() {
        return itemId;
    }

    public void setItemId(String itemId) {
        this.itemId = itemId;
    }

    public Long getSelectedIndex() {
        return selectedIndex;
    }

    public void setSelectedIndex(Long selectedIndex) {
        this.selectedIndex = selectedIndex;
    }

    public long getElapsedMs() {
        return elapsedMs;
    }

    public void setElapsedMs(long elapsedMs) {
        this.elapsedMs = elapsedMs;
    }
}

/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// SERVER-ONLY answer key projection for live advisory grading in `services/realtime-game/`. Never sent to a client; exempt from the learner key ban.
public final class GameCoreReserveRealtimeSessionAnswerKey {
    // required — Zero-based index of the correct option.
    private long correctIndex;

    public long getCorrectIndex() {
        return correctIndex;
    }

    public void setCorrectIndex(long correctIndex) {
        this.correctIndex = correctIndex;
    }
}

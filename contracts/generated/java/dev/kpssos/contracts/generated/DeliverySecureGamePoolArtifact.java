/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// SERVER-ONLY (`artifactKind: secure_game_pool`, `logicalKey: secure_game_pool`, stored under `secure/`, answered 404 by every public route). The internal-game question pool in EXACT `getQuestionPool()` order, so `materializeRun` / `filterByScope` reproduce the legacy internal-game payload byte for byte (T7). EXEMPT from the learner key ban: it holds the authoritative answers game-api grades with. CLOSED.
public final class DeliverySecureGamePoolArtifact {
    // required — Every pool item (`ItemCandidate`) in `getQuestionPool()` order.
    private java.util.List<DeliveryGamePoolItem> items;

    public java.util.List<DeliveryGamePoolItem> getItems() {
        return items;
    }

    public void setItems(java.util.List<DeliveryGamePoolItem> items) {
        this.items = items;
    }
}

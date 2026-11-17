/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// `ItemExplanation` of a pool item. SERVER-ONLY. CLOSED.
public final class DeliveryGamePoolExplanation {
    // required
    private DeliveryGamePoolExplanationKind kind;
    // required
    private String text;

    public DeliveryGamePoolExplanationKind getKind() {
        return kind;
    }

    public void setKind(DeliveryGamePoolExplanationKind kind) {
        this.kind = kind;
    }

    public String getText() {
        return text;
    }

    public void setText(String text) {
        this.text = text;
    }
}

/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The public catalog artifact (`artifactKind: catalog`, one per generation): the study-content catalog (`getCatalog()`, subjects in curriculum order, topics in lesson order) plus the legacy content version. `/v1/content/version`, `/v1/content/catalog`, `/v1/subjects`, `/v1/subjects/:slug/topics`, `/v1/meta`'s `contentVersion` and the internal-game scope label are derived from it alone. Learner-safe: no answer, prompt or item text. CLOSED.
public final class DeliveryCatalogArtifact {
    // required
    private DeliveryContentVersion contentVersion;
    // required — `getCatalog().totalItems` (= the pool size).
    private long totalItems;
    // required — `getCatalog().totalTopics`.
    private long totalTopics;
    // required — Every catalog subject in `getCatalog()` order (a subject with no topic is kept, with `topics: []`).
    private java.util.List<DeliveryCatalogSubject> subjects;

    public DeliveryContentVersion getContentVersion() {
        return contentVersion;
    }

    public void setContentVersion(DeliveryContentVersion contentVersion) {
        this.contentVersion = contentVersion;
    }

    public long getTotalItems() {
        return totalItems;
    }

    public void setTotalItems(long totalItems) {
        this.totalItems = totalItems;
    }

    public long getTotalTopics() {
        return totalTopics;
    }

    public void setTotalTopics(long totalTopics) {
        this.totalTopics = totalTopics;
    }

    public java.util.List<DeliveryCatalogSubject> getSubjects() {
        return subjects;
    }

    public void setSubjects(java.util.List<DeliveryCatalogSubject> subjects) {
        this.subjects = subjects;
    }
}

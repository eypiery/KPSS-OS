/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// One catalog subject. CLOSED.
public final class DeliveryCatalogSubject {
    // required
    private String slug;
    // required
    private String label;
    // required
    private long itemCount;
    // required — The subject's topics in catalog order.
    private java.util.List<DeliveryCatalogTopic> topics;

    public String getSlug() {
        return slug;
    }

    public void setSlug(String slug) {
        this.slug = slug;
    }

    public String getLabel() {
        return label;
    }

    public void setLabel(String label) {
        this.label = label;
    }

    public long getItemCount() {
        return itemCount;
    }

    public void setItemCount(long itemCount) {
        this.itemCount = itemCount;
    }

    public java.util.List<DeliveryCatalogTopic> getTopics() {
        return topics;
    }

    public void setTopics(java.util.List<DeliveryCatalogTopic> topics) {
        this.topics = topics;
    }
}

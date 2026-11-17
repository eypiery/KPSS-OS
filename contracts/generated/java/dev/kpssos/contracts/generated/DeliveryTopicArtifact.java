/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The public topic-outline artifact (`artifactKind: topic`, one per playable lesson, `logicalKey` = `slug`): exactly the `/v1/topics/:slug` body. Sections pass through the explicit `{step, title, rule}` allow-list — never a challenge, an answer or a why-wrong text. CLOSED.
public final class DeliveryTopicArtifact {
    // required
    private String slug;
    // required
    private String title;
    // required
    private String subjectSlug;
    // required
    private String subjectLabel;
    // required
    private long itemCount;
    // required — The lesson sections in lesson order.
    private java.util.List<DeliveryTopicSection> sections;

    public String getSlug() {
        return slug;
    }

    public void setSlug(String slug) {
        this.slug = slug;
    }

    public String getTitle() {
        return title;
    }

    public void setTitle(String title) {
        this.title = title;
    }

    public String getSubjectSlug() {
        return subjectSlug;
    }

    public void setSubjectSlug(String subjectSlug) {
        this.subjectSlug = subjectSlug;
    }

    public String getSubjectLabel() {
        return subjectLabel;
    }

    public void setSubjectLabel(String subjectLabel) {
        this.subjectLabel = subjectLabel;
    }

    public long getItemCount() {
        return itemCount;
    }

    public void setItemCount(long itemCount) {
        this.itemCount = itemCount;
    }

    public java.util.List<DeliveryTopicSection> getSections() {
        return sections;
    }

    public void setSections(java.util.List<DeliveryTopicSection> sections) {
        this.sections = sections;
    }
}

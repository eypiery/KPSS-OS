/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// One topic within a CurriculumSubject, at a specific CurriculumVersion. Immutable once its parent CurriculumVersion is published.
public final class CurriculumTopic {
    // required — Deterministic `curriculum_topic_id` (§M13.2). Stable across re-generation of the same source data.
    private String id;
    // required — The legacy `subjects.id` this topic's parent maps from, if any (compatibility-window mapping, §M13.2). `null` for a topic with no legacy counterpart.
    private Object legacySubjectId;
    // required — The legacy `topics.id` this record maps from, if any (§M13.2 `legacy_topic_id -> curriculum_topic_id`). `null` for a topic with no legacy counterpart.
    private Object legacyTopicId;
    // required — Preserved verbatim from the legacy `topics.name` at migration (§M13.2 'no loss of ordering or mappings'), or set directly for a post-migration topic.
    private String name;
    // required — Preserved verbatim from legacy `topics.sortOrder` at migration (§M13.2), scoped within its parent CurriculumSubject.
    private long order;

    public String getId() {
        return id;
    }

    public void setId(String id) {
        this.id = id;
    }

    public Object getLegacySubjectId() {
        return legacySubjectId;
    }

    public void setLegacySubjectId(Object legacySubjectId) {
        this.legacySubjectId = legacySubjectId;
    }

    public Object getLegacyTopicId() {
        return legacyTopicId;
    }

    public void setLegacyTopicId(Object legacyTopicId) {
        this.legacyTopicId = legacyTopicId;
    }

    public String getName() {
        return name;
    }

    public void setName(String name) {
        this.name = name;
    }

    public long getOrder() {
        return order;
    }

    public void setOrder(long order) {
        this.order = order;
    }
}

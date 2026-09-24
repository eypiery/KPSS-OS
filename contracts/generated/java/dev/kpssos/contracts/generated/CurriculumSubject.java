/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// One subject within a CurriculumVersion. Carries no question-count or category field — those are ExamVersion data (§M13.1); this type is exam-family-neutral curriculum structure only.
public final class CurriculumSubject {
    // required — Deterministic `curriculum_subject_id` (§M13.2).
    private String id;
    // required — The legacy `subjects.id` this record maps from, if any (§M13.2 `legacy_subject_id -> curriculum_subject_id`). `null` for a subject with no legacy counterpart.
    private Object legacySubjectId;
    // required — Preserved verbatim from the legacy `subjects.name` at migration, or set directly for a post-migration subject.
    private String name;
    // required — Preserved verbatim from legacy `subjects.sortOrder` at migration (§M13.2).
    private long order;
    // required — This subject's topics, ordered by `order`. May be empty for a newly-created subject with no topics yet.
    private java.util.List<CurriculumTopic> topics;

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

    public java.util.List<CurriculumTopic> getTopics() {
        return topics;
    }

    public void setTopics(java.util.List<CurriculumTopic> topics) {
        this.topics = topics;
    }
}

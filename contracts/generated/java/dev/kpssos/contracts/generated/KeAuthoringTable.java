/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated;

// The 31 Core KE tables (schema `public`, src/db/schema/knowledge-engine/*.ts) plus `profile_role_assignment` — the role mirror: one row `{user_id, role}` per Core profile whose KE-role column is non-null. The enum ORDER is the snapshot page order: every table appears after every table it references by foreign key (the self-reference `block.supports_ref` is resolved by the importer, not by row order). The key columns that identify a row of each table are pinned in packages/contracts/src/knowledge-engine-contracts.ts (`KE_AUTHORING_TABLE_KEY_COLUMNS`) and in the snapshot golden.
public enum KeAuthoringTable {
    Concept("concept"),
    ConceptAlias("concept_alias"),
    ConceptRedirect("concept_redirect"),
    ConceptLifecycleEvent("concept_lifecycle_event"),
    LearningObjective("learning_objective"),
    FactNode("fact_node"),
    FactNodeVersion("fact_node_version"),
    Block("block"),
    BlockVersion("block_version"),
    BlockLearningObjective("block_learning_objective"),
    BlockConcept("block_concept"),
    BlockFactRef("block_fact_ref"),
    Page("page"),
    PageLearningObjective("page_learning_objective"),
    PageBlock("page_block"),
    QuizAssessment("quiz_assessment"),
    Edge("edge"),
    DerivedSource("derived_source"),
    GlossaryEntry("glossary_entry"),
    ReviewRecord("review_record"),
    ValidationRule("validation_rule"),
    ValidationResult("validation_result"),
    Rfc("rfc"),
    Adr("adr"),
    ExceptionRecord("exception_record"),
    OverrideRecord("override_record"),
    AuditLog("audit_log"),
    GovernanceEvent("governance_event"),
    StaleDependencyQueue("stale_dependency_queue"),
    DuplicateCheck("duplicate_check"),
    ContentHealthMetric("content_health_metric"),
    ProfileRoleAssignment("profile_role_assignment");

    private final String wireValue;

    KeAuthoringTable(String wireValue) {
        this.wireValue = wireValue;
    }

    public String wireValue() {
        return wireValue;
    }

    public static KeAuthoringTable fromWire(String value) {
        for (KeAuthoringTable v : values()) {
            if (v.wireValue.equals(value)) {
                return v;
            }
        }
        throw new IllegalArgumentException("unknown KeAuthoringTable wire value: " + value);
    }
}

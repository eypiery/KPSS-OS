/*
 * AUTO-GENERATED — DO NOT EDIT.
 *
 * Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
 * source in contracts/schema/. Re-run `npm run contracts:generate` after any
 * schema change; `npm run contracts:check` fails on drift or orphan output.
 */
package dev.kpssos.contracts.generated

// Tolerant-reader envelope shape. Accepts a legacy (pre-M9.2) 7-field envelope AND an enriched one. The generic `version` accepts any MAJOR.MINOR.PATCH; a concrete event contract pins its envelope MAJOR to its own x-contract.version (see events/*.json). Every M9.2 field is optional here; a new producer emits EnrichedEventEnvelope.
data class EventEnvelope(
    val eventId: String, // required
    val type: String, // required
    val version: String, // required
    val occurredAt: String, // required
    val traceId: String, // required
    val producer: String, // required
    val payload: Any?, // required
    val correlationId: String? = null, // optional
    val causationId: String? = null, // optional, nullable
    val aggregateType: String? = null, // optional
    val aggregateId: String? = null, // optional
    val aggregateVersion: Long? = null, // optional
    val traceparent: String? = null, // optional
    val tracestate: String? = null // optional
)

// The §C9 canonical envelope as emitted by a NEW producer (M9.2 target). Adds the always-present M9.2 lineage + aggregate identity on top of EventEnvelope. `aggregateVersion` stays optional — present only for a genuinely ordered stream (§C10). `causationId` is a required key but may be null (a genuine root).
data class EnrichedEventEnvelope(
    val eventId: String, // required
    val type: String, // required
    val version: String, // required
    val occurredAt: String, // required
    val traceId: String, // required
    val producer: String, // required
    val payload: Any?, // required
    val correlationId: String, // required
    val causationId: String?, // required, nullable
    val aggregateType: String, // required
    val aggregateId: String, // required
    val aggregateVersion: Long? = null, // optional
    val traceparent: String? = null, // optional
    val tracestate: String? = null // optional
)

data class SrItem(
    val id: String, // required
    val userId: String, // required
    val refType: SrRefType, // required
    val topicId: String? = null, // optional, nullable
    val wrongAnswerId: String? = null, // optional, nullable
    val currentStep: Long, // required
    val nextReviewDate: String, // required
    val status: SrItemStatus, // required
    val lapseCount: Long, // required
    val createdAt: String // required
)

// Whether the item tracks a topic (konu) or a wrong answer (yanlis).
enum class SrRefType(val wireValue: String) {
    Konu("konu"),
    Yanlis("yanlis");

    companion object {
        fun fromWire(value: String): SrRefType =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown SrRefType wire value: $value")
    }
}

// Ladder step in days.
// allowed values: 1, 3, 7, 14, 30
object SrStep {
    val ALLOWED: LongArray = longArrayOf(1, 3, 7, 14, 30)
    fun isValid(value: Long): Boolean = ALLOWED.any { it == value }
}

// aktif = active, kalici = graduated/permanent, donduruldu = frozen.
enum class SrItemStatus(val wireValue: String) {
    Aktif("aktif"),
    Kalici("kalici"),
    Donduruldu("donduruldu");

    companion object {
        fun fromWire(value: String): SrItemStatus =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown SrItemStatus wire value: $value")
    }
}

// The current application-level standing of one account, keyed by the Supabase Auth `sub`. The minimum semantically-complete standing fact: who the account is and whether it is allowed to operate. Carries no credentials, no profile data, no Knowledge Engine role (`profiles.ke_role` stays outside this context — §FTA6 / §M12.1), and no email.
data class AccountStanding(
    val userId: String, // required
    val standing: AccountStandingState // required
)

// The canonical account-standing state machine values (PLATFORM_ARCHITECTURE §FTA6, MIGRATION_ROADMAP §M12.1). These are exact wire literals and MUST NOT be renamed or extended in v1: `active` = the account operates normally; `suspended` = a platform-global suspension (an admin action; §M12.3); `pending_deletion` = a `RequestAccountDeletion` has been accepted and the deletion tombstone is set (§M12.1 / §M40.1) — the owner-by-owner deletion workflow (§FTA35 / §M40) runs separately and is NOT part of W2-A; `terminated` = the deletion workflow has finalized / tombstoned the account (§FTA35). The concrete transition rules, cancellation semantics, and who may terminate directly are Account Lifecycle domain rules that W2-A does NOT lock (§M12.4).
enum class AccountStandingState(val wireValue: String) {
    Active("active"),
    Suspended("suspended"),
    PendingDeletion("pending_deletion"),
    Terminated("terminated");

    companion object {
        fun fromWire(value: String): AccountStandingState =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown AccountStandingState wire value: $value")
    }
}

// The stable exam-family identity, independent of any particular version. Carries no mutable lifecycle field — an exam family's identity does not change; only its versions do.
data class ExamDefinition(
    val id: String, // required
    val code: String, // required
    val name: String // required
)

// One section of an ExamVersion's layout — the exam-version-owned data legacy `subjects` rows currently carry (§M13.1: `exam_question_count`, `category`, `sortOrder` all relocate here, never to Curriculum Registry).
data class ExamVersionSection(
    val curriculumSubjectId: String, // required
    val questionCount: Long, // required
    val categoryGroup: String, // required
    val order: Long // required
)

// A published, immutable exam version (§M13: 'immutable publish: ... ExamVersion pinned'). No draft state is represented — existence of an ExamVersion value means it is published. `Preparation` (see preparation.v1.json) pins one ExamVersion by ID for its lifetime.
data class ExamVersion(
    val id: String, // required
    val examDefinitionId: String, // required
    val publishedAt: String, // required
    val sections: List<ExamVersionSection> // required
)

// One topic within a CurriculumSubject, at a specific CurriculumVersion. Immutable once its parent CurriculumVersion is published.
data class CurriculumTopic(
    val id: String, // required
    val legacySubjectId: Any?, // required
    val legacyTopicId: Any?, // required
    val name: String, // required
    val order: Long // required
)

// One subject within a CurriculumVersion. Carries no question-count or category field — those are ExamVersion data (§M13.1); this type is exam-family-neutral curriculum structure only.
data class CurriculumSubject(
    val id: String, // required
    val legacySubjectId: Any?, // required
    val name: String, // required
    val order: Long, // required
    val topics: List<CurriculumTopic> // required
)

// A published, immutable curriculum version (§M13: 'immutable publish: CurriculumVersion v1'). No draft state is represented — existence of a CurriculumVersion value means it is published.
data class CurriculumVersion(
    val id: String, // required
    val publishedAt: String, // required
    val subjects: List<CurriculumSubject> // required
)

// Provenance discriminant (§M13.4 `preparation.origin = MIGRATION_BASELINE`). `migration_baseline` marks the exactly-one migrated Preparation created for an existing learner at cutover (never fabricated history for a learner who never existed); `user_created` marks any Preparation a user creates themselves after migration.
enum class PreparationOrigin(val wireValue: String) {
    MigrationBaseline("migration_baseline"),
    UserCreated("user_created");

    companion object {
        fun fromWire(value: String): PreparationOrigin =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown PreparationOrigin wire value: $value")
    }
}

// A learner's scoped exam preparation, pinned to one immutable ExamVersion and one immutable CurriculumVersion for its lifetime (§M13.4 'pin ExamVersion(KPSS current) + CurriculumVersion(v1)'). A user may own many Preparation values; this type carries no field that would make 'exactly one per user' a schema-level invariant.
data class Preparation(
    val id: String, // required
    val userId: String, // required
    val examVersionId: String, // required
    val curriculumVersionId: String, // required
    val origin: PreparationOrigin, // required
    val createdAt: String // required
)

// KE content lifecycle status (Core `KE_STATUS_VALUES`, Content Spec §17.1), in order.
enum class KeStatus(val wireValue: String) {
    Draft("draft"),
    Review("review"),
    Approved("approved"),
    Published("published"),
    Deprecated("deprecated"),
    Archived("archived");

    companion object {
        fun fromWire(value: String): KeStatus =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown KeStatus wire value: $value")
    }
}

// The five fixed KE subjects (Core `KE_SUBJECT_VALUES`, Content Spec §7.3 / §10.2), in order.
enum class KeSubject(val wireValue: String) {
    Matematik("matematik"),
    Tarih("tarih"),
    Cografya("cografya"),
    Vatandaslik("vatandaslik"),
    Turkce("turkce");

    companion object {
        fun fromWire(value: String): KeSubject =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown KeSubject wire value: $value")
    }
}

// Fact Node volatility tier (Core `VOLATILITY_TIER_VALUES`, Content Spec §19.5).
enum class KeVolatilityTier(val wireValue: String) {
    Stable("stable"),
    Slow("slow"),
    Fast("fast");

    companion object {
        fun fromWire(value: String): KeVolatilityTier =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown KeVolatilityTier wire value: $value")
    }
}

// Version-pinning resolution mode (Core `RESOLUTION_MODE_VALUES`, Content Spec §9.4).
enum class KeResolutionMode(val wireValue: String) {
    Pinned("pinned"),
    Tracking("tracking");

    companion object {
        fun fromWire(value: String): KeResolutionMode =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown KeResolutionMode wire value: $value")
    }
}

// Block plane (Core `BLOCK_PLANE_VALUES`, Block Types §5.10).
enum class KeBlockPlane(val wireValue: String) {
    Knowledge("knowledge"),
    MetaContent("meta_content");

    companion object {
        fun fromWire(value: String): KeBlockPlane =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown KeBlockPlane wire value: $value")
    }
}

// Review outcome (Core `REVIEW_OUTCOME_VALUES`, Review §17).
enum class KeReviewOutcome(val wireValue: String) {
    Approve("approve"),
    Rework("rework"),
    Reject("reject");

    companion object {
        fun fromWire(value: String): KeReviewOutcome =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown KeReviewOutcome wire value: $value")
    }
}

// Validation verdict (Core `VALIDATION_RESULT_KIND_VALUES`, Validation §6).
enum class KeValidationResultKind(val wireValue: String) {
    Pass("pass"),
    Warn("warn"),
    Fail("fail"),
    NotEvaluated("not_evaluated");

    companion object {
        fun fromWire(value: String): KeValidationResultKind =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown KeValidationResultKind wire value: $value")
    }
}

// Concept lifecycle operation recorded in `concept_lifecycle_event.op` (Core `CONCEPT_LIFECYCLE_OP_VALUES`, Content Spec §7.5).
enum class KeConceptLifecycleOp(val wireValue: String) {
    Rename("rename"),
    Alias("alias"),
    Merge("merge"),
    Split("split"),
    Deprecate("deprecate"),
    Redirect("redirect");

    companion object {
        fun fromWire(value: String): KeConceptLifecycleOp =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown KeConceptLifecycleOp wire value: $value")
    }
}

// Governance RFC stage (Core `RFC_STAGE_VALUES`, Governance §11), in order.
enum class KeRfcStage(val wireValue: String) {
    Draft("draft"),
    Review("review"),
    ConsistencyCheck("consistency_check"),
    Decision("decision"),
    Adr("adr"),
    ApplyFanOut("apply_fan_out"),
    Release("release");

    companion object {
        fun fromWire(value: String): KeRfcStage =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown KeRfcStage wire value: $value")
    }
}

// KE governance role (Core `ROLE_VALUES`, Governance §4), in order. In Wave 5 Core resolves it from the single nullable KE-role column of the Core `profiles` table; the Spring mirror is the multi-row `knowledge_engine_role_grant`.
enum class KeRole(val wireValue: String) {
    Author("author"),
    AiAgent("ai_agent"),
    Reviewer("reviewer"),
    UnitOwner("unit_owner"),
    DomainOwner("domain_owner"),
    KnowledgeArchitect("knowledge_architect"),
    DocumentOwner("document_owner"),
    ReleaseManager("release_manager"),
    Auditor("auditor"),
    GovernanceBoard("governance_board");

    companion object {
        fun fromWire(value: String): KeRole =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown KeRole wire value: $value")
    }
}

// The four publishable KE artifact kinds — exactly the kinds that receive an immutable ContentVersion (WAVE5_KE_QB_PLAN §2.2 `artifact_kind`).
enum class KeArtifactKind(val wireValue: String) {
    Concept("concept"),
    FactNode("fact_node"),
    Block("block"),
    Page("page");

    companion object {
        fun fromWire(value: String): KeArtifactKind =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown KeArtifactKind wire value: $value")
    }
}

// How a ContentVersion came to exist: `MIGRATION_BASELINE` = minted by the Spring backfill for an artifact `published` at the snapshot watermark (publish_sequence 1); `LEGACY_SHADOW` = minted by the shadow consumer for a Core publish fact (publish_sequence = last + 1).
enum class KeContentVersionOrigin(val wireValue: String) {
    MIGRATIONBASELINE("MIGRATION_BASELINE"),
    LEGACYSHADOW("LEGACY_SHADOW");

    companion object {
        fun fromWire(value: String): KeContentVersionOrigin =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown KeContentVersionOrigin wire value: $value")
    }
}

// Where `published_at` comes from: `LEGACY_FACT` = the commit time of the Core legacy mutation fact; `MIGRATION_TIME` = the migration run time (Core stores no publish time — nothing is fabricated, §M15.2).
enum class KePublishedAtSource(val wireValue: String) {
    LEGACYFACT("LEGACY_FACT"),
    MIGRATIONTIME("MIGRATION_TIME");

    companion object {
        fun fromWire(value: String): KePublishedAtSource =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown KePublishedAtSource wire value: $value")
    }
}

// CLOSED: the 28 Core KE write paths (brief §1 C6), one legacy mutation fact per committed op. There is no `submitForReview` op (it is `lifecycle.transition` draft→review), block publish rides on `lifecycle.transition` approved→published, `openSourceDefectEscalation` writes nothing and the AI pipeline writes nothing, so neither has an op. A new Core write path is a new contract version, never an unlisted string.
enum class KeAuthoringOp(val wireValue: String) {
    ConceptCreate("concept.create"),
    ConceptAddAlias("concept.add_alias"),
    ConceptRename("concept.rename"),
    ConceptMerge("concept.merge"),
    ConceptSplit("concept.split"),
    ConceptDeprecate("concept.deprecate"),
    ConceptRedirect("concept.redirect"),
    FactNodeCreate("fact_node.create"),
    FactNodeCreateVersion("fact_node.create_version"),
    FactNodeApproveVersion("fact_node.approve_version"),
    FactNodePromoteVersion("fact_node.promote_version"),
    BlockCreate("block.create"),
    BlockCreateVersion("block.create_version"),
    BlockPromoteUpdateVersion("block.promote_update_version"),
    LifecycleTransition("lifecycle.transition"),
    PageCompose("page.compose"),
    PageAppendBlock("page.append_block"),
    EdgePropose("edge.propose"),
    ReviewSubmitOutcome("review.submit_outcome"),
    ReviewAssertExit("review.assert_exit"),
    ValidationRun("validation.run"),
    GovernanceProposeRfc("governance.propose_rfc"),
    GovernanceAdvanceRfcStage("governance.advance_rfc_stage"),
    GovernanceRecordAdr("governance.record_adr"),
    GovernanceGrantException("governance.grant_exception"),
    GovernanceGrantOverride("governance.grant_override"),
    GovernanceTransferOwnership("governance.transfer_ownership"),
    GovernanceRecordAuditLog("governance.record_audit_log");

    companion object {
        fun fromWire(value: String): KeAuthoringOp =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown KeAuthoringOp wire value: $value")
    }
}

// The 31 Core KE tables (schema `public`, src/db/schema/knowledge-engine/*.ts) plus `profile_role_assignment` — the role mirror: one row `{user_id, role}` per Core profile whose KE-role column is non-null. The enum ORDER is the snapshot page order: every table appears after every table it references by foreign key (the self-reference `block.supports_ref` is resolved by the importer, not by row order). The key columns that identify a row of each table are pinned in packages/contracts/src/knowledge-engine-contracts.ts (`KE_AUTHORING_TABLE_KEY_COLUMNS`) and in the snapshot golden.
enum class KeAuthoringTable(val wireValue: String) {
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

    companion object {
        fun fromWire(value: String): KeAuthoringTable =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown KeAuthoringTable wire value: $value")
    }
}

// One `block_fact_ref` row of a published block. CLOSED.
data class KePublishedBlockFactRef(
    val factNodeId: String, // required
    val resolutionMode: KeResolutionMode // required
)

// One `page_block` composition row of a published page. CLOSED. The row's `position` is not carried: the list order IS the position order.
data class KePublishedPageBlock(
    val blockId: String, // required
    val blockVersion: String, // required
    val resolutionMode: KeResolutionMode // required
)

// Publication output of a concept (`concept` + `concept_alias` + `concept_redirect`). CLOSED; every field required.
data class KePublishedConceptBody(
    val kind: String, // required
    val artifactId: String, // required
    val canonicalName: String, // required
    val shortDefinition: String, // required
    val subject: KeSubject, // required
    val aliases: List<String>, // required
    val redirectToConceptId: String? // required, nullable
)

// Publication output of a Fact Node at its `latest_published_version` (`fact_node` + that `fact_node_version` row). CLOSED; every field required.
data class KePublishedFactNodeBody(
    val kind: String, // required
    val artifactId: String, // required
    val conceptId: String, // required
    val volatilityTier: KeVolatilityTier, // required
    val version: String, // required
    val canonicalValue: String // required
)

// Publication output of a block at its `latest_published_version`: the header, the version, the version body and the block's composition sets. CLOSED; every field required.
data class KePublishedBlockBody(
    val kind: String, // required
    val artifactId: String, // required
    val type: String, // required
    val plane: KeBlockPlane, // required
    val subject: KeSubject, // required
    val scope: String, // required
    val supportsRef: String?, // required, nullable
    val version: String, // required
    val body: Any?, // required
    val learningObjectiveIds: List<String>, // required
    val conceptIds: List<String>, // required
    val factRefs: List<KePublishedBlockFactRef>, // required
    val quizAssessmentBlockIds: List<String>? // required, nullable
)

// Publication output of a page (pages have no version table; Core stores only the status). CLOSED; every field required.
data class KePublishedPageBody(
    val kind: String, // required
    val artifactId: String, // required
    val scope: String, // required
    val learningObjectiveIds: List<String>, // required
    val blocks: List<KePublishedPageBlock> // required
)

// The published body of ONE artifact: EXACTLY ONE of the four closed kind bodies, selected by `kind`. The `properties` below are the union of the four shapes (so every language target renders one flat record whose kind-specific fields are optional); the `oneOf` is the authoritative rule — a body missing a field of its kind, carrying a field of another kind, or carrying any undeclared key is rejected.
data class KePublishedArtifactBody(
    val kind: KeArtifactKind, // required
    val artifactId: String, // required
    val canonicalName: String? = null, // optional
    val shortDefinition: String? = null, // optional
    val subject: KeSubject? = null, // optional
    val aliases: List<String>? = null, // optional
    val redirectToConceptId: String? = null, // optional, nullable
    val conceptId: String? = null, // optional
    val volatilityTier: KeVolatilityTier? = null, // optional
    val version: String? = null, // optional
    val canonicalValue: String? = null, // optional
    val type: String? = null, // optional
    val plane: KeBlockPlane? = null, // optional
    val scope: String? = null, // optional
    val supportsRef: String? = null, // optional, nullable
    val body: Any? = null, // optional
    val learningObjectiveIds: List<String>? = null, // optional
    val conceptIds: List<String>? = null, // optional
    val factRefs: List<KePublishedBlockFactRef>? = null, // optional
    val quizAssessmentBlockIds: List<String>? = null, // optional, nullable
    val blocks: List<KePublishedPageBlock>? = null // optional
)

// EventEnvelope narrowed to the study.session.completed fact. The envelope MAJOR is pinned to this contract's x-contract.version (1); MINOR/PATCH may still evolve within major 1.
data class StudySessionCompletedEvent(
    val eventId: String, // required
    val type: StudySessionCompletedEventType, // required
    val version: String, // required
    val occurredAt: String, // required
    val traceId: String, // required
    val producer: String, // required
    val payload: StudySessionCompletedPayload, // required
    val correlationId: String? = null, // optional
    val causationId: String? = null, // optional, nullable
    val aggregateType: String? = null, // optional
    val aggregateId: String? = null, // optional
    val aggregateVersion: Long? = null, // optional
    val traceparent: String? = null, // optional
    val tracestate: String? = null // optional
)

// Discriminant literal for this event contract.
enum class StudySessionCompletedEventType(val wireValue: String) {
    StudySessionCompleted("study.session.completed");

    companion object {
        fun fromWire(value: String): StudySessionCompletedEventType =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown StudySessionCompletedEventType wire value: $value")
    }
}

// Bounded payload: stable identifiers only (§C9.1). Field shape matches the trigger's jsonb_build_object exactly.
data class StudySessionCompletedPayload(
    val studySessionId: String, // required
    val userId: String, // required
    val subjectId: String, // required
    val topicId: String? // required, nullable
)

// The strict enriched-producer shape for `study.session.completed` v2. Structurally composed over the tolerant `EventEnvelope` base (the neutral IR flattens a single-level `allOf` over a flat object; it does not recurse into `EnrichedEventEnvelope`'s own `allOf`), then every strict new-producer guarantee is restated here directly — exactly the subset `EnrichedEventEnvelope` promotes to `required`: a strict `LineageId` `correlationId`, an explicit `causationId` key (nullable at a genuine root), and `aggregateType` + `aggregateId`. `aggregateVersion` stays optional (no ordered stream). The envelope MAJOR is pinned to this contract's x-contract.version (2).
data class StudySessionCompletedV2Event(
    val eventId: String, // required
    val type: StudySessionCompletedV2EventType, // required
    val version: String, // required
    val occurredAt: String, // required
    val traceId: String, // required
    val producer: String, // required
    val payload: StudySessionCompletedV2Payload, // required
    val correlationId: String, // required
    val causationId: String?, // required, nullable
    val aggregateType: String, // required
    val aggregateId: String, // required
    val aggregateVersion: Long? = null, // optional
    val traceparent: String? = null, // optional
    val tracestate: String? = null // optional
)

// Discriminant literal for this event contract. The semantic event TYPE does not change across payload MAJOR versions (§C12.1) — it is exactly `study.session.completed`, identical to v1.
enum class StudySessionCompletedV2EventType(val wireValue: String) {
    StudySessionCompleted("study.session.completed");

    companion object {
        fun fromWire(value: String): StudySessionCompletedV2EventType =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown StudySessionCompletedV2EventType wire value: $value")
    }
}

// Bounded payload: stable identifiers only (§C9.1). Field NAMES are unchanged from v1 (`subjectId` / `topicId`, matching the live Progress HTTP/service contract); the VALUE domain is the breaking change — `subjectId` / `topicId` are canonical `@kpss/curriculum` string keys, and `topicId` is REQUIRED non-null.
data class StudySessionCompletedV2Payload(
    val studySessionId: String, // required
    val userId: String, // required
    val subjectId: String, // required
    val topicId: String // required
)

// The strict enriched-producer shape for `study.session.changed` v1: the tolerant `EventEnvelope` base plus the always-present lineage + aggregate identity a new producer must emit, PLUS a REQUIRED `aggregateVersion` (the learner stream sequence, >= 1). The envelope MAJOR is pinned to this contract's x-contract.version (1).
data class StudySessionChangedEvent(
    val eventId: String, // required
    val type: StudySessionChangedEventType, // required
    val version: String, // required
    val occurredAt: String, // required
    val traceId: String, // required
    val producer: String, // required
    val payload: StudySessionChangedPayload, // required
    val correlationId: String, // required
    val causationId: String?, // required, nullable
    val aggregateType: StudySessionChangedAggregateType, // required
    val aggregateId: String, // required
    val aggregateVersion: Long, // required
    val traceparent: String? = null, // optional
    val tracestate: String? = null // optional
)

// Discriminant literal for this event contract — the semantic fact 'the authoritative state of a study session changed'. Distinct from `study.session.completed` (the occurrence fact).
enum class StudySessionChangedEventType(val wireValue: String) {
    StudySessionChanged("study.session.changed");

    companion object {
        fun fromWire(value: String): StudySessionChangedEventType =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown StudySessionChangedEventType wire value: $value")
    }
}

// Discriminant literal for the ordered aggregate: the learner's set of study sessions. Not the per-session aggregate `study_session` that `study.session.completed` uses.
enum class StudySessionChangedAggregateType(val wireValue: String) {
    LearnerStudySessions("learner_study_sessions");

    companion object {
        fun fromWire(value: String): StudySessionChangedAggregateType =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown StudySessionChangedAggregateType wire value: $value")
    }
}

// The COMPLETE projection-relevant authoritative state of ONE study session AFTER a committed mutation, plus its removal flag. `deleted=false`: the session exists and has exactly this state. `deleted=true`: the session no longer exists and the state fields carry the session's LAST authoritative projection-relevant state immediately before the removal (so a consumer needs no prior state to apply it). The field set is exactly the one a `progress.getStudySessionSnapshot` item carries. Deliberately NOT carried: the planner task link, the free-text source, the creation timestamp, any other column and any Preparation data.
data class StudySessionChangedPayload(
    val userId: String, // required
    val studySessionId: String, // required
    val deleted: Boolean, // required
    val date: String, // required
    val subjectId: String, // required
    val topicId: String, // required
    val questionCount: Long, // required
    val correct: Long, // required
    val wrong: Long, // required
    val blank: Long, // required
    val durationMin: Long? // required, nullable
)

// The strict enriched-producer shape for `planner.day.changed` v1: the tolerant `EventEnvelope` base plus the always-present lineage + aggregate identity a new producer must emit, PLUS a REQUIRED `aggregateVersion` (the learner planner stream sequence, >= 1). The envelope MAJOR is pinned to this contract's x-contract.version (1).
data class PlannerDayChangedEvent(
    val eventId: String, // required
    val type: PlannerDayChangedEventType, // required
    val version: String, // required
    val occurredAt: String, // required
    val traceId: String, // required
    val producer: String, // required
    val payload: PlannerDayState, // required
    val correlationId: String, // required
    val causationId: String?, // required, nullable
    val aggregateType: PlannerDayChangedAggregateType, // required
    val aggregateId: String, // required
    val aggregateVersion: Long, // required
    val traceparent: String? = null, // optional
    val tracestate: String? = null // optional
)

// Discriminant literal for this event contract — the semantic fact 'the authoritative state of one program day of a learner changed'.
enum class PlannerDayChangedEventType(val wireValue: String) {
    PlannerDayChanged("planner.day.changed");

    companion object {
        fun fromWire(value: String): PlannerDayChangedEventType =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown PlannerDayChangedEventType wire value: $value")
    }
}

// Discriminant literal for the ordered aggregate: the learner's set of planner program days.
enum class PlannerDayChangedAggregateType(val wireValue: String) {
    LearnerPlannerDays("learner_planner_days");

    companion object {
        fun fromWire(value: String): PlannerDayChangedAggregateType =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown PlannerDayChangedAggregateType wire value: $value")
    }
}

// The program phase of a day — exactly the `program_days_phase_check` set of the planner DDL.
enum class PlannerPhase(val wireValue: String) {
    Temel("temel"),
    Gelisim("gelisim"),
    Deneme("deneme"),
    Taper("taper"),
    Sinav("sinav");

    companion object {
        fun fromWire(value: String): PlannerPhase =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown PlannerPhase wire value: $value")
    }
}

// The task type — exactly the `tasks_type_check` set of the planner DDL.
enum class PlannerTaskType(val wireValue: String) {
    KonuCalisma("konu_calisma"),
    SoruCozumu("soru_cozumu"),
    Tekrar("tekrar"),
    Deneme("deneme"),
    DenemeAnalizi("deneme_analizi"),
    YanlisAnalizi("yanlis_analizi");

    companion object {
        fun fromWire(value: String): PlannerTaskType =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown PlannerTaskType wire value: $value")
    }
}

// The task status — exactly the `tasks_status_check` set of the planner DDL.
enum class PlannerTaskStatus(val wireValue: String) {
    Bekliyor("bekliyor"),
    Tamamlandi("tamamlandi"),
    Devredildi("devredildi"),
    Iptal("iptal");

    companion object {
        fun fromWire(value: String): PlannerTaskStatus =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown PlannerTaskStatus wire value: $value")
    }
}

// The COMPLETE projection-relevant authoritative state of ONE program day of a learner AFTER a committed write: the day fields plus ALL of its tasks. It is the `planner.day.changed` payload and, unchanged, one `planner.getDaySnapshot` day. CLOSED (`additionalProperties: false`): deliberately NOT carried — the day `note`, `edited_at`, `edit_note`, `closed_at` (only the derived `closed` flag), `created_at`, `updated_at`, any other column and any Preparation data.
data class PlannerDayState(
    val userId: String, // required
    val programDayId: String, // required
    val date: String, // required
    val dayNumber: Long, // required
    val phase: PlannerPhase, // required
    val isBuffer: Boolean, // required
    val isRestDay: Boolean, // required
    val isExamDay: Boolean, // required
    val closed: Boolean, // required
    val tasks: List<PlannerTaskState> // required
)

// The projection-relevant authoritative state of ONE task of a program day. CLOSED (`additionalProperties: false`): deliberately NOT carried — `cancel_note`, `carried_from_task_id` (only the derived `carried` flag), `carry_count`, `completed_at`, `created_at`, `updated_at`, the owning user / day ids (the enclosing day carries them) and any other column.
data class PlannerTaskState(
    val taskId: String, // required
    val type: PlannerTaskType, // required
    val status: PlannerTaskStatus, // required
    val title: String, // required
    val subjectKey: String?, // required, nullable
    val topicKey: String?, // required, nullable
    val targetQuestions: Long?, // required, nullable
    val carried: Boolean, // required
    val sortOrder: Long // required
)

// The strict enriched-producer shape for `assessment.exam.changed` v1: the tolerant `EventEnvelope` base plus the always-present lineage + aggregate identity a new producer must emit, PLUS a REQUIRED `aggregateVersion` (the learner exams stream sequence, >= 1). The envelope MAJOR is pinned to this contract's x-contract.version (1).
data class AssessmentExamChangedEvent(
    val eventId: String, // required
    val type: AssessmentExamChangedEventType, // required
    val version: String, // required
    val occurredAt: String, // required
    val traceId: String, // required
    val producer: String, // required
    val payload: AssessmentExamState, // required
    val correlationId: String, // required
    val causationId: String?, // required, nullable
    val aggregateType: AssessmentExamChangedAggregateType, // required
    val aggregateId: String, // required
    val aggregateVersion: Long, // required
    val traceparent: String? = null, // optional
    val tracestate: String? = null // optional
)

// Discriminant literal for this event contract — the semantic fact 'the authoritative state of one practice exam of a learner changed (or the exam was deleted)'.
enum class AssessmentExamChangedEventType(val wireValue: String) {
    AssessmentExamChanged("assessment.exam.changed");

    companion object {
        fun fromWire(value: String): AssessmentExamChangedEventType =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown AssessmentExamChangedEventType wire value: $value")
    }
}

// Discriminant literal for the ordered aggregate: the learner's set of practice exams.
enum class AssessmentExamChangedAggregateType(val wireValue: String) {
    LearnerExams("learner_exams");

    companion object {
        fun fromWire(value: String): AssessmentExamChangedAggregateType =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown AssessmentExamChangedAggregateType wire value: $value")
    }
}

// The practice exam type (`exams.type`) — exactly the Exams domain `ExamTypeDto` set. Live states only.
enum class AssessmentExamType(val wireValue: String) {
    GenelDeneme("genel_deneme"),
    GyBrans("gy_brans"),
    GkBrans("gk_brans"),
    KonuDenemesi("konu_denemesi");

    companion object {
        fun fromWire(value: String): AssessmentExamType =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown AssessmentExamType wire value: $value")
    }
}

// The `assessment.exam.changed` payload: EXACTLY ONE of a LIVE exam state (`deleted: false`, every field present — `AssessmentExamLiveState`) or a TOMBSTONE (`deleted: true`, only `userId`, `examId` and `deleted` — `AssessmentExamTombstone`). The `properties` below are the union of both shapes (so every language target renders one flat record whose live-only fields are optional); the `oneOf` is the authoritative rule: a live state missing a field, a tombstone carrying any live field, `deleted` of any other type and any undeclared key are all rejected.
data class AssessmentExamState(
    val userId: String, // required
    val examId: String, // required
    val deleted: Boolean, // required
    val date: String? = null, // optional
    val createdAt: String? = null, // optional
    val type: AssessmentExamType? = null, // optional
    val totalQuestions: Long? = null, // optional
    val subjectResults: List<AssessmentExamSubjectResult>? = null // optional
)

// The COMPLETE projection-relevant authoritative state of ONE live practice exam of a learner AFTER a committed write: the exam fields plus ALL of its subject results. It is the live `assessment.exam.changed` payload and, unchanged, one `assessment.getExamSnapshot` exam. CLOSED (`additionalProperties: false`): deliberately NOT carried — `name`, `publisher`, `note` (free text stays with the owner), `duration_min`, `updated_at`, topic results, any other column and any Preparation data.
data class AssessmentExamLiveState(
    val userId: String, // required
    val examId: String, // required
    val deleted: Boolean, // required
    val date: String, // required
    val createdAt: String, // required
    val type: AssessmentExamType, // required
    val totalQuestions: Long, // required
    val subjectResults: List<AssessmentExamSubjectResult> // required
)

// The `assessment.exam.changed` payload after the exam was DELETED: only the identity and `deleted: true`. CLOSED (`additionalProperties: false`): a tombstone carries no live field at all.
data class AssessmentExamTombstone(
    val userId: String, // required
    val examId: String, // required
    val deleted: Boolean // required
)

// The result of ONE subject of a practice exam (`exam_subject_results` row). CLOSED (`additionalProperties: false`): deliberately NOT carried — the row id, the owning user / exam ids (the enclosing exam carries them), `created_at`, `updated_at` and any other column.
data class AssessmentExamSubjectResult(
    val subjectId: String, // required
    val correct: Long, // required
    val wrong: Long, // required
    val blank: Long, // required
    val net: Double // required
)

// The strict enriched-producer shape for `review.item.changed` v1: the tolerant `EventEnvelope` base plus the always-present lineage + aggregate identity a new producer must emit, PLUS a REQUIRED `aggregateVersion` (the learner review-item stream sequence, >= 1). The envelope MAJOR is pinned to this contract's x-contract.version (1).
data class ReviewItemChangedEvent(
    val eventId: String, // required
    val type: ReviewItemChangedEventType, // required
    val version: String, // required
    val occurredAt: String, // required
    val traceId: String, // required
    val producer: String, // required
    val payload: ReviewItemState, // required
    val correlationId: String, // required
    val causationId: String?, // required, nullable
    val aggregateType: ReviewItemChangedAggregateType, // required
    val aggregateId: String, // required
    val aggregateVersion: Long, // required
    val traceparent: String? = null, // optional
    val tracestate: String? = null // optional
)

// Discriminant literal for this event contract — the semantic fact 'the authoritative state of one spaced-repetition review item of a learner changed (or the item disappeared)'.
enum class ReviewItemChangedEventType(val wireValue: String) {
    ReviewItemChanged("review.item.changed");

    companion object {
        fun fromWire(value: String): ReviewItemChangedEventType =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown ReviewItemChangedEventType wire value: $value")
    }
}

// Discriminant literal for the ordered aggregate: the learner's set of spaced-repetition review items.
enum class ReviewItemChangedAggregateType(val wireValue: String) {
    LearnerReviewItems("learner_review_items");

    companion object {
        fun fromWire(value: String): ReviewItemChangedAggregateType =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown ReviewItemChangedAggregateType wire value: $value")
    }
}

// The `review.item.changed` payload: EXACTLY ONE of a LIVE review-item state (`deleted: false`, every field present — `ReviewItemLiveState`) or a TOMBSTONE (`deleted: true`, only `userId`, `reviewItemId` and `deleted` — `ReviewItemTombstone`). The `properties` below are the union of both shapes (so every language target renders one flat record whose live-only fields are optional); the `oneOf` is the authoritative rule: a live state missing a field, a tombstone carrying any live field, `deleted` of any other type and any undeclared key are all rejected.
data class ReviewItemState(
    val userId: String, // required
    val reviewItemId: String, // required
    val deleted: Boolean, // required
    val refType: String? = null, // optional
    val topicId: String? = null, // optional, nullable
    val wrongAnswerId: String? = null, // optional, nullable
    val currentStep: Long? = null, // optional
    val nextReviewDate: String? = null, // optional
    val status: String? = null, // optional
    val lapseCount: Long? = null // optional
)

// The COMPLETE projection-relevant authoritative state of ONE live spaced-repetition review item of a learner AFTER a committed write. It is the live `review.item.changed` payload and, unchanged, one `progress.getReviewItemSnapshot` item. CLOSED (`additionalProperties: false`): deliberately NOT carried — `created_at`, `updated_at`, the review history (`sr_reviews`), any wrong-answer content, any other column and any Preparation data. Legacy owner values the contract cannot represent are degraded by the producer, never by failing the write: an empty `ref_type` / `status` travels as a placeholder, a negative `lapse_count` as 0, and an item whose `next_review_date` has no `YYYY-MM-DD` form is left out.
data class ReviewItemLiveState(
    val userId: String, // required
    val reviewItemId: String, // required
    val deleted: Boolean, // required
    val refType: String, // required
    val topicId: String?, // required, nullable
    val wrongAnswerId: String?, // required, nullable
    val currentStep: Long, // required
    val nextReviewDate: String, // required
    val status: String, // required
    val lapseCount: Long // required
)

// The `review.item.changed` payload after the review item DISAPPEARED (deleted directly, removed by `ON DELETE CASCADE` from its wrong answer, or replaced by a backup import): only the identity and `deleted: true`. CLOSED (`additionalProperties: false`): a tombstone carries no live field at all.
data class ReviewItemTombstone(
    val userId: String, // required
    val reviewItemId: String, // required
    val deleted: Boolean // required
)

// The strict enriched-producer shape for `insight.changed` v1: the tolerant `EventEnvelope` base plus the always-present lineage + aggregate identity a new producer must emit, PLUS a REQUIRED `aggregateVersion` (the learner insight stream sequence, >= 1). The envelope MAJOR is pinned to this contract's x-contract.version (1).
data class InsightChangedEvent(
    val eventId: String, // required
    val type: InsightChangedEventType, // required
    val version: String, // required
    val occurredAt: String, // required
    val traceId: String, // required
    val producer: String, // required
    val payload: InsightState, // required
    val correlationId: String, // required
    val causationId: String?, // required, nullable
    val aggregateType: InsightChangedAggregateType, // required
    val aggregateId: String, // required
    val aggregateVersion: Long, // required
    val traceparent: String? = null, // optional
    val tracestate: String? = null // optional
)

// Discriminant literal for this event contract — the semantic fact 'the authoritative state of one insight of a learner changed (or the insight was removed)'.
enum class InsightChangedEventType(val wireValue: String) {
    InsightChanged("insight.changed");

    companion object {
        fun fromWire(value: String): InsightChangedEventType =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown InsightChangedEventType wire value: $value")
    }
}

// Discriminant literal for the ordered aggregate: the learner's set of insights.
enum class InsightChangedAggregateType(val wireValue: String) {
    LearnerInsights("learner_insights");

    companion object {
        fun fromWire(value: String): InsightChangedAggregateType =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown InsightChangedAggregateType wire value: $value")
    }
}

// The insight type (`insights.type`, CHECK) — exactly the Analytics domain `InsightType` set.
enum class InsightType(val wireValue: String) {
    ZayifKonu("zayif_konu"),
    DususTrendi("dusus_trendi"),
    YukselisTrendi("yukselis_trendi"),
    TekrarBirikimi("tekrar_birikimi"),
    Davranissal("davranissal"),
    SureYonetimi("sure_yonetimi"),
    AgirlikSapmasi("agirlik_sapmasi"),
    DevirTikanmasi("devir_tikanmasi");

    companion object {
        fun fromWire(value: String): InsightType =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown InsightType wire value: $value")
    }
}

// The insight severity (`insights.severity`, CHECK) — exactly the Analytics domain `InsightSeverity` set.
enum class InsightSeverity(val wireValue: String) {
    Bilgi("bilgi"),
    Uyari("uyari"),
    Kritik("kritik");

    companion object {
        fun fromWire(value: String): InsightSeverity =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown InsightSeverity wire value: $value")
    }
}

// The insight status (`insights.status`, CHECK) — exactly the Analytics domain `InsightStatus` set.
enum class InsightStatus(val wireValue: String) {
    Aktif("aktif"),
    Okundu("okundu"),
    Cozuldu("cozuldu"),
    Arsiv("arsiv");

    companion object {
        fun fromWire(value: String): InsightStatus =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown InsightStatus wire value: $value")
    }
}

// The `insight.changed` payload: EXACTLY ONE of a LIVE insight state (`deleted: false`, every field present — `InsightLiveState`) or a TOMBSTONE (`deleted: true`, only `userId`, `insightId` and `deleted` — `InsightTombstone`). The `properties` below are the union of both shapes (so every language target renders one flat record whose live-only fields are optional); the `oneOf` is the authoritative rule: a live state missing a field, a tombstone carrying any live field, `deleted` of any other type and any undeclared key are all rejected.
data class InsightState(
    val userId: String, // required
    val insightId: String, // required
    val deleted: Boolean, // required
    val type: InsightType? = null, // optional
    val severity: InsightSeverity? = null, // optional
    val status: InsightStatus? = null, // optional
    val title: String? = null, // optional
    val body: String? = null, // optional
    val subjectId: String? = null, // optional, nullable
    val topicId: String? = null, // optional, nullable
    val createdAt: String? = null // optional
)

// The COMPLETE projection-relevant authoritative state of ONE live insight of a learner AFTER a committed write. It is the live `insight.changed` payload and, unchanged, one `analytics.getInsightSnapshot` insight. CLOSED (`additionalProperties: false`): deliberately NOT carried — `rule_key`, `dedupe_key`, `updated_at`, any other column and any Preparation data.
data class InsightLiveState(
    val userId: String, // required
    val insightId: String, // required
    val deleted: Boolean, // required
    val type: InsightType, // required
    val severity: InsightSeverity, // required
    val status: InsightStatus, // required
    val title: String, // required
    val body: String, // required
    val subjectId: String?, // required, nullable
    val topicId: String?, // required, nullable
    val createdAt: String // required
)

// The `insight.changed` payload after the insight was REMOVED (a backup import replaced the learner's insights and did not write it back): only the identity and `deleted: true`. CLOSED (`additionalProperties: false`): a tombstone carries no live field at all.
data class InsightTombstone(
    val userId: String, // required
    val insightId: String, // required
    val deleted: Boolean // required
)

// EventEnvelope narrowed to the `account.registered` fact, in the strict enriched new-producer shape (M9.2): the tolerant `EventEnvelope` base plus the always-present lineage + aggregate identity a new producer must emit. `aggregateVersion` stays optional. The envelope MAJOR is pinned to this contract's x-contract.version (1).
data class AccountRegisteredEvent(
    val eventId: String, // required
    val type: AccountRegisteredEventType, // required
    val version: String, // required
    val occurredAt: String, // required
    val traceId: String, // required
    val producer: String, // required
    val payload: AccountRegisteredPayload, // required
    val correlationId: String, // required
    val causationId: String?, // required, nullable
    val aggregateType: String, // required
    val aggregateId: String, // required
    val aggregateVersion: Long? = null, // optional
    val traceparent: String? = null, // optional
    val tracestate: String? = null // optional
)

// Discriminant literal for this event contract (MIGRATION_ROADMAP §M12.2 exact wire name).
enum class AccountRegisteredEventType(val wireValue: String) {
    AccountRegistered("account.registered");

    companion object {
        fun fromWire(value: String): AccountRegisteredEventType =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown AccountRegisteredEventType wire value: $value")
    }
}

// Bounded payload: stable identifiers only (§C9.1). The registration time is the envelope `occurredAt`.
data class AccountRegisteredPayload(
    val userId: String // required
)

// EventEnvelope narrowed to the `account.status.changed` fact, in the strict enriched new-producer shape (M9.2): the tolerant `EventEnvelope` base plus the always-present lineage + aggregate identity a new producer must emit, PLUS a REQUIRED `aggregateVersion`. Account standing is a genuinely ordered per-account stream (§C10 / §FTA41), so `aggregateVersion` is the authoritative ordering signal — a downstream security projection uses it for ordering, idempotency (already-applied version → no-op), and stale-event rejection (a lower `aggregateVersion` after a higher one is dropped). This is the §FTA41 'status version'; it reuses the canonical envelope `aggregateVersion` / `stream_sequence` primitive, not a new field. The envelope MAJOR is pinned to this contract's x-contract.version (1).
data class AccountStatusChangedEvent(
    val eventId: String, // required
    val type: AccountStatusChangedEventType, // required
    val version: String, // required
    val occurredAt: String, // required
    val traceId: String, // required
    val producer: String, // required
    val payload: AccountStatusChangedPayload, // required
    val correlationId: String, // required
    val causationId: String?, // required, nullable
    val aggregateType: String, // required
    val aggregateId: String, // required
    val aggregateVersion: Long, // required
    val traceparent: String? = null, // optional
    val tracestate: String? = null // optional
)

// Discriminant literal for this event contract (PLATFORM_ARCHITECTURE §FTA6 / MIGRATION_ROADMAP §M12.1 exact wire name).
enum class AccountStatusChangedEventType(val wireValue: String) {
    AccountStatusChanged("account.status.changed");

    companion object {
        fun fromWire(value: String): AccountStatusChangedEventType =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown AccountStatusChangedEventType wire value: $value")
    }
}

// Bounded payload (§C9.1): sufficient for a downstream local account-standing security projection to update WITHOUT a synchronous Account Lifecycle lookup (§FTA6). Carries only canonical standing semantics. `standing` is the account's state AFTER this transition (a projection sets its local state to exactly this value); `change` is the canonical §FTA6 discriminator for which transition occurred. `change` and `standing` are not cross-validated by this contract — the concrete transition matrix is an Account Lifecycle domain rule W2-A does not lock (§M12.4).
data class AccountStatusChangedPayload(
    val userId: String, // required
    val standing: AccountStandingState, // required
    val change: AccountStatusChange // required
)

// The exact §FTA6 discriminator set for `account.status.changed` — the kinds of standing transition a security projection distinguishes. Exact wire literals; MUST NOT be renamed or extended in v1. `deletion_requested` here is the projection-facing discriminator for the transition into `pending_deletion`; the dedicated `account.deletion_requested` event (which also triggers the §M40 deletion workflow and is the migration deletion tombstone) is a separate contract.
enum class AccountStatusChange(val wireValue: String) {
    Suspended("suspended"),
    Reactivated("reactivated"),
    DeletionRequested("deletion_requested"),
    Terminated("terminated");

    companion object {
        fun fromWire(value: String): AccountStatusChange =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown AccountStatusChange wire value: $value")
    }
}

// EventEnvelope narrowed to the `account.deletion_requested` fact, in the strict enriched new-producer shape (M9.2): the tolerant `EventEnvelope` base plus the always-present lineage + aggregate identity a new producer must emit. `aggregateVersion` stays optional. The envelope MAJOR is pinned to this contract's x-contract.version (1). This event carries no completion, purge, or identity-deletion field by design — it cannot masquerade as a finished deletion.
data class AccountDeletionRequestedEvent(
    val eventId: String, // required
    val type: AccountDeletionRequestedEventType, // required
    val version: String, // required
    val occurredAt: String, // required
    val traceId: String, // required
    val producer: String, // required
    val payload: AccountDeletionRequestedPayload, // required
    val correlationId: String, // required
    val causationId: String?, // required, nullable
    val aggregateType: String, // required
    val aggregateId: String, // required
    val aggregateVersion: Long? = null, // optional
    val traceparent: String? = null, // optional
    val tracestate: String? = null // optional
)

// Discriminant literal for this event contract (MIGRATION_ROADMAP §M40.1 / PLATFORM_ARCHITECTURE §FTA35 exact wire name). It is `account.deletion_requested` — a REQUEST — never `account.deletion_completed` / `account.deleted` / `account.terminated`.
enum class AccountDeletionRequestedEventType(val wireValue: String) {
    AccountDeletionRequested("account.deletion_requested");

    companion object {
        fun fromWire(value: String): AccountDeletionRequestedEventType =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown AccountDeletionRequestedEventType wire value: $value")
    }
}

// Bounded payload: stable identifiers only (§C9.1). The request-acceptance time is the envelope `occurredAt`. Deliberately minimal: no field asserts that data was deleted, that the identity was removed, or that the workflow completed — the account is in `pending_deletion`, and only that.
data class AccountDeletionRequestedPayload(
    val userId: String // required
)

// EventEnvelope narrowed to the `account.deletion_cancelled` fact, in the strict enriched new-producer shape (M9.2), PLUS a REQUIRED `aggregateVersion`: the account status version the cancellation transition wrote (the same per-account sequence `account.status.changed` carries), so a consumer can order a cancellation against the request (whose `account.deletion_requested` from this producer carries the `aggregateVersion` its request transition wrote, V014) and drop a stale replay. It SHARES its `aggregateVersion` (and its `correlationId`) with the paired `account.status.changed` of the same cancellation: both announce the one transition, so a consumer that dedupes or orders by `aggregateVersion` alone must also key on `type`. The envelope MAJOR is pinned to this contract's x-contract.version (1).
data class AccountDeletionCancelledEvent(
    val eventId: String, // required
    val type: AccountDeletionCancelledEventType, // required
    val version: String, // required
    val occurredAt: String, // required
    val traceId: String, // required
    val producer: String, // required
    val payload: AccountDeletionCancelledPayload, // required
    val correlationId: String, // required
    val causationId: String?, // required, nullable
    val aggregateType: String, // required
    val aggregateId: String, // required
    val aggregateVersion: Long, // required
    val traceparent: String? = null, // optional
    val tracestate: String? = null // optional
)

// Discriminant literal for this event contract. It is a CANCELLATION of a pending request — never `account.reactivated` / `account.restored` of a terminated account.
enum class AccountDeletionCancelledEventType(val wireValue: String) {
    AccountDeletionCancelled("account.deletion_cancelled");

    companion object {
        fun fromWire(value: String): AccountDeletionCancelledEventType =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown AccountDeletionCancelledEventType wire value: $value")
    }
}

// Bounded payload: stable identifiers + the restored standing only (§C9.1). The cancellation time is the envelope `occurredAt`. No profile data, no credentials, no actor identity.
data class AccountDeletionCancelledPayload(
    val userId: String, // required
    val restoredStanding: AccountStandingState // required
)

// EventEnvelope narrowed to the `account.restrictions.changed` fact, in the strict enriched new-producer shape (M9.2), PLUS a REQUIRED `aggregateVersion`: the per-account status version the change wrote (the same monotonic sequence `account.status.changed` carries — one clock per account). A projection uses it for ordering, idempotency (an already-applied version is a no-op) and stale-event rejection. The envelope MAJOR is pinned to this contract's x-contract.version (1).
data class AccountRestrictionsChangedEvent(
    val eventId: String, // required
    val type: AccountRestrictionsChangedEventType, // required
    val version: String, // required
    val occurredAt: String, // required
    val traceId: String, // required
    val producer: String, // required
    val payload: AccountRestrictionsChangedPayload, // required
    val correlationId: String, // required
    val causationId: String?, // required, nullable
    val aggregateType: String, // required
    val aggregateId: String, // required
    val aggregateVersion: Long, // required
    val traceparent: String? = null, // optional
    val tracestate: String? = null // optional
)

// Discriminant literal for this event contract.
enum class AccountRestrictionsChangedEventType(val wireValue: String) {
    AccountRestrictionsChanged("account.restrictions.changed");

    companion object {
        fun fromWire(value: String): AccountRestrictionsChangedEventType =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown AccountRestrictionsChangedEventType wire value: $value")
    }
}

// The exact platform-global account-security restriction vocabulary (owner decision W2-OWN-2). Exact wire literals; MUST NOT be renamed or extended in v1. `global_lock` = every authenticated action of the account is refused; `step_up_required` = sensitive actions require a recent re-authentication.
enum class AccountRestriction(val wireValue: String) {
    GlobalLock("global_lock"),
    StepUpRequired("step_up_required");

    companion object {
        fun fromWire(value: String): AccountRestriction =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown AccountRestriction wire value: $value")
    }
}

// Which change this event records for `restriction`: `set` (the restriction now applies) or `cleared` (it no longer applies).
enum class AccountRestrictionChange(val wireValue: String) {
    Set("set"),
    Cleared("cleared");

    companion object {
        fun fromWire(value: String): AccountRestrictionChange =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown AccountRestrictionChange wire value: $value")
    }
}

// Bounded payload (§C9.1): sufficient for a downstream security projection to update WITHOUT a synchronous Account Lifecycle lookup. `restriction` + `change` name the one change; `restrictions` is the COMPLETE set of restrictions in force AFTER it (a projection sets its local set to exactly this value).
data class AccountRestrictionsChangedPayload(
    val userId: String, // required
    val restriction: AccountRestriction, // required
    val change: AccountRestrictionChange, // required
    val restrictions: List<AccountRestriction> // required
)

// EventEnvelope narrowed to the `examCatalog.examVersionPublished` fact, in the strict enriched new-producer shape (M9.2).
data class ExamVersionPublishedEvent(
    val eventId: String, // required
    val type: ExamVersionPublishedEventType, // required
    val version: String, // required
    val occurredAt: String, // required
    val traceId: String, // required
    val producer: String, // required
    val payload: ExamVersionPublishedPayload, // required
    val correlationId: String, // required
    val causationId: String?, // required, nullable
    val aggregateType: String, // required
    val aggregateId: String, // required
    val aggregateVersion: Long? = null, // optional
    val traceparent: String? = null, // optional
    val tracestate: String? = null // optional
)

// Discriminant literal for this event contract.
enum class ExamVersionPublishedEventType(val wireValue: String) {
    ExamCatalogExamVersionPublished("examCatalog.examVersionPublished");

    companion object {
        fun fromWire(value: String): ExamVersionPublishedEventType =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown ExamVersionPublishedEventType wire value: $value")
    }
}

// Bounded payload: stable identifiers only (§C9.1). The publication time is the envelope `occurredAt`.
data class ExamVersionPublishedPayload(
    val examVersionId: String, // required
    val examDefinitionId: String // required
)

// EventEnvelope narrowed to the `curriculum.curriculumVersionPublished` fact, in the strict enriched new-producer shape (M9.2).
data class CurriculumVersionPublishedEvent(
    val eventId: String, // required
    val type: CurriculumVersionPublishedEventType, // required
    val version: String, // required
    val occurredAt: String, // required
    val traceId: String, // required
    val producer: String, // required
    val payload: CurriculumVersionPublishedPayload, // required
    val correlationId: String, // required
    val causationId: String?, // required, nullable
    val aggregateType: String, // required
    val aggregateId: String, // required
    val aggregateVersion: Long? = null, // optional
    val traceparent: String? = null, // optional
    val tracestate: String? = null // optional
)

// Discriminant literal for this event contract.
enum class CurriculumVersionPublishedEventType(val wireValue: String) {
    CurriculumCurriculumVersionPublished("curriculum.curriculumVersionPublished");

    companion object {
        fun fromWire(value: String): CurriculumVersionPublishedEventType =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown CurriculumVersionPublishedEventType wire value: $value")
    }
}

// Bounded payload: stable identifiers only (§C9.1). The publication time is the envelope `occurredAt`.
data class CurriculumVersionPublishedPayload(
    val curriculumVersionId: String // required
)

// EventEnvelope narrowed to the `preparation.preparationCreated` fact, in the strict enriched new-producer shape (M9.2).
data class PreparationCreatedEvent(
    val eventId: String, // required
    val type: PreparationCreatedEventType, // required
    val version: String, // required
    val occurredAt: String, // required
    val traceId: String, // required
    val producer: String, // required
    val payload: PreparationCreatedPayload, // required
    val correlationId: String, // required
    val causationId: String?, // required, nullable
    val aggregateType: String, // required
    val aggregateId: String, // required
    val aggregateVersion: Long? = null, // optional
    val traceparent: String? = null, // optional
    val tracestate: String? = null // optional
)

// Discriminant literal for this event contract.
enum class PreparationCreatedEventType(val wireValue: String) {
    PreparationPreparationCreated("preparation.preparationCreated");

    companion object {
        fun fromWire(value: String): PreparationCreatedEventType =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown PreparationCreatedEventType wire value: $value")
    }
}

// Bounded payload: stable identifiers only (§C9.1). The creation time is the envelope `occurredAt`.
data class PreparationCreatedPayload(
    val preparationId: String, // required
    val userId: String, // required
    val examVersionId: String, // required
    val curriculumVersionId: String // required
)

// EventEnvelope narrowed to the KE legacy mutation fact, in the strict enriched new-producer shape (M9.2) plus a REQUIRED `aggregateVersion` (the global authoring stream sequence, >= 1). The envelope MAJOR is pinned to this contract's x-contract.version (1). `occurredAt` is the Core commit time of the op — the `published_at` of a `LEGACY_SHADOW` ContentVersion minted from this fact.
data class KeLegacyMutationRecordedEvent(
    val eventId: String, // required
    val type: KeLegacyMutationRecordedEventType, // required
    val version: String, // required
    val occurredAt: String, // required
    val traceId: String, // required
    val producer: KeLegacyMutationProducer, // required
    val payload: KeLegacyMutationPayload, // required
    val correlationId: String, // required
    val causationId: String?, // required, nullable
    val aggregateType: KeLegacyMutationAggregateType, // required
    val aggregateId: KeLegacyMutationAggregateId, // required
    val aggregateVersion: Long, // required
    val traceparent: String? = null, // optional
    val tracestate: String? = null // optional
)

// Discriminant literal for this event contract.
enum class KeLegacyMutationRecordedEventType(val wireValue: String) {
    KnowledgeEngineLegacyMutationRecorded("knowledge_engine.legacy.mutation_recorded");

    companion object {
        fun fromWire(value: String): KeLegacyMutationRecordedEventType =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown KeLegacyMutationRecordedEventType wire value: $value")
    }
}

// The only producer: the Core monolith (it is the KE authority until the §M15.4 cutover).
enum class KeLegacyMutationProducer(val wireValue: String) {
    KpssCore("kpss-core");

    companion object {
        fun fromWire(value: String): KeLegacyMutationProducer =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown KeLegacyMutationProducer wire value: $value")
    }
}

// The one global authoring stream.
enum class KeLegacyMutationAggregateType(val wireValue: String) {
    KnowledgeEngineAuthoring("knowledge_engine_authoring");

    companion object {
        fun fromWire(value: String): KeLegacyMutationAggregateType =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown KeLegacyMutationAggregateType wire value: $value")
    }
}

// The one global authoring stream has the fixed id `global`.
enum class KeLegacyMutationAggregateId(val wireValue: String) {
    Global("global");

    companion object {
        fun fromWire(value: String): KeLegacyMutationAggregateId =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown KeLegacyMutationAggregateId wire value: $value")
    }
}

// What ONE committed Core KE op did. `input`, `generated` and `effects` together let Spring replay the op deterministically and prove parity.
data class KeLegacyMutationPayload(
    val op: KeAuthoringOp, // required
    val actor: KeLegacyMutationActor, // required
    val input: Any?, // required
    val generated: Any?, // required
    val effects: List<KeLegacyMutationEffect>, // required
    val publication: KeLegacyMutationPublication? = null, // optional
    val validationResults: List<KeLegacyValidationResult>? = null // optional
)

// The Core-resolved actor of the op.
data class KeLegacyMutationActor(
    val userId: String, // required
    val role: KeRole // required
)

// One KE row written by the op.
data class KeLegacyMutationEffect(
    val table: KeAuthoringTable, // required
    val key: String, // required
    val postStateHash: String? // required, nullable
)

// The artifact the op published and the hash of its published body.
data class KeLegacyMutationPublication(
    val kind: KeArtifactKind, // required
    val artifactId: String, // required
    val semver: String?, // required, nullable
    val bodyHash: String // required
)

// One Core `validation_result` row written by the op, carried verbatim as evidence.
data class KeLegacyValidationResult(
    val id: String, // required
    val seq: Long, // required
    val entityRef: String, // required
    val version: String?, // required, nullable
    val overall: KeValidationResultKind, // required
    val violatedCodes: List<String>, // required
    val loci: List<String>, // required
    val registryVersion: String // required
)

// Fail-closed outcomes. Producer side (the op rolls back): `ENVELOPE_OVERSIZE` (UTF-8 bytes of JSON.stringify(envelope) > 262144), `NON_CANONICAL_JSON` (the envelope is not RFC 8785-canonicalizable), `INVALID_ENVELOPE`, `INVALID_PAYLOAD`. Consumer side (halt, never skip): `SEQUENCE_GAP` (aggregateVersion > last applied + 1), `SEQUENCE_CONFLICT` (an already-applied aggregateVersion arrives with a different eventId).
enum class KeLegacyFactFailureCode(val wireValue: String) {
    ENVELOPEOVERSIZE("ENVELOPE_OVERSIZE"),
    NONCANONICALJSON("NON_CANONICAL_JSON"),
    INVALIDENVELOPE("INVALID_ENVELOPE"),
    INVALIDPAYLOAD("INVALID_PAYLOAD"),
    SEQUENCEGAP("SEQUENCE_GAP"),
    SEQUENCECONFLICT("SEQUENCE_CONFLICT");

    companion object {
        fun fromWire(value: String): KeLegacyFactFailureCode =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown KeLegacyFactFailureCode wire value: $value")
    }
}

// EventEnvelope narrowed to the KE ContentVersion publication fact, in the strict enriched new-producer shape (M9.2) plus a REQUIRED `aggregateVersion`. The aggregate is ONE artifact: `aggregateId` = the artifact id and `aggregateVersion` = the ContentVersion's `publishSequence` (per artifact: 1, 2, 3, … without gaps). The envelope MAJOR is pinned to this contract's x-contract.version (1).
data class KeContentVersionPublishedEvent(
    val eventId: String, // required
    val type: KeContentVersionPublishedEventType, // required
    val version: String, // required
    val occurredAt: String, // required
    val traceId: String, // required
    val producer: String, // required
    val payload: KeContentVersionPublishedPayload, // required
    val correlationId: String, // required
    val causationId: String?, // required, nullable
    val aggregateType: KeContentVersionPublishedAggregateType, // required
    val aggregateId: String, // required
    val aggregateVersion: Long, // required
    val traceparent: String? = null, // optional
    val tracestate: String? = null // optional
)

// Discriminant literal for this event contract.
enum class KeContentVersionPublishedEventType(val wireValue: String) {
    KnowledgeEngineContentVersionPublished("knowledge_engine.content_version.published");

    companion object {
        fun fromWire(value: String): KeContentVersionPublishedEventType =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown KeContentVersionPublishedEventType wire value: $value")
    }
}

// The aggregate is one KE artifact (its ContentVersion stream).
enum class KeContentVersionPublishedAggregateType(val wireValue: String) {
    KnowledgeEngineArtifact("knowledge_engine_artifact");

    companion object {
        fun fromWire(value: String): KeContentVersionPublishedAggregateType =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown KeContentVersionPublishedAggregateType wire value: $value")
    }
}

// The identity and hash of ONE immutable ContentVersion. CLOSED (`additionalProperties: false`): the body, the legacy map row, owner ids and every other column can never ride along.
data class KeContentVersionPublishedPayload(
    val contentVersionId: String, // required
    val artifactKind: KeArtifactKind, // required
    val artifactId: String, // required
    val publishSequence: Long, // required
    val legacySemver: String?, // required, nullable
    val contentHash: String, // required
    val origin: KeContentVersionOrigin, // required
    val publishedAt: String, // required
    val publishedAtSource: KePublishedAtSource // required
)

// EventEnvelope narrowed to the Question Bank publication fact, in the strict enriched new-producer shape (M9.2) plus a REQUIRED `aggregateVersion`. The aggregate is ONE question: `aggregateId` = the question id and `aggregateVersion` = the version's `publishSequence` (per question: 1, 2, 3, … without gaps — V017 enforces it). The envelope MAJOR is pinned to this contract's x-contract.version (1).
data class QuestionBankQuestionVersionPublishedEvent(
    val eventId: String, // required
    val type: QuestionBankQuestionVersionPublishedEventType, // required
    val version: String, // required
    val occurredAt: String, // required
    val traceId: String, // required
    val producer: String, // required
    val payload: QuestionBankQuestionVersionPublishedPayload, // required
    val correlationId: String, // required
    val causationId: String?, // required, nullable
    val aggregateType: QuestionBankQuestionVersionPublishedAggregateType, // required
    val aggregateId: String, // required
    val aggregateVersion: Long, // required
    val traceparent: String? = null, // optional
    val tracestate: String? = null // optional
)

// Discriminant literal for this event contract.
enum class QuestionBankQuestionVersionPublishedEventType(val wireValue: String) {
    QuestionBankQuestionVersionPublished("question_bank.question_version.published");

    companion object {
        fun fromWire(value: String): QuestionBankQuestionVersionPublishedEventType =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown QuestionBankQuestionVersionPublishedEventType wire value: $value")
    }
}

// The aggregate is one question (its QuestionVersion stream).
enum class QuestionBankQuestionVersionPublishedAggregateType(val wireValue: String) {
    QuestionBankQuestion("question_bank_question");

    companion object {
        fun fromWire(value: String): QuestionBankQuestionVersionPublishedAggregateType =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown QuestionBankQuestionVersionPublishedAggregateType wire value: $value")
    }
}

// Where a question / version comes from — exactly the V017 `chk_question_origin` list. MIGRATION_BASELINE is always publish sequence 1 and is the only origin that may carry no concept ids (decision T9).
enum class QuestionBankQuestionOrigin(val wireValue: String) {
    AUTHORED("AUTHORED"),
    MIGRATIONBASELINE("MIGRATION_BASELINE");

    companion object {
        fun fromWire(value: String): QuestionBankQuestionOrigin =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown QuestionBankQuestionOrigin wire value: $value")
    }
}

// The identity and learner-safe facts of ONE immutable QuestionVersion. CLOSED (`additionalProperties: false`, and every nested object closed): no answer key, rubric, rationale text, correctness marker, stem or option text can ever ride along.
data class QuestionBankQuestionVersionPublishedPayload(
    val questionVersionId: String, // required
    val questionId: String, // required
    val publishSequence: Long, // required
    val origin: QuestionBankQuestionOrigin, // required
    val subject: QuestionBankSubject, // required
    val difficulty: String?, // required, nullable
    val conceptIds: List<String>, // required
    val optionIds: List<String>, // required
    val examMappings: List<QuestionBankExamMapping>, // required
    val rationaleReleasePolicy: QuestionBankRationaleReleasePolicy, // required
    val contentHash: String, // required
    val publishedAt: String // required
)

// The CONTENT-HASH INPUT of one QuestionVersion: exactly its learner-safe stored content. NEVER carried in the event. `contentHash` = lowercase hex sha256 of the UTF-8 bytes of the RFC 8785 (JCS) canonical JSON of this object (member names sorted by UTF-16 code units; JSON.stringify string escaping). The answer key, rubric and unreleased rationale are deliberately EXCLUDED: with at most 11 options, a hash over the key would let anyone holding the learner content recover the key by trying each option. CLOSED: an extra member would silently change the hash.
data class QuestionBankPublishedQuestionBody(
    val questionId: String, // required
    val subject: QuestionBankSubject, // required
    val stem: String, // required
    val options: List<QuestionBankPublishedOption>, // required
    val difficulty: String?, // required, nullable
    val conceptIds: List<String>, // required
    val rationaleReleasePolicy: QuestionBankRationaleReleasePolicy, // required
    val releasedRationale: String? // required, nullable
)

// One published option: exactly the V017 `is_learner_option_list` element shape {id, text} — no correctness marker can exist here.
data class QuestionBankPublishedOption(
    val id: String, // required
    val text: String // required
)

// EventEnvelope narrowed to the `game.session.completed` fact in the strict enriched new-producer shape (M9.2). The envelope MAJOR is pinned to this contract's x-contract.version (1). The envelope stays open (tolerant reader); the payload is closed.
data class GameSessionCompletedEvent(
    val eventId: String, // required
    val type: GameSessionCompletedEventType, // required
    val version: String, // required
    val occurredAt: String, // required
    val traceId: String, // required
    val producer: String, // required
    val payload: GameSessionCompletedPayload, // required
    val correlationId: String, // required
    val causationId: String?, // required, nullable
    val aggregateType: GameSessionCompletedAggregateType, // required
    val aggregateId: String, // required
    val aggregateVersion: Long? = null, // optional
    val traceparent: String? = null, // optional
    val tracestate: String? = null // optional
)

// Discriminant literal (= `EVENT_TYPES.GAME_SESSION_COMPLETED`).
enum class GameSessionCompletedEventType(val wireValue: String) {
    GameSessionCompleted("game.session.completed");

    companion object {
        fun fromWire(value: String): GameSessionCompletedEventType =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown GameSessionCompletedEventType wire value: $value")
    }
}

// The aggregate kind: one game session.
enum class GameSessionCompletedAggregateType(val wireValue: String) {
    GameSession("game-session");

    companion object {
        fun fromWire(value: String): GameSessionCompletedAggregateType =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown GameSessionCompletedAggregateType wire value: $value")
    }
}

// The game mode of the session (the hand-written `GameMode`).
enum class GameSessionCompletedMode(val wireValue: String) {
    HizliTur("hizli-tur");

    companion object {
        fun fromWire(value: String): GameSessionCompletedMode =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown GameSessionCompletedMode wire value: $value")
    }
}

// Bounded, CLOSED payload: stable identifiers plus the server-computed result summary of the committed finalization (§C9.1). No answers, no answer key, no scope slugs.
data class GameSessionCompletedPayload(
    val sessionId: String, // required
    val userId: String, // required
    val mode: GameSessionCompletedMode, // required
    val finalizationVersion: Long, // required
    val totalScore: Long, // required
    val correctCount: Long, // required
    val wrongCount: Long, // required
    val isPerfect: Boolean, // required
    val durationMs: Long, // required
    val completedAt: String // required
)

// EventEnvelope narrowed to the `notification.created` fact in the strict enriched new-producer shape (M9.2). The envelope MAJOR is pinned to this contract's x-contract.version (1). The envelope stays open (tolerant reader); the payload is closed.
data class NotificationCreatedEvent(
    val eventId: String, // required
    val type: NotificationCreatedEventType, // required
    val version: String, // required
    val occurredAt: String, // required
    val traceId: String, // required
    val producer: String, // required
    val payload: NotificationCreatedPayload, // required
    val correlationId: String, // required
    val causationId: String?, // required, nullable
    val aggregateType: NotificationCreatedAggregateType, // required
    val aggregateId: String, // required
    val aggregateVersion: Long? = null, // optional
    val traceparent: String? = null, // optional
    val tracestate: String? = null // optional
)

// Discriminant literal for this event contract.
enum class NotificationCreatedEventType(val wireValue: String) {
    NotificationCreated("notification.created");

    companion object {
        fun fromWire(value: String): NotificationCreatedEventType =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown NotificationCreatedEventType wire value: $value")
    }
}

// The aggregate kind: the producer-side fact that caused the notification, identified by `sourceKey`.
enum class NotificationCreatedAggregateType(val wireValue: String) {
    NotificationSource("notification-source");

    companion object {
        fun fromWire(value: String): NotificationCreatedAggregateType =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown NotificationCreatedAggregateType wire value: $value")
    }
}

// The producing context. v1: `social` only.
enum class NotificationSourceContext(val wireValue: String) {
    Social("social");

    companion object {
        fun fromWire(value: String): NotificationSourceContext =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown NotificationSourceContext wire value: $value")
    }
}

// What happened (closed v1 vocabulary, D-W11-14). `mention` has no producer and is excluded.
enum class NotificationKind(val wireValue: String) {
    SocialFollow("social.follow"),
    SocialComment("social.comment"),
    SocialLike("social.like");

    companion object {
        fun fromWire(value: String): NotificationKind =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown NotificationKind wire value: $value")
    }
}

// Template parameters of the notification: at most 8 entries; each key a 1–32 character ASCII identifier (`^[A-Za-z][A-Za-z0-9_]{0,31}$`), each value a string of at most 128 characters. Never a secret, token, e-mail address or raw content body.
class NotificationParams

// Bounded, CLOSED payload (§C9.1).
data class NotificationCreatedPayload(
    val sourceContext: NotificationSourceContext, // required
    val sourceKey: String, // required
    val recipientUserId: String, // required
    val kind: NotificationKind, // required
    val params: NotificationParams, // required
    val occurredAt: String // required
)

// The digest of ONE legacy free-text value (T19): `sha256` = lowercase hex SHA-256 of the value's UTF-8 bytes, `length` = the UTF-8 byte count. Used for `study_sessions.source`, `wrong_answers.source`, `wrong_answers.correct_reasoning` and the PostgreSQL `mastery_components::text` rendering (C32). The raw text reaches Spring only through the baseline route and the per-user re-baseline.
data class TextDigest(
    val sha256: String, // required
    val length: Long // required
)

// A `TextDigest` of a NULLABLE legacy column, or `null` exactly when the column is SQL NULL (the digest of the empty string is a real digest, never `null`). Same fields and rules as `TextDigest`.
data class TextDigestOrNull(
    val sha256: String, // required
    val length: Long // required
)

// The digest of `wrong_answers.tags` (TEXT[] NOT NULL, T19): `sha256` = lowercase hex SHA-256 of the UTF-8 bytes of the RFC 8785 (JCS) serialization of the tags as a JSON array exactly as PostgreSQL `to_jsonb(tags)` renders it (array order and nesting kept, a SQL NULL element as JSON `null`; for an array of strings and nulls JCS equals ECMAScript `JSON.stringify`); `count` = the number of leaf elements (PostgreSQL `cardinality(tags)`, NULL elements included).
data class TagsDigest(
    val sha256: String, // required
    val count: Long // required
)

// Discriminant literal of the ONE Wave 7 per-learner stream (T4): the learner's Learning facts across all five datasets. `aggregateId` = the learner's user id; `aggregateVersion` = `learning_fact_stream.last_sequence`, gapless per learner, allocated in the same local transaction as the legacy write.
enum class LearnerLearningFactsAggregateType(val wireValue: String) {
    LearnerLearningFacts("learner_learning_facts");

    companion object {
        fun fromWire(value: String): LearnerLearningFactsAggregateType =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown LearnerLearningFactsAggregateType wire value: $value")
    }
}

// The strict enriched-producer shape for `topic.progress.changed` v1: the tolerant `EventEnvelope` base plus the always-present lineage + aggregate identity of a new producer, PLUS a REQUIRED `aggregateVersion` (the learner's `learning_fact_stream` sequence, >= 1). The envelope MAJOR is pinned to this contract's x-contract.version (1).
data class TopicProgressChangedEvent(
    val eventId: String, // required
    val type: TopicProgressChangedEventType, // required
    val version: String, // required
    val occurredAt: String, // required
    val traceId: String, // required
    val producer: String, // required
    val payload: TopicProgressChangedPayload, // required
    val correlationId: String, // required
    val causationId: String?, // required, nullable
    val aggregateType: LearnerLearningFactsAggregateType, // required
    val aggregateId: String, // required
    val aggregateVersion: Long, // required
    val traceparent: String? = null, // optional
    val tracestate: String? = null // optional
)

// Discriminant literal for this event contract (`topic.progress.changed`).
enum class TopicProgressChangedEventType(val wireValue: String) {
    TopicProgressChanged("topic.progress.changed");

    companion object {
        fun fromWire(value: String): TopicProgressChangedEventType =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown TopicProgressChangedEventType wire value: $value")
    }
}

// The `topic.progress.changed` payload: the learner, the legacy topic key, the producer-defined `cause` and either the row's complete state (`deleted: false`) or `state: null` (`deleted: true`). `state` is `null` iff `deleted` (if/then/else below).
data class TopicProgressChangedPayload(
    val userId: String, // required
    val topicKey: String, // required
    val deleted: Boolean, // required
    val cause: TopicProgressChangedCause, // required
    val state: TopicProgressFactState // required
)

// The producer-defined write path that changed the row (CLOSED; drives the T20 formula check): `topic_completed` = setTopicCompleted; `mastery_updated` = updateMastery (a caller-supplied score); `cron_mastery` = runCronMastery (emitted only on a value change or the first computation, D-W7-14); `import_backup` = importBackup.
enum class TopicProgressChangedCause(val wireValue: String) {
    TopicCompleted("topic_completed"),
    MasteryUpdated("mastery_updated"),
    CronMastery("cron_mastery"),
    ImportBackup("import_backup");

    companion object {
        fun fromWire(value: String): TopicProgressChangedCause =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown TopicProgressChangedCause wire value: $value")
    }
}

// The complete state of ONE `user_topic_progress` row after the write, or `null` for a removed row (`deleted: true`). Legacy has no completion timestamp, so none is carried; `masteryComponents` = `TextDigestOrNull` of the PostgreSQL `mastery_components::text` rendering (the bytes the producer reads with `RETURNING mastery_components::text`; `null` iff the JSONB column is SQL NULL): raw JSON never rides the outbox (C32, D-W7-27). `id` and `mastery_input_version` are not carried (the row is keyed by `(userId, topicKey)`; the nightly cron bumps the version with no fact, D-W7-14).
data class TopicProgressFactState(
    val isCompleted: Boolean, // required
    val masteryScore: Long, // required
    val masteryComponents: TextDigestOrNull, // required
    val masteryCalculatedAt: String?, // required, nullable
    val createdAt: String, // required
    val updatedAt: String // required
)

// The strict enriched-producer shape for `wrong.answer.changed` v1: the tolerant `EventEnvelope` base plus the always-present lineage + aggregate identity of a new producer, PLUS a REQUIRED `aggregateVersion` (the learner's `learning_fact_stream` sequence, >= 1). The envelope MAJOR is pinned to this contract's x-contract.version (1).
data class WrongAnswerChangedEvent(
    val eventId: String, // required
    val type: WrongAnswerChangedEventType, // required
    val version: String, // required
    val occurredAt: String, // required
    val traceId: String, // required
    val producer: String, // required
    val payload: WrongAnswerChangedPayload, // required
    val correlationId: String, // required
    val causationId: String?, // required, nullable
    val aggregateType: LearnerLearningFactsAggregateType, // required
    val aggregateId: String, // required
    val aggregateVersion: Long, // required
    val traceparent: String? = null, // optional
    val tracestate: String? = null // optional
)

// Discriminant literal for this event contract (`wrong.answer.changed`).
enum class WrongAnswerChangedEventType(val wireValue: String) {
    WrongAnswerChanged("wrong.answer.changed");

    companion object {
        fun fromWire(value: String): WrongAnswerChangedEventType =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown WrongAnswerChangedEventType wire value: $value")
    }
}

// The `wrong.answer.changed` payload: the learner, the wrong answer id and either its complete state (`deleted: false`) or `state: null` (`deleted: true`, including a delete whose `ON DELETE CASCADE` also removed its review items and reviews: those removals ride their own `sr.item.state.changed` / `sr.review.recorded` facts). `state` is `null` iff `deleted`.
data class WrongAnswerChangedPayload(
    val userId: String, // required
    val wrongAnswerId: String, // required
    val deleted: Boolean, // required
    val state: WrongAnswerFactState // required
)

// The complete state of ONE `wrong_answers` row after the write, or `null` for a removed row. Free text by digest (T19, D-W7-6): `source` = `TextDigestOrNull` of `wrong_answers.source` (TEXT, nullable; `null` iff SQL NULL), `correctReasoning` = `TextDigest` of `wrong_answers.correct_reasoning` (TEXT NOT NULL; a raw string is rejected), `tags` = `TagsDigest` of `wrong_answers.tags` (TEXT[] NOT NULL). `photo_path` (an object-storage pointer) is reduced to `hasPhoto` (data minimisation). Nullability follows the DDL exactly.
data class WrongAnswerFactState(
    val subjectId: String, // required
    val topicId: String, // required
    val source: TextDigestOrNull, // required
    val difficulty: String, // required
    val mistakeReason: String, // required
    val correctReasoning: TextDigest, // required
    val tags: TagsDigest, // required
    val status: String, // required
    val consecutiveCorrect: Long, // required
    val examId: String?, // required, nullable
    val hasPhoto: Boolean, // required
    val createdAt: String, // required
    val updatedAt: String // required
)

// The strict enriched-producer shape for `sr.review.recorded` v1: the tolerant `EventEnvelope` base plus the always-present lineage + aggregate identity of a new producer, PLUS a REQUIRED `aggregateVersion` (the learner's `learning_fact_stream` sequence, >= 1). The envelope MAJOR is pinned to this contract's x-contract.version (1).
data class SrReviewRecordedEvent(
    val eventId: String, // required
    val type: SrReviewRecordedEventType, // required
    val version: String, // required
    val occurredAt: String, // required
    val traceId: String, // required
    val producer: String, // required
    val payload: SrReviewRecordedPayload, // required
    val correlationId: String, // required
    val causationId: String?, // required, nullable
    val aggregateType: LearnerLearningFactsAggregateType, // required
    val aggregateId: String, // required
    val aggregateVersion: Long, // required
    val traceparent: String? = null, // optional
    val tracestate: String? = null // optional
)

// Discriminant literal for this event contract (`sr.review.recorded`).
enum class SrReviewRecordedEventType(val wireValue: String) {
    SrReviewRecorded("sr.review.recorded");

    companion object {
        fun fromWire(value: String): SrReviewRecordedEventType =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown SrReviewRecordedEventType wire value: $value")
    }
}

// The `sr.review.recorded` payload: the learner, the review row id, its review item and either the recorded review (`change: recorded`) or `review: null` (`change: removed`: a cascade from its review item or wrong answer, or a backup import). `review` is `null` iff `change` is `removed` (if/then/else below).
data class SrReviewRecordedPayload(
    val userId: String, // required
    val srReviewId: String, // required
    val reviewItemId: String, // required
    val change: SrReviewRecordedChange, // required
    val review: SrReviewFactReview // required
)

// The producer-defined change (CLOSED): `recorded` = a review row was inserted (recordReview, importBackup); `removed` = it disappeared (cascade, importBackup).
enum class SrReviewRecordedChange(val wireValue: String) {
    Recorded("recorded"),
    Removed("removed");

    companion object {
        fun fromWire(value: String): SrReviewRecordedChange =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown SrReviewRecordedChange wire value: $value")
    }
}

// The complete `sr_reviews` row of a recorded review, or `null` for a removed one (`change: removed`). `sr_reviews` has no `updated_at`; a review row is never edited in legacy, only inserted or removed.
data class SrReviewFactReview(
    val result: String, // required
    val stepBefore: Long, // required
    val stepAfter: Long, // required
    val reviewedAt: String // required
)

// The strict enriched-producer shape for `study.session.state.changed` v1: the tolerant `EventEnvelope` base plus the always-present lineage + aggregate identity of a new producer, PLUS a REQUIRED `aggregateVersion` (the learner's `learning_fact_stream` sequence, >= 1). The envelope MAJOR is pinned to this contract's x-contract.version (1).
data class StudySessionStateChangedEvent(
    val eventId: String, // required
    val type: StudySessionStateChangedEventType, // required
    val version: String, // required
    val occurredAt: String, // required
    val traceId: String, // required
    val producer: String, // required
    val payload: StudySessionStateChangedPayload, // required
    val correlationId: String, // required
    val causationId: String?, // required, nullable
    val aggregateType: LearnerLearningFactsAggregateType, // required
    val aggregateId: String, // required
    val aggregateVersion: Long, // required
    val traceparent: String? = null, // optional
    val tracestate: String? = null // optional
)

// Discriminant literal for this event contract (`study.session.state.changed`).
enum class StudySessionStateChangedEventType(val wireValue: String) {
    StudySessionStateChanged("study.session.state.changed");

    companion object {
        fun fromWire(value: String): StudySessionStateChangedEventType =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown StudySessionStateChangedEventType wire value: $value")
    }
}

// The `study.session.state.changed` payload: the learner, the session id and either its complete state (`deleted: false`) or `state: null` (`deleted: true`). Emitted on `learning_fact_stream` NEXT TO (never instead of) the existing `study.session.changed` / `study.session.completed` facts on their own stream, which stay untouched for read-api. `state` is `null` iff `deleted`.
data class StudySessionStateChangedPayload(
    val userId: String, // required
    val studySessionId: String, // required
    val deleted: Boolean, // required
    val state: StudySessionFactState // required
)

// The complete state of ONE `study_sessions` row after the write (C4: unlike `study.session.changed` v1 it carries `task_id`, `source` (as `TextDigestOrNull` of the nullable TEXT column, `null` iff SQL NULL) and `created_at`, so the mirror reproduces the legacy row and `LegacyMasteryRecompute` ordering), or `null` for a removed row.
data class StudySessionFactState(
    val date: String, // required
    val subjectId: String, // required
    val topicId: String, // required
    val taskId: String?, // required, nullable
    val questionCount: Long, // required
    val correct: Long, // required
    val wrong: Long, // required
    val blank: Long, // required
    val durationMin: Long?, // required, nullable
    val source: TextDigestOrNull, // required
    val createdAt: String // required
)

// The strict enriched-producer shape for `sr.item.state.changed` v1: the tolerant `EventEnvelope` base plus the always-present lineage + aggregate identity of a new producer, PLUS a REQUIRED `aggregateVersion` (the learner's `learning_fact_stream` sequence, >= 1). The envelope MAJOR is pinned to this contract's x-contract.version (1).
data class SrItemStateChangedEvent(
    val eventId: String, // required
    val type: SrItemStateChangedEventType, // required
    val version: String, // required
    val occurredAt: String, // required
    val traceId: String, // required
    val producer: String, // required
    val payload: SrItemStateChangedPayload, // required
    val correlationId: String, // required
    val causationId: String?, // required, nullable
    val aggregateType: LearnerLearningFactsAggregateType, // required
    val aggregateId: String, // required
    val aggregateVersion: Long, // required
    val traceparent: String? = null, // optional
    val tracestate: String? = null // optional
)

// Discriminant literal for this event contract (`sr.item.state.changed`).
enum class SrItemStateChangedEventType(val wireValue: String) {
    SrItemStateChanged("sr.item.state.changed");

    companion object {
        fun fromWire(value: String): SrItemStateChangedEventType =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown SrItemStateChangedEventType wire value: $value")
    }
}

// The `sr.item.state.changed` payload: the learner, the review item id and either its complete state (`deleted: false`) or `state: null` (`deleted: true`; a cross-learner tombstone rides the foreign learner's stream). Emitted NEXT TO (never instead of) the existing `review.item.changed` v1 fact. `state` is `null` iff `deleted`.
data class SrItemStateChangedPayload(
    val userId: String, // required
    val reviewItemId: String, // required
    val deleted: Boolean, // required
    val state: SrItemFactState // required
)

// The complete state of ONE `sr_items` row after the write (C4: unlike `review.item.changed` v1 it carries `created_at` / `updated_at` and the raw, undegraded values), or `null` for a removed row.
data class SrItemFactState(
    val refType: String, // required
    val topicId: String?, // required, nullable
    val wrongAnswerId: String?, // required, nullable
    val currentStep: Long, // required
    val nextReviewDate: String, // required
    val status: String, // required
    val lapseCount: Long, // required
    val createdAt: String, // required
    val updatedAt: String // required
)

// The strict enriched-producer shape for `planner.program-day.state.changed` v1: the tolerant `EventEnvelope` base plus the always-present lineage + aggregate identity of a new producer, PLUS a REQUIRED `aggregateVersion` (the learner's `planner_fact_stream` sequence, >= 1). The envelope MAJOR is pinned to this contract's x-contract.version (1).
data class PlannerProgramDayStateChangedEvent(
    val eventId: String, // required
    val type: PlannerProgramDayStateChangedEventType, // required
    val version: String, // required
    val occurredAt: String, // required
    val traceId: String, // required
    val producer: String, // required
    val payload: PlannerProgramDayStateChangedPayload, // required
    val correlationId: String, // required
    val causationId: String?, // required, nullable
    val aggregateType: LearnerPlannerFactsAggregateType, // required
    val aggregateId: String, // required
    val aggregateVersion: Long, // required
    val traceparent: String? = null, // optional
    val tracestate: String? = null // optional
)

// Discriminant literal for this event contract (`planner.program-day.state.changed`).
enum class PlannerProgramDayStateChangedEventType(val wireValue: String) {
    PlannerProgramDayStateChanged("planner.program-day.state.changed");

    companion object {
        fun fromWire(value: String): PlannerProgramDayStateChangedEventType =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown PlannerProgramDayStateChangedEventType wire value: $value")
    }
}

// Discriminant literal of the ONE Wave 8 per-learner Planner fact stream (T4): the learner's `program_days` and `tasks` row states. `aggregateId` = the learner's user id; `aggregateVersion` = `planner_fact_stream.last_sequence`, gapless per learner, allocated in the same local transaction as the legacy write. Distinct from `learner_planner_days` (`planner.day.changed` v1), which is untouched.
enum class LearnerPlannerFactsAggregateType(val wireValue: String) {
    LearnerPlannerFacts("learner_planner_facts");

    companion object {
        fun fromWire(value: String): LearnerPlannerFactsAggregateType =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown LearnerPlannerFactsAggregateType wire value: $value")
    }
}

// The legacy Planner writer whose statement wrote the row (T4), shared by both Planner facts: `provisioned` = ensureProvisioned, `task_status_set` = setTaskStatus, `rest_day` = declareRestDay, `carryover` = carryOverPendingTasks, `sealed` = sealDay, `reconciled` = reconcileTasks, `appended` = appendTask, `imported` = importProgram. Producer-defined and CLOSED: a new value is a new version.
enum class PlannerFactCause(val wireValue: String) {
    Provisioned("provisioned"),
    TaskStatusSet("task_status_set"),
    RestDay("rest_day"),
    Carryover("carryover"),
    Sealed_("sealed"),
    Reconciled("reconciled"),
    Appended("appended"),
    Imported("imported");

    companion object {
        fun fromWire(value: String): PlannerFactCause =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown PlannerFactCause wire value: $value")
    }
}

// The `planner.program-day.state.changed` payload: the learner, the writer (`cause`) and the COMPLETE state of one `program_days` row after the write (every column; `note` / `editNote` = the T19 `TextDigestOrNull` of `program_days.note` / `edit_note`, `null` iff SQL NULL; dates as T22 tokens), plus its `rowSha256`. `cause` (`PlannerFactCause`) names the legacy writer whose statement wrote the row (T4). Legacy has no `program_days` delete writer, so there is no tombstone form.
data class PlannerProgramDayStateChangedPayload(
    val userId: String, // required
    val programDayId: String, // required
    val cause: PlannerFactCause, // required
    val dayDate: String, // required
    val dayNumber: Long, // required
    val phase: String, // required
    val isBuffer: Boolean, // required
    val isExamDay: Boolean, // required
    val isRestDay: Boolean, // required
    val note: TextDigestOrNull, // required
    val editNote: TextDigestOrNull, // required
    val editedAt: String?, // required, nullable
    val closedAt: String?, // required, nullable
    val createdAt: String, // required
    val updatedAt: String, // required
    val rowSha256: String // required
)

// The strict enriched-producer shape for `planner.task.state.changed` v1: the tolerant `EventEnvelope` base plus the always-present lineage + aggregate identity of a new producer, PLUS a REQUIRED `aggregateVersion` (the learner's `planner_fact_stream` sequence, >= 1). The envelope MAJOR is pinned to this contract's x-contract.version (1).
data class PlannerTaskStateChangedEvent(
    val eventId: String, // required
    val type: PlannerTaskStateChangedEventType, // required
    val version: String, // required
    val occurredAt: String, // required
    val traceId: String, // required
    val producer: String, // required
    val payload: PlannerTaskStateChangedPayload, // required
    val correlationId: String, // required
    val causationId: String?, // required, nullable
    val aggregateType: LearnerPlannerFactsAggregateType, // required
    val aggregateId: String, // required
    val aggregateVersion: Long, // required
    val traceparent: String? = null, // optional
    val tracestate: String? = null // optional
)

// Discriminant literal for this event contract (`planner.task.state.changed`).
enum class PlannerTaskStateChangedEventType(val wireValue: String) {
    PlannerTaskStateChanged("planner.task.state.changed");

    companion object {
        fun fromWire(value: String): PlannerTaskStateChangedEventType =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown PlannerTaskStateChangedEventType wire value: $value")
    }
}

// The `planner.task.state.changed` payload: the learner, the writer (`cause`), the COMPLETE state of one `tasks` row after the write (every column; `title` / `cancel_note` as T19 digests; an oversize topic key as `topicKeyOversize`; dates as T22 tokens), its `rowSha256`, and the recorded inputs. `cause` (`PlannerFactCause`) names the legacy writer whose statement wrote the row (T4); `title` = the T19 `TextDigest` of `tasks.title`; `cancelNote` = the `TextDigestOrNull` of `tasks.cancel_note` (`null` iff SQL NULL); `topicKeyOversize` = the `TextDigestOrNull` of a `topic_key` longer than 128 code points (T2), else `null`; `carryInput` (`PlannerTaskCarryInput`) is non-null only on the SOURCE-task fact of a carry (the row legacy marked `devredildi`) and `null` on the inserted child and on every `rest_day` fact (C19); `reconcileInput` (`PlannerTaskReconcileInput`) is non-null exactly on a `reconciled` fact. Legacy has no `tasks` delete writer, so there is no tombstone form. Schema-level couplings (`dependentSchemas`; every property is required, so each applies to every payload): (1) `topicKey` non-null => `topicKeyOversize` null; (2) `cause` other than `carryover` => `carryInput` null; (3) `cause` `reconciled` <=> `reconcileInput` non-null. The rule that only the carry SOURCE (never the inserted child) carries `carryInput` is a producer rule JSON Schema cannot see.
data class PlannerTaskStateChangedPayload(
    val userId: String, // required
    val taskId: String, // required
    val programDayId: String, // required
    val cause: PlannerFactCause, // required
    val subjectKey: String?, // required, nullable
    val topicKey: String?, // required, nullable
    val topicKeyOversize: TextDigestOrNull, // required
    val type: String, // required
    val title: TextDigest, // required
    val targetQuestions: Long?, // required, nullable
    val status: String, // required
    val carriedFromTaskId: String?, // required, nullable
    val carryCount: Long, // required
    val sortOrder: Long, // required
    val completedAt: String?, // required, nullable
    val cancelNote: TextDigestOrNull, // required
    val createdAt: String, // required
    val updatedAt: String, // required
    val rowSha256: String, // required
    val carryInput: PlannerTaskCarryInput, // required
    val reconcileInput: PlannerTaskReconcileInput // required
)

// The inputs `decideTaskCarry` really used for the carried source task (T4, T10), so `LegacyCarryDecision` replays bit-exactly without a progress read: `completedQuestions` = the value legacy used (`questionCounts.get(id) ?? 0`; 0 when no progress read was made), `carryCountBefore` = the source's `carry_count` before the write, `targetQuestionsBefore` = its `target_questions` before the write. `null` on every fact that is not the source-task fact of a carry.
data class PlannerTaskCarryInput(
    val completedQuestions: Long, // required
    val carryCountBefore: Long, // required
    val targetQuestionsBefore: Long? // required, nullable
)

// The input the reconcile decision really used (T4, T10 `LegacyReconcileDecision`): `progressTotal` = `counts.get(id) ?? 0`. `null` on every fact that is not a `reconciled` fact.
data class PlannerTaskReconcileInput(
    val progressTotal: Long // required
)

// EventEnvelope narrowed to the `assessment.attempt.completed` fact in the strict enriched new-producer shape (as `assessment.exam.changed` v1: lineage + aggregate identity + a REQUIRED `aggregateVersion`). The envelope MAJOR is pinned to this contract's x-contract.version (1). The envelope stays open (tolerant reader); the payload is closed. Every envelope string is bounded so the whole envelope is bounded.
data class AssessmentAttemptCompletedEvent(
    val eventId: String, // required
    val type: AssessmentAttemptCompletedEventType, // required
    val version: String, // required
    val occurredAt: String, // required
    val traceId: String, // required
    val producer: String, // required
    val payload: AssessmentAttemptCompletedPayload, // required
    val correlationId: String, // required
    val causationId: String?, // required, nullable
    val aggregateType: AssessmentAttemptCompletedAggregateType, // required
    val aggregateId: String, // required
    val aggregateVersion: Long, // required
    val traceparent: String? = null, // optional
    val tracestate: String? = null // optional
)

// Discriminant literal for this event contract — the semantic fact 'one attempt was submitted and graded'.
enum class AssessmentAttemptCompletedEventType(val wireValue: String) {
    AssessmentAttemptCompleted("assessment.attempt.completed");

    companion object {
        fun fromWire(value: String): AssessmentAttemptCompletedEventType =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown AssessmentAttemptCompletedEventType wire value: $value")
    }
}

// The aggregate kind: one Assessment attempt.
enum class AssessmentAttemptCompletedAggregateType(val wireValue: String) {
    AssessmentAttempt("assessment_attempt");

    companion object {
        fun fromWire(value: String): AssessmentAttemptCompletedAggregateType =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown AssessmentAttemptCompletedAggregateType wire value: $value")
    }
}

// The deterministic per-question grade (T6): `CORRECT` iff the selected option is the keyed option, `BLANK` iff nothing was selected, else `WRONG`.
enum class AssessmentAttemptOutcome(val wireValue: String) {
    CORRECT("CORRECT"),
    WRONG("WRONG"),
    BLANK("BLANK");

    companion object {
        fun fromWire(value: String): AssessmentAttemptOutcome =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown AssessmentAttemptOutcome wire value: $value")
    }
}

// The graded tally of one Question Bank subject of the attempt (T6).
data class AssessmentAttemptCompletedSection(
    val subject: QuestionBankSubject, // required
    val correct: Long, // required
    val wrong: Long, // required
    val blank: Long, // required
    val net: Double // required
)

// One graded attempt question: its pinned question version and outcome ONLY (T6 payload bound). No selected option, no key, no content hash, no concept ids.
data class AssessmentAttemptCompletedQuestion(
    val questionVersionId: String, // required
    val outcome: AssessmentAttemptOutcome // required
)

// The CLOSED, bounded payload of one graded attempt.
data class AssessmentAttemptCompletedPayload(
    val attemptId: String, // required
    val userId: String, // required
    val preparationId: String, // required
    val examVersionId: String, // required
    val scoringPolicyId: String, // required
    val completedAt: String, // required
    val sections: List<AssessmentAttemptCompletedSection>, // required
    val questions: List<AssessmentAttemptCompletedQuestion> // required
)

// One tool invocation as sent to an owner Command. Every field is required.
data class AiToolInvocation(
    val toolName: String, // required
    val toolVersion: Long, // required
    val operationId: String, // required
    val scope: AiToolInvocationScope, // required
    val args: Any?, // required
    val confirmation: AiToolInvocationConfirmation // required
)

// The server-derived scope of the invocation: the authenticated learner and, when resolved, the Preparation. Both keys are required; `preparationId` is `null` when no Preparation is resolved.
data class AiToolInvocationScope(
    val userId: String, // required
    val preparationId: String? // required, nullable
)

// `confirm_required` (default, D-W10-10): the owner is called only after a confirmation by the same principal. `suggest_only`: the proposal is shown and the owner is never called.
enum class AiToolConfirmationMode(val wireValue: String) {
    ConfirmRequired("confirm_required"),
    SuggestOnly("suggest_only");

    companion object {
        fun fromWire(value: String): AiToolConfirmationMode =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown AiToolConfirmationMode wire value: $value")
    }
}

// The confirmation record. An invocation the gateway EXECUTES has `mode: confirm_required` and a non-null `confirmedAt` (`isExecutableAiToolInvocation`); a `suggest_only` invocation is never executed.
data class AiToolInvocationConfirmation(
    val mode: AiToolConfirmationMode, // required
    val confirmedAt: String? // required, nullable
)

// The LEARNER-FACING view of one QuestionVersion (Content Delivery, Node). CLOSED at every level. Carries the question exactly as a learner may see it BEFORE answering: the stem, the options {id, text} in the stored order, the difficulty, the measured concept ids and the rationale only when its release policy is ALWAYS (decision T7). Never the answer key, rubric, unreleased rationale or any correctness marker.
data class LearnerQuestionArtifact(
    val questionVersionId: String, // required
    val subject: QuestionBankSubject, // required
    val stem: String, // required
    val options: List<QuestionBankPublishedOption>, // required
    val difficulty: String?, // required, nullable
    val conceptIds: List<String>, // required
    val releasedRationale: String? // required, nullable
)

// The question as Assessment (Spring) serves it inside an attempt: the learner-safe content pinned by its content hash plus the attempt metadata (question id, publish sequence, release policy — whether post-answer feedback may later be released from the secure plane). CLOSED at every level; no answer-key, rubric or correctness field.
data class AttemptServingQuestionSnapshot(
    val questionVersionId: String, // required
    val questionId: String, // required
    val publishSequence: Long, // required
    val contentHash: String, // required
    val subject: QuestionBankSubject, // required
    val stem: String, // required
    val options: List<QuestionBankPublishedOption>, // required
    val difficulty: String?, // required, nullable
    val conceptIds: List<String>, // required
    val rationaleReleasePolicy: QuestionBankRationaleReleasePolicy // required
)

// SECURE PLANE ONLY (Assessment grading; server-only, never public, never sent to a browser): the answer key, the rubric and both rationales of one QuestionVersion, pinned by its content hash. Derived only by the Question Bank deriver from the secure DataSource (decision T6).
data class SecureGradingArtifact(
    val questionVersionId: String, // required
    val contentHash: String, // required
    val rationaleReleasePolicy: QuestionBankRationaleReleasePolicy, // required
    val answerKey: SecureGradingAnswerKey, // required
    val rubric: Any?, // required
    val releasedRationale: String?, // required, nullable
    val unreleasedRationale: String? // required, nullable
)

// `question_version_secret.answer_key`: the id of the correct option (one of the version's option ids).
data class SecureGradingAnswerKey(
    val correctOptionId: String // required
)

// The learner-safe projection of one published Knowledge Engine `assessment` block (decision D3: `correct_answer` stays in the KE block body; learners get this ALLOW-LIST projection only). Allowed: the block identity and version, the stem, the option texts in the authored order, `measured_lo` and the difficulty, and the block's outgoing edges of the learner edge types. Everything else in the open block body is dropped — `correct_answer`, `answer_rationale`, solution references (`worked_example`), distractor metadata, any per-option correctness marker — and `misconception` edges (which tie a distractor to the misconception it encodes) are dropped too. CLOSED at every level.
data class KeAssessmentLearnerProjection(
    val blockId: String, // required
    val blockType: String, // required
    val version: String, // required
    val stem: String, // required
    val options: List<KeAssessmentLearnerOption>, // required
    val measuredLo: String?, // required, nullable
    val difficulty: String?, // required, nullable
    val edges: List<KeAssessmentLearnerEdge> // required
)

// One learner-visible option text — no correctness marker can exist here.
data class KeAssessmentLearnerOption(
    val text: String // required
)

// One outgoing learner edge of the assessment block.
data class KeAssessmentLearnerEdge(
    val edgeType: KeAssessmentLearnerEdgeType, // required
    val toId: String // required
)

// The KE edge types a learner projection keeps — an allow-list of the ratified Core types (Content Spec §3.3). `misconception` is never kept (it encodes which option is a distractor); `contradicts` and `formulaOf` are not assessment learner edges.
enum class KeAssessmentLearnerEdgeType(val wireValue: String) {
    Requires("requires"),
    RelatedTo("relatedTo"),
    Elaborates("elaborates"),
    ExampleOf("exampleOf");

    companion object {
        fun fromWire(value: String): KeAssessmentLearnerEdgeType =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown KeAssessmentLearnerEdgeType wire value: $value")
    }
}

// The delivery projection version of every Wave 6 KE delivery body (T9). A different projection is a new version string, never a silent change.
enum class KeDeliveryProjectionVersion(val wireValue: String) {
    KeDeliveryV1("ke-delivery-v1");

    companion object {
        fun fromWire(value: String): KeDeliveryProjectionVersion =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown KeDeliveryProjectionVersion wire value: $value")
    }
}

// The delivery body of ONE KE ContentVersion: EXACTLY ONE of the four closed kind bodies. The kind is the enclosing response's `artifactKind`; only the two verbatim bodies (concept, fact_node) carry their own `kind` discriminant, the block and page bodies are told apart by their closed key sets. The `properties` below are the union of the four shapes (so every language target renders one flat record whose fields are optional); the `oneOf` is the authoritative rule — a body missing a field of its shape, mixing shapes, or carrying any undeclared key is rejected.
data class KeDeliveryBody(
    val kind: KeArtifactKind? = null, // optional
    val artifactId: String? = null, // optional
    val canonicalName: String? = null, // optional
    val shortDefinition: String? = null, // optional
    val subject: KeSubject? = null, // optional
    val aliases: List<String>? = null, // optional
    val redirectToConceptId: String? = null, // optional, nullable
    val conceptId: String? = null, // optional
    val volatilityTier: KeVolatilityTier? = null, // optional
    val version: String? = null, // optional
    val canonicalValue: String? = null, // optional
    val type: String? = null, // optional
    val body: Any? = null, // optional
    val blocks: List<KeDeliveryResolvedBlock>? = null // optional
)

// The delivery body of a published block. CLOSED; every field required; no `kind` member (the enclosing response carries `artifactKind: block`). The block identity (`artifactId`), version and publish sequence are carried by the enclosing response / artifact (`KeGetContentVersionDeliveryResponse`), not repeated here.
data class KeDeliveryBlockBody(
    val type: String, // required
    val body: Any? // required
)

// The delivery body of a published page: its ordered RESOLVED block-CV set, frozen when the owner route answered (C7: a tracking pin resolves at fetch time). CLOSED; every field required; no `kind` member (the enclosing response carries `artifactKind: page`).
data class KeDeliveryPageBody(
    val blocks: List<KeDeliveryResolvedBlock> // required
)

// One page composition pin resolved to the block ContentVersion it delivers (W6-K `PageBlockResolver`): pinned → the unique block CV whose `legacy_semver` equals `blockVersion` (ambiguity fails closed); tracking → the block CV with the max `publish_sequence` within the pin's MAJOR (Content_Specification §9.4), failing closed when that CV is older than the pin; missing → fails closed (no delivery body). CLOSED.
data class KeDeliveryResolvedBlock(
    val blockId: String, // required
    val blockVersion: String, // required
    val resolutionMode: KeResolutionMode, // required
    val contentVersionId: String, // required
    val position: Long // required
)

// The manifest format discriminant.
enum class DeliveryManifestVersion(val wireValue: String) {
    ContentDeliveryManifestV1("content-delivery.manifest.v1");

    companion object {
        fun fromWire(value: String): DeliveryManifestVersion =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown DeliveryManifestVersion wire value: $value")
    }
}

// The pointer (`CURRENT.json`) format discriminant.
enum class DeliveryPointerVersion(val wireValue: String) {
    ContentDeliveryPointerV1("content-delivery.pointer.v1");

    companion object {
        fun fromWire(value: String): DeliveryPointerVersion =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown DeliveryPointerVersion wire value: $value")
    }
}

// The artifact kinds of a generation. `catalog`, `topic`, `secure_game_pool` come from the study-content baseline (g0, carried forward by every later generation); `ke_content_version` and `learner_question` are materialized from the Spring publication stream (W6-M).
enum class DeliveryArtifactKind(val wireValue: String) {
    Catalog("catalog"),
    Topic("topic"),
    SecureGamePool("secure_game_pool"),
    KeContentVersion("ke_content_version"),
    LearnerQuestion("learner_question");

    companion object {
        fun fromWire(value: String): DeliveryArtifactKind =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown DeliveryArtifactKind wire value: $value")
    }
}

// `public` — servable by the public delivery routes and stored under `artifacts/`; `secure` — server-only, stored under `secure/`, answered 404 by every public route (never 403, T6). Fixed per kind (see DeliveryManifestEntry): `secure_game_pool` and `learner_question` are always `secure` (D-W6-13); the other kinds always `public`.
enum class DeliveryVisibility(val wireValue: String) {
    Public_("public"),
    Secure("secure");

    companion object {
        fun fromWire(value: String): DeliveryVisibility =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown DeliveryVisibility wire value: $value")
    }
}

// `STUDY_CONTENT_BASELINE` — g0, built from @kpss/study-content (fixed `createdAt` 1970-01-01T00:00:00.000Z so it is reproducible); `MATERIALIZED` — sealed by the materializer from the publication stream (wall-clock `createdAt`).
enum class DeliveryManifestOrigin(val wireValue: String) {
    STUDYCONTENTBASELINE("STUDY_CONTENT_BASELINE"),
    MATERIALIZED("MATERIALIZED");

    companion object {
        fun fromWire(value: String): DeliveryManifestOrigin =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown DeliveryManifestOrigin wire value: $value")
    }
}

// `READY` — DELIVERY_READY (T5): fetched from the owner, hash-verified, leak-scan clean and (for a page) closed over its resolved blocks; only a READY public entry is ever served. `HELD` — recorded but never served (a per-artifact `publishSequence` gap, a page waiting for a block, or an owner answer NOT_DELIVERABLE), with `heldReason`.
enum class DeliveryEntryStatus(val wireValue: String) {
    READY("READY"),
    HELD("HELD");

    companion object {
        fun fromWire(value: String): DeliveryEntryStatus =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown DeliveryEntryStatus wire value: $value")
    }
}

// The sealed manifest of ONE generation (`manifest.json`). Immutable once sealed; `manifestKey = sha256(JCS(this object))`. `entries` is sorted ascending by (`artifactKind`, `logicalKey`) as UTF-16 code units and holds at most one entry per (`artifactKind`, `logicalKey`); every `artifactKey` it names (READY, or HELD with a key) is present in the generation directory under the folder its `visibility` selects.
data class DeliveryManifest(
    val manifestVersion: DeliveryManifestVersion, // required
    val generationSequence: Long, // required
    val parentManifestKey: String?, // required, nullable
    val createdAt: String, // required
    val origin: DeliveryManifestOrigin, // required
    val sources: DeliveryManifestSources, // required
    val entries: List<DeliveryManifestEntry> // required
)

// Where the generation's content came from. CLOSED; both fields required.
data class DeliveryManifestSources(
    val studyContentRevision: String?, // required, nullable
    val backbone: Any? // required
)

// The per-event-type keyset cursor of the materializer: event type → the last consumed `(appendXid, eventId)`. Keys are exactly the subscribed event types (C19 exact-type subscription); a type not consumed yet is absent.
class DeliveryBackboneCursors

// One `platform_event_backbone` keyset position `(append_xid, event_id)` (the `KeBackboneReader` order). CLOSED.
data class DeliveryBackboneCursor(
    val appendXid: String, // required
    val eventId: String // required
)

// One artifact of a generation. CLOSED; every field required. Schema-level rules (the `if`/`then`/`else` below and in `dependentSchemas`): VISIBILITY — `artifactKind` ∈ {`secure_game_pool`, `learner_question`} ⇒ `visibility: "secure"` (D-W6-13); `artifactKind` ∈ {`catalog`, `topic`, `ke_content_version`} ⇒ `visibility: "public"`. KEY + PROVENANCE per kind — `catalog`: `logicalKey: "catalog"`; `secure_game_pool`: `logicalKey: "secure_game_pool"`; `topic`: `logicalKey` = the topic slug (= the artifact's `slug`); these three baseline kinds carry `sourceVersionId`, `sourcePublishSequence`, `sourceContentHash` and `projectionVersion` = `null`. `ke_content_version`: `logicalKey` = `sourceVersionId` = the ContentVersion id, `sourcePublishSequence` / `sourceContentHash` = the event payload's `publishSequence` / `contentHash`, `projectionVersion: "ke-delivery-v1"`. `learner_question`: `logicalKey` = `sourceVersionId` = the QuestionVersion id, `sourcePublishSequence` / `sourceContentHash` from the event payload, `projectionVersion: null`. STATUS — `READY` ⇒ `artifactKey` is a key and `heldReason` is `null`; `HELD` ⇒ `heldReason` is a non-empty reason and `artifactKey` names the withheld verified bytes, or is `null` when nothing deliverable exists (an owner answer NOT_DELIVERABLE). The `logicalKey = sourceVersionId` equality and the entry sort order are enforced by the runtime predicates (packages/contracts/src/content-delivery-contracts.ts).
data class DeliveryManifestEntry(
    val artifactKind: DeliveryArtifactKind, // required
    val logicalKey: String, // required
    val visibility: DeliveryVisibility, // required
    val artifactKey: String?, // required, nullable
    val sourceVersionId: String?, // required, nullable
    val sourcePublishSequence: Long?, // required, nullable
    val sourceContentHash: String?, // required, nullable
    val projectionVersion: String?, // required, nullable
    val status: DeliveryEntryStatus, // required
    val heldReason: String? // required, nullable
)

// The Class-B pointer `<root>/CURRENT.json`: which sealed generation content-api serves. Swapped by write-temp + atomic rename (W6-A writer); rollback re-points to a re-verified earlier generation and sets `pinned` (T8); the materializer refuses to seal while `pinned` until `unpin`. CLOSED; every field required.
data class DeliveryPointer(
    val pointerVersion: DeliveryPointerVersion, // required
    val generationSequence: Long, // required
    val manifestKey: String, // required
    val previousManifestKey: String?, // required, nullable
    val pinned: Boolean, // required
    val switchedAt: String, // required
    val reason: String // required
)

// The legacy content version exactly as `/v1/content/version` answered it at HEAD (`getContentVersion()`); `revision` is kept unchanged (D-W6-8) and is never a cache key (C8). The additive `generationId` is NOT stored here: content-api adds it at serve time from the served generation. CLOSED.
data class DeliveryContentVersion(
    val version: String, // required
    val revision: String, // required
    val totalQuestions: Long, // required
    val totalTopics: Long // required
)

// The public catalog artifact (`artifactKind: catalog`, one per generation): the study-content catalog (`getCatalog()`, subjects in curriculum order, topics in lesson order) plus the legacy content version. `/v1/content/version`, `/v1/content/catalog`, `/v1/subjects`, `/v1/subjects/:slug/topics`, `/v1/meta`'s `contentVersion` and the internal-game scope label are derived from it alone. Learner-safe: no answer, prompt or item text. CLOSED.
data class DeliveryCatalogArtifact(
    val contentVersion: DeliveryContentVersion, // required
    val totalItems: Long, // required
    val totalTopics: Long, // required
    val subjects: List<DeliveryCatalogSubject> // required
)

// One catalog subject. CLOSED.
data class DeliveryCatalogSubject(
    val slug: String, // required
    val label: String, // required
    val itemCount: Long, // required
    val topics: List<DeliveryCatalogTopic> // required
)

// One catalog topic summary. CLOSED.
data class DeliveryCatalogTopic(
    val slug: String, // required
    val title: String, // required
    val itemCount: Long // required
)

// The public topic-outline artifact (`artifactKind: topic`, one per playable lesson, `logicalKey` = `slug`): exactly the `/v1/topics/:slug` body. Sections pass through the explicit `{step, title, rule}` allow-list — never a challenge, an answer or a why-wrong text. CLOSED.
data class DeliveryTopicArtifact(
    val slug: String, // required
    val title: String, // required
    val subjectSlug: String, // required
    val subjectLabel: String, // required
    val itemCount: Long, // required
    val sections: List<DeliveryTopicSection> // required
)

// One lesson section outline. CLOSED.
data class DeliveryTopicSection(
    val step: Long, // required
    val title: String, // required
    val rule: String // required
)

// SERVER-ONLY (`artifactKind: secure_game_pool`, `logicalKey: secure_game_pool`, stored under `secure/`, answered 404 by every public route). The internal-game question pool in EXACT `getQuestionPool()` order, so `materializeRun` / `filterByScope` reproduce the legacy internal-game payload byte for byte (T7). EXEMPT from the learner key ban: it holds the authoritative answers game-api grades with. CLOSED.
data class DeliverySecureGamePoolArtifact(
    val items: List<DeliveryGamePoolItem> // required
)

// One study-content pool item (`@kpss/study-content` `ItemCandidate`), verbatim. SERVER-ONLY. CLOSED.
data class DeliveryGamePoolItem(
    val id: String, // required
    val subjectSlug: String, // required
    val subjectLabel: String, // required
    val topicSlug: String, // required
    val topicTitle: String, // required
    val sectionTitle: String, // required
    val prompt: String, // required
    val correct: String, // required
    val distractors: List<String>, // required
    val shape: DeliveryGamePoolAnswerShape, // required
    val explanation: DeliveryGamePoolExplanation // required
)

// `AnswerShape` of a pool item.
enum class DeliveryGamePoolAnswerShape(val wireValue: String) {
    Metin("metin"),
    Sayi("sayi"),
    Yil("yil"),
    Tarih("tarih");

    companion object {
        fun fromWire(value: String): DeliveryGamePoolAnswerShape =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown DeliveryGamePoolAnswerShape wire value: $value")
    }
}

// `ItemExplanation` of a pool item. SERVER-ONLY. CLOSED.
data class DeliveryGamePoolExplanation(
    val kind: DeliveryGamePoolExplanationKind, // required
    val text: String // required
)

// `ItemExplanation.kind`.
enum class DeliveryGamePoolExplanationKind(val wireValue: String) {
    Kural("kural"),
    Hata("hata");

    companion object {
        fun fromWire(value: String): DeliveryGamePoolExplanationKind =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown DeliveryGamePoolExplanationKind wire value: $value")
    }
}

// The public `ke_content_version` artifact (`logicalKey` = the ContentVersion id): EXACTLY the knowledgeEngine.getContentVersionDelivery v1 response, stored verbatim (its artifact key = sha256(JCS(response))). Learner-safe by the ke-delivery-v1 projection.
data class KeContentVersionDeliveryArtifact(
    val contentVersionId: String, // required
    val artifactKind: KeArtifactKind, // required
    val artifactId: String, // required
    val publishSequence: Long, // required
    val contentHash: String, // required
    val deliveryProjectionVersion: KeDeliveryProjectionVersion, // required
    val deliveryBody: KeDeliveryBody, // required
    val deliveryHash: String, // required
    val resolvedBlocks: List<KeDeliveryResolvedBlock> // required
)

// The `learner_question` artifact (`logicalKey` = the QuestionVersion id): EXACTLY the questionBank.getLearnerQuestionArtifact v1 response, stored verbatim. SERVER-ONLY in Wave 6 (D-W6-13): always `visibility: secure`, stored under `secure/`, no public route serves it. It still carries no answer key (learner key ban applies).
data class LearnerQuestionDeliveryArtifact(
    val questionVersionId: String, // required
    val questionId: String, // required
    val publishSequence: Long, // required
    val rationaleReleasePolicy: QuestionBankRationaleReleasePolicy, // required
    val contentHash: String, // required
    val artifact: LearnerQuestionArtifact // required
)

// The closed list of scoring rule kinds (= the V022 CHECK). `NET_WRONG_PENALTY`: per section `net = correct - wrong / wrongAnswersPerDeduction` (blank = 0), exact at `netScale`. A new kind is a new contract version.
enum class ExamScoringRuleKind(val wireValue: String) {
    NETWRONGPENALTY("NET_WRONG_PENALTY");

    companion object {
        fun fromWire(value: String): ExamScoringRuleKind =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown ExamScoringRuleKind wire value: $value")
    }
}

// One immutable scoring policy. CLOSED: a field added later is a deliberate contract change (a new versioned file). The cross-field rules JSON Schema cannot express — `policyHash` equals the hash of the content and `id` equals the deterministic identity — are checked by the hand-written predicates (`hasExamScoringPolicyIntegrity`) and by the Spring record (W9-K).
data class ExamScoringPolicy(
    val id: String, // required
    val examVersionId: String, // required
    val ruleKind: ExamScoringRuleKind, // required
    val wrongAnswersPerDeduction: Long, // required
    val netScale: Long, // required
    val policyHash: String, // required
    val provenance: String // required
)

// The attempt state (= the V021 `attempt.status` CHECK). `STARTED`: selections may still be recorded or replaced; `SUBMITTED`: graded, immutable.
enum class AssessmentAttemptStatus(val wireValue: String) {
    STARTED("STARTED"),
    SUBMITTED("SUBMITTED");

    companion object {
        fun fromWire(value: String): AssessmentAttemptStatus =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown AssessmentAttemptStatus wire value: $value")
    }
}

// Where a stored result comes from (= the V021 `assessment_result.origin` CHECK): a graded Spring attempt, or one legacy exams-api deneme migrated as a baseline (never a fabricated attempt).
enum class AssessmentResultOrigin(val wireValue: String) {
    SPRINGATTEMPT("SPRING_ATTEMPT"),
    MIGRATIONBASELINE("MIGRATION_BASELINE");

    companion object {
        fun fromWire(value: String): AssessmentResultOrigin =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown AssessmentResultOrigin wire value: $value")
    }
}

// How a result section maps onto the Curriculum (= the V021 `result_section.mapping_status` CHECK, D-W9-4): `MAPPED` (a legacy subject id resolved through Curriculum v1 `legacy_subject_id`), `UNMAPPED` (kept verbatim, no invented mapping), `NOT_APPLICABLE` (a Spring attempt section, keyed by its Question Bank subject).
enum class AssessmentSectionMappingStatus(val wireValue: String) {
    MAPPED("MAPPED"),
    UNMAPPED("UNMAPPED"),
    NOTAPPLICABLE("NOT_APPLICABLE");

    companion object {
        fun fromWire(value: String): AssessmentSectionMappingStatus =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown AssessmentSectionMappingStatus wire value: $value")
    }
}

// One question of an attempt at its position: the pinned learner-safe snapshot exactly as Question Bank derived it (`AttemptServingQuestionSnapshot`, closed, no key).
data class LearnerAttemptQuestion(
    val position: Long, // required
    val snapshot: AttemptServingQuestionSnapshot // required
)

// The learner's own current selection for one question of the attempt (`attempt_answer`). Never a correctness marker.
data class LearnerAttemptResponse(
    val questionVersionId: String, // required
    val selectedOptionId: String? // required, nullable
)

// One attempt as its owner sees it: the questions in position order and the selections recorded so far (a question with no row is unanswered). Identical before and after submit apart from `status`: the graded outcome is `LearnerResultView`, the answer key never appears.
data class LearnerAttemptView(
    val attemptId: String, // required
    val status: AssessmentAttemptStatus, // required
    val questions: List<LearnerAttemptQuestion>, // required
    val responses: List<LearnerAttemptResponse> // required
)

// The graded tally of one Question Bank subject of a submitted attempt (T6).
data class LearnerResultSection(
    val subject: QuestionBankSubject, // required
    val rightCount: Long, // required
    val wrongCount: Long, // required
    val blankCount: Long, // required
    val net: Double // required
)

// The graded result of one SUBMITTED attempt: per-subject tallies only. No per-question outcome, no key, no scoring-policy field (D-W9-8, T10).
data class LearnerResultView(
    val attemptId: String, // required
    val submittedAt: String, // required
    val sections: List<LearnerResultSection> // required
)

// One section of a stored result (`result_section`): a Spring attempt section (keyed by its Question Bank subject, `NOT_APPLICABLE`) or a migrated legacy subject result (keyed by the legacy `subject_id` verbatim, `MAPPED` / `UNMAPPED`).
data class HistoricalResultSection(
    val sectionKey: String, // required
    val curriculumSubjectId: String?, // required, nullable
    val mappingStatus: AssessmentSectionMappingStatus, // required
    val rightCount: Long, // required
    val wrongCount: Long, // required
    val blankCount: Long, // required
    val net: Double // required
)

// One stored result of the learner (`assessment_result` + its sections). Topic rows, `note`, timestamps, provenance columns and the scoring-policy pin stay server-side.
data class HistoricalResultView(
    val id: String, // required
    val origin: AssessmentResultOrigin, // required
    val resultDate: String, // required
    val name: String, // required
    val publisher: String?, // required, nullable
    val type: String?, // required, nullable
    val totalQuestions: Long, // required
    val sections: List<HistoricalResultSection> // required
)

// Start an attempt (D-W9-6): an explicit ordered list of pinned question versions supplied by the BFF. The user and Preparation are server-derived (JWT `sub` → the baseline Preparation, D-W9-7); no selector exists.
data class StartAttemptRequest(
    val questionVersionIds: List<String> // required
)

// Record (or replace, before submit) the learner's selection for one attempt question; the attempt and question are path parameters.
data class RecordAnswerRequest(
    val selectedOptionId: String? // required, nullable
)

// Expected answer shape of a game item (matches hand-written `AnswerShape`).
enum class RealtimeGameAnswerShape(val wireValue: String) {
    Yil("yil"),
    Tarih("tarih"),
    Sayi("sayi"),
    Metin("metin");

    companion object {
        fun fromWire(value: String): RealtimeGameAnswerShape =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown RealtimeGameAnswerShape wire value: $value")
    }
}

// Server-computed verdict for the learner's already-locked submission (`right` | `wrong` | `timeout`). Never names the correct option.
enum class RealtimeGameAnswerVerdict(val wireValue: String) {
    Right("right"),
    Wrong("wrong"),
    Timeout("timeout");

    companion object {
        fun fromWire(value: String): RealtimeGameAnswerVerdict =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown RealtimeGameAnswerVerdict wire value: $value")
    }
}

// Finalization progress reported to the client (§RT23): `pending_confirmation` is never reported as confirmed.
enum class RealtimeGameFinalizeState(val wireValue: String) {
    PendingConfirmation("pending_confirmation"),
    Confirmed("confirmed"),
    Rejected("rejected");

    companion object {
        fun fromWire(value: String): RealtimeGameFinalizeState =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown RealtimeGameFinalizeState wire value: $value")
    }
}

// Typed terminal outcome on session termination (D-W12-7, D-W12-8, D-W12-17, D-W12-18).
enum class RealtimeGameTerminationOutcome(val wireValue: String) {
    Finished("finished"),
    Expired("expired"),
    SafeTerminated("safe-terminated"),
    IdentityMismatch("identity-mismatch"),
    StartRejected("start-rejected"),
    Overloaded("overloaded"),
    Draining("draining"),
    ProtocolError("protocol-error");

    companion object {
        fun fromWire(value: String): RealtimeGameTerminationOutcome =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown RealtimeGameTerminationOutcome wire value: $value")
    }
}

// Server-only live session state stored in a §RT22 Class-C checkpoint.
enum class RealtimeGameCheckpointStatus(val wireValue: String) {
    Active("active"),
    Finalizing("finalizing"),
    SafeTerminated("safe-terminated"),
    Finished("finished"),
    Expired("expired");

    companion object {
        fun fromWire(value: String): RealtimeGameCheckpointStatus =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown RealtimeGameCheckpointStatus wire value: $value")
    }
}

// Session start parameters inside `hello` (CLOSED). Mode and scope match Game Core (`gameCore.finalizeSession`).
data class RealtimeGameHelloStart(
    val mode: GameCoreGameMode, // required
    val scope: GameCoreFinalizeScope // required
)

// Client -> server initial handshake to start a new realtime session (D-W12-7). Bearer travels ONLY in `token`, never in the WebSocket URL.
data class RealtimeGameHelloMessage(
    val type: String, // required
    val token: String, // required
    val start: RealtimeGameHelloStart // required
)

// Client -> server reconnect handshake to rebind an existing realtime session (D-W12-7, §RT22). Verified `sub` must match the checkpoint's owner.
data class RealtimeGameResumeMessage(
    val type: String, // required
    val token: String, // required
    val sessionId: String, // required
    val resumeToken: String // required
)

// Client -> server submission for the current question item (D-W12-7). `choiceIndex` is `null` for a timeout.
data class RealtimeGameAnswerMessage(
    val type: String, // required
    val itemId: String, // required
    val choiceIndex: Long?, // required, nullable
    val clientSeq: Long // required
)

// Client -> server explicit leave notification (D-W12-7).
data class RealtimeGameLeaveMessage(
    val type: String // required
)

// Client -> server keepalive ping (D-W12-7).
data class RealtimeGamePingMessage(
    val type: String // required
)

// Server -> client handshake acknowledgement (D-W12-7). Never echoes `sub`.
data class RealtimeGameWelcomeMessage(
    val type: String, // required
    val sessionId: String, // required
    val resumeToken: String, // required
    val expiresAt: String, // required
    val itemCount: Long // required
)

// Client-visible question item delivered in `question` (D-W12-7). Carries NO answer key, NO correct index, and NO explanation.
data class RealtimeGameQuestionItem(
    val itemId: String, // required
    val questionId: String? = null, // optional
    val subjectSlug: String, // required
    val subjectLabel: String, // required
    val topicSlug: String, // required
    val topicTitle: String, // required
    val sectionTitle: String, // required
    val prompt: String, // required
    val options: List<String>, // required
    val shape: RealtimeGameAnswerShape, // required
    val timeLimitMs: Long, // required
    val href: String // required
)

// Server -> client question prompt (D-W12-7). `item` never carries an answer key.
data class RealtimeGameQuestionMessage(
    val type: String, // required
    val index: Long, // required
    val item: RealtimeGameQuestionItem // required
)

// Server -> client advisory feedback for an already-accepted answer (D-W12-7). Never exposes the correct option index/id or explanation; durable score is authoritative only after Game Core finalize (§RT6/§RT23).
data class RealtimeGameAnswerResultMessage(
    val type: String, // required
    val itemId: String, // required
    val verdict: RealtimeGameAnswerVerdict, // required
    val points: Long, // required
    val comboAfter: Long, // required
    val advisory: Boolean // required
)

// Server -> client finalization lifecycle update (D-W12-7, §RT23).
data class RealtimeGameFinalizeStatusMessage(
    val type: String, // required
    val state: RealtimeGameFinalizeState // required
)

// Server -> client session termination notice (D-W12-7).
data class RealtimeGameTerminatedMessage(
    val type: String, // required
    val outcome: RealtimeGameTerminationOutcome // required
)

// Server -> client non-fatal or pre-termination error frame (D-W12-7).
data class RealtimeGameErrorMessage(
    val type: String, // required
    val code: String, // required
    val message: String // required
)

// Server -> client keepalive response (D-W12-7).
data class RealtimeGamePongMessage(
    val type: String // required
)

// SERVER-ONLY session item stored inside `RealtimeGameCheckpoint`. Exempt from the client learner key ban: carries `correctIndex` so a rebound node can compute advisory live feedback.
data class RealtimeGameServerItem(
    val itemId: String, // required
    val questionId: String? = null, // optional
    val subjectSlug: String, // required
    val subjectLabel: String, // required
    val topicSlug: String, // required
    val topicTitle: String, // required
    val sectionTitle: String, // required
    val prompt: String, // required
    val options: List<String>, // required
    val correctIndex: Long, // required
    val shape: RealtimeGameAnswerShape, // required
    val timeLimitMs: Long, // required
    val href: String // required
)

// SERVER-ONLY (§RT22 Class C) active-session recovery checkpoint. Never sent to the client and never a durable Game Core result (§RT6). Exempt from the client learner key ban because it carries `userId`, `evidence`, and `items[].correctIndex`.
data class RealtimeGameCheckpoint(
    val sessionId: String, // required
    val userId: String, // required
    val mode: GameCoreGameMode, // required
    val scope: GameCoreFinalizeScope, // required
    val scopeLabel: String, // required
    val resumeTokenHash: String, // required
    val expiresAt: String, // required
    val checkpointedAt: String, // required
    val currentIndex: Long, // required
    val combo: Long, // required
    val score: Long, // required
    val items: List<RealtimeGameServerItem>, // required
    val evidence: GameCoreFinalizeEvidence, // required
    val status: RealtimeGameCheckpointStatus // required
)

data class SubmitSrReviewRequest(
    val srItemId: String, // required
    val result: SrReviewResult // required
)

data class SubmitSrReviewResponse(
    val srItemId: String, // required
    val stepBefore: Long, // required
    val stepAfter: Long, // required
    val statusAfter: SrStatusAfterReview, // required
    val nextReviewDate: String // required
)

// unuttum = forgot, kismen = partial, hatirladim = recalled.
enum class SrReviewResult(val wireValue: String) {
    Unuttum("unuttum"),
    Kismen("kismen"),
    Hatirladim("hatirladim");

    companion object {
        fun fromWire(value: String): SrReviewResult =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown SrReviewResult wire value: $value")
    }
}

// Item status after applying the review (a review never freezes an item).
enum class SrStatusAfterReview(val wireValue: String) {
    Aktif("aktif"),
    Kalici("kalici");

    companion object {
        fun fromWire(value: String): SrStatusAfterReview =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown SrStatusAfterReview wire value: $value")
    }
}

// The command result: the account's `standing` after the request is accepted (expected to be `pending_deletion`), echoed for read-your-writes (§R6). Accepting the request does NOT mean any data was deleted or that the deletion workflow finished.
data class RequestAccountDeletionResponse(
    val userId: String, // required
    val standing: AccountStandingState // required
)

// The account to suspend. Carries no credential, no admin-role string, and no Supabase-specific storage detail — only the target identity.
data class SuspendAccountRequest(
    val userId: String // required
)

// The command result: the target account's `standing` after suspension (expected to be `suspended`), echoed for read-your-writes (§R6).
data class SuspendAccountResponse(
    val userId: String, // required
    val standing: AccountStandingState // required
)

// The account to reactivate. Carries no credential, no admin-role string, and no Supabase-specific storage detail — only the target identity.
data class ReactivateAccountRequest(
    val userId: String // required
)

// The command result: the target account's `standing` after reactivation (expected to be `active`), echoed for read-your-writes (§R6).
data class ReactivateAccountResponse(
    val userId: String, // required
    val standing: AccountStandingState // required
)

// The ExamVersion to publish. `id` is supplied by the caller (deterministic-ID generation for a migration run, or freshly generated for a manually-authored version) rather than assigned by the command, so a migration slice can reproduce the same identity across restartable backfill attempts.
data class PublishExamVersionRequest(
    val id: String, // required
    val examDefinitionId: String, // required
    val sections: List<ExamVersionSection> // required
)

// The published ExamVersion, echoed in full for read-your-writes (§R6).
data class PublishExamVersionResponse(
    val examVersion: ExamVersion // required
)

// The CurriculumVersion to publish. `id` is caller-supplied (deterministic per §M13.2 for a migration run) so a restartable backfill can reproduce the same identity.
data class PublishCurriculumVersionRequest(
    val id: String, // required
    val subjects: List<CurriculumSubject> // required
)

// The published CurriculumVersion, echoed in full for read-your-writes (§R6).
data class PublishCurriculumVersionResponse(
    val curriculumVersion: CurriculumVersion // required
)

// The Preparation to create. `id` is caller-supplied so a `migration_baseline` backfill can reproduce the deterministic identity described in §M13.4 across restarts; a `user_created` Preparation supplies a freshly generated ID.
data class CreatePreparationRequest(
    val id: String, // required
    val userId: String, // required
    val examVersionId: String, // required
    val curriculumVersionId: String, // required
    val origin: PreparationOrigin // required
)

// The created Preparation, echoed in full for read-your-writes (§R6).
data class CreatePreparationResponse(
    val preparation: Preparation // required
)

// The new question: its caller-supplied identity, its subject, its two owners (fixed at creation; V017) and its first draft.
data class QuestionBankCreateQuestionRequest(
    val questionId: String, // required
    val subject: QuestionBankSubject, // required
    val unitOwnerId: String, // required
    val domainOwnerId: String, // required
    val draft: QuestionBankDraft // required
)

// The created question's authoring state, echoed for read-your-writes (§R6): status `draft`, latest revision 1.
data class QuestionBankCreateQuestionResponse(
    val questionId: String, // required
    val status: QuestionBankStatus, // required
    val latestRevision: Long // required
)

// One complete authoring draft (stored verbatim-normalized as one append-only `question_draft_revision.body`). AUTHORING PLANE ONLY: it holds the answer key, the rubric and the rationale. Rules JSON Schema cannot express (checked by the runtime predicate and the Spring domain): `correctOptionPosition` < the number of options; option texts pairwise distinct; and, checked by the Spring application at SUBMIT and again at PUBLISH (a draft in progress may still lack them): `conceptIds` non-empty (decision T9 — only a MIGRATION_BASELINE version may carry none) with every id USABLE per `knowledgeEngine.getConceptUsability`, and every exam mapping naming an ExamVersion (`examCatalog.getExamVersion`) one of whose `sections[].curriculumSubjectId` is the mapped subject (brief C14).
data class QuestionBankDraft(
    val stem: String, // required
    val options: List<QuestionBankDraftOption>, // required
    val correctOptionPosition: Long, // required
    val rubric: Any?, // required
    val rationale: String?, // required, nullable
    val rationaleReleasePolicy: QuestionBankRationaleReleasePolicy, // required
    val difficulty: String?, // required, nullable
    val conceptIds: List<String>, // required
    val examMappings: List<QuestionBankExamMapping> // required
)

// One authored answer option: its text only (no id, no correctness flag — the id is minted at publish, the key is `correctOptionPosition`).
data class QuestionBankDraftOption(
    val text: String // required
)

// One ID-only exam mapping (V017 `question_exam_mapping`, brief C14: there is no section key). CLOSED: it is also a field of the published event payload, so nothing else may ride along.
data class QuestionBankExamMapping(
    val examVersionId: String, // required
    val curriculumSubjectId: String // required
)

// The question subject — exactly the V017 `chk_question_subject` list (the five fixed KE subjects), in order.
enum class QuestionBankSubject(val wireValue: String) {
    Matematik("matematik"),
    Tarih("tarih"),
    Cografya("cografya"),
    Vatandaslik("vatandaslik"),
    Turkce("turkce");

    companion object {
        fun fromWire(value: String): QuestionBankSubject =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown QuestionBankSubject wire value: $value")
    }
}

// The question authoring status — exactly the V017 `chk_question_status` list: the KE content vocabulary plus `rejected` (the terminal outcome of a `reject` review). Transitions (W5-L): draft → review (submit); review → approved | draft | rejected (review approve / rework / reject); approved → published (publish); published → draft (revise: a new draft cycle — the published versions stay immutable and live).
enum class QuestionBankStatus(val wireValue: String) {
    Draft("draft"),
    Review("review"),
    Approved("approved"),
    Published("published"),
    Rejected("rejected"),
    Deprecated("deprecated"),
    Archived("archived");

    companion object {
        fun fromWire(value: String): QuestionBankStatus =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown QuestionBankStatus wire value: $value")
    }
}

// The difficulty vocabulary — exactly the V017 `chk_question_version_difficulty` list, in order. A nullable difficulty field restates these values inline plus `null`.
enum class QuestionBankDifficulty(val wireValue: String) {
    Kolay("kolay"),
    Orta("orta"),
    Zor("zor");

    companion object {
        fun fromWire(value: String): QuestionBankDifficulty =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown QuestionBankDifficulty wire value: $value")
    }
}

// When the rationale may reach a learner — exactly the V017 `chk_question_version_release_policy` list. Only ALWAYS releases it with the question itself (decision T7); AFTER_ANSWER / NEVER keep it in the secret table.
enum class QuestionBankRationaleReleasePolicy(val wireValue: String) {
    ALWAYS("ALWAYS"),
    AFTERANSWER("AFTER_ANSWER"),
    NEVER("NEVER");

    companion object {
        fun fromWire(value: String): QuestionBankRationaleReleasePolicy =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown QuestionBankRationaleReleasePolicy wire value: $value")
    }
}

// The closed typed failures of the five question-bank commands (every failure writes nothing). VALIDATION_FAILED — a malformed request or draft. QUESTION_NOT_FOUND — no such question. QUESTION_ALREADY_EXISTS — the create's `questionId` is taken. ROLE_NOT_GRANTED — the actor lacks the command's Question Bank role (author: create / revise / submit; reviewer: review; release_manager: publish) in the append-only role log. ILLEGAL_TRANSITION — the question's status does not allow the command. STALE_STATE — the request names a revision that is not the latest one, or a concurrent command moved the status first (compare-and-set lost). FOUR_EYES_VIOLATION — the reviewer authored the reviewed revision. REVIEW_APPROVAL_MISSING — publish found no `approve` review of the revision by someone other than its author (the W2-9 four-eyes-before-publish invariant). CONCEPT_NOT_USABLE — a concept id is not USABLE (or none was given for an AUTHORED question, T9). CONCEPT_USABILITY_UNAVAILABLE — the concept usability query is not ready (SHADOW_NOT_READY); nothing is treated as usable. EXAM_MAPPING_INVALID — an exam version is unknown or does not contain the mapped curriculum subject.
enum class QuestionBankCommandFailureCode(val wireValue: String) {
    VALIDATIONFAILED("VALIDATION_FAILED"),
    QUESTIONNOTFOUND("QUESTION_NOT_FOUND"),
    QUESTIONALREADYEXISTS("QUESTION_ALREADY_EXISTS"),
    ROLENOTGRANTED("ROLE_NOT_GRANTED"),
    ILLEGALTRANSITION("ILLEGAL_TRANSITION"),
    STALESTATE("STALE_STATE"),
    FOUREYESVIOLATION("FOUR_EYES_VIOLATION"),
    REVIEWAPPROVALMISSING("REVIEW_APPROVAL_MISSING"),
    CONCEPTNOTUSABLE("CONCEPT_NOT_USABLE"),
    CONCEPTUSABILITYUNAVAILABLE("CONCEPT_USABILITY_UNAVAILABLE"),
    EXAMMAPPINGINVALID("EXAM_MAPPING_INVALID");

    companion object {
        fun fromWire(value: String): QuestionBankCommandFailureCode =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown QuestionBankCommandFailureCode wire value: $value")
    }
}

// The question to revise, the revision the change is based on, and the complete new draft (a revision is never a patch).
data class QuestionBankReviseQuestionRequest(
    val questionId: String, // required
    val basedOnRevision: Long, // required
    val draft: QuestionBankDraft // required
)

// The question's authoring state after the revision: status `draft`, latest revision = basedOnRevision + 1.
data class QuestionBankReviseQuestionResponse(
    val questionId: String, // required
    val status: QuestionBankStatus, // required
    val latestRevision: Long // required
)

// The question and the revision being submitted (must be the latest, else STALE_STATE).
data class QuestionBankSubmitQuestionForReviewRequest(
    val questionId: String, // required
    val revision: Long // required
)

// The question's authoring state after the submit: status `review`.
data class QuestionBankSubmitQuestionForReviewResponse(
    val questionId: String, // required
    val status: QuestionBankStatus, // required
    val latestRevision: Long // required
)

// The question, the revision under review (must be the latest, else STALE_STATE), the outcome and an optional note.
data class QuestionBankReviewQuestionRequest(
    val questionId: String, // required
    val revision: Long, // required
    val outcome: QuestionBankReviewOutcome, // required
    val note: String? // required, nullable
)

// The recorded review and the question's status after it.
data class QuestionBankReviewQuestionResponse(
    val reviewId: String, // required
    val questionId: String, // required
    val revision: Long, // required
    val outcome: QuestionBankReviewOutcome, // required
    val status: QuestionBankStatus // required
)

// The KE review vocabulary — exactly the V017 `chk_question_review_outcome` list: approve → approved, rework → draft, reject → rejected.
enum class QuestionBankReviewOutcome(val wireValue: String) {
    Approve("approve"),
    Rework("rework"),
    Reject("reject");

    companion object {
        fun fromWire(value: String): QuestionBankReviewOutcome =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown QuestionBankReviewOutcome wire value: $value")
    }
}

// The question and the approved revision to publish (must be the latest, else STALE_STATE).
data class QuestionBankPublishQuestionRequest(
    val questionId: String, // required
    val revision: Long // required
)

// The minted QuestionVersion identity (learner-safe: no answer key) and the question's status after it (`published`).
data class QuestionBankPublishQuestionResponse(
    val questionVersionId: String, // required
    val questionId: String, // required
    val publishSequence: Long, // required
    val contentHash: String, // required
    val status: QuestionBankStatus // required
)

// The finalization command. On the wire the `{sessionId}` path segment must equal `sessionId`. CLOSED.
data class GameCoreFinalizeSessionRequest(
    val sessionId: String, // required
    val finalizationVersion: Long, // required
    val source: GameCoreFinalizeSessionSource, // required
    val evidence: GameCoreFinalizeEvidence, // required
    val requestedAt: String // required
)

// Where the finalization comes from. `user-finish` — the bearer-scoped user `/finish` route (evidence built by the server from the stored answers; today's scoring). `realtime-game` — a service caller of the internal route (the server re-scores the evidence in order from its stored items).
enum class GameCoreFinalizeSessionSource(val wireValue: String) {
    UserFinish("user-finish"),
    RealtimeGame("realtime-game");

    companion object {
        fun fromWire(value: String): GameCoreFinalizeSessionSource =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown GameCoreFinalizeSessionSource wire value: $value")
    }
}

// The evidence the finalization is computed from. Its canonical JSON (keys sorted recursively, array order preserved) is the input of `evidenceDigest`. CLOSED.
data class GameCoreFinalizeEvidence(
    val answers: List<GameCoreFinalizeEvidenceAnswer> // required
)

// One answer of the evidence. It carries the CHOICE only, never a correctness flag, points, combo or the answer key: correctness is recomputed by the server from its stored session items. CLOSED.
data class GameCoreFinalizeEvidenceAnswer(
    val itemId: String, // required
    val selectedIndex: Long?, // required, nullable
    val elapsedMs: Long // required
)

// `COMMITTED` — this call committed the finalization. `ALREADY_COMMITTED` — an earlier call committed the same `(finalizationVersion, evidenceDigest)` (or, user path only, a result written before migration 0002 exists); the stored result is returned and nothing is written.
enum class GameCoreFinalizeSessionStatus(val wireValue: String) {
    COMMITTED("COMMITTED"),
    ALREADYCOMMITTED("ALREADY_COMMITTED");

    companion object {
        fun fromWire(value: String): GameCoreFinalizeSessionStatus =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown GameCoreFinalizeSessionStatus wire value: $value")
    }
}

// The command result: the stored finalization and its server-computed result. CLOSED.
data class GameCoreFinalizeSessionResponse(
    val sessionId: String, // required
    val finalizationVersion: Long, // required
    val status: GameCoreFinalizeSessionStatus, // required
    val evidenceDigest: String, // required
    val result: GameCoreFinalizeResult // required
)

// The game mode (the hand-written `GameMode` of @kpss/contracts game.ts).
enum class GameCoreGameMode(val wireValue: String) {
    HizliTur("hizli-tur");

    companion object {
        fun fromWire(value: String): GameCoreGameMode =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown GameCoreGameMode wire value: $value")
    }
}

// The session scope kind (the discriminant of the hand-written `GameScope`).
enum class GameCoreScopeMode(val wireValue: String) {
    Karisik("karisik"),
    Ders("ders"),
    Konu("konu");

    companion object {
        fun fromWire(value: String): GameCoreScopeMode =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown GameCoreScopeMode wire value: $value")
    }
}

// The session scope, as stored on the session (`game_sessions.scope`): `karisik` carries no slug, `ders` carries `subjectSlug`, `konu` carries `subjectSlug` and `topicSlug` (the hand-written `GameScope` union). CLOSED.
data class GameCoreFinalizeScope(
    val mode: GameCoreScopeMode, // required
    val subjectSlug: String? = null, // optional
    val topicSlug: String? = null // optional
)

// The server-computed game result (the `game_results` row; field-for-field the hand-written `GameResultDto`). Never computed from client-supplied scores. CLOSED.
data class GameCoreFinalizeResult(
    val sessionId: String, // required
    val userId: String, // required
    val mode: GameCoreGameMode, // required
    val scope: GameCoreFinalizeScope, // required
    val correctCount: Long, // required
    val wrongCount: Long, // required
    val accuracy: Long, // required
    val bestCombo: Long, // required
    val basePoints: Long, // required
    val comboPoints: Long, // required
    val perfectBonus: Long, // required
    val totalScore: Long, // required
    val isPerfect: Boolean, // required
    val durationMs: Long, // required
    val createdAt: String // required
)

// The typed failures. `FINALIZATION_CONFLICT` (409) — a different evidence digest under the stored version, any other version after a commit, or (service path) a pre-0002 stored result; carries `storedVersion`. `SESSION_NOT_FOUND` (404) — no such session for the caller. `SESSION_NOT_FINALIZABLE` (409) — the session is `abandoned` or `expired`. `EVIDENCE_INVALID` (400) — the evidence names an item outside the session, repeats an `itemId`, or violates this schema; nothing is written.
enum class GameCoreFinalizeSessionFailureCode(val wireValue: String) {
    FINALIZATIONCONFLICT("FINALIZATION_CONFLICT"),
    SESSIONNOTFOUND("SESSION_NOT_FOUND"),
    SESSIONNOTFINALIZABLE("SESSION_NOT_FINALIZABLE"),
    EVIDENCEINVALID("EVIDENCE_INVALID");

    companion object {
        fun fromWire(value: String): GameCoreFinalizeSessionFailureCode =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown GameCoreFinalizeSessionFailureCode wire value: $value")
    }
}

// The typed failure detail of the command. `storedVersion` is present exactly when `code` is `FINALIZATION_CONFLICT`: the stored finalization version, or `null` when the stored result predates migration 0002 (no finalization row). CLOSED.
data class GameCoreFinalizeSessionFailure(
    val code: GameCoreFinalizeSessionFailureCode, // required
    val message: String, // required
    val storedVersion: Long? = null // optional, nullable
)

// Closed command request to reserve a realtime-owned session. Never carries `userId` (derived from verified Authorization Bearer, §RT14).
data class GameCoreReserveRealtimeSessionRequest(
    val reserveRequestId: String, // required
    val mode: GameCoreGameMode, // required
    val scope: GameCoreFinalizeScope // required
)

// SERVER-ONLY answer key projection for live advisory grading in `services/realtime-game/`. Never sent to a client; exempt from the learner key ban.
data class GameCoreReserveRealtimeSessionAnswerKey(
    val correctIndex: Long // required
)

// SERVER-ONLY reserved session item returned to `realtime-game`. Answer keys appear ONLY under `serverAnswerKey` (`x-visibility: server-only`); exempt from the learner key ban.
data class GameCoreReserveRealtimeSessionItem(
    val itemId: String, // required
    val questionId: String? = null, // optional
    val subjectSlug: String, // required
    val subjectLabel: String, // required
    val topicSlug: String, // required
    val topicTitle: String, // required
    val sectionTitle: String, // required
    val prompt: String, // required
    val options: List<String>, // required
    val shape: RealtimeGameAnswerShape, // required
    val timeLimitMs: Long, // required
    val href: String, // required
    val serverAnswerKey: GameCoreReserveRealtimeSessionAnswerKey // required
)

// Session-start projection returned by Game Core on reserve (201 created or 200 idempotent replay). CLOSED.
data class GameCoreReserveRealtimeSessionResponse(
    val sessionId: String, // required
    val expiresAt: String, // required
    val mode: GameCoreGameMode, // required
    val scope: GameCoreFinalizeScope, // required
    val scopeLabel: String, // required
    val items: List<GameCoreReserveRealtimeSessionItem> // required
)

// `RESERVE_CONFLICT` (409) — same `(userId, reserveRequestId)` reused with a different `mode` or `scope`. `RESERVE_INVALID` (400) — malformed request or forbidden `userId` field. `INSUFFICIENT_QUESTIONS` (400) — selected scope has fewer than the required items.
enum class GameCoreReserveRealtimeSessionFailureCode(val wireValue: String) {
    RESERVECONFLICT("RESERVE_CONFLICT"),
    RESERVEINVALID("RESERVE_INVALID"),
    INSUFFICIENTQUESTIONS("INSUFFICIENT_QUESTIONS");

    companion object {
        fun fromWire(value: String): GameCoreReserveRealtimeSessionFailureCode =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown GameCoreReserveRealtimeSessionFailureCode wire value: $value")
    }
}

// Typed failure detail for `gameCore.reserveRealtimeSession` v1. CLOSED.
data class GameCoreReserveRealtimeSessionFailure(
    val code: GameCoreReserveRealtimeSessionFailureCode, // required
    val message: String // required
)

// Query parameters. `today` defaults to the server's current date when omitted.
data class GetDueReviewsSummaryRequest(
    val today: String? = null // optional
)

data class GetDueReviewsSummaryResponse(
    val dueTodayCount: Long, // required
    val overdueCount: Long, // required
    val totalActiveCount: Long, // required
    val items: List<SrItem> // required
)

// The learner whose source slice is requested, plus the continuation cursor and page size. `userId` is accepted only from an authenticated internal service caller. `cursor` is opaque, versioned and bound to the same `userId` it was issued for: a cursor presented for a different learner, a malformed cursor or an unsupported cursor version is rejected with INVALID_CURSOR. Pagination is keyset (stable ascending `studySessionId`), never offset.
data class GetStudySessionSnapshotRequest(
    val userId: String, // required
    val cursor: String? = null, // optional
    val limit: Long? = null // optional
)

// One page of the learner's authoritative study sessions in ascending `studySessionId` order, with the stream sequence the page is consistent with. Every page of one complete snapshot carries the SAME `streamSequence`; a page whose sequence differs is never returned (SNAPSHOT_STALE instead).
data class GetStudySessionSnapshotResponse(
    val userId: String, // required
    val streamSequence: Long, // required
    val items: List<StudySessionSnapshotItem>, // required
    val nextCursor: String? // required, nullable
)

// The projection-relevant authoritative state of one existing study session — exactly the non-deleted `study.session.changed` payload state field set (`studySessionId`, `date`, `subjectId`, `topicId`, `questionCount`, `correct`, `wrong`, `blank`, `durationMin`) without the event-only `userId` / `deleted` fields. No task link, no free-text source, no preparation id.
data class StudySessionSnapshotItem(
    val studySessionId: String, // required
    val date: String, // required
    val subjectId: String, // required
    val topicId: String, // required
    val questionCount: Long, // required
    val correct: Long, // required
    val wrong: Long, // required
    val blank: Long, // required
    val durationMin: Long? // required, nullable
)

// The typed failures of this query, carried as the stable `code` of the repository's canonical error taxonomy (Node ServiceError detail code). `SNAPSHOT_STALE`: a continuation page was requested after the learner's stream sequence moved past the sequence the cursor was issued at — the snapshot is no longer a single consistent state; the caller MUST restart from the first page. `INVALID_CURSOR`: the cursor is malformed, of an unsupported version, or was issued for a different learner. Never a silent stitch of pages from different source states.
enum class GetStudySessionSnapshotFailureCode(val wireValue: String) {
    SNAPSHOTSTALE("SNAPSHOT_STALE"),
    INVALIDCURSOR("INVALID_CURSOR");

    companion object {
        fun fromWire(value: String): GetStudySessionSnapshotFailureCode =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown GetStudySessionSnapshotFailureCode wire value: $value")
    }
}

// The learner whose planner source slice is requested, plus the continuation cursor and page size. `userId` is accepted only from an authenticated internal service caller. `cursor` is opaque, versioned and bound to the same `userId` and the same W it was issued for: a cursor presented for a different learner, a malformed cursor or an unsupported cursor version is rejected with INVALID_CURSOR.
data class GetPlannerDaySnapshotRequest(
    val userId: String, // required
    val cursor: String? = null, // optional
    val limit: Long? = null // optional
)

// One page of the learner's authoritative program days in ascending `date` order, each with all of its tasks, with the stream sequence the page is consistent with. Every page of one complete snapshot carries the SAME `streamSequence`; a page whose sequence differs is never returned (SNAPSHOT_STALE instead).
data class GetPlannerDaySnapshotResponse(
    val userId: String, // required
    val streamSequence: Long, // required
    val days: List<PlannerDayState>, // required
    val nextCursor: String? // required, nullable
)

// The typed failures of this query, carried as the stable `code` of the repository's canonical error taxonomy (Node ServiceError detail code). `SNAPSHOT_STALE`: a continuation page was requested after the learner's planner stream sequence moved past the sequence the cursor was issued at — the snapshot is no longer a single consistent state; the caller MUST restart from the first page. `INVALID_CURSOR`: the cursor is malformed, of an unsupported version, or was issued for a different learner. Never a silent stitch of pages from different source states.
enum class GetPlannerDaySnapshotFailureCode(val wireValue: String) {
    SNAPSHOTSTALE("SNAPSHOT_STALE"),
    INVALIDCURSOR("INVALID_CURSOR");

    companion object {
        fun fromWire(value: String): GetPlannerDaySnapshotFailureCode =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown GetPlannerDaySnapshotFailureCode wire value: $value")
    }
}

// One baseline page request: an ascending uuid keyset cursor and the page size. CLOSED: no learner selector other than the keyset, no Preparation key, no client identity.
data class GetPlannerBaselineRequest(
    val afterUserId: String? = null, // optional
    val limit: Long // required
)

// One baseline page: learners in strictly ascending user id order (at most `limit`), each with its rows and stream positions, all read in ONE `REPEATABLE READ READ ONLY` transaction; `nextAfterUserId` is the cursor of the next page or `null` on the last page.
data class GetPlannerBaselineResponse(
    val learners: List<PlannerBaselineLearner>, // required
    val nextAfterUserId: String? // required, nullable
)

// One learner's legacy Planner state: every `program_days` and `tasks` row RAW and both stream positions, read in the same snapshot. No Preparation key anywhere (T8).
data class PlannerBaselineLearner(
    val userId: String, // required
    val plannerStreamPosition: Long, // required
    val plannerFactStreamPosition: Long, // required
    val days: List<PlannerBaselineProgramDay>, // required
    val tasks: List<PlannerBaselineTask> // required
)

// One `program_days` row: every column in its T22 type, free text raw plus digest, and the row's `rowSha256`. `noteDigest` / `editNoteDigest` are the T19 digests (`TextDigestOrNull`) of `note` / `editNote`, `null` iff the raw value is `null`: exactly the values the facts carry as `note` / `editNote`.
data class PlannerBaselineProgramDay(
    val programDayId: String, // required
    val dayDate: String, // required
    val dayNumber: Long, // required
    val phase: String, // required
    val isBuffer: Boolean, // required
    val isExamDay: Boolean, // required
    val isRestDay: Boolean, // required
    val note: String?, // required, nullable
    val noteDigest: TextDigestOrNull, // required
    val editNote: String?, // required, nullable
    val editNoteDigest: TextDigestOrNull, // required
    val editedAt: String?, // required, nullable
    val closedAt: String?, // required, nullable
    val createdAt: String, // required
    val updatedAt: String, // required
    val rowSha256: String // required
)

// One `tasks` row: every column in its T22 type, free text raw plus digest, the topic key in its T2 / T19 form, and the row's `rowSha256`. `titleDigest` (`TextDigest`) and `cancelNoteDigest` (`TextDigestOrNull`, `null` iff `cancelNote` is `null`) are the T19 digests of `title` / `cancelNote`: exactly the values the facts carry as `title` / `cancelNote`. `topicKeyOversize` (`TextDigestOrNull`) is the digest of a `topic_key` longer than 128 code points (then `topicKey` is `null`), else `null`.
data class PlannerBaselineTask(
    val taskId: String, // required
    val programDayId: String, // required
    val subjectKey: String?, // required, nullable
    val topicKey: String?, // required, nullable
    val topicKeyOversize: TextDigestOrNull, // required
    val type: String, // required
    val title: String, // required
    val titleDigest: TextDigest, // required
    val targetQuestions: Long?, // required, nullable
    val status: String, // required
    val carriedFromTaskId: String?, // required, nullable
    val carryCount: Long, // required
    val sortOrder: Long, // required
    val completedAt: String?, // required, nullable
    val cancelNote: String?, // required, nullable
    val cancelNoteDigest: TextDigestOrNull, // required
    val createdAt: String, // required
    val updatedAt: String, // required
    val rowSha256: String // required
)

// The learner whose exams source slice is requested, plus the continuation cursor and page size. `userId` is accepted only from an authenticated internal service caller. `cursor` is opaque, versioned and bound to the same `userId` and the same W it was issued for: a cursor presented for a different learner, a malformed cursor or an unsupported cursor version is rejected with INVALID_CURSOR.
data class GetAssessmentExamSnapshotRequest(
    val userId: String, // required
    val cursor: String? = null, // optional
    val limit: Long? = null // optional
)

// One page of the learner's authoritative live exams in snapshot order (`date` descending, `createdAt` descending, `examId` ascending), each with all of its subject results, with the stream sequence the page is consistent with. Every page of one complete snapshot carries the SAME `streamSequence`; a page whose sequence differs is never returned (SNAPSHOT_STALE instead).
data class GetAssessmentExamSnapshotResponse(
    val userId: String, // required
    val streamSequence: Long, // required
    val exams: List<AssessmentExamLiveState>, // required
    val nextCursor: String? // required, nullable
)

// The typed failures of this query, carried as the stable `code` of the repository's canonical error taxonomy (Node ServiceError detail code). `SNAPSHOT_STALE`: a continuation page was requested after the learner's exams stream sequence moved past the sequence the cursor was issued at — the snapshot is no longer a single consistent state; the caller MUST restart from the first page. `INVALID_CURSOR`: the cursor is malformed, of an unsupported version, or was issued for a different learner. Never a silent stitch of pages from different source states.
enum class GetAssessmentExamSnapshotFailureCode(val wireValue: String) {
    SNAPSHOTSTALE("SNAPSHOT_STALE"),
    INVALIDCURSOR("INVALID_CURSOR");

    companion object {
        fun fromWire(value: String): GetAssessmentExamSnapshotFailureCode =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown GetAssessmentExamSnapshotFailureCode wire value: $value")
    }
}

// One baseline page request: an ascending uuid keyset cursor and the page size. CLOSED: no user selector other than the keyset, no Preparation key, no client identity.
data class GetHistoricalResultsBaselineRequest(
    val afterUserId: String? = null, // optional
    val limit: Long // required
)

// One baseline page: users in strictly ascending user id order (at most `limit`), each with the full exam set and watermark, all read in ONE `REPEATABLE READ READ ONLY` transaction; `nextAfterUserId` is the cursor of the next page (the last user's id) or `null` on the last page.
data class GetHistoricalResultsBaselineResponse(
    val users: List<HistoricalBaselineUser>, // required
    val nextAfterUserId: String? // required, nullable
)

// One user of the baseline user set with the FULL exam set (possibly empty) and the source watermark, read in the same snapshot. No Preparation key.
data class HistoricalBaselineUser(
    val userId: String, // required
    val watermark: Long, // required
    val exams: List<HistoricalBaselineExam> // required
)

// One legacy `exams` row with all of its results: EXACTLY the T7 record members (the canonical hash input, `net` aside, which the hash encodes as a 2-fraction-digit string). Nullability follows the exams DDL.
data class HistoricalBaselineExam(
    val id: String, // required
    val userId: String, // required
    val date: String, // required
    val name: String, // required
    val publisher: String?, // required, nullable
    val note: String?, // required, nullable
    val type: String, // required
    val durationMin: Long?, // required, nullable
    val totalQuestions: Long, // required
    val createdAt: String, // required
    val updatedAt: String, // required
    val subjects: List<HistoricalBaselineSubjectResult>, // required
    val topics: List<HistoricalBaselineTopicResult> // required
)

// One `exam_subject_results` row: the legacy subject id verbatim, the counts and the RECORDED net. Row id, owner ids and timestamps are not carried.
data class HistoricalBaselineSubjectResult(
    val subjectId: String, // required
    val correct: Long, // required
    val wrong: Long, // required
    val blank: Long, // required
    val net: Double // required
)

// One `exam_topic_results` row: the legacy topic id verbatim and the counts (the legacy table has no net).
data class HistoricalBaselineTopicResult(
    val topicId: String, // required
    val correctCount: Long, // required
    val wrongCount: Long, // required
    val blankCount: Long // required
)

// The learner whose review-item source slice is requested, plus the continuation cursor and page size. `userId` is accepted only from an authenticated internal service caller. `cursor` is opaque, versioned and bound to the same `userId` and the same W it was issued for: a cursor presented for a different learner, a malformed cursor or an unsupported cursor version is rejected with INVALID_CURSOR.
data class GetReviewItemSnapshotRequest(
    val userId: String, // required
    val cursor: String? = null, // optional
    val limit: Long? = null // optional
)

// One page of the learner's authoritative live review items in snapshot order (`nextReviewDate` ascending, then `reviewItemId` ascending), with the review-item stream sequence the page is consistent with. Every page of one complete snapshot carries the SAME `streamSequence`; a page whose sequence differs is never returned (SNAPSHOT_STALE instead).
data class GetReviewItemSnapshotResponse(
    val userId: String, // required
    val streamSequence: Long, // required
    val reviewItems: List<ReviewItemLiveState>, // required
    val nextCursor: String? // required, nullable
)

// The typed failures of this query, carried as the stable `code` of the repository's canonical error taxonomy (Node ServiceError detail code). `SNAPSHOT_STALE`: a continuation page was requested after the learner's review-item stream sequence moved past the sequence the cursor was issued at — the snapshot is no longer a single consistent state; the caller MUST restart from the first page. `INVALID_CURSOR`: the cursor is malformed, of an unsupported version, or was issued for a different learner. Never a silent stitch of pages from different source states.
enum class GetReviewItemSnapshotFailureCode(val wireValue: String) {
    SNAPSHOTSTALE("SNAPSHOT_STALE"),
    INVALIDCURSOR("INVALID_CURSOR");

    companion object {
        fun fromWire(value: String): GetReviewItemSnapshotFailureCode =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown GetReviewItemSnapshotFailureCode wire value: $value")
    }
}

// One baseline page request: an ascending uuid keyset cursor and the page size. CLOSED: no learner selector other than the keyset, no Preparation key, no client identity.
data class GetLearningBaselineRequest(
    val afterUserId: String? = null, // optional
    val limit: Long // required
)

// One baseline page: learners in strictly ascending user id order (at most `limit`), each with its five legacy datasets and its stream watermark, all read in ONE `REPEATABLE READ READ ONLY` transaction; `nextAfterUserId` is the cursor of the next page or `null` on the last page.
data class GetLearningBaselineResponse(
    val learners: List<LearningBaselineLearner>, // required
    val nextAfterUserId: String? // required, nullable
)

// One learner's legacy Learning state: the five progress-api datasets RAW (free text included) and the three per-stream positions read in the same snapshot. No Preparation key anywhere (T8).
data class LearningBaselineLearner(
    val userId: String, // required
    val watermark: LearningBaselineWatermark, // required
    val studySessions: List<LearningBaselineStudySession>, // required
    val wrongAnswers: List<LearningBaselineWrongAnswer>, // required
    val srItems: List<LearningBaselineSrItem>, // required
    val srReviews: List<LearningBaselineSrReview>, // required
    val topicProgress: List<LearningBaselineTopicProgress> // required
)

// The learner's three per-stream positions read in the SAME snapshot as the rows (C5): 0 when the learner has no row on that stream yet. The Spring shadow's cursor base is `learningFactStream` (T4); the other two are provenance.
data class LearningBaselineWatermark(
    val studySessionStream: Long, // required
    val reviewItemStream: Long, // required
    val learningFactStream: Long // required
)

// One `study_sessions` row: every column in its T22 type, `source` raw.
data class LearningBaselineStudySession(
    val studySessionId: String, // required
    val date: String, // required
    val subjectId: String, // required
    val topicId: String, // required
    val taskId: String?, // required, nullable
    val questionCount: Long, // required
    val correct: Long, // required
    val wrong: Long, // required
    val blank: Long, // required
    val durationMin: Long?, // required, nullable
    val source: String?, // required, nullable
    val createdAt: String // required
)

// One `wrong_answers` row: every column in its T22 type, free text raw, `photo_path` reduced to `hasPhoto`, `tags` as PostgreSQL `to_jsonb(tags)` renders it.
data class LearningBaselineWrongAnswer(
    val wrongAnswerId: String, // required
    val subjectId: String, // required
    val topicId: String, // required
    val hasPhoto: Boolean, // required
    val source: String?, // required, nullable
    val difficulty: String, // required
    val mistakeReason: String, // required
    val correctReasoning: String, // required
    val tags: List<Any?>, // required
    val status: String, // required
    val consecutiveCorrect: Long, // required
    val examId: String?, // required, nullable
    val createdAt: String, // required
    val updatedAt: String // required
)

// One `sr_items` row: every column in its T22 type.
data class LearningBaselineSrItem(
    val reviewItemId: String, // required
    val refType: String, // required
    val topicId: String?, // required, nullable
    val wrongAnswerId: String?, // required, nullable
    val currentStep: Long, // required
    val nextReviewDate: String, // required
    val status: String, // required
    val lapseCount: Long, // required
    val createdAt: String, // required
    val updatedAt: String // required
)

// One `sr_reviews` row: every column in its T22 type.
data class LearningBaselineSrReview(
    val srReviewId: String, // required
    val reviewItemId: String, // required
    val result: String, // required
    val stepBefore: Long, // required
    val stepAfter: Long, // required
    val reviewedAt: String // required
)

// One `user_topic_progress` row: every column in its T22 type, `mastery_components` as its PostgreSQL `::text` rendering (T19: the exact bytes the fact digests), `mastery_input_version` (BIGINT) as decimal text so no value above 2^53 is rounded. `progressId`, `masteryInputVersion` and `updatedAt` are outside the canonical mirror form (T19, D-W7-14) but are returned raw like every other column.
data class LearningBaselineTopicProgress(
    val progressId: String, // required
    val topicKey: String, // required
    val isCompleted: Boolean, // required
    val masteryScore: Long, // required
    val masteryComponentsText: String?, // required, nullable
    val masteryCalculatedAt: String?, // required, nullable
    val masteryInputVersion: String, // required
    val createdAt: String, // required
    val updatedAt: String // required
)

// The learner whose insight source slice is requested, plus the continuation cursor and page size. `userId` is accepted only from an authenticated internal service caller. `cursor` is opaque, versioned and bound to the same `userId` and the same W it was issued for: a cursor presented for a different learner, a malformed cursor or an unsupported cursor version is rejected with INVALID_CURSOR.
data class GetInsightSnapshotRequest(
    val userId: String, // required
    val cursor: String? = null, // optional
    val limit: Long? = null // optional
)

// One page of the learner's authoritative insights (all statuses) in snapshot order (`createdAt` descending, then `insightId` ascending), with the insight stream sequence the page is consistent with. Every page of one complete snapshot carries the SAME `streamSequence`; a page whose sequence differs is never returned (SNAPSHOT_STALE instead).
data class GetInsightSnapshotResponse(
    val userId: String, // required
    val streamSequence: Long, // required
    val insights: List<InsightLiveState>, // required
    val nextCursor: String? // required, nullable
)

// The typed failures of this query, carried as the stable `code` of the repository's canonical error taxonomy (Node ServiceError detail code). `SNAPSHOT_STALE`: a continuation page was requested after the learner's insight stream sequence moved past the sequence the cursor was issued at — the snapshot is no longer a single consistent state; the caller MUST restart from the first page. `INVALID_CURSOR`: the cursor is malformed, of an unsupported version, or was issued for a different learner. Never a silent stitch of pages from different source states.
enum class GetInsightSnapshotFailureCode(val wireValue: String) {
    SNAPSHOTSTALE("SNAPSHOT_STALE"),
    INVALIDCURSOR("INVALID_CURSOR");

    companion object {
        fun fromWire(value: String): GetInsightSnapshotFailureCode =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown GetInsightSnapshotFailureCode wire value: $value")
    }
}

// The ExamVersion to fetch.
data class GetExamVersionRequest(
    val id: String // required
)

// The requested ExamVersion.
data class GetExamVersionResponse(
    val examVersion: ExamVersion // required
)

// The CurriculumVersion to fetch.
data class GetCurriculumVersionRequest(
    val id: String // required
)

// The requested CurriculumVersion.
data class GetCurriculumVersionResponse(
    val curriculumVersion: CurriculumVersion // required
)

// The Preparation to fetch.
data class GetPreparationRequest(
    val id: String // required
)

// The requested Preparation.
data class GetPreparationResponse(
    val preparation: Preparation // required
)

// Deliberately carries NO field. The subject of the query is the authenticated caller — the verified end-user principal (`sub`), established by the runtime's authentication, never by a client-supplied value. There is no user identifier, owner identifier, token or selector here, so there is no impersonation surface and nothing a caller could spoof. The object is deliberately CLOSED (`additionalProperties: false`): it is an EXACT-EMPTY request, so ANY property — not merely a banned name — makes it invalid. This is an explicit, narrow exception to the repository's open-schema (tolerant-reader) default, justified by the security invariant that a selected-Preparation request carries no client-controlled selector; a future field here is a deliberate contract change, never an additive one.
class GetSelectedPreparationRequest

// The caller's selected Preparation, in the one accepted canonical Preparation representation (shared/preparation.v1.json) — its pinned `examVersionId` / `curriculumVersionId` travel with it. A caller with no resolvable selected Preparation does NOT receive a success: the query fails closed with GetSelectedPreparationFailureCode.
data class GetSelectedPreparationResponse(
    val preparation: Preparation // required
)

// The typed failure of this query, carried as the stable `code` of the repository's canonical error taxonomy (Spring PlatformException / ApiError; Node ServiceError detail code) under the `NOT_FOUND` category. `NO_SELECTED_PREPARATION`: the caller has no resolvable selected Preparation (no pointer, or a pointer that does not target a Preparation the caller owns). Never an empty success, never a deterministic-baseline / first / newest Preparation fallback.
enum class GetSelectedPreparationFailureCode(val wireValue: String) {
    NOSELECTEDPREPARATION("NO_SELECTED_PREPARATION");

    companion object {
        fun fromWire(value: String): GetSelectedPreparationFailureCode =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown GetSelectedPreparationFailureCode wire value: $value")
    }
}

// The learner whose migrated baseline Preparation is requested. `userId` is accepted ONLY from an authenticated, allowlisted internal workload (never from a browser, an end-user token or a forwarded identity header). No other field selects or filters the answer: a consumer cannot ask for 'the selected', 'the newest' or a specific Preparation through this query.
data class GetMigratedBaselinePreparationRequest(
    val userId: String // required
)

// The identity and provenance of the learner's migrated baseline Preparation — nothing else. It deliberately carries no full Preparation, no selected pointer, no ExamVersion/CurriculumVersion pins, no timestamps and no migration metadata: the consumer needs the attribution key and proof that it is the baseline, no more. A consumer that later needs pins reads them through an owner contract, not from this response.
data class GetMigratedBaselinePreparationResponse(
    val userId: String, // required
    val preparationId: String, // required
    val origin: MigratedBaselinePreparationOrigin // required
)

// The provenance discriminant, constrained to exactly `migration_baseline` (the `migration_baseline` value of preparation.v1 PreparationOrigin). A `user_created` Preparation is unrepresentable in this response: this query can never return one.
enum class MigratedBaselinePreparationOrigin(val wireValue: String) {
    MigrationBaseline("migration_baseline");

    companion object {
        fun fromWire(value: String): MigratedBaselinePreparationOrigin =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown MigratedBaselinePreparationOrigin wire value: $value")
    }
}

// The typed failures of this query, carried as the stable `code` of the repository's canonical error taxonomy (Spring PlatformException / ApiError; Node ServiceError detail code). `NO_MIGRATED_BASELINE_PREPARATION` (NOT_FOUND): the authoritative migration state proves there is no migrated baseline for this user — never a fallback to the selected, oldest, newest or any other Preparation, never a deterministic-id calculation. `MIGRATION_BASELINE_INTEGRITY_VIOLATION` (CONFLICT): the persisted Preparation / migration records contradict the §M13.4 invariants (a missing or disagreeing compatibility record, a non-baseline target, more than one baseline, or provenance that does not match the accepted baseline definition) — fail closed: the caller MUST NOT retry as if transient and MUST NOT pick a candidate. A malformed `userId` and authentication/authorization failures are NOT contract failure codes: they use the shared VALIDATION and auth taxonomy.
enum class GetMigratedBaselinePreparationFailureCode(val wireValue: String) {
    NOMIGRATEDBASELINEPREPARATION("NO_MIGRATED_BASELINE_PREPARATION"),
    MIGRATIONBASELINEINTEGRITYVIOLATION("MIGRATION_BASELINE_INTEGRITY_VIOLATION");

    companion object {
        fun fromWire(value: String): GetMigratedBaselinePreparationFailureCode =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown GetMigratedBaselinePreparationFailureCode wire value: $value")
    }
}

// The learner whose materialization eligibility is requested. `userId` is accepted ONLY from an authenticated, allowlisted internal workload (never from a browser, an end-user token or a forwarded identity header). No other field selects, filters or widens the answer.
data class GetMaterializationEligibilityRequest(
    val userId: String // required
)

// The one positive fact: this learner MAY be materialized. It is returned ONLY when the owner's policy classifies the learner's authoritative standing as materializable; every other situation is a typed failure, never `eligible: false`. It deliberately carries no standing, no statusVersion, no timestamps and no metadata.
data class GetMaterializationEligibilityResponse(
    val userId: String, // required
    val eligible: Boolean // required
)

// The typed failures of this query, carried as the stable `code` of the repository's canonical error taxonomy (Spring PlatformException / ApiError; Node ServiceError detail code). `MATERIALIZATION_NOT_ELIGIBLE` (CONFLICT): the authoritative standing is one the owner policy does not allow to be materialized (today: pending_deletion and terminated — the deletion tombstone is set); it does NOT reveal which. The caller MUST NOT materialize, backfill or resurrect, and MUST NOT retry as if transient. `MATERIALIZATION_ELIGIBILITY_NOT_ESTABLISHED` (NOT_FOUND): the owner holds NO authoritative standing for this learner (never initialized, or unknown) — fail closed; it does NOT assert that the learner does not exist or is not deleted, and the owner never creates or infers one. The caller MUST NOT materialize; it may re-ask later, after Account Lifecycle has established a standing. A malformed `userId` and authentication / authorization failures are NOT contract failure codes: they use the shared VALIDATION and auth taxonomy.
enum class GetMaterializationEligibilityFailureCode(val wireValue: String) {
    MATERIALIZATIONNOTELIGIBLE("MATERIALIZATION_NOT_ELIGIBLE"),
    MATERIALIZATIONELIGIBILITYNOTESTABLISHED("MATERIALIZATION_ELIGIBILITY_NOT_ESTABLISHED");

    companion object {
        fun fromWire(value: String): GetMaterializationEligibilityFailureCode =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown GetMaterializationEligibilityFailureCode wire value: $value")
    }
}

// The learner whose home read model is requested. `userId` is accepted only from an authenticated internal service caller (the BFF, after it authenticated the session). The Preparation is NOT a request field: read-api resolves the learner's selected Preparation itself (§R5.2) — a caller can never point the read at another Preparation.
data class GetLearnerHomeRequest(
    val userId: String // required
)

// The learner's home read model for ONE Preparation (§R5.2 — never an aggregate across Preparations) with its freshness metadata (§R7): the projection version, the composition instant, the TRT calendar date the tiles were computed for, and per source the applied watermark and stream state.
data class GetLearnerHomeResponse(
    val userId: String, // required
    val preparationId: Any?, // required
    val projectionVersion: Long, // required
    val asOf: String, // required
    val today: String, // required
    val sources: List<LearnerHomeSourceFreshness>, // required
    val tiles: LearnerHomeTiles // required
)

// The ordered projection sources a LearnerHome tile is composed from — exactly the read-api source names (`services/read-api/src/projection/*-source.ts`).
enum class LearnerHomeSourceName(val wireValue: String) {
    ProgressStudySessions("progress.study_sessions"),
    PlannerDays("planner.days"),
    AssessmentExams("assessment.exams"),
    ProgressReviewItems("progress.review_items"),
    AnalyticsInsights("analytics.insights");

    companion object {
        fun fromWire(value: String): LearnerHomeSourceName =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown LearnerHomeSourceName wire value: $value")
    }
}

// The learner's stream state of one source in read-api (`projection_checkpoints.stream_state`). WARMING: no baseline applied yet — the dependent tiles are `warming` (§R5.1). LIVE: applied in order. GAP / QUARANTINED: the last applied state is served (a last-known projection, §R5.1) while the stream reconciles.
enum class LearnerHomeStreamState(val wireValue: String) {
    WARMING("WARMING"),
    LIVE("LIVE"),
    GAP("GAP"),
    QUARANTINED("QUARANTINED");

    companion object {
        fun fromWire(value: String): LearnerHomeStreamState =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown LearnerHomeStreamState wire value: $value")
    }
}

// The freshness of one source for this learner (§R7).
data class LearnerHomeSourceFreshness(
    val source: LearnerHomeSourceName, // required
    val watermark: Long, // required
    val streamState: LearnerHomeStreamState // required
)

// `ready`: the tile carries its `value`. `warming`: a source the tile depends on is WARMING (or the Preparation is not yet resolved) — the tile carries no value and the caller shows a warming state or its own fallback (§R5.1).
enum class LearnerHomeTileStatus(val wireValue: String) {
    Ready("ready"),
    Warming("warming");

    companion object {
        fun fromWire(value: String): LearnerHomeTileStatus =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown LearnerHomeTileStatus wire value: $value")
    }
}

// The `ready` branch of every tile: `status` is `ready` and `value` is present (its shape is the enclosing tile's `value`).
data class LearnerHomeReadyTile(
    val status: String, // required
    val value: Any? // required
)

// The `warming` branch of every tile: `status` is `warming` and there is NO `value` (never a guess).
data class LearnerHomeWarmingTile(
    val status: String // required
)

// One task of today's program day (dashboard `DashboardTask`).
data class LearnerHomeTask(
    val id: String, // required
    val title: String, // required
    val type: PlannerTaskType, // required
    val status: PlannerTaskStatus // required
)

// The program has not started yet: its first day lies `startsInDays` (>= 1) days after `today` (dashboard `ProgramStartInfo`).
data class LearnerHomeProgramStart(
    val startsInDays: Long, // required
    val startDate: String // required
)

// The week window `today-7 .. today-1` (dashboard `WeekSummary`): task totals and questions target from the planner days of the window, questions answered from the study sessions of the window. `reviewsDone` / `reviewsDue` mirror the canonical daily formula, which derives both as 0.
data class LearnerHomeWeekSummary(
    val tasksCompleted: Long, // required
    val tasksTotal: Long, // required
    val tasksCarried: Long, // required
    val questionsActual: Long, // required
    val questionsTarget: Long, // required
    val reviewsDone: Long, // required
    val reviewsDue: Long // required
)

// One due review item of the 'forgetting risk' tile. The display label is NOT carried: the BFF renders it from `topicId` with the static curriculum catalog exactly as the fan-out does (`<subject> · <topic>`, or a generic label when the key is unknown or null).
data class LearnerHomeAtRiskTopic(
    val id: String, // required
    val topicId: String? // required, nullable
)

// The total net of the latest exam and of the one before it (dashboard `ExamTrend`; newest first by exam date, then creation instant).
data class LearnerHomeExamTrend(
    val latestNet: Double, // required
    val previousNet: Double? // required, nullable
)

// The insight strip: the first `aktif` insight by severity (kritik > uyari > bilgi), then most recent (dashboard `ActiveInsight`).
data class LearnerHomeActiveInsight(
    val id: String, // required
    val title: String, // required
    val body: String, // required
    val severity: InsightSeverity // required
)

// Today's tasks (empty when today has no program day). Sources: planner.days.
data class LearnerHomeTodayTasksTile(
    val status: LearnerHomeTileStatus, // required
    val value: List<LearnerHomeTask>? = null // optional
)

// The not-yet-started program notice; `null` when the program has started or has no day. Sources: planner.days.
data class LearnerHomeProgramStartTile(
    val status: LearnerHomeTileStatus, // required
    val value: Any? = null // optional
)

// The week summary; `null` when the window has neither a planned task nor a questions target. Sources: planner.days, progress.study_sessions.
data class LearnerHomeWeekSummaryTile(
    val status: LearnerHomeTileStatus, // required
    val value: Any? = null // optional
)

// The first 3 due review items (`nextReviewDate <= today`, earliest first). Sources: progress.review_items.
data class LearnerHomeAtRiskTopicsTile(
    val status: LearnerHomeTileStatus, // required
    val value: List<LearnerHomeAtRiskTopic>? = null // optional
)

// The number of due review items, each counted ONCE. Sources: progress.review_items.
data class LearnerHomeReviewQueueCountTile(
    val status: LearnerHomeTileStatus, // required
    val value: Long? = null // optional
)

// The exam trend; `null` when the learner has no exam. Sources: assessment.exams.
data class LearnerHomeExamTrendTile(
    val status: LearnerHomeTileStatus, // required
    val value: Any? = null // optional
)

// The insight strip; `null` when the learner has no `aktif` insight. Sources: analytics.insights.
data class LearnerHomeActiveInsightTile(
    val status: LearnerHomeTileStatus, // required
    val value: Any? = null // optional
)

// Today's discipline score (0–100), or `null` on a neutral day or a day without planned tasks. Sources: planner.days, progress.study_sessions.
data class LearnerHomeDisciplineScoreTile(
    val status: LearnerHomeTileStatus, // required
    val value: Long? = null // optional, nullable
)

// The streak ending today (neutral days are transparent, an inactive non-neutral day breaks it). Sources: planner.days, progress.study_sessions.
data class LearnerHomeStreakTile(
    val status: LearnerHomeTileStatus, // required
    val value: Long? = null // optional
)

// Every dashboard tile of the read model; each is `{ status: 'ready', value }` or `{ status: 'warming' }`.
data class LearnerHomeTiles(
    val todayTasks: LearnerHomeTodayTasksTile, // required
    val programStart: LearnerHomeProgramStartTile, // required
    val weekSummary: LearnerHomeWeekSummaryTile, // required
    val atRiskTopics: LearnerHomeAtRiskTopicsTile, // required
    val reviewQueueCount: LearnerHomeReviewQueueCountTile, // required
    val examTrend: LearnerHomeExamTrendTile, // required
    val activeInsight: LearnerHomeActiveInsightTile, // required
    val disciplineScore: LearnerHomeDisciplineScoreTile, // required
    val streak: LearnerHomeStreakTile // required
)

// The learner whose AI learner context is requested. `userId` is accepted only from the authenticated internal caller `ai-api`. The Preparation is NOT a request field: read-api resolves the learner's selected Preparation itself (§R5.2) — a caller can never point the read at another Preparation. CLOSED: no other selector.
data class GetAiLearnerContextRequest(
    val userId: String // required
)

// The learner's AI learner context for ONE Preparation (§R5.2 — never an aggregate across Preparations) with its freshness metadata (§R7). `status` is `warming` exactly when the Preparation is not yet resolved (`preparationId` null) or any source is still WARMING; then NO data field is present (never a guess) and the caller falls back to its owner Queries. `status` is `ready` exactly when the Preparation is resolved and no source is warming; then `dueReviewsCount`, `todayProgram` and `recentExams` are present and `todayActivity` / `studySummary` are present unless W10-P left them out of v1 (§7). `sources` lists every `AiLearnerContextSourceName` exactly once, in that enum's order (a predicate-level rule: `isGetAiLearnerContextResponse`).
data class GetAiLearnerContextResponse(
    val status: String, // required
    val preparationId: String?, // required, nullable
    val projectionVersion: Long, // required
    val today: String, // required
    val sources: List<AiLearnerContextSourceFreshness>, // required
    val todayActivity: AiLearnerContextTodayActivity? = null, // optional
    val studySummary: AiLearnerContextStudySummary? = null, // optional
    val dueReviewsCount: Long? = null, // optional
    val todayProgram: AiLearnerContextTodayProgram? = null, // optional
    val recentExams: List<AiLearnerContextExam>? = null // optional
)

// The ordered L4 sources the AI learner context is composed from — exactly the read-api source names (`services/read-api/src/projection/*-source.ts`) of the tables it reads (the insight source is not read).
enum class AiLearnerContextSourceName(val wireValue: String) {
    ProgressStudySessions("progress.study_sessions"),
    PlannerDays("planner.days"),
    AssessmentExams("assessment.exams"),
    ProgressReviewItems("progress.review_items");

    companion object {
        fun fromWire(value: String): AiLearnerContextSourceName =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown AiLearnerContextSourceName wire value: $value")
    }
}

// The freshness of one source for this learner, mapped from `projection_checkpoints.stream_state`: `LIVE` → `fresh`; `GAP` / `QUARANTINED` → `stale` (the last applied state is served, §R5.1); `WARMING` → `warming` (no baseline applied yet).
enum class AiLearnerContextFreshness(val wireValue: String) {
    Fresh("fresh"),
    Stale("stale"),
    Warming("warming");

    companion object {
        fun fromWire(value: String): AiLearnerContextFreshness =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown AiLearnerContextFreshness wire value: $value")
    }
}

// The freshness of one source for this learner (§R7), read in the same snapshot as the data.
data class AiLearnerContextSourceFreshness(
    val source: AiLearnerContextSourceName, // required
    val watermark: Long, // required
    val freshness: AiLearnerContextFreshness // required
)

// Today's study activity — the legacy `todayQuestions` / `todayStudyMinutes` of progress `ai-context` (sums over the learner's sessions dated `today`, same rounding).
data class AiLearnerContextTodayActivity(
    val questions: Long, // required
    val studyMinutes: Long // required
)

// The legacy recent study summary of progress `ai-context`: ALL-TIME sums over every session of the learner (no date window), labelled `periodDays: 14` exactly as Core labels them (D-W10-19). `successRatePercentage` is derived by the consumer, not carried.
data class AiLearnerContextStudySummary(
    val periodDays: Long, // required
    val totalQuestions: Long, // required
    val correct: Long, // required
    val wrong: Long, // required
    val blank: Long, // required
    val studyMinutes: Long // required
)

// Today's program day (legacy planner today read): `dayNumber` null, `isRestDay` false and no task when the learner has no program day dated `today`.
data class AiLearnerContextTodayProgram(
    val dayNumber: Long?, // required, nullable
    val isRestDay: Boolean, // required
    val tasks: List<AiLearnerContextTask> // required
)

// One task of today's program day. The title is the ONLY free text of this contract.
data class AiLearnerContextTask(
    val title: String, // required
    val subjectKey: String?, // required, nullable
    val status: String // required
)

// One recent practice exam: type, date and net only (L4 holds no exam name or duration, D-W10-15).
data class AiLearnerContextExam(
    val examDate: String, // required
    val examType: String, // required
    val totalNet: Double // required
)

// The page position and size. Nothing names a learner: the query enumerates; it never answers for one specific user.
data class GetLegacyLearnerStateEvidenceRequest(
    val afterUserId: String? = null, // optional
    val limit: Long? = null // optional
)

// One page of learner-state evidence from ONE owner.
data class GetLegacyLearnerStateEvidenceResponse(
    val owner: LegacyLearnerStateOwner, // required
    val learners: List<LegacyLearnerStateEvidence>, // required
    val nextAfterUserId: String? // required, nullable
)

// One learner and the labels of the owner's datasets that hold at least one of that learner's rows. Nothing else — no row, no count, no timestamp.
data class LegacyLearnerStateEvidence(
    val userId: String, // required
    val datasets: List<LegacyLearnerStateDataset> // required
)

// The responding legacy owner: `progress` (progress-api: USER_TOPIC_PROGRESS, STUDY_SESSIONS, WRONG_ANSWERS, SR_ITEMS, SR_REVIEWS), `planner` (planner-api: PROGRAM_DAYS, TASKS), `assessment` (exams-api: EXAMS, EXAM_SUBJECT_RESULTS, EXAM_TOPIC_RESULTS).
enum class LegacyLearnerStateOwner(val wireValue: String) {
    Progress("progress"),
    Planner("planner"),
    Assessment("assessment");

    companion object {
        fun fromWire(value: String): LegacyLearnerStateOwner =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown LegacyLearnerStateOwner wire value: $value")
    }
}

// The legacy datasets whose rows PROVE a learner has KPSS learner-state — exactly the Spring `LegacyLearnerStateDataset` enum (platform-preparation), in its order. Deliberately NOT here: auth.users / profiles (an account, not a learner), settings / preferences, derived insights / daily metrics and content tables.
enum class LegacyLearnerStateDataset(val wireValue: String) {
    USERTOPICPROGRESS("USER_TOPIC_PROGRESS"),
    STUDYSESSIONS("STUDY_SESSIONS"),
    WRONGANSWERS("WRONG_ANSWERS"),
    SRITEMS("SR_ITEMS"),
    SRREVIEWS("SR_REVIEWS"),
    PROGRAMDAYS("PROGRAM_DAYS"),
    TASKS("TASKS"),
    EXAMS("EXAMS"),
    EXAMSUBJECTRESULTS("EXAM_SUBJECT_RESULTS"),
    EXAMTOPICRESULTS("EXAM_TOPIC_RESULTS");

    companion object {
        fun fromWire(value: String): LegacyLearnerStateDataset =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown LegacyLearnerStateDataset wire value: $value")
    }
}

// The page position. First page: omit `watermark` and `cursor` — the exporter fixes W and returns it. Every following page: pass the `watermark` of the first page AND the previous page's `nextCursor`. A `cursor` without a `watermark`, or a cursor issued for another watermark, is `INVALID_CURSOR`; a watermark the source can no longer serve consistently is `SNAPSHOT_STALE` (restart from the first page).
data class KeGetAuthoringSnapshotRequest(
    val watermark: Long? = null, // optional
    val cursor: String? = null, // optional
    val limit: Long? = null // optional
)

// ONE page: rows of exactly one table at watermark W.
data class KeGetAuthoringSnapshotResponse(
    val watermark: Long, // required
    val table: KeAuthoringTable, // required
    val tableRowOffset: Long, // required
    val rows: List<Any?>, // required
    val nextCursor: String? // required, nullable
)

// `SNAPSHOT_STALE` — the source can no longer serve watermark W consistently (the snapshot transaction ended or the export directory belongs to another W): restart from the first page. `INVALID_CURSOR` — the cursor is malformed, was issued for another watermark, or was sent without a watermark.
enum class KeAuthoringSnapshotFailureCode(val wireValue: String) {
    SNAPSHOTSTALE("SNAPSHOT_STALE"),
    INVALIDCURSOR("INVALID_CURSOR");

    companion object {
        fun fromWire(value: String): KeAuthoringSnapshotFailureCode =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown KeAuthoringSnapshotFailureCode wire value: $value")
    }
}

// The concept ids to check.
data class KeGetConceptUsabilityRequest(
    val conceptIds: List<String> // required
)

// Exactly one entry per requested id.
data class KeGetConceptUsabilityResponse(
    val appliedSequence: Long, // required
    val concepts: List<KeConceptUsability> // required
)

// The verdict for ONE concept id. `lifecycleStatus` is present iff the concept is known.
data class KeConceptUsability(
    val conceptId: String, // required
    val usability: KeConceptUsabilityVerdict, // required
    val lifecycleStatus: KeStatus? = null, // optional
    val redirectToConceptId: String? // required, nullable
)

// `USABLE` — the concept exists, its lifecycle status is `published` and it has no redirect. `NOT_USABLE` — the concept exists but is not `published` or is redirected (see `redirectToConceptId`). `UNKNOWN` — no such concept in the KE shadow.
enum class KeConceptUsabilityVerdict(val wireValue: String) {
    USABLE("USABLE"),
    NOTUSABLE("NOT_USABLE"),
    UNKNOWN("UNKNOWN");

    companion object {
        fun fromWire(value: String): KeConceptUsabilityVerdict =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown KeConceptUsabilityVerdict wire value: $value")
    }
}

// `SHADOW_NOT_READY` — the KE shadow has not completed its baseline backfill, so `UNKNOWN` would be misleading; the caller must not treat any id as unknown.
enum class KeConceptUsabilityFailureCode(val wireValue: String) {
    SHADOWNOTREADY("SHADOW_NOT_READY");

    companion object {
        fun fromWire(value: String): KeConceptUsabilityFailureCode =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown KeConceptUsabilityFailureCode wire value: $value")
    }
}

// The ContentVersion to deliver (on the wire: the `{contentVersionId}` path segment).
data class KeGetContentVersionDeliveryRequest(
    val contentVersionId: String // required
)

// The learner-safe delivery of ONE published ContentVersion. CLOSED; every field required. This exact object is also the content-api `ke_content_version` artifact body (`KeContentVersionDeliveryArtifact`, content-delivery.v1), whose artifact key is sha256(JCS(this object)).
data class KeGetContentVersionDeliveryResponse(
    val contentVersionId: String, // required
    val artifactKind: KeArtifactKind, // required
    val artifactId: String, // required
    val publishSequence: Long, // required
    val contentHash: String, // required
    val deliveryProjectionVersion: KeDeliveryProjectionVersion, // required
    val deliveryBody: KeDeliveryBody, // required
    val deliveryHash: String, // required
    val resolvedBlocks: List<KeDeliveryResolvedBlock> // required
)

// The typed failures, carried as the stable `code` of the repository's canonical error taxonomy. `NOT_FOUND` — no ContentVersion with that id. `NOT_DELIVERABLE` — the ContentVersion exists but the `ke-delivery-v1` projection refuses it (T9: `question_type`, `worked_example`, `common_mistake`, a plane mismatch, an unknown block type, a forbidden key/value scan hit, or a page whose pin cannot be resolved unambiguously); a consumer records a HELD entry and never serves it (T5) — not an incident. `INTEGRITY_FAILURE` — the stored body does not hash to `content_version.content_hash` (fail closed; never served). `FORBIDDEN` — the caller is not the allowlisted `content-api` workload (same answer for every other caller).
enum class KeContentVersionDeliveryFailureCode(val wireValue: String) {
    NOTFOUND("NOT_FOUND"),
    NOTDELIVERABLE("NOT_DELIVERABLE"),
    INTEGRITYFAILURE("INTEGRITY_FAILURE"),
    FORBIDDEN("FORBIDDEN");

    companion object {
        fun fromWire(value: String): KeContentVersionDeliveryFailureCode =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown KeContentVersionDeliveryFailureCode wire value: $value")
    }
}

// The QuestionVersion to deliver (on the wire: the `{questionVersionId}` path segment).
data class QuestionBankGetLearnerQuestionArtifactRequest(
    val questionVersionId: String // required
)

// The learner artifact of ONE published QuestionVersion plus the metadata that lets a consumer verify it. CLOSED at every level; no answer key, correctness marker, rubric or unreleased rationale can exist here. This exact object is also the content-api `learner_question` artifact body (`LearnerQuestionDeliveryArtifact`, content-delivery.v1; server-only in Wave 6, D-W6-13).
data class QuestionBankGetLearnerQuestionArtifactResponse(
    val questionVersionId: String, // required
    val questionId: String, // required
    val publishSequence: Long, // required
    val rationaleReleasePolicy: QuestionBankRationaleReleasePolicy, // required
    val contentHash: String, // required
    val artifact: LearnerQuestionArtifact // required
)

// The typed failures, carried as the stable `code` of the repository's canonical error taxonomy. `NOT_FOUND` — no published QuestionVersion with that id. `FORBIDDEN` — the caller is not the allowlisted `content-api` workload (same answer for every other caller). A stored row that fails its own verification is refused by the owner (fail closed, never served).
enum class QuestionBankLearnerQuestionArtifactFailureCode(val wireValue: String) {
    NOTFOUND("NOT_FOUND"),
    FORBIDDEN("FORBIDDEN");

    companion object {
        fun fromWire(value: String): QuestionBankLearnerQuestionArtifactFailureCode =
            values().firstOrNull { it.wireValue == value }
                ?: throw IllegalArgumentException("unknown QuestionBankLearnerQuestionArtifactFailureCode wire value: $value")
    }
}

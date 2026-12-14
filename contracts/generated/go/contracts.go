// AUTO-GENERATED — DO NOT EDIT.
//
// Produced by contracts/codegen/generate.mjs from the canonical JSON Schema
// source in contracts/schema/. Re-run `npm run contracts:generate` after any
// schema change; `npm run contracts:check` fails on drift or orphan output.
package contracts

// Tolerant-reader envelope shape. Accepts a legacy (pre-M9.2) 7-field envelope AND an enriched one. The generic `version` accepts any MAJOR.MINOR.PATCH; a concrete event contract pins its envelope MAJOR to its own x-contract.version (see events/*.json). Every M9.2 field is optional here; a new producer emits EnrichedEventEnvelope.
type EventEnvelope struct {
	EventID          string      `json:"eventId"`                    // required
	Type             string      `json:"type"`                       // required
	Version          string      `json:"version"`                    // required
	OccurredAt       string      `json:"occurredAt"`                 // required
	TraceID          string      `json:"traceId"`                    // required
	Producer         string      `json:"producer"`                   // required
	Payload          interface{} `json:"payload"`                    // required
	CorrelationID    *string     `json:"correlationId,omitempty"`    // optional
	CausationID      *string     `json:"causationId,omitempty"`      // optional, nullable
	AggregateType    *string     `json:"aggregateType,omitempty"`    // optional
	AggregateID      *string     `json:"aggregateId,omitempty"`      // optional
	AggregateVersion *int64      `json:"aggregateVersion,omitempty"` // optional
	Traceparent      *string     `json:"traceparent,omitempty"`      // optional
	Tracestate       *string     `json:"tracestate,omitempty"`       // optional
}

// The §C9 canonical envelope as emitted by a NEW producer (M9.2 target). Adds the always-present M9.2 lineage + aggregate identity on top of EventEnvelope. `aggregateVersion` stays optional — present only for a genuinely ordered stream (§C10). `causationId` is a required key but may be null (a genuine root).
type EnrichedEventEnvelope struct {
	EventID          string      `json:"eventId"`                    // required
	Type             string      `json:"type"`                       // required
	Version          string      `json:"version"`                    // required
	OccurredAt       string      `json:"occurredAt"`                 // required
	TraceID          string      `json:"traceId"`                    // required
	Producer         string      `json:"producer"`                   // required
	Payload          interface{} `json:"payload"`                    // required
	CorrelationID    string      `json:"correlationId"`              // required
	CausationID      *string     `json:"causationId"`                // required, nullable
	AggregateType    string      `json:"aggregateType"`              // required
	AggregateID      string      `json:"aggregateId"`                // required
	AggregateVersion *int64      `json:"aggregateVersion,omitempty"` // optional
	Traceparent      *string     `json:"traceparent,omitempty"`      // optional
	Tracestate       *string     `json:"tracestate,omitempty"`       // optional
}

type SrItem struct {
	ID             string       `json:"id"`                      // required
	UserID         string       `json:"userId"`                  // required
	RefType        SrRefType    `json:"refType"`                 // required
	TopicID        *string      `json:"topicId,omitempty"`       // optional, nullable
	WrongAnswerID  *string      `json:"wrongAnswerId,omitempty"` // optional, nullable
	CurrentStep    SrStep       `json:"currentStep"`             // required
	NextReviewDate string       `json:"nextReviewDate"`          // required
	Status         SrItemStatus `json:"status"`                  // required
	LapseCount     int64        `json:"lapseCount"`              // required
	CreatedAt      string       `json:"createdAt"`               // required
}

// Whether the item tracks a topic (konu) or a wrong answer (yanlis).
type SrRefType string

const (
	SrRefTypeKonu   SrRefType = "konu"
	SrRefTypeYanlis SrRefType = "yanlis"
)

// Ladder step in days.
// allowed values: 1, 3, 7, 14, 30
type SrStep int64

var SrStepAllowed = []int64{1, 3, 7, 14, 30}

// aktif = active, kalici = graduated/permanent, donduruldu = frozen.
type SrItemStatus string

const (
	SrItemStatusAktif      SrItemStatus = "aktif"
	SrItemStatusKalici     SrItemStatus = "kalici"
	SrItemStatusDonduruldu SrItemStatus = "donduruldu"
)

// The current application-level standing of one account, keyed by the Supabase Auth `sub`. The minimum semantically-complete standing fact: who the account is and whether it is allowed to operate. Carries no credentials, no profile data, no Knowledge Engine role (`profiles.ke_role` stays outside this context — §FTA6 / §M12.1), and no email.
type AccountStanding struct {
	UserID   string               `json:"userId"`   // required
	Standing AccountStandingState `json:"standing"` // required
}

// The canonical account-standing state machine values (PLATFORM_ARCHITECTURE §FTA6, MIGRATION_ROADMAP §M12.1). These are exact wire literals and MUST NOT be renamed or extended in v1: `active` = the account operates normally; `suspended` = a platform-global suspension (an admin action; §M12.3); `pending_deletion` = a `RequestAccountDeletion` has been accepted and the deletion tombstone is set (§M12.1 / §M40.1) — the owner-by-owner deletion workflow (§FTA35 / §M40) runs separately and is NOT part of W2-A; `terminated` = the deletion workflow has finalized / tombstoned the account (§FTA35). The concrete transition rules, cancellation semantics, and who may terminate directly are Account Lifecycle domain rules that W2-A does NOT lock (§M12.4).
type AccountStandingState string

const (
	AccountStandingStateActive          AccountStandingState = "active"
	AccountStandingStateSuspended       AccountStandingState = "suspended"
	AccountStandingStatePendingDeletion AccountStandingState = "pending_deletion"
	AccountStandingStateTerminated      AccountStandingState = "terminated"
)

// The stable exam-family identity, independent of any particular version. Carries no mutable lifecycle field — an exam family's identity does not change; only its versions do.
type ExamDefinition struct {
	ID   string `json:"id"`   // required
	Code string `json:"code"` // required
	Name string `json:"name"` // required
}

// One section of an ExamVersion's layout — the exam-version-owned data legacy `subjects` rows currently carry (§M13.1: `exam_question_count`, `category`, `sortOrder` all relocate here, never to Curriculum Registry).
type ExamVersionSection struct {
	CurriculumSubjectID string `json:"curriculumSubjectId"` // required
	QuestionCount       int64  `json:"questionCount"`       // required
	CategoryGroup       string `json:"categoryGroup"`       // required
	Order               int64  `json:"order"`               // required
}

// A published, immutable exam version (§M13: 'immutable publish: ... ExamVersion pinned'). No draft state is represented — existence of an ExamVersion value means it is published. `Preparation` (see preparation.v1.json) pins one ExamVersion by ID for its lifetime.
type ExamVersion struct {
	ID               string               `json:"id"`               // required
	ExamDefinitionID string               `json:"examDefinitionId"` // required
	PublishedAt      string               `json:"publishedAt"`      // required
	Sections         []ExamVersionSection `json:"sections"`         // required
}

// One topic within a CurriculumSubject, at a specific CurriculumVersion. Immutable once its parent CurriculumVersion is published.
type CurriculumTopic struct {
	ID              string      `json:"id"`              // required
	LegacySubjectID interface{} `json:"legacySubjectId"` // required
	LegacyTopicID   interface{} `json:"legacyTopicId"`   // required
	Name            string      `json:"name"`            // required
	Order           int64       `json:"order"`           // required
}

// One subject within a CurriculumVersion. Carries no question-count or category field — those are ExamVersion data (§M13.1); this type is exam-family-neutral curriculum structure only.
type CurriculumSubject struct {
	ID              string            `json:"id"`              // required
	LegacySubjectID interface{}       `json:"legacySubjectId"` // required
	Name            string            `json:"name"`            // required
	Order           int64             `json:"order"`           // required
	Topics          []CurriculumTopic `json:"topics"`          // required
}

// A published, immutable curriculum version (§M13: 'immutable publish: CurriculumVersion v1'). No draft state is represented — existence of a CurriculumVersion value means it is published.
type CurriculumVersion struct {
	ID          string              `json:"id"`          // required
	PublishedAt string              `json:"publishedAt"` // required
	Subjects    []CurriculumSubject `json:"subjects"`    // required
}

// Provenance discriminant (§M13.4 `preparation.origin = MIGRATION_BASELINE`). `migration_baseline` marks the exactly-one migrated Preparation created for an existing learner at cutover (never fabricated history for a learner who never existed); `user_created` marks any Preparation a user creates themselves after migration.
type PreparationOrigin string

const (
	PreparationOriginMigrationBaseline PreparationOrigin = "migration_baseline"
	PreparationOriginUserCreated       PreparationOrigin = "user_created"
)

// A learner's scoped exam preparation, pinned to one immutable ExamVersion and one immutable CurriculumVersion for its lifetime (§M13.4 'pin ExamVersion(KPSS current) + CurriculumVersion(v1)'). A user may own many Preparation values; this type carries no field that would make 'exactly one per user' a schema-level invariant.
type Preparation struct {
	ID                  string            `json:"id"`                  // required
	UserID              string            `json:"userId"`              // required
	ExamVersionID       string            `json:"examVersionId"`       // required
	CurriculumVersionID string            `json:"curriculumVersionId"` // required
	Origin              PreparationOrigin `json:"origin"`              // required
	CreatedAt           string            `json:"createdAt"`           // required
}

// KE content lifecycle status (Core `KE_STATUS_VALUES`, Content Spec §17.1), in order.
type KeStatus string

const (
	KeStatusDraft      KeStatus = "draft"
	KeStatusReview     KeStatus = "review"
	KeStatusApproved   KeStatus = "approved"
	KeStatusPublished  KeStatus = "published"
	KeStatusDeprecated KeStatus = "deprecated"
	KeStatusArchived   KeStatus = "archived"
)

// The five fixed KE subjects (Core `KE_SUBJECT_VALUES`, Content Spec §7.3 / §10.2), in order.
type KeSubject string

const (
	KeSubjectMatematik   KeSubject = "matematik"
	KeSubjectTarih       KeSubject = "tarih"
	KeSubjectCografya    KeSubject = "cografya"
	KeSubjectVatandaslik KeSubject = "vatandaslik"
	KeSubjectTurkce      KeSubject = "turkce"
)

// Fact Node volatility tier (Core `VOLATILITY_TIER_VALUES`, Content Spec §19.5).
type KeVolatilityTier string

const (
	KeVolatilityTierStable KeVolatilityTier = "stable"
	KeVolatilityTierSlow   KeVolatilityTier = "slow"
	KeVolatilityTierFast   KeVolatilityTier = "fast"
)

// Version-pinning resolution mode (Core `RESOLUTION_MODE_VALUES`, Content Spec §9.4).
type KeResolutionMode string

const (
	KeResolutionModePinned   KeResolutionMode = "pinned"
	KeResolutionModeTracking KeResolutionMode = "tracking"
)

// Block plane (Core `BLOCK_PLANE_VALUES`, Block Types §5.10).
type KeBlockPlane string

const (
	KeBlockPlaneKnowledge   KeBlockPlane = "knowledge"
	KeBlockPlaneMetaContent KeBlockPlane = "meta_content"
)

// Review outcome (Core `REVIEW_OUTCOME_VALUES`, Review §17).
type KeReviewOutcome string

const (
	KeReviewOutcomeApprove KeReviewOutcome = "approve"
	KeReviewOutcomeRework  KeReviewOutcome = "rework"
	KeReviewOutcomeReject  KeReviewOutcome = "reject"
)

// Validation verdict (Core `VALIDATION_RESULT_KIND_VALUES`, Validation §6).
type KeValidationResultKind string

const (
	KeValidationResultKindPass         KeValidationResultKind = "pass"
	KeValidationResultKindWarn         KeValidationResultKind = "warn"
	KeValidationResultKindFail         KeValidationResultKind = "fail"
	KeValidationResultKindNotEvaluated KeValidationResultKind = "not_evaluated"
)

// Concept lifecycle operation recorded in `concept_lifecycle_event.op` (Core `CONCEPT_LIFECYCLE_OP_VALUES`, Content Spec §7.5).
type KeConceptLifecycleOp string

const (
	KeConceptLifecycleOpRename    KeConceptLifecycleOp = "rename"
	KeConceptLifecycleOpAlias     KeConceptLifecycleOp = "alias"
	KeConceptLifecycleOpMerge     KeConceptLifecycleOp = "merge"
	KeConceptLifecycleOpSplit     KeConceptLifecycleOp = "split"
	KeConceptLifecycleOpDeprecate KeConceptLifecycleOp = "deprecate"
	KeConceptLifecycleOpRedirect  KeConceptLifecycleOp = "redirect"
)

// Governance RFC stage (Core `RFC_STAGE_VALUES`, Governance §11), in order.
type KeRfcStage string

const (
	KeRfcStageDraft            KeRfcStage = "draft"
	KeRfcStageReview           KeRfcStage = "review"
	KeRfcStageConsistencyCheck KeRfcStage = "consistency_check"
	KeRfcStageDecision         KeRfcStage = "decision"
	KeRfcStageAdr              KeRfcStage = "adr"
	KeRfcStageApplyFanOut      KeRfcStage = "apply_fan_out"
	KeRfcStageRelease          KeRfcStage = "release"
)

// KE governance role (Core `ROLE_VALUES`, Governance §4), in order. In Wave 5 Core resolves it from the single nullable KE-role column of the Core `profiles` table; the Spring mirror is the multi-row `knowledge_engine_role_grant`.
type KeRole string

const (
	KeRoleAuthor             KeRole = "author"
	KeRoleAiAgent            KeRole = "ai_agent"
	KeRoleReviewer           KeRole = "reviewer"
	KeRoleUnitOwner          KeRole = "unit_owner"
	KeRoleDomainOwner        KeRole = "domain_owner"
	KeRoleKnowledgeArchitect KeRole = "knowledge_architect"
	KeRoleDocumentOwner      KeRole = "document_owner"
	KeRoleReleaseManager     KeRole = "release_manager"
	KeRoleAuditor            KeRole = "auditor"
	KeRoleGovernanceBoard    KeRole = "governance_board"
)

// The four publishable KE artifact kinds — exactly the kinds that receive an immutable ContentVersion (WAVE5_KE_QB_PLAN §2.2 `artifact_kind`).
type KeArtifactKind string

const (
	KeArtifactKindConcept  KeArtifactKind = "concept"
	KeArtifactKindFactNode KeArtifactKind = "fact_node"
	KeArtifactKindBlock    KeArtifactKind = "block"
	KeArtifactKindPage     KeArtifactKind = "page"
)

// How a ContentVersion came to exist: `MIGRATION_BASELINE` = minted by the Spring backfill for an artifact `published` at the snapshot watermark (publish_sequence 1); `LEGACY_SHADOW` = minted by the shadow consumer for a Core publish fact (publish_sequence = last + 1).
type KeContentVersionOrigin string

const (
	KeContentVersionOriginMIGRATIONBASELINE KeContentVersionOrigin = "MIGRATION_BASELINE"
	KeContentVersionOriginLEGACYSHADOW      KeContentVersionOrigin = "LEGACY_SHADOW"
)

// Where `published_at` comes from: `LEGACY_FACT` = the commit time of the Core legacy mutation fact; `MIGRATION_TIME` = the migration run time (Core stores no publish time — nothing is fabricated, §M15.2).
type KePublishedAtSource string

const (
	KePublishedAtSourceLEGACYFACT    KePublishedAtSource = "LEGACY_FACT"
	KePublishedAtSourceMIGRATIONTIME KePublishedAtSource = "MIGRATION_TIME"
)

// CLOSED: the 28 Core KE write paths (brief §1 C6), one legacy mutation fact per committed op. There is no `submitForReview` op (it is `lifecycle.transition` draft→review), block publish rides on `lifecycle.transition` approved→published, `openSourceDefectEscalation` writes nothing and the AI pipeline writes nothing, so neither has an op. A new Core write path is a new contract version, never an unlisted string.
type KeAuthoringOp string

const (
	KeAuthoringOpConceptCreate               KeAuthoringOp = "concept.create"
	KeAuthoringOpConceptAddAlias             KeAuthoringOp = "concept.add_alias"
	KeAuthoringOpConceptRename               KeAuthoringOp = "concept.rename"
	KeAuthoringOpConceptMerge                KeAuthoringOp = "concept.merge"
	KeAuthoringOpConceptSplit                KeAuthoringOp = "concept.split"
	KeAuthoringOpConceptDeprecate            KeAuthoringOp = "concept.deprecate"
	KeAuthoringOpConceptRedirect             KeAuthoringOp = "concept.redirect"
	KeAuthoringOpFactNodeCreate              KeAuthoringOp = "fact_node.create"
	KeAuthoringOpFactNodeCreateVersion       KeAuthoringOp = "fact_node.create_version"
	KeAuthoringOpFactNodeApproveVersion      KeAuthoringOp = "fact_node.approve_version"
	KeAuthoringOpFactNodePromoteVersion      KeAuthoringOp = "fact_node.promote_version"
	KeAuthoringOpBlockCreate                 KeAuthoringOp = "block.create"
	KeAuthoringOpBlockCreateVersion          KeAuthoringOp = "block.create_version"
	KeAuthoringOpBlockPromoteUpdateVersion   KeAuthoringOp = "block.promote_update_version"
	KeAuthoringOpLifecycleTransition         KeAuthoringOp = "lifecycle.transition"
	KeAuthoringOpPageCompose                 KeAuthoringOp = "page.compose"
	KeAuthoringOpPageAppendBlock             KeAuthoringOp = "page.append_block"
	KeAuthoringOpEdgePropose                 KeAuthoringOp = "edge.propose"
	KeAuthoringOpReviewSubmitOutcome         KeAuthoringOp = "review.submit_outcome"
	KeAuthoringOpReviewAssertExit            KeAuthoringOp = "review.assert_exit"
	KeAuthoringOpValidationRun               KeAuthoringOp = "validation.run"
	KeAuthoringOpGovernanceProposeRfc        KeAuthoringOp = "governance.propose_rfc"
	KeAuthoringOpGovernanceAdvanceRfcStage   KeAuthoringOp = "governance.advance_rfc_stage"
	KeAuthoringOpGovernanceRecordAdr         KeAuthoringOp = "governance.record_adr"
	KeAuthoringOpGovernanceGrantException    KeAuthoringOp = "governance.grant_exception"
	KeAuthoringOpGovernanceGrantOverride     KeAuthoringOp = "governance.grant_override"
	KeAuthoringOpGovernanceTransferOwnership KeAuthoringOp = "governance.transfer_ownership"
	KeAuthoringOpGovernanceRecordAuditLog    KeAuthoringOp = "governance.record_audit_log"
)

// The 31 Core KE tables (schema `public`, src/db/schema/knowledge-engine/*.ts) plus `profile_role_assignment` — the role mirror: one row `{user_id, role}` per Core profile whose KE-role column is non-null. The enum ORDER is the snapshot page order: every table appears after every table it references by foreign key (the self-reference `block.supports_ref` is resolved by the importer, not by row order). The key columns that identify a row of each table are pinned in packages/contracts/src/knowledge-engine-contracts.ts (`KE_AUTHORING_TABLE_KEY_COLUMNS`) and in the snapshot golden.
type KeAuthoringTable string

const (
	KeAuthoringTableConcept                KeAuthoringTable = "concept"
	KeAuthoringTableConceptAlias           KeAuthoringTable = "concept_alias"
	KeAuthoringTableConceptRedirect        KeAuthoringTable = "concept_redirect"
	KeAuthoringTableConceptLifecycleEvent  KeAuthoringTable = "concept_lifecycle_event"
	KeAuthoringTableLearningObjective      KeAuthoringTable = "learning_objective"
	KeAuthoringTableFactNode               KeAuthoringTable = "fact_node"
	KeAuthoringTableFactNodeVersion        KeAuthoringTable = "fact_node_version"
	KeAuthoringTableBlock                  KeAuthoringTable = "block"
	KeAuthoringTableBlockVersion           KeAuthoringTable = "block_version"
	KeAuthoringTableBlockLearningObjective KeAuthoringTable = "block_learning_objective"
	KeAuthoringTableBlockConcept           KeAuthoringTable = "block_concept"
	KeAuthoringTableBlockFactRef           KeAuthoringTable = "block_fact_ref"
	KeAuthoringTablePage                   KeAuthoringTable = "page"
	KeAuthoringTablePageLearningObjective  KeAuthoringTable = "page_learning_objective"
	KeAuthoringTablePageBlock              KeAuthoringTable = "page_block"
	KeAuthoringTableQuizAssessment         KeAuthoringTable = "quiz_assessment"
	KeAuthoringTableEdge                   KeAuthoringTable = "edge"
	KeAuthoringTableDerivedSource          KeAuthoringTable = "derived_source"
	KeAuthoringTableGlossaryEntry          KeAuthoringTable = "glossary_entry"
	KeAuthoringTableReviewRecord           KeAuthoringTable = "review_record"
	KeAuthoringTableValidationRule         KeAuthoringTable = "validation_rule"
	KeAuthoringTableValidationResult       KeAuthoringTable = "validation_result"
	KeAuthoringTableRfc                    KeAuthoringTable = "rfc"
	KeAuthoringTableAdr                    KeAuthoringTable = "adr"
	KeAuthoringTableExceptionRecord        KeAuthoringTable = "exception_record"
	KeAuthoringTableOverrideRecord         KeAuthoringTable = "override_record"
	KeAuthoringTableAuditLog               KeAuthoringTable = "audit_log"
	KeAuthoringTableGovernanceEvent        KeAuthoringTable = "governance_event"
	KeAuthoringTableStaleDependencyQueue   KeAuthoringTable = "stale_dependency_queue"
	KeAuthoringTableDuplicateCheck         KeAuthoringTable = "duplicate_check"
	KeAuthoringTableContentHealthMetric    KeAuthoringTable = "content_health_metric"
	KeAuthoringTableProfileRoleAssignment  KeAuthoringTable = "profile_role_assignment"
)

// One `block_fact_ref` row of a published block. CLOSED.
type KePublishedBlockFactRef struct {
	FactNodeID     string           `json:"factNodeId"`     // required
	ResolutionMode KeResolutionMode `json:"resolutionMode"` // required
}

// One `page_block` composition row of a published page. CLOSED. The row's `position` is not carried: the list order IS the position order.
type KePublishedPageBlock struct {
	BlockID        string           `json:"blockId"`        // required
	BlockVersion   string           `json:"blockVersion"`   // required
	ResolutionMode KeResolutionMode `json:"resolutionMode"` // required
}

// Publication output of a concept (`concept` + `concept_alias` + `concept_redirect`). CLOSED; every field required.
type KePublishedConceptBody struct {
	Kind                string    `json:"kind"`                // required
	ArtifactID          string    `json:"artifactId"`          // required
	CanonicalName       string    `json:"canonicalName"`       // required
	ShortDefinition     string    `json:"shortDefinition"`     // required
	Subject             KeSubject `json:"subject"`             // required
	Aliases             []string  `json:"aliases"`             // required
	RedirectToConceptID *string   `json:"redirectToConceptId"` // required, nullable
}

// Publication output of a Fact Node at its `latest_published_version` (`fact_node` + that `fact_node_version` row). CLOSED; every field required.
type KePublishedFactNodeBody struct {
	Kind           string           `json:"kind"`           // required
	ArtifactID     string           `json:"artifactId"`     // required
	ConceptID      string           `json:"conceptId"`      // required
	VolatilityTier KeVolatilityTier `json:"volatilityTier"` // required
	Version        string           `json:"version"`        // required
	CanonicalValue string           `json:"canonicalValue"` // required
}

// Publication output of a block at its `latest_published_version`: the header, the version, the version body and the block's composition sets. CLOSED; every field required.
type KePublishedBlockBody struct {
	Kind                   string                    `json:"kind"`                   // required
	ArtifactID             string                    `json:"artifactId"`             // required
	Type                   string                    `json:"type"`                   // required
	Plane                  KeBlockPlane              `json:"plane"`                  // required
	Subject                KeSubject                 `json:"subject"`                // required
	Scope                  string                    `json:"scope"`                  // required
	SupportsRef            *string                   `json:"supportsRef"`            // required, nullable
	Version                string                    `json:"version"`                // required
	Body                   interface{}               `json:"body"`                   // required
	LearningObjectiveIds   []string                  `json:"learningObjectiveIds"`   // required
	ConceptIds             []string                  `json:"conceptIds"`             // required
	FactRefs               []KePublishedBlockFactRef `json:"factRefs"`               // required
	QuizAssessmentBlockIds *[]string                 `json:"quizAssessmentBlockIds"` // required, nullable
}

// Publication output of a page (pages have no version table; Core stores only the status). CLOSED; every field required.
type KePublishedPageBody struct {
	Kind                 string                 `json:"kind"`                 // required
	ArtifactID           string                 `json:"artifactId"`           // required
	Scope                string                 `json:"scope"`                // required
	LearningObjectiveIds []string               `json:"learningObjectiveIds"` // required
	Blocks               []KePublishedPageBlock `json:"blocks"`               // required
}

// The published body of ONE artifact: EXACTLY ONE of the four closed kind bodies, selected by `kind`. The `properties` below are the union of the four shapes (so every language target renders one flat record whose kind-specific fields are optional); the `oneOf` is the authoritative rule — a body missing a field of its kind, carrying a field of another kind, or carrying any undeclared key is rejected.
type KePublishedArtifactBody struct {
	Kind                   KeArtifactKind             `json:"kind"`                             // required
	ArtifactID             string                     `json:"artifactId"`                       // required
	CanonicalName          *string                    `json:"canonicalName,omitempty"`          // optional
	ShortDefinition        *string                    `json:"shortDefinition,omitempty"`        // optional
	Subject                *KeSubject                 `json:"subject,omitempty"`                // optional
	Aliases                *[]string                  `json:"aliases,omitempty"`                // optional
	RedirectToConceptID    *string                    `json:"redirectToConceptId,omitempty"`    // optional, nullable
	ConceptID              *string                    `json:"conceptId,omitempty"`              // optional
	VolatilityTier         *KeVolatilityTier          `json:"volatilityTier,omitempty"`         // optional
	Version                *string                    `json:"version,omitempty"`                // optional
	CanonicalValue         *string                    `json:"canonicalValue,omitempty"`         // optional
	Type                   *string                    `json:"type,omitempty"`                   // optional
	Plane                  *KeBlockPlane              `json:"plane,omitempty"`                  // optional
	Scope                  *string                    `json:"scope,omitempty"`                  // optional
	SupportsRef            *string                    `json:"supportsRef,omitempty"`            // optional, nullable
	Body                   interface{}                `json:"body,omitempty"`                   // optional
	LearningObjectiveIds   *[]string                  `json:"learningObjectiveIds,omitempty"`   // optional
	ConceptIds             *[]string                  `json:"conceptIds,omitempty"`             // optional
	FactRefs               *[]KePublishedBlockFactRef `json:"factRefs,omitempty"`               // optional
	QuizAssessmentBlockIds *[]string                  `json:"quizAssessmentBlockIds,omitempty"` // optional, nullable
	Blocks                 *[]KePublishedPageBlock    `json:"blocks,omitempty"`                 // optional
}

// EventEnvelope narrowed to the study.session.completed fact. The envelope MAJOR is pinned to this contract's x-contract.version (1); MINOR/PATCH may still evolve within major 1.
type StudySessionCompletedEvent struct {
	EventID          string                         `json:"eventId"`                    // required
	Type             StudySessionCompletedEventType `json:"type"`                       // required
	Version          string                         `json:"version"`                    // required
	OccurredAt       string                         `json:"occurredAt"`                 // required
	TraceID          string                         `json:"traceId"`                    // required
	Producer         string                         `json:"producer"`                   // required
	Payload          StudySessionCompletedPayload   `json:"payload"`                    // required
	CorrelationID    *string                        `json:"correlationId,omitempty"`    // optional
	CausationID      *string                        `json:"causationId,omitempty"`      // optional, nullable
	AggregateType    *string                        `json:"aggregateType,omitempty"`    // optional
	AggregateID      *string                        `json:"aggregateId,omitempty"`      // optional
	AggregateVersion *int64                         `json:"aggregateVersion,omitempty"` // optional
	Traceparent      *string                        `json:"traceparent,omitempty"`      // optional
	Tracestate       *string                        `json:"tracestate,omitempty"`       // optional
}

// Discriminant literal for this event contract.
type StudySessionCompletedEventType string

const (
	StudySessionCompletedEventTypeStudySessionCompleted StudySessionCompletedEventType = "study.session.completed"
)

// Bounded payload: stable identifiers only (§C9.1). Field shape matches the trigger's jsonb_build_object exactly.
type StudySessionCompletedPayload struct {
	StudySessionID string  `json:"studySessionId"` // required
	UserID         string  `json:"userId"`         // required
	SubjectID      string  `json:"subjectId"`      // required
	TopicID        *string `json:"topicId"`        // required, nullable
}

// The strict enriched-producer shape for `study.session.completed` v2. Structurally composed over the tolerant `EventEnvelope` base (the neutral IR flattens a single-level `allOf` over a flat object; it does not recurse into `EnrichedEventEnvelope`'s own `allOf`), then every strict new-producer guarantee is restated here directly — exactly the subset `EnrichedEventEnvelope` promotes to `required`: a strict `LineageId` `correlationId`, an explicit `causationId` key (nullable at a genuine root), and `aggregateType` + `aggregateId`. `aggregateVersion` stays optional (no ordered stream). The envelope MAJOR is pinned to this contract's x-contract.version (2).
type StudySessionCompletedV2Event struct {
	EventID          string                           `json:"eventId"`                    // required
	Type             StudySessionCompletedV2EventType `json:"type"`                       // required
	Version          string                           `json:"version"`                    // required
	OccurredAt       string                           `json:"occurredAt"`                 // required
	TraceID          string                           `json:"traceId"`                    // required
	Producer         string                           `json:"producer"`                   // required
	Payload          StudySessionCompletedV2Payload   `json:"payload"`                    // required
	CorrelationID    string                           `json:"correlationId"`              // required
	CausationID      *string                          `json:"causationId"`                // required, nullable
	AggregateType    string                           `json:"aggregateType"`              // required
	AggregateID      string                           `json:"aggregateId"`                // required
	AggregateVersion *int64                           `json:"aggregateVersion,omitempty"` // optional
	Traceparent      *string                          `json:"traceparent,omitempty"`      // optional
	Tracestate       *string                          `json:"tracestate,omitempty"`       // optional
}

// Discriminant literal for this event contract. The semantic event TYPE does not change across payload MAJOR versions (§C12.1) — it is exactly `study.session.completed`, identical to v1.
type StudySessionCompletedV2EventType string

const (
	StudySessionCompletedV2EventTypeStudySessionCompleted StudySessionCompletedV2EventType = "study.session.completed"
)

// Bounded payload: stable identifiers only (§C9.1). Field NAMES are unchanged from v1 (`subjectId` / `topicId`, matching the live Progress HTTP/service contract); the VALUE domain is the breaking change — `subjectId` / `topicId` are canonical `@kpss/curriculum` string keys, and `topicId` is REQUIRED non-null.
type StudySessionCompletedV2Payload struct {
	StudySessionID string `json:"studySessionId"` // required
	UserID         string `json:"userId"`         // required
	SubjectID      string `json:"subjectId"`      // required
	TopicID        string `json:"topicId"`        // required
}

// The strict enriched-producer shape for `study.session.changed` v1: the tolerant `EventEnvelope` base plus the always-present lineage + aggregate identity a new producer must emit, PLUS a REQUIRED `aggregateVersion` (the learner stream sequence, >= 1). The envelope MAJOR is pinned to this contract's x-contract.version (1).
type StudySessionChangedEvent struct {
	EventID          string                           `json:"eventId"`               // required
	Type             StudySessionChangedEventType     `json:"type"`                  // required
	Version          string                           `json:"version"`               // required
	OccurredAt       string                           `json:"occurredAt"`            // required
	TraceID          string                           `json:"traceId"`               // required
	Producer         string                           `json:"producer"`              // required
	Payload          StudySessionChangedPayload       `json:"payload"`               // required
	CorrelationID    string                           `json:"correlationId"`         // required
	CausationID      *string                          `json:"causationId"`           // required, nullable
	AggregateType    StudySessionChangedAggregateType `json:"aggregateType"`         // required
	AggregateID      string                           `json:"aggregateId"`           // required
	AggregateVersion int64                            `json:"aggregateVersion"`      // required
	Traceparent      *string                          `json:"traceparent,omitempty"` // optional
	Tracestate       *string                          `json:"tracestate,omitempty"`  // optional
}

// Discriminant literal for this event contract — the semantic fact 'the authoritative state of a study session changed'. Distinct from `study.session.completed` (the occurrence fact).
type StudySessionChangedEventType string

const (
	StudySessionChangedEventTypeStudySessionChanged StudySessionChangedEventType = "study.session.changed"
)

// Discriminant literal for the ordered aggregate: the learner's set of study sessions. Not the per-session aggregate `study_session` that `study.session.completed` uses.
type StudySessionChangedAggregateType string

const (
	StudySessionChangedAggregateTypeLearnerStudySessions StudySessionChangedAggregateType = "learner_study_sessions"
)

// The COMPLETE projection-relevant authoritative state of ONE study session AFTER a committed mutation, plus its removal flag. `deleted=false`: the session exists and has exactly this state. `deleted=true`: the session no longer exists and the state fields carry the session's LAST authoritative projection-relevant state immediately before the removal (so a consumer needs no prior state to apply it). The field set is exactly the one a `progress.getStudySessionSnapshot` item carries. Deliberately NOT carried: the planner task link, the free-text source, the creation timestamp, any other column and any Preparation data.
type StudySessionChangedPayload struct {
	UserID         string `json:"userId"`         // required
	StudySessionID string `json:"studySessionId"` // required
	Deleted        bool   `json:"deleted"`        // required
	Date           string `json:"date"`           // required
	SubjectID      string `json:"subjectId"`      // required
	TopicID        string `json:"topicId"`        // required
	QuestionCount  int64  `json:"questionCount"`  // required
	Correct        int64  `json:"correct"`        // required
	Wrong          int64  `json:"wrong"`          // required
	Blank          int64  `json:"blank"`          // required
	DurationMin    *int64 `json:"durationMin"`    // required, nullable
}

// The strict enriched-producer shape for `planner.day.changed` v1: the tolerant `EventEnvelope` base plus the always-present lineage + aggregate identity a new producer must emit, PLUS a REQUIRED `aggregateVersion` (the learner planner stream sequence, >= 1). The envelope MAJOR is pinned to this contract's x-contract.version (1).
type PlannerDayChangedEvent struct {
	EventID          string                         `json:"eventId"`               // required
	Type             PlannerDayChangedEventType     `json:"type"`                  // required
	Version          string                         `json:"version"`               // required
	OccurredAt       string                         `json:"occurredAt"`            // required
	TraceID          string                         `json:"traceId"`               // required
	Producer         string                         `json:"producer"`              // required
	Payload          PlannerDayState                `json:"payload"`               // required
	CorrelationID    string                         `json:"correlationId"`         // required
	CausationID      *string                        `json:"causationId"`           // required, nullable
	AggregateType    PlannerDayChangedAggregateType `json:"aggregateType"`         // required
	AggregateID      string                         `json:"aggregateId"`           // required
	AggregateVersion int64                          `json:"aggregateVersion"`      // required
	Traceparent      *string                        `json:"traceparent,omitempty"` // optional
	Tracestate       *string                        `json:"tracestate,omitempty"`  // optional
}

// Discriminant literal for this event contract — the semantic fact 'the authoritative state of one program day of a learner changed'.
type PlannerDayChangedEventType string

const (
	PlannerDayChangedEventTypePlannerDayChanged PlannerDayChangedEventType = "planner.day.changed"
)

// Discriminant literal for the ordered aggregate: the learner's set of planner program days.
type PlannerDayChangedAggregateType string

const (
	PlannerDayChangedAggregateTypeLearnerPlannerDays PlannerDayChangedAggregateType = "learner_planner_days"
)

// The program phase of a day — exactly the `program_days_phase_check` set of the planner DDL.
type PlannerPhase string

const (
	PlannerPhaseTemel   PlannerPhase = "temel"
	PlannerPhaseGelisim PlannerPhase = "gelisim"
	PlannerPhaseDeneme  PlannerPhase = "deneme"
	PlannerPhaseTaper   PlannerPhase = "taper"
	PlannerPhaseSinav   PlannerPhase = "sinav"
)

// The task type — exactly the `tasks_type_check` set of the planner DDL.
type PlannerTaskType string

const (
	PlannerTaskTypeKonuCalisma   PlannerTaskType = "konu_calisma"
	PlannerTaskTypeSoruCozumu    PlannerTaskType = "soru_cozumu"
	PlannerTaskTypeTekrar        PlannerTaskType = "tekrar"
	PlannerTaskTypeDeneme        PlannerTaskType = "deneme"
	PlannerTaskTypeDenemeAnalizi PlannerTaskType = "deneme_analizi"
	PlannerTaskTypeYanlisAnalizi PlannerTaskType = "yanlis_analizi"
)

// The task status — exactly the `tasks_status_check` set of the planner DDL.
type PlannerTaskStatus string

const (
	PlannerTaskStatusBekliyor   PlannerTaskStatus = "bekliyor"
	PlannerTaskStatusTamamlandi PlannerTaskStatus = "tamamlandi"
	PlannerTaskStatusDevredildi PlannerTaskStatus = "devredildi"
	PlannerTaskStatusIptal      PlannerTaskStatus = "iptal"
)

// The COMPLETE projection-relevant authoritative state of ONE program day of a learner AFTER a committed write: the day fields plus ALL of its tasks. It is the `planner.day.changed` payload and, unchanged, one `planner.getDaySnapshot` day. CLOSED (`additionalProperties: false`): deliberately NOT carried — the day `note`, `edited_at`, `edit_note`, `closed_at` (only the derived `closed` flag), `created_at`, `updated_at`, any other column and any Preparation data.
type PlannerDayState struct {
	UserID       string             `json:"userId"`       // required
	ProgramDayID string             `json:"programDayId"` // required
	Date         string             `json:"date"`         // required
	DayNumber    int64              `json:"dayNumber"`    // required
	Phase        PlannerPhase       `json:"phase"`        // required
	IsBuffer     bool               `json:"isBuffer"`     // required
	IsRestDay    bool               `json:"isRestDay"`    // required
	IsExamDay    bool               `json:"isExamDay"`    // required
	Closed       bool               `json:"closed"`       // required
	Tasks        []PlannerTaskState `json:"tasks"`        // required
}

// The projection-relevant authoritative state of ONE task of a program day. CLOSED (`additionalProperties: false`): deliberately NOT carried — `cancel_note`, `carried_from_task_id` (only the derived `carried` flag), `carry_count`, `completed_at`, `created_at`, `updated_at`, the owning user / day ids (the enclosing day carries them) and any other column.
type PlannerTaskState struct {
	TaskID          string            `json:"taskId"`          // required
	Type            PlannerTaskType   `json:"type"`            // required
	Status          PlannerTaskStatus `json:"status"`          // required
	Title           string            `json:"title"`           // required
	SubjectKey      *string           `json:"subjectKey"`      // required, nullable
	TopicKey        *string           `json:"topicKey"`        // required, nullable
	TargetQuestions *int64            `json:"targetQuestions"` // required, nullable
	Carried         bool              `json:"carried"`         // required
	SortOrder       int64             `json:"sortOrder"`       // required
}

// The strict enriched-producer shape for `assessment.exam.changed` v1: the tolerant `EventEnvelope` base plus the always-present lineage + aggregate identity a new producer must emit, PLUS a REQUIRED `aggregateVersion` (the learner exams stream sequence, >= 1). The envelope MAJOR is pinned to this contract's x-contract.version (1).
type AssessmentExamChangedEvent struct {
	EventID          string                             `json:"eventId"`               // required
	Type             AssessmentExamChangedEventType     `json:"type"`                  // required
	Version          string                             `json:"version"`               // required
	OccurredAt       string                             `json:"occurredAt"`            // required
	TraceID          string                             `json:"traceId"`               // required
	Producer         string                             `json:"producer"`              // required
	Payload          AssessmentExamState                `json:"payload"`               // required
	CorrelationID    string                             `json:"correlationId"`         // required
	CausationID      *string                            `json:"causationId"`           // required, nullable
	AggregateType    AssessmentExamChangedAggregateType `json:"aggregateType"`         // required
	AggregateID      string                             `json:"aggregateId"`           // required
	AggregateVersion int64                              `json:"aggregateVersion"`      // required
	Traceparent      *string                            `json:"traceparent,omitempty"` // optional
	Tracestate       *string                            `json:"tracestate,omitempty"`  // optional
}

// Discriminant literal for this event contract — the semantic fact 'the authoritative state of one practice exam of a learner changed (or the exam was deleted)'.
type AssessmentExamChangedEventType string

const (
	AssessmentExamChangedEventTypeAssessmentExamChanged AssessmentExamChangedEventType = "assessment.exam.changed"
)

// Discriminant literal for the ordered aggregate: the learner's set of practice exams.
type AssessmentExamChangedAggregateType string

const (
	AssessmentExamChangedAggregateTypeLearnerExams AssessmentExamChangedAggregateType = "learner_exams"
)

// The practice exam type (`exams.type`) — exactly the Exams domain `ExamTypeDto` set. Live states only.
type AssessmentExamType string

const (
	AssessmentExamTypeGenelDeneme  AssessmentExamType = "genel_deneme"
	AssessmentExamTypeGyBrans      AssessmentExamType = "gy_brans"
	AssessmentExamTypeGkBrans      AssessmentExamType = "gk_brans"
	AssessmentExamTypeKonuDenemesi AssessmentExamType = "konu_denemesi"
)

// The `assessment.exam.changed` payload: EXACTLY ONE of a LIVE exam state (`deleted: false`, every field present — `AssessmentExamLiveState`) or a TOMBSTONE (`deleted: true`, only `userId`, `examId` and `deleted` — `AssessmentExamTombstone`). The `properties` below are the union of both shapes (so every language target renders one flat record whose live-only fields are optional); the `oneOf` is the authoritative rule: a live state missing a field, a tombstone carrying any live field, `deleted` of any other type and any undeclared key are all rejected.
type AssessmentExamState struct {
	UserID         string                         `json:"userId"`                   // required
	ExamID         string                         `json:"examId"`                   // required
	Deleted        bool                           `json:"deleted"`                  // required
	Date           *string                        `json:"date,omitempty"`           // optional
	CreatedAt      *string                        `json:"createdAt,omitempty"`      // optional
	Type           *AssessmentExamType            `json:"type,omitempty"`           // optional
	TotalQuestions *int64                         `json:"totalQuestions,omitempty"` // optional
	SubjectResults *[]AssessmentExamSubjectResult `json:"subjectResults,omitempty"` // optional
}

// The COMPLETE projection-relevant authoritative state of ONE live practice exam of a learner AFTER a committed write: the exam fields plus ALL of its subject results. It is the live `assessment.exam.changed` payload and, unchanged, one `assessment.getExamSnapshot` exam. CLOSED (`additionalProperties: false`): deliberately NOT carried — `name`, `publisher`, `note` (free text stays with the owner), `duration_min`, `updated_at`, topic results, any other column and any Preparation data.
type AssessmentExamLiveState struct {
	UserID         string                        `json:"userId"`         // required
	ExamID         string                        `json:"examId"`         // required
	Deleted        bool                          `json:"deleted"`        // required
	Date           string                        `json:"date"`           // required
	CreatedAt      string                        `json:"createdAt"`      // required
	Type           AssessmentExamType            `json:"type"`           // required
	TotalQuestions int64                         `json:"totalQuestions"` // required
	SubjectResults []AssessmentExamSubjectResult `json:"subjectResults"` // required
}

// The `assessment.exam.changed` payload after the exam was DELETED: only the identity and `deleted: true`. CLOSED (`additionalProperties: false`): a tombstone carries no live field at all.
type AssessmentExamTombstone struct {
	UserID  string `json:"userId"`  // required
	ExamID  string `json:"examId"`  // required
	Deleted bool   `json:"deleted"` // required
}

// The result of ONE subject of a practice exam (`exam_subject_results` row). CLOSED (`additionalProperties: false`): deliberately NOT carried — the row id, the owning user / exam ids (the enclosing exam carries them), `created_at`, `updated_at` and any other column.
type AssessmentExamSubjectResult struct {
	SubjectID string  `json:"subjectId"` // required
	Correct   int64   `json:"correct"`   // required
	Wrong     int64   `json:"wrong"`     // required
	Blank     int64   `json:"blank"`     // required
	Net       float64 `json:"net"`       // required
}

// The strict enriched-producer shape for `review.item.changed` v1: the tolerant `EventEnvelope` base plus the always-present lineage + aggregate identity a new producer must emit, PLUS a REQUIRED `aggregateVersion` (the learner review-item stream sequence, >= 1). The envelope MAJOR is pinned to this contract's x-contract.version (1).
type ReviewItemChangedEvent struct {
	EventID          string                         `json:"eventId"`               // required
	Type             ReviewItemChangedEventType     `json:"type"`                  // required
	Version          string                         `json:"version"`               // required
	OccurredAt       string                         `json:"occurredAt"`            // required
	TraceID          string                         `json:"traceId"`               // required
	Producer         string                         `json:"producer"`              // required
	Payload          ReviewItemState                `json:"payload"`               // required
	CorrelationID    string                         `json:"correlationId"`         // required
	CausationID      *string                        `json:"causationId"`           // required, nullable
	AggregateType    ReviewItemChangedAggregateType `json:"aggregateType"`         // required
	AggregateID      string                         `json:"aggregateId"`           // required
	AggregateVersion int64                          `json:"aggregateVersion"`      // required
	Traceparent      *string                        `json:"traceparent,omitempty"` // optional
	Tracestate       *string                        `json:"tracestate,omitempty"`  // optional
}

// Discriminant literal for this event contract — the semantic fact 'the authoritative state of one spaced-repetition review item of a learner changed (or the item disappeared)'.
type ReviewItemChangedEventType string

const (
	ReviewItemChangedEventTypeReviewItemChanged ReviewItemChangedEventType = "review.item.changed"
)

// Discriminant literal for the ordered aggregate: the learner's set of spaced-repetition review items.
type ReviewItemChangedAggregateType string

const (
	ReviewItemChangedAggregateTypeLearnerReviewItems ReviewItemChangedAggregateType = "learner_review_items"
)

// The `review.item.changed` payload: EXACTLY ONE of a LIVE review-item state (`deleted: false`, every field present — `ReviewItemLiveState`) or a TOMBSTONE (`deleted: true`, only `userId`, `reviewItemId` and `deleted` — `ReviewItemTombstone`). The `properties` below are the union of both shapes (so every language target renders one flat record whose live-only fields are optional); the `oneOf` is the authoritative rule: a live state missing a field, a tombstone carrying any live field, `deleted` of any other type and any undeclared key are all rejected.
type ReviewItemState struct {
	UserID         string  `json:"userId"`                   // required
	ReviewItemID   string  `json:"reviewItemId"`             // required
	Deleted        bool    `json:"deleted"`                  // required
	RefType        *string `json:"refType,omitempty"`        // optional
	TopicID        *string `json:"topicId,omitempty"`        // optional, nullable
	WrongAnswerID  *string `json:"wrongAnswerId,omitempty"`  // optional, nullable
	CurrentStep    *SrStep `json:"currentStep,omitempty"`    // optional
	NextReviewDate *string `json:"nextReviewDate,omitempty"` // optional
	Status         *string `json:"status,omitempty"`         // optional
	LapseCount     *int64  `json:"lapseCount,omitempty"`     // optional
}

// The COMPLETE projection-relevant authoritative state of ONE live spaced-repetition review item of a learner AFTER a committed write. It is the live `review.item.changed` payload and, unchanged, one `progress.getReviewItemSnapshot` item. CLOSED (`additionalProperties: false`): deliberately NOT carried — `created_at`, `updated_at`, the review history (`sr_reviews`), any wrong-answer content, any other column and any Preparation data. Legacy owner values the contract cannot represent are degraded by the producer, never by failing the write: an empty `ref_type` / `status` travels as a placeholder, a negative `lapse_count` as 0, and an item whose `next_review_date` has no `YYYY-MM-DD` form is left out.
type ReviewItemLiveState struct {
	UserID         string  `json:"userId"`         // required
	ReviewItemID   string  `json:"reviewItemId"`   // required
	Deleted        bool    `json:"deleted"`        // required
	RefType        string  `json:"refType"`        // required
	TopicID        *string `json:"topicId"`        // required, nullable
	WrongAnswerID  *string `json:"wrongAnswerId"`  // required, nullable
	CurrentStep    SrStep  `json:"currentStep"`    // required
	NextReviewDate string  `json:"nextReviewDate"` // required
	Status         string  `json:"status"`         // required
	LapseCount     int64   `json:"lapseCount"`     // required
}

// The `review.item.changed` payload after the review item DISAPPEARED (deleted directly, removed by `ON DELETE CASCADE` from its wrong answer, or replaced by a backup import): only the identity and `deleted: true`. CLOSED (`additionalProperties: false`): a tombstone carries no live field at all.
type ReviewItemTombstone struct {
	UserID       string `json:"userId"`       // required
	ReviewItemID string `json:"reviewItemId"` // required
	Deleted      bool   `json:"deleted"`      // required
}

// The strict enriched-producer shape for `insight.changed` v1: the tolerant `EventEnvelope` base plus the always-present lineage + aggregate identity a new producer must emit, PLUS a REQUIRED `aggregateVersion` (the learner insight stream sequence, >= 1). The envelope MAJOR is pinned to this contract's x-contract.version (1).
type InsightChangedEvent struct {
	EventID          string                      `json:"eventId"`               // required
	Type             InsightChangedEventType     `json:"type"`                  // required
	Version          string                      `json:"version"`               // required
	OccurredAt       string                      `json:"occurredAt"`            // required
	TraceID          string                      `json:"traceId"`               // required
	Producer         string                      `json:"producer"`              // required
	Payload          InsightState                `json:"payload"`               // required
	CorrelationID    string                      `json:"correlationId"`         // required
	CausationID      *string                     `json:"causationId"`           // required, nullable
	AggregateType    InsightChangedAggregateType `json:"aggregateType"`         // required
	AggregateID      string                      `json:"aggregateId"`           // required
	AggregateVersion int64                       `json:"aggregateVersion"`      // required
	Traceparent      *string                     `json:"traceparent,omitempty"` // optional
	Tracestate       *string                     `json:"tracestate,omitempty"`  // optional
}

// Discriminant literal for this event contract — the semantic fact 'the authoritative state of one insight of a learner changed (or the insight was removed)'.
type InsightChangedEventType string

const (
	InsightChangedEventTypeInsightChanged InsightChangedEventType = "insight.changed"
)

// Discriminant literal for the ordered aggregate: the learner's set of insights.
type InsightChangedAggregateType string

const (
	InsightChangedAggregateTypeLearnerInsights InsightChangedAggregateType = "learner_insights"
)

// The insight type (`insights.type`, CHECK) — exactly the Analytics domain `InsightType` set.
type InsightType string

const (
	InsightTypeZayifKonu      InsightType = "zayif_konu"
	InsightTypeDususTrendi    InsightType = "dusus_trendi"
	InsightTypeYukselisTrendi InsightType = "yukselis_trendi"
	InsightTypeTekrarBirikimi InsightType = "tekrar_birikimi"
	InsightTypeDavranissal    InsightType = "davranissal"
	InsightTypeSureYonetimi   InsightType = "sure_yonetimi"
	InsightTypeAgirlikSapmasi InsightType = "agirlik_sapmasi"
	InsightTypeDevirTikanmasi InsightType = "devir_tikanmasi"
)

// The insight severity (`insights.severity`, CHECK) — exactly the Analytics domain `InsightSeverity` set.
type InsightSeverity string

const (
	InsightSeverityBilgi  InsightSeverity = "bilgi"
	InsightSeverityUyari  InsightSeverity = "uyari"
	InsightSeverityKritik InsightSeverity = "kritik"
)

// The insight status (`insights.status`, CHECK) — exactly the Analytics domain `InsightStatus` set.
type InsightStatus string

const (
	InsightStatusAktif   InsightStatus = "aktif"
	InsightStatusOkundu  InsightStatus = "okundu"
	InsightStatusCozuldu InsightStatus = "cozuldu"
	InsightStatusArsiv   InsightStatus = "arsiv"
)

// The `insight.changed` payload: EXACTLY ONE of a LIVE insight state (`deleted: false`, every field present — `InsightLiveState`) or a TOMBSTONE (`deleted: true`, only `userId`, `insightId` and `deleted` — `InsightTombstone`). The `properties` below are the union of both shapes (so every language target renders one flat record whose live-only fields are optional); the `oneOf` is the authoritative rule: a live state missing a field, a tombstone carrying any live field, `deleted` of any other type and any undeclared key are all rejected.
type InsightState struct {
	UserID    string           `json:"userId"`              // required
	InsightID string           `json:"insightId"`           // required
	Deleted   bool             `json:"deleted"`             // required
	Type      *InsightType     `json:"type,omitempty"`      // optional
	Severity  *InsightSeverity `json:"severity,omitempty"`  // optional
	Status    *InsightStatus   `json:"status,omitempty"`    // optional
	Title     *string          `json:"title,omitempty"`     // optional
	Body      *string          `json:"body,omitempty"`      // optional
	SubjectID *string          `json:"subjectId,omitempty"` // optional, nullable
	TopicID   *string          `json:"topicId,omitempty"`   // optional, nullable
	CreatedAt *string          `json:"createdAt,omitempty"` // optional
}

// The COMPLETE projection-relevant authoritative state of ONE live insight of a learner AFTER a committed write. It is the live `insight.changed` payload and, unchanged, one `analytics.getInsightSnapshot` insight. CLOSED (`additionalProperties: false`): deliberately NOT carried — `rule_key`, `dedupe_key`, `updated_at`, any other column and any Preparation data.
type InsightLiveState struct {
	UserID    string          `json:"userId"`    // required
	InsightID string          `json:"insightId"` // required
	Deleted   bool            `json:"deleted"`   // required
	Type      InsightType     `json:"type"`      // required
	Severity  InsightSeverity `json:"severity"`  // required
	Status    InsightStatus   `json:"status"`    // required
	Title     string          `json:"title"`     // required
	Body      string          `json:"body"`      // required
	SubjectID *string         `json:"subjectId"` // required, nullable
	TopicID   *string         `json:"topicId"`   // required, nullable
	CreatedAt string          `json:"createdAt"` // required
}

// The `insight.changed` payload after the insight was REMOVED (a backup import replaced the learner's insights and did not write it back): only the identity and `deleted: true`. CLOSED (`additionalProperties: false`): a tombstone carries no live field at all.
type InsightTombstone struct {
	UserID    string `json:"userId"`    // required
	InsightID string `json:"insightId"` // required
	Deleted   bool   `json:"deleted"`   // required
}

// EventEnvelope narrowed to the `account.registered` fact, in the strict enriched new-producer shape (M9.2): the tolerant `EventEnvelope` base plus the always-present lineage + aggregate identity a new producer must emit. `aggregateVersion` stays optional. The envelope MAJOR is pinned to this contract's x-contract.version (1).
type AccountRegisteredEvent struct {
	EventID          string                     `json:"eventId"`                    // required
	Type             AccountRegisteredEventType `json:"type"`                       // required
	Version          string                     `json:"version"`                    // required
	OccurredAt       string                     `json:"occurredAt"`                 // required
	TraceID          string                     `json:"traceId"`                    // required
	Producer         string                     `json:"producer"`                   // required
	Payload          AccountRegisteredPayload   `json:"payload"`                    // required
	CorrelationID    string                     `json:"correlationId"`              // required
	CausationID      *string                    `json:"causationId"`                // required, nullable
	AggregateType    string                     `json:"aggregateType"`              // required
	AggregateID      string                     `json:"aggregateId"`                // required
	AggregateVersion *int64                     `json:"aggregateVersion,omitempty"` // optional
	Traceparent      *string                    `json:"traceparent,omitempty"`      // optional
	Tracestate       *string                    `json:"tracestate,omitempty"`       // optional
}

// Discriminant literal for this event contract (MIGRATION_ROADMAP §M12.2 exact wire name).
type AccountRegisteredEventType string

const (
	AccountRegisteredEventTypeAccountRegistered AccountRegisteredEventType = "account.registered"
)

// Bounded payload: stable identifiers only (§C9.1). The registration time is the envelope `occurredAt`.
type AccountRegisteredPayload struct {
	UserID string `json:"userId"` // required
}

// EventEnvelope narrowed to the `account.status.changed` fact, in the strict enriched new-producer shape (M9.2): the tolerant `EventEnvelope` base plus the always-present lineage + aggregate identity a new producer must emit, PLUS a REQUIRED `aggregateVersion`. Account standing is a genuinely ordered per-account stream (§C10 / §FTA41), so `aggregateVersion` is the authoritative ordering signal — a downstream security projection uses it for ordering, idempotency (already-applied version → no-op), and stale-event rejection (a lower `aggregateVersion` after a higher one is dropped). This is the §FTA41 'status version'; it reuses the canonical envelope `aggregateVersion` / `stream_sequence` primitive, not a new field. The envelope MAJOR is pinned to this contract's x-contract.version (1).
type AccountStatusChangedEvent struct {
	EventID          string                        `json:"eventId"`               // required
	Type             AccountStatusChangedEventType `json:"type"`                  // required
	Version          string                        `json:"version"`               // required
	OccurredAt       string                        `json:"occurredAt"`            // required
	TraceID          string                        `json:"traceId"`               // required
	Producer         string                        `json:"producer"`              // required
	Payload          AccountStatusChangedPayload   `json:"payload"`               // required
	CorrelationID    string                        `json:"correlationId"`         // required
	CausationID      *string                       `json:"causationId"`           // required, nullable
	AggregateType    string                        `json:"aggregateType"`         // required
	AggregateID      string                        `json:"aggregateId"`           // required
	AggregateVersion int64                         `json:"aggregateVersion"`      // required
	Traceparent      *string                       `json:"traceparent,omitempty"` // optional
	Tracestate       *string                       `json:"tracestate,omitempty"`  // optional
}

// Discriminant literal for this event contract (PLATFORM_ARCHITECTURE §FTA6 / MIGRATION_ROADMAP §M12.1 exact wire name).
type AccountStatusChangedEventType string

const (
	AccountStatusChangedEventTypeAccountStatusChanged AccountStatusChangedEventType = "account.status.changed"
)

// Bounded payload (§C9.1): sufficient for a downstream local account-standing security projection to update WITHOUT a synchronous Account Lifecycle lookup (§FTA6). Carries only canonical standing semantics. `standing` is the account's state AFTER this transition (a projection sets its local state to exactly this value); `change` is the canonical §FTA6 discriminator for which transition occurred. `change` and `standing` are not cross-validated by this contract — the concrete transition matrix is an Account Lifecycle domain rule W2-A does not lock (§M12.4).
type AccountStatusChangedPayload struct {
	UserID   string               `json:"userId"`   // required
	Standing AccountStandingState `json:"standing"` // required
	Change   AccountStatusChange  `json:"change"`   // required
}

// The exact §FTA6 discriminator set for `account.status.changed` — the kinds of standing transition a security projection distinguishes. Exact wire literals; MUST NOT be renamed or extended in v1. `deletion_requested` here is the projection-facing discriminator for the transition into `pending_deletion`; the dedicated `account.deletion_requested` event (which also triggers the §M40 deletion workflow and is the migration deletion tombstone) is a separate contract.
type AccountStatusChange string

const (
	AccountStatusChangeSuspended         AccountStatusChange = "suspended"
	AccountStatusChangeReactivated       AccountStatusChange = "reactivated"
	AccountStatusChangeDeletionRequested AccountStatusChange = "deletion_requested"
	AccountStatusChangeTerminated        AccountStatusChange = "terminated"
)

// EventEnvelope narrowed to the `account.deletion_requested` fact, in the strict enriched new-producer shape (M9.2): the tolerant `EventEnvelope` base plus the always-present lineage + aggregate identity a new producer must emit. `aggregateVersion` stays optional. The envelope MAJOR is pinned to this contract's x-contract.version (1). This event carries no completion, purge, or identity-deletion field by design — it cannot masquerade as a finished deletion.
type AccountDeletionRequestedEvent struct {
	EventID          string                            `json:"eventId"`                    // required
	Type             AccountDeletionRequestedEventType `json:"type"`                       // required
	Version          string                            `json:"version"`                    // required
	OccurredAt       string                            `json:"occurredAt"`                 // required
	TraceID          string                            `json:"traceId"`                    // required
	Producer         string                            `json:"producer"`                   // required
	Payload          AccountDeletionRequestedPayload   `json:"payload"`                    // required
	CorrelationID    string                            `json:"correlationId"`              // required
	CausationID      *string                           `json:"causationId"`                // required, nullable
	AggregateType    string                            `json:"aggregateType"`              // required
	AggregateID      string                            `json:"aggregateId"`                // required
	AggregateVersion *int64                            `json:"aggregateVersion,omitempty"` // optional
	Traceparent      *string                           `json:"traceparent,omitempty"`      // optional
	Tracestate       *string                           `json:"tracestate,omitempty"`       // optional
}

// Discriminant literal for this event contract (MIGRATION_ROADMAP §M40.1 / PLATFORM_ARCHITECTURE §FTA35 exact wire name). It is `account.deletion_requested` — a REQUEST — never `account.deletion_completed` / `account.deleted` / `account.terminated`.
type AccountDeletionRequestedEventType string

const (
	AccountDeletionRequestedEventTypeAccountDeletionRequested AccountDeletionRequestedEventType = "account.deletion_requested"
)

// Bounded payload: stable identifiers only (§C9.1). The request-acceptance time is the envelope `occurredAt`. Deliberately minimal: no field asserts that data was deleted, that the identity was removed, or that the workflow completed — the account is in `pending_deletion`, and only that.
type AccountDeletionRequestedPayload struct {
	UserID string `json:"userId"` // required
}

// EventEnvelope narrowed to the `account.deletion_cancelled` fact, in the strict enriched new-producer shape (M9.2), PLUS a REQUIRED `aggregateVersion`: the account status version the cancellation transition wrote (the same per-account sequence `account.status.changed` carries), so a consumer can order a cancellation against the request (whose `account.deletion_requested` from this producer carries the `aggregateVersion` its request transition wrote, V014) and drop a stale replay. It SHARES its `aggregateVersion` (and its `correlationId`) with the paired `account.status.changed` of the same cancellation: both announce the one transition, so a consumer that dedupes or orders by `aggregateVersion` alone must also key on `type`. The envelope MAJOR is pinned to this contract's x-contract.version (1).
type AccountDeletionCancelledEvent struct {
	EventID          string                            `json:"eventId"`               // required
	Type             AccountDeletionCancelledEventType `json:"type"`                  // required
	Version          string                            `json:"version"`               // required
	OccurredAt       string                            `json:"occurredAt"`            // required
	TraceID          string                            `json:"traceId"`               // required
	Producer         string                            `json:"producer"`              // required
	Payload          AccountDeletionCancelledPayload   `json:"payload"`               // required
	CorrelationID    string                            `json:"correlationId"`         // required
	CausationID      *string                           `json:"causationId"`           // required, nullable
	AggregateType    string                            `json:"aggregateType"`         // required
	AggregateID      string                            `json:"aggregateId"`           // required
	AggregateVersion int64                             `json:"aggregateVersion"`      // required
	Traceparent      *string                           `json:"traceparent,omitempty"` // optional
	Tracestate       *string                           `json:"tracestate,omitempty"`  // optional
}

// Discriminant literal for this event contract. It is a CANCELLATION of a pending request — never `account.reactivated` / `account.restored` of a terminated account.
type AccountDeletionCancelledEventType string

const (
	AccountDeletionCancelledEventTypeAccountDeletionCancelled AccountDeletionCancelledEventType = "account.deletion_cancelled"
)

// Bounded payload: stable identifiers + the restored standing only (§C9.1). The cancellation time is the envelope `occurredAt`. No profile data, no credentials, no actor identity.
type AccountDeletionCancelledPayload struct {
	UserID           string               `json:"userId"`           // required
	RestoredStanding AccountStandingState `json:"restoredStanding"` // required
}

// EventEnvelope narrowed to the `account.restrictions.changed` fact, in the strict enriched new-producer shape (M9.2), PLUS a REQUIRED `aggregateVersion`: the per-account status version the change wrote (the same monotonic sequence `account.status.changed` carries — one clock per account). A projection uses it for ordering, idempotency (an already-applied version is a no-op) and stale-event rejection. The envelope MAJOR is pinned to this contract's x-contract.version (1).
type AccountRestrictionsChangedEvent struct {
	EventID          string                              `json:"eventId"`               // required
	Type             AccountRestrictionsChangedEventType `json:"type"`                  // required
	Version          string                              `json:"version"`               // required
	OccurredAt       string                              `json:"occurredAt"`            // required
	TraceID          string                              `json:"traceId"`               // required
	Producer         string                              `json:"producer"`              // required
	Payload          AccountRestrictionsChangedPayload   `json:"payload"`               // required
	CorrelationID    string                              `json:"correlationId"`         // required
	CausationID      *string                             `json:"causationId"`           // required, nullable
	AggregateType    string                              `json:"aggregateType"`         // required
	AggregateID      string                              `json:"aggregateId"`           // required
	AggregateVersion int64                               `json:"aggregateVersion"`      // required
	Traceparent      *string                             `json:"traceparent,omitempty"` // optional
	Tracestate       *string                             `json:"tracestate,omitempty"`  // optional
}

// Discriminant literal for this event contract.
type AccountRestrictionsChangedEventType string

const (
	AccountRestrictionsChangedEventTypeAccountRestrictionsChanged AccountRestrictionsChangedEventType = "account.restrictions.changed"
)

// The exact platform-global account-security restriction vocabulary (owner decision W2-OWN-2). Exact wire literals; MUST NOT be renamed or extended in v1. `global_lock` = every authenticated action of the account is refused; `step_up_required` = sensitive actions require a recent re-authentication.
type AccountRestriction string

const (
	AccountRestrictionGlobalLock     AccountRestriction = "global_lock"
	AccountRestrictionStepUpRequired AccountRestriction = "step_up_required"
)

// Which change this event records for `restriction`: `set` (the restriction now applies) or `cleared` (it no longer applies).
type AccountRestrictionChange string

const (
	AccountRestrictionChangeSet     AccountRestrictionChange = "set"
	AccountRestrictionChangeCleared AccountRestrictionChange = "cleared"
)

// Bounded payload (§C9.1): sufficient for a downstream security projection to update WITHOUT a synchronous Account Lifecycle lookup. `restriction` + `change` name the one change; `restrictions` is the COMPLETE set of restrictions in force AFTER it (a projection sets its local set to exactly this value).
type AccountRestrictionsChangedPayload struct {
	UserID       string                   `json:"userId"`       // required
	Restriction  AccountRestriction       `json:"restriction"`  // required
	Change       AccountRestrictionChange `json:"change"`       // required
	Restrictions []AccountRestriction     `json:"restrictions"` // required
}

// EventEnvelope narrowed to the `examCatalog.examVersionPublished` fact, in the strict enriched new-producer shape (M9.2).
type ExamVersionPublishedEvent struct {
	EventID          string                        `json:"eventId"`                    // required
	Type             ExamVersionPublishedEventType `json:"type"`                       // required
	Version          string                        `json:"version"`                    // required
	OccurredAt       string                        `json:"occurredAt"`                 // required
	TraceID          string                        `json:"traceId"`                    // required
	Producer         string                        `json:"producer"`                   // required
	Payload          ExamVersionPublishedPayload   `json:"payload"`                    // required
	CorrelationID    string                        `json:"correlationId"`              // required
	CausationID      *string                       `json:"causationId"`                // required, nullable
	AggregateType    string                        `json:"aggregateType"`              // required
	AggregateID      string                        `json:"aggregateId"`                // required
	AggregateVersion *int64                        `json:"aggregateVersion,omitempty"` // optional
	Traceparent      *string                       `json:"traceparent,omitempty"`      // optional
	Tracestate       *string                       `json:"tracestate,omitempty"`       // optional
}

// Discriminant literal for this event contract.
type ExamVersionPublishedEventType string

const (
	ExamVersionPublishedEventTypeExamCatalogExamVersionPublished ExamVersionPublishedEventType = "examCatalog.examVersionPublished"
)

// Bounded payload: stable identifiers only (§C9.1). The publication time is the envelope `occurredAt`.
type ExamVersionPublishedPayload struct {
	ExamVersionID    string `json:"examVersionId"`    // required
	ExamDefinitionID string `json:"examDefinitionId"` // required
}

// EventEnvelope narrowed to the `curriculum.curriculumVersionPublished` fact, in the strict enriched new-producer shape (M9.2).
type CurriculumVersionPublishedEvent struct {
	EventID          string                              `json:"eventId"`                    // required
	Type             CurriculumVersionPublishedEventType `json:"type"`                       // required
	Version          string                              `json:"version"`                    // required
	OccurredAt       string                              `json:"occurredAt"`                 // required
	TraceID          string                              `json:"traceId"`                    // required
	Producer         string                              `json:"producer"`                   // required
	Payload          CurriculumVersionPublishedPayload   `json:"payload"`                    // required
	CorrelationID    string                              `json:"correlationId"`              // required
	CausationID      *string                             `json:"causationId"`                // required, nullable
	AggregateType    string                              `json:"aggregateType"`              // required
	AggregateID      string                              `json:"aggregateId"`                // required
	AggregateVersion *int64                              `json:"aggregateVersion,omitempty"` // optional
	Traceparent      *string                             `json:"traceparent,omitempty"`      // optional
	Tracestate       *string                             `json:"tracestate,omitempty"`       // optional
}

// Discriminant literal for this event contract.
type CurriculumVersionPublishedEventType string

const (
	CurriculumVersionPublishedEventTypeCurriculumCurriculumVersionPublished CurriculumVersionPublishedEventType = "curriculum.curriculumVersionPublished"
)

// Bounded payload: stable identifiers only (§C9.1). The publication time is the envelope `occurredAt`.
type CurriculumVersionPublishedPayload struct {
	CurriculumVersionID string `json:"curriculumVersionId"` // required
}

// EventEnvelope narrowed to the `preparation.preparationCreated` fact, in the strict enriched new-producer shape (M9.2).
type PreparationCreatedEvent struct {
	EventID          string                      `json:"eventId"`                    // required
	Type             PreparationCreatedEventType `json:"type"`                       // required
	Version          string                      `json:"version"`                    // required
	OccurredAt       string                      `json:"occurredAt"`                 // required
	TraceID          string                      `json:"traceId"`                    // required
	Producer         string                      `json:"producer"`                   // required
	Payload          PreparationCreatedPayload   `json:"payload"`                    // required
	CorrelationID    string                      `json:"correlationId"`              // required
	CausationID      *string                     `json:"causationId"`                // required, nullable
	AggregateType    string                      `json:"aggregateType"`              // required
	AggregateID      string                      `json:"aggregateId"`                // required
	AggregateVersion *int64                      `json:"aggregateVersion,omitempty"` // optional
	Traceparent      *string                     `json:"traceparent,omitempty"`      // optional
	Tracestate       *string                     `json:"tracestate,omitempty"`       // optional
}

// Discriminant literal for this event contract.
type PreparationCreatedEventType string

const (
	PreparationCreatedEventTypePreparationPreparationCreated PreparationCreatedEventType = "preparation.preparationCreated"
)

// Bounded payload: stable identifiers only (§C9.1). The creation time is the envelope `occurredAt`.
type PreparationCreatedPayload struct {
	PreparationID       string `json:"preparationId"`       // required
	UserID              string `json:"userId"`              // required
	ExamVersionID       string `json:"examVersionId"`       // required
	CurriculumVersionID string `json:"curriculumVersionId"` // required
}

// EventEnvelope narrowed to the KE legacy mutation fact, in the strict enriched new-producer shape (M9.2) plus a REQUIRED `aggregateVersion` (the global authoring stream sequence, >= 1). The envelope MAJOR is pinned to this contract's x-contract.version (1). `occurredAt` is the Core commit time of the op — the `published_at` of a `LEGACY_SHADOW` ContentVersion minted from this fact.
type KeLegacyMutationRecordedEvent struct {
	EventID          string                            `json:"eventId"`               // required
	Type             KeLegacyMutationRecordedEventType `json:"type"`                  // required
	Version          string                            `json:"version"`               // required
	OccurredAt       string                            `json:"occurredAt"`            // required
	TraceID          string                            `json:"traceId"`               // required
	Producer         KeLegacyMutationProducer          `json:"producer"`              // required
	Payload          KeLegacyMutationPayload           `json:"payload"`               // required
	CorrelationID    string                            `json:"correlationId"`         // required
	CausationID      *string                           `json:"causationId"`           // required, nullable
	AggregateType    KeLegacyMutationAggregateType     `json:"aggregateType"`         // required
	AggregateID      KeLegacyMutationAggregateId       `json:"aggregateId"`           // required
	AggregateVersion int64                             `json:"aggregateVersion"`      // required
	Traceparent      *string                           `json:"traceparent,omitempty"` // optional
	Tracestate       *string                           `json:"tracestate,omitempty"`  // optional
}

// Discriminant literal for this event contract.
type KeLegacyMutationRecordedEventType string

const (
	KeLegacyMutationRecordedEventTypeKnowledgeEngineLegacyMutationRecorded KeLegacyMutationRecordedEventType = "knowledge_engine.legacy.mutation_recorded"
)

// The only producer: the Core monolith (it is the KE authority until the §M15.4 cutover).
type KeLegacyMutationProducer string

const (
	KeLegacyMutationProducerKpssCore KeLegacyMutationProducer = "kpss-core"
)

// The one global authoring stream.
type KeLegacyMutationAggregateType string

const (
	KeLegacyMutationAggregateTypeKnowledgeEngineAuthoring KeLegacyMutationAggregateType = "knowledge_engine_authoring"
)

// The one global authoring stream has the fixed id `global`.
type KeLegacyMutationAggregateId string

const (
	KeLegacyMutationAggregateIdGlobal KeLegacyMutationAggregateId = "global"
)

// What ONE committed Core KE op did. `input`, `generated` and `effects` together let Spring replay the op deterministically and prove parity.
type KeLegacyMutationPayload struct {
	Op                KeAuthoringOp                `json:"op"`                          // required
	Actor             KeLegacyMutationActor        `json:"actor"`                       // required
	Input             interface{}                  `json:"input"`                       // required
	Generated         interface{}                  `json:"generated"`                   // required
	Effects           []KeLegacyMutationEffect     `json:"effects"`                     // required
	Publication       *KeLegacyMutationPublication `json:"publication,omitempty"`       // optional
	ValidationResults *[]KeLegacyValidationResult  `json:"validationResults,omitempty"` // optional
}

// The Core-resolved actor of the op.
type KeLegacyMutationActor struct {
	UserID string `json:"userId"` // required
	Role   KeRole `json:"role"`   // required
}

// One KE row written by the op.
type KeLegacyMutationEffect struct {
	Table         KeAuthoringTable `json:"table"`         // required
	Key           string           `json:"key"`           // required
	PostStateHash *string          `json:"postStateHash"` // required, nullable
}

// The artifact the op published and the hash of its published body.
type KeLegacyMutationPublication struct {
	Kind       KeArtifactKind `json:"kind"`       // required
	ArtifactID string         `json:"artifactId"` // required
	Semver     *string        `json:"semver"`     // required, nullable
	BodyHash   string         `json:"bodyHash"`   // required
}

// One Core `validation_result` row written by the op, carried verbatim as evidence.
type KeLegacyValidationResult struct {
	ID              string                 `json:"id"`              // required
	Seq             int64                  `json:"seq"`             // required
	EntityRef       string                 `json:"entityRef"`       // required
	Version         *string                `json:"version"`         // required, nullable
	Overall         KeValidationResultKind `json:"overall"`         // required
	ViolatedCodes   []string               `json:"violatedCodes"`   // required
	Loci            []string               `json:"loci"`            // required
	RegistryVersion string                 `json:"registryVersion"` // required
}

// Fail-closed outcomes. Producer side (the op rolls back): `ENVELOPE_OVERSIZE` (UTF-8 bytes of JSON.stringify(envelope) > 262144), `NON_CANONICAL_JSON` (the envelope is not RFC 8785-canonicalizable), `INVALID_ENVELOPE`, `INVALID_PAYLOAD`. Consumer side (halt, never skip): `SEQUENCE_GAP` (aggregateVersion > last applied + 1), `SEQUENCE_CONFLICT` (an already-applied aggregateVersion arrives with a different eventId).
type KeLegacyFactFailureCode string

const (
	KeLegacyFactFailureCodeENVELOPEOVERSIZE KeLegacyFactFailureCode = "ENVELOPE_OVERSIZE"
	KeLegacyFactFailureCodeNONCANONICALJSON KeLegacyFactFailureCode = "NON_CANONICAL_JSON"
	KeLegacyFactFailureCodeINVALIDENVELOPE  KeLegacyFactFailureCode = "INVALID_ENVELOPE"
	KeLegacyFactFailureCodeINVALIDPAYLOAD   KeLegacyFactFailureCode = "INVALID_PAYLOAD"
	KeLegacyFactFailureCodeSEQUENCEGAP      KeLegacyFactFailureCode = "SEQUENCE_GAP"
	KeLegacyFactFailureCodeSEQUENCECONFLICT KeLegacyFactFailureCode = "SEQUENCE_CONFLICT"
)

// EventEnvelope narrowed to the KE ContentVersion publication fact, in the strict enriched new-producer shape (M9.2) plus a REQUIRED `aggregateVersion`. The aggregate is ONE artifact: `aggregateId` = the artifact id and `aggregateVersion` = the ContentVersion's `publishSequence` (per artifact: 1, 2, 3, … without gaps). The envelope MAJOR is pinned to this contract's x-contract.version (1).
type KeContentVersionPublishedEvent struct {
	EventID          string                                 `json:"eventId"`               // required
	Type             KeContentVersionPublishedEventType     `json:"type"`                  // required
	Version          string                                 `json:"version"`               // required
	OccurredAt       string                                 `json:"occurredAt"`            // required
	TraceID          string                                 `json:"traceId"`               // required
	Producer         string                                 `json:"producer"`              // required
	Payload          KeContentVersionPublishedPayload       `json:"payload"`               // required
	CorrelationID    string                                 `json:"correlationId"`         // required
	CausationID      *string                                `json:"causationId"`           // required, nullable
	AggregateType    KeContentVersionPublishedAggregateType `json:"aggregateType"`         // required
	AggregateID      string                                 `json:"aggregateId"`           // required
	AggregateVersion int64                                  `json:"aggregateVersion"`      // required
	Traceparent      *string                                `json:"traceparent,omitempty"` // optional
	Tracestate       *string                                `json:"tracestate,omitempty"`  // optional
}

// Discriminant literal for this event contract.
type KeContentVersionPublishedEventType string

const (
	KeContentVersionPublishedEventTypeKnowledgeEngineContentVersionPublished KeContentVersionPublishedEventType = "knowledge_engine.content_version.published"
)

// The aggregate is one KE artifact (its ContentVersion stream).
type KeContentVersionPublishedAggregateType string

const (
	KeContentVersionPublishedAggregateTypeKnowledgeEngineArtifact KeContentVersionPublishedAggregateType = "knowledge_engine_artifact"
)

// The identity and hash of ONE immutable ContentVersion. CLOSED (`additionalProperties: false`): the body, the legacy map row, owner ids and every other column can never ride along.
type KeContentVersionPublishedPayload struct {
	ContentVersionID  string                 `json:"contentVersionId"`  // required
	ArtifactKind      KeArtifactKind         `json:"artifactKind"`      // required
	ArtifactID        string                 `json:"artifactId"`        // required
	PublishSequence   int64                  `json:"publishSequence"`   // required
	LegacySemver      *string                `json:"legacySemver"`      // required, nullable
	ContentHash       string                 `json:"contentHash"`       // required
	Origin            KeContentVersionOrigin `json:"origin"`            // required
	PublishedAt       string                 `json:"publishedAt"`       // required
	PublishedAtSource KePublishedAtSource    `json:"publishedAtSource"` // required
}

// EventEnvelope narrowed to the Question Bank publication fact, in the strict enriched new-producer shape (M9.2) plus a REQUIRED `aggregateVersion`. The aggregate is ONE question: `aggregateId` = the question id and `aggregateVersion` = the version's `publishSequence` (per question: 1, 2, 3, … without gaps — V017 enforces it). The envelope MAJOR is pinned to this contract's x-contract.version (1).
type QuestionBankQuestionVersionPublishedEvent struct {
	EventID          string                                            `json:"eventId"`               // required
	Type             QuestionBankQuestionVersionPublishedEventType     `json:"type"`                  // required
	Version          string                                            `json:"version"`               // required
	OccurredAt       string                                            `json:"occurredAt"`            // required
	TraceID          string                                            `json:"traceId"`               // required
	Producer         string                                            `json:"producer"`              // required
	Payload          QuestionBankQuestionVersionPublishedPayload       `json:"payload"`               // required
	CorrelationID    string                                            `json:"correlationId"`         // required
	CausationID      *string                                           `json:"causationId"`           // required, nullable
	AggregateType    QuestionBankQuestionVersionPublishedAggregateType `json:"aggregateType"`         // required
	AggregateID      string                                            `json:"aggregateId"`           // required
	AggregateVersion int64                                             `json:"aggregateVersion"`      // required
	Traceparent      *string                                           `json:"traceparent,omitempty"` // optional
	Tracestate       *string                                           `json:"tracestate,omitempty"`  // optional
}

// Discriminant literal for this event contract.
type QuestionBankQuestionVersionPublishedEventType string

const (
	QuestionBankQuestionVersionPublishedEventTypeQuestionBankQuestionVersionPublished QuestionBankQuestionVersionPublishedEventType = "question_bank.question_version.published"
)

// The aggregate is one question (its QuestionVersion stream).
type QuestionBankQuestionVersionPublishedAggregateType string

const (
	QuestionBankQuestionVersionPublishedAggregateTypeQuestionBankQuestion QuestionBankQuestionVersionPublishedAggregateType = "question_bank_question"
)

// Where a question / version comes from — exactly the V017 `chk_question_origin` list. MIGRATION_BASELINE is always publish sequence 1 and is the only origin that may carry no concept ids (decision T9).
type QuestionBankQuestionOrigin string

const (
	QuestionBankQuestionOriginAUTHORED          QuestionBankQuestionOrigin = "AUTHORED"
	QuestionBankQuestionOriginMIGRATIONBASELINE QuestionBankQuestionOrigin = "MIGRATION_BASELINE"
)

// The identity and learner-safe facts of ONE immutable QuestionVersion. CLOSED (`additionalProperties: false`, and every nested object closed): no answer key, rubric, rationale text, correctness marker, stem or option text can ever ride along.
type QuestionBankQuestionVersionPublishedPayload struct {
	QuestionVersionID      string                             `json:"questionVersionId"`      // required
	QuestionID             string                             `json:"questionId"`             // required
	PublishSequence        int64                              `json:"publishSequence"`        // required
	Origin                 QuestionBankQuestionOrigin         `json:"origin"`                 // required
	Subject                QuestionBankSubject                `json:"subject"`                // required
	Difficulty             *string                            `json:"difficulty"`             // required, nullable
	ConceptIds             []string                           `json:"conceptIds"`             // required
	OptionIds              []string                           `json:"optionIds"`              // required
	ExamMappings           []QuestionBankExamMapping          `json:"examMappings"`           // required
	RationaleReleasePolicy QuestionBankRationaleReleasePolicy `json:"rationaleReleasePolicy"` // required
	ContentHash            string                             `json:"contentHash"`            // required
	PublishedAt            string                             `json:"publishedAt"`            // required
}

// The CONTENT-HASH INPUT of one QuestionVersion: exactly its learner-safe stored content. NEVER carried in the event. `contentHash` = lowercase hex sha256 of the UTF-8 bytes of the RFC 8785 (JCS) canonical JSON of this object (member names sorted by UTF-16 code units; JSON.stringify string escaping). The answer key, rubric and unreleased rationale are deliberately EXCLUDED: with at most 11 options, a hash over the key would let anyone holding the learner content recover the key by trying each option. CLOSED: an extra member would silently change the hash.
type QuestionBankPublishedQuestionBody struct {
	QuestionID             string                             `json:"questionId"`             // required
	Subject                QuestionBankSubject                `json:"subject"`                // required
	Stem                   string                             `json:"stem"`                   // required
	Options                []QuestionBankPublishedOption      `json:"options"`                // required
	Difficulty             *string                            `json:"difficulty"`             // required, nullable
	ConceptIds             []string                           `json:"conceptIds"`             // required
	RationaleReleasePolicy QuestionBankRationaleReleasePolicy `json:"rationaleReleasePolicy"` // required
	ReleasedRationale      *string                            `json:"releasedRationale"`      // required, nullable
}

// One published option: exactly the V017 `is_learner_option_list` element shape {id, text} — no correctness marker can exist here.
type QuestionBankPublishedOption struct {
	ID   string `json:"id"`   // required
	Text string `json:"text"` // required
}

// EventEnvelope narrowed to the `game.session.completed` fact in the strict enriched new-producer shape (M9.2). The envelope MAJOR is pinned to this contract's x-contract.version (1). The envelope stays open (tolerant reader); the payload is closed.
type GameSessionCompletedEvent struct {
	EventID          string                            `json:"eventId"`                    // required
	Type             GameSessionCompletedEventType     `json:"type"`                       // required
	Version          string                            `json:"version"`                    // required
	OccurredAt       string                            `json:"occurredAt"`                 // required
	TraceID          string                            `json:"traceId"`                    // required
	Producer         string                            `json:"producer"`                   // required
	Payload          GameSessionCompletedPayload       `json:"payload"`                    // required
	CorrelationID    string                            `json:"correlationId"`              // required
	CausationID      *string                           `json:"causationId"`                // required, nullable
	AggregateType    GameSessionCompletedAggregateType `json:"aggregateType"`              // required
	AggregateID      string                            `json:"aggregateId"`                // required
	AggregateVersion *int64                            `json:"aggregateVersion,omitempty"` // optional
	Traceparent      *string                           `json:"traceparent,omitempty"`      // optional
	Tracestate       *string                           `json:"tracestate,omitempty"`       // optional
}

// Discriminant literal (= `EVENT_TYPES.GAME_SESSION_COMPLETED`).
type GameSessionCompletedEventType string

const (
	GameSessionCompletedEventTypeGameSessionCompleted GameSessionCompletedEventType = "game.session.completed"
)

// The aggregate kind: one game session.
type GameSessionCompletedAggregateType string

const (
	GameSessionCompletedAggregateTypeGameSession GameSessionCompletedAggregateType = "game-session"
)

// The game mode of the session (the hand-written `GameMode`).
type GameSessionCompletedMode string

const (
	GameSessionCompletedModeHizliTur GameSessionCompletedMode = "hizli-tur"
)

// Bounded, CLOSED payload: stable identifiers plus the server-computed result summary of the committed finalization (§C9.1). No answers, no answer key, no scope slugs.
type GameSessionCompletedPayload struct {
	SessionID           string                   `json:"sessionId"`           // required
	UserID              string                   `json:"userId"`              // required
	Mode                GameSessionCompletedMode `json:"mode"`                // required
	FinalizationVersion int64                    `json:"finalizationVersion"` // required
	TotalScore          int64                    `json:"totalScore"`          // required
	CorrectCount        int64                    `json:"correctCount"`        // required
	WrongCount          int64                    `json:"wrongCount"`          // required
	IsPerfect           bool                     `json:"isPerfect"`           // required
	DurationMs          int64                    `json:"durationMs"`          // required
	CompletedAt         string                   `json:"completedAt"`         // required
}

// EventEnvelope narrowed to the `notification.created` fact in the strict enriched new-producer shape (M9.2). The envelope MAJOR is pinned to this contract's x-contract.version (1). The envelope stays open (tolerant reader); the payload is closed.
type NotificationCreatedEvent struct {
	EventID          string                           `json:"eventId"`                    // required
	Type             NotificationCreatedEventType     `json:"type"`                       // required
	Version          string                           `json:"version"`                    // required
	OccurredAt       string                           `json:"occurredAt"`                 // required
	TraceID          string                           `json:"traceId"`                    // required
	Producer         string                           `json:"producer"`                   // required
	Payload          NotificationCreatedPayload       `json:"payload"`                    // required
	CorrelationID    string                           `json:"correlationId"`              // required
	CausationID      *string                          `json:"causationId"`                // required, nullable
	AggregateType    NotificationCreatedAggregateType `json:"aggregateType"`              // required
	AggregateID      string                           `json:"aggregateId"`                // required
	AggregateVersion *int64                           `json:"aggregateVersion,omitempty"` // optional
	Traceparent      *string                          `json:"traceparent,omitempty"`      // optional
	Tracestate       *string                          `json:"tracestate,omitempty"`       // optional
}

// Discriminant literal for this event contract.
type NotificationCreatedEventType string

const (
	NotificationCreatedEventTypeNotificationCreated NotificationCreatedEventType = "notification.created"
)

// The aggregate kind: the producer-side fact that caused the notification, identified by `sourceKey`.
type NotificationCreatedAggregateType string

const (
	NotificationCreatedAggregateTypeNotificationSource NotificationCreatedAggregateType = "notification-source"
)

// The producing context. v1: `social` only.
type NotificationSourceContext string

const (
	NotificationSourceContextSocial NotificationSourceContext = "social"
)

// What happened (closed v1 vocabulary, D-W11-14). `mention` has no producer and is excluded.
type NotificationKind string

const (
	NotificationKindSocialFollow  NotificationKind = "social.follow"
	NotificationKindSocialComment NotificationKind = "social.comment"
	NotificationKindSocialLike    NotificationKind = "social.like"
)

// Template parameters of the notification: at most 8 entries; each key a 1–32 character ASCII identifier (`^[A-Za-z][A-Za-z0-9_]{0,31}$`), each value a string of at most 128 characters. Never a secret, token, e-mail address or raw content body.
type NotificationParams struct {
}

// Bounded, CLOSED payload (§C9.1).
type NotificationCreatedPayload struct {
	SourceContext   NotificationSourceContext `json:"sourceContext"`   // required
	SourceKey       string                    `json:"sourceKey"`       // required
	RecipientUserID string                    `json:"recipientUserId"` // required
	Kind            NotificationKind          `json:"kind"`            // required
	Params          NotificationParams        `json:"params"`          // required
	OccurredAt      string                    `json:"occurredAt"`      // required
}

// The digest of ONE legacy free-text value (T19): `sha256` = lowercase hex SHA-256 of the value's UTF-8 bytes, `length` = the UTF-8 byte count. Used for `study_sessions.source`, `wrong_answers.source`, `wrong_answers.correct_reasoning` and the PostgreSQL `mastery_components::text` rendering (C32). The raw text reaches Spring only through the baseline route and the per-user re-baseline.
type TextDigest struct {
	Sha256 string `json:"sha256"` // required
	Length int64  `json:"length"` // required
}

// A `TextDigest` of a NULLABLE legacy column, or `null` exactly when the column is SQL NULL (the digest of the empty string is a real digest, never `null`). Same fields and rules as `TextDigest`.
type TextDigestOrNull struct {
	Sha256 string `json:"sha256"` // required
	Length int64  `json:"length"` // required
}

// The digest of `wrong_answers.tags` (TEXT[] NOT NULL, T19): `sha256` = lowercase hex SHA-256 of the UTF-8 bytes of the RFC 8785 (JCS) serialization of the tags as a JSON array exactly as PostgreSQL `to_jsonb(tags)` renders it (array order and nesting kept, a SQL NULL element as JSON `null`; for an array of strings and nulls JCS equals ECMAScript `JSON.stringify`); `count` = the number of leaf elements (PostgreSQL `cardinality(tags)`, NULL elements included).
type TagsDigest struct {
	Sha256 string `json:"sha256"` // required
	Count  int64  `json:"count"`  // required
}

// Discriminant literal of the ONE Wave 7 per-learner stream (T4): the learner's Learning facts across all five datasets. `aggregateId` = the learner's user id; `aggregateVersion` = `learning_fact_stream.last_sequence`, gapless per learner, allocated in the same local transaction as the legacy write.
type LearnerLearningFactsAggregateType string

const (
	LearnerLearningFactsAggregateTypeLearnerLearningFacts LearnerLearningFactsAggregateType = "learner_learning_facts"
)

// The strict enriched-producer shape for `topic.progress.changed` v1: the tolerant `EventEnvelope` base plus the always-present lineage + aggregate identity of a new producer, PLUS a REQUIRED `aggregateVersion` (the learner's `learning_fact_stream` sequence, >= 1). The envelope MAJOR is pinned to this contract's x-contract.version (1).
type TopicProgressChangedEvent struct {
	EventID          string                            `json:"eventId"`               // required
	Type             TopicProgressChangedEventType     `json:"type"`                  // required
	Version          string                            `json:"version"`               // required
	OccurredAt       string                            `json:"occurredAt"`            // required
	TraceID          string                            `json:"traceId"`               // required
	Producer         string                            `json:"producer"`              // required
	Payload          TopicProgressChangedPayload       `json:"payload"`               // required
	CorrelationID    string                            `json:"correlationId"`         // required
	CausationID      *string                           `json:"causationId"`           // required, nullable
	AggregateType    LearnerLearningFactsAggregateType `json:"aggregateType"`         // required
	AggregateID      string                            `json:"aggregateId"`           // required
	AggregateVersion int64                             `json:"aggregateVersion"`      // required
	Traceparent      *string                           `json:"traceparent,omitempty"` // optional
	Tracestate       *string                           `json:"tracestate,omitempty"`  // optional
}

// Discriminant literal for this event contract (`topic.progress.changed`).
type TopicProgressChangedEventType string

const (
	TopicProgressChangedEventTypeTopicProgressChanged TopicProgressChangedEventType = "topic.progress.changed"
)

// The `topic.progress.changed` payload: the learner, the legacy topic key, the producer-defined `cause` and either the row's complete state (`deleted: false`) or `state: null` (`deleted: true`). `state` is `null` iff `deleted` (if/then/else below).
type TopicProgressChangedPayload struct {
	UserID   string                    `json:"userId"`   // required
	TopicKey string                    `json:"topicKey"` // required
	Deleted  bool                      `json:"deleted"`  // required
	Cause    TopicProgressChangedCause `json:"cause"`    // required
	State    TopicProgressFactState    `json:"state"`    // required
}

// The producer-defined write path that changed the row (CLOSED; drives the T20 formula check): `topic_completed` = setTopicCompleted; `mastery_updated` = updateMastery (a caller-supplied score); `cron_mastery` = runCronMastery (emitted only on a value change or the first computation, D-W7-14); `import_backup` = importBackup.
type TopicProgressChangedCause string

const (
	TopicProgressChangedCauseTopicCompleted TopicProgressChangedCause = "topic_completed"
	TopicProgressChangedCauseMasteryUpdated TopicProgressChangedCause = "mastery_updated"
	TopicProgressChangedCauseCronMastery    TopicProgressChangedCause = "cron_mastery"
	TopicProgressChangedCauseImportBackup   TopicProgressChangedCause = "import_backup"
)

// The complete state of ONE `user_topic_progress` row after the write, or `null` for a removed row (`deleted: true`). Legacy has no completion timestamp, so none is carried; `masteryComponents` = `TextDigestOrNull` of the PostgreSQL `mastery_components::text` rendering (the bytes the producer reads with `RETURNING mastery_components::text`; `null` iff the JSONB column is SQL NULL): raw JSON never rides the outbox (C32, D-W7-27). `id` and `mastery_input_version` are not carried (the row is keyed by `(userId, topicKey)`; the nightly cron bumps the version with no fact, D-W7-14).
type TopicProgressFactState struct {
	IsCompleted         bool             `json:"isCompleted"`         // required
	MasteryScore        int64            `json:"masteryScore"`        // required
	MasteryComponents   TextDigestOrNull `json:"masteryComponents"`   // required
	MasteryCalculatedAt *string          `json:"masteryCalculatedAt"` // required, nullable
	CreatedAt           string           `json:"createdAt"`           // required
	UpdatedAt           string           `json:"updatedAt"`           // required
}

// The strict enriched-producer shape for `wrong.answer.changed` v1: the tolerant `EventEnvelope` base plus the always-present lineage + aggregate identity of a new producer, PLUS a REQUIRED `aggregateVersion` (the learner's `learning_fact_stream` sequence, >= 1). The envelope MAJOR is pinned to this contract's x-contract.version (1).
type WrongAnswerChangedEvent struct {
	EventID          string                            `json:"eventId"`               // required
	Type             WrongAnswerChangedEventType       `json:"type"`                  // required
	Version          string                            `json:"version"`               // required
	OccurredAt       string                            `json:"occurredAt"`            // required
	TraceID          string                            `json:"traceId"`               // required
	Producer         string                            `json:"producer"`              // required
	Payload          WrongAnswerChangedPayload         `json:"payload"`               // required
	CorrelationID    string                            `json:"correlationId"`         // required
	CausationID      *string                           `json:"causationId"`           // required, nullable
	AggregateType    LearnerLearningFactsAggregateType `json:"aggregateType"`         // required
	AggregateID      string                            `json:"aggregateId"`           // required
	AggregateVersion int64                             `json:"aggregateVersion"`      // required
	Traceparent      *string                           `json:"traceparent,omitempty"` // optional
	Tracestate       *string                           `json:"tracestate,omitempty"`  // optional
}

// Discriminant literal for this event contract (`wrong.answer.changed`).
type WrongAnswerChangedEventType string

const (
	WrongAnswerChangedEventTypeWrongAnswerChanged WrongAnswerChangedEventType = "wrong.answer.changed"
)

// The `wrong.answer.changed` payload: the learner, the wrong answer id and either its complete state (`deleted: false`) or `state: null` (`deleted: true`, including a delete whose `ON DELETE CASCADE` also removed its review items and reviews: those removals ride their own `sr.item.state.changed` / `sr.review.recorded` facts). `state` is `null` iff `deleted`.
type WrongAnswerChangedPayload struct {
	UserID        string               `json:"userId"`        // required
	WrongAnswerID string               `json:"wrongAnswerId"` // required
	Deleted       bool                 `json:"deleted"`       // required
	State         WrongAnswerFactState `json:"state"`         // required
}

// The complete state of ONE `wrong_answers` row after the write, or `null` for a removed row. Free text by digest (T19, D-W7-6): `source` = `TextDigestOrNull` of `wrong_answers.source` (TEXT, nullable; `null` iff SQL NULL), `correctReasoning` = `TextDigest` of `wrong_answers.correct_reasoning` (TEXT NOT NULL; a raw string is rejected), `tags` = `TagsDigest` of `wrong_answers.tags` (TEXT[] NOT NULL). `photo_path` (an object-storage pointer) is reduced to `hasPhoto` (data minimisation). Nullability follows the DDL exactly.
type WrongAnswerFactState struct {
	SubjectID          string           `json:"subjectId"`          // required
	TopicID            string           `json:"topicId"`            // required
	Source             TextDigestOrNull `json:"source"`             // required
	Difficulty         string           `json:"difficulty"`         // required
	MistakeReason      string           `json:"mistakeReason"`      // required
	CorrectReasoning   TextDigest       `json:"correctReasoning"`   // required
	Tags               TagsDigest       `json:"tags"`               // required
	Status             string           `json:"status"`             // required
	ConsecutiveCorrect int64            `json:"consecutiveCorrect"` // required
	ExamID             *string          `json:"examId"`             // required, nullable
	HasPhoto           bool             `json:"hasPhoto"`           // required
	CreatedAt          string           `json:"createdAt"`          // required
	UpdatedAt          string           `json:"updatedAt"`          // required
}

// The strict enriched-producer shape for `sr.review.recorded` v1: the tolerant `EventEnvelope` base plus the always-present lineage + aggregate identity of a new producer, PLUS a REQUIRED `aggregateVersion` (the learner's `learning_fact_stream` sequence, >= 1). The envelope MAJOR is pinned to this contract's x-contract.version (1).
type SrReviewRecordedEvent struct {
	EventID          string                            `json:"eventId"`               // required
	Type             SrReviewRecordedEventType         `json:"type"`                  // required
	Version          string                            `json:"version"`               // required
	OccurredAt       string                            `json:"occurredAt"`            // required
	TraceID          string                            `json:"traceId"`               // required
	Producer         string                            `json:"producer"`              // required
	Payload          SrReviewRecordedPayload           `json:"payload"`               // required
	CorrelationID    string                            `json:"correlationId"`         // required
	CausationID      *string                           `json:"causationId"`           // required, nullable
	AggregateType    LearnerLearningFactsAggregateType `json:"aggregateType"`         // required
	AggregateID      string                            `json:"aggregateId"`           // required
	AggregateVersion int64                             `json:"aggregateVersion"`      // required
	Traceparent      *string                           `json:"traceparent,omitempty"` // optional
	Tracestate       *string                           `json:"tracestate,omitempty"`  // optional
}

// Discriminant literal for this event contract (`sr.review.recorded`).
type SrReviewRecordedEventType string

const (
	SrReviewRecordedEventTypeSrReviewRecorded SrReviewRecordedEventType = "sr.review.recorded"
)

// The `sr.review.recorded` payload: the learner, the review row id, its review item and either the recorded review (`change: recorded`) or `review: null` (`change: removed`: a cascade from its review item or wrong answer, or a backup import). `review` is `null` iff `change` is `removed` (if/then/else below).
type SrReviewRecordedPayload struct {
	UserID       string                 `json:"userId"`       // required
	SrReviewID   string                 `json:"srReviewId"`   // required
	ReviewItemID string                 `json:"reviewItemId"` // required
	Change       SrReviewRecordedChange `json:"change"`       // required
	Review       SrReviewFactReview     `json:"review"`       // required
}

// The producer-defined change (CLOSED): `recorded` = a review row was inserted (recordReview, importBackup); `removed` = it disappeared (cascade, importBackup).
type SrReviewRecordedChange string

const (
	SrReviewRecordedChangeRecorded SrReviewRecordedChange = "recorded"
	SrReviewRecordedChangeRemoved  SrReviewRecordedChange = "removed"
)

// The complete `sr_reviews` row of a recorded review, or `null` for a removed one (`change: removed`). `sr_reviews` has no `updated_at`; a review row is never edited in legacy, only inserted or removed.
type SrReviewFactReview struct {
	Result     string `json:"result"`     // required
	StepBefore int64  `json:"stepBefore"` // required
	StepAfter  int64  `json:"stepAfter"`  // required
	ReviewedAt string `json:"reviewedAt"` // required
}

// The strict enriched-producer shape for `study.session.state.changed` v1: the tolerant `EventEnvelope` base plus the always-present lineage + aggregate identity of a new producer, PLUS a REQUIRED `aggregateVersion` (the learner's `learning_fact_stream` sequence, >= 1). The envelope MAJOR is pinned to this contract's x-contract.version (1).
type StudySessionStateChangedEvent struct {
	EventID          string                            `json:"eventId"`               // required
	Type             StudySessionStateChangedEventType `json:"type"`                  // required
	Version          string                            `json:"version"`               // required
	OccurredAt       string                            `json:"occurredAt"`            // required
	TraceID          string                            `json:"traceId"`               // required
	Producer         string                            `json:"producer"`              // required
	Payload          StudySessionStateChangedPayload   `json:"payload"`               // required
	CorrelationID    string                            `json:"correlationId"`         // required
	CausationID      *string                           `json:"causationId"`           // required, nullable
	AggregateType    LearnerLearningFactsAggregateType `json:"aggregateType"`         // required
	AggregateID      string                            `json:"aggregateId"`           // required
	AggregateVersion int64                             `json:"aggregateVersion"`      // required
	Traceparent      *string                           `json:"traceparent,omitempty"` // optional
	Tracestate       *string                           `json:"tracestate,omitempty"`  // optional
}

// Discriminant literal for this event contract (`study.session.state.changed`).
type StudySessionStateChangedEventType string

const (
	StudySessionStateChangedEventTypeStudySessionStateChanged StudySessionStateChangedEventType = "study.session.state.changed"
)

// The `study.session.state.changed` payload: the learner, the session id and either its complete state (`deleted: false`) or `state: null` (`deleted: true`). Emitted on `learning_fact_stream` NEXT TO (never instead of) the existing `study.session.changed` / `study.session.completed` facts on their own stream, which stay untouched for read-api. `state` is `null` iff `deleted`.
type StudySessionStateChangedPayload struct {
	UserID         string                `json:"userId"`         // required
	StudySessionID string                `json:"studySessionId"` // required
	Deleted        bool                  `json:"deleted"`        // required
	State          StudySessionFactState `json:"state"`          // required
}

// The complete state of ONE `study_sessions` row after the write (C4: unlike `study.session.changed` v1 it carries `task_id`, `source` (as `TextDigestOrNull` of the nullable TEXT column, `null` iff SQL NULL) and `created_at`, so the mirror reproduces the legacy row and `LegacyMasteryRecompute` ordering), or `null` for a removed row.
type StudySessionFactState struct {
	Date          string           `json:"date"`          // required
	SubjectID     string           `json:"subjectId"`     // required
	TopicID       string           `json:"topicId"`       // required
	TaskID        *string          `json:"taskId"`        // required, nullable
	QuestionCount int64            `json:"questionCount"` // required
	Correct       int64            `json:"correct"`       // required
	Wrong         int64            `json:"wrong"`         // required
	Blank         int64            `json:"blank"`         // required
	DurationMin   *int64           `json:"durationMin"`   // required, nullable
	Source        TextDigestOrNull `json:"source"`        // required
	CreatedAt     string           `json:"createdAt"`     // required
}

// The strict enriched-producer shape for `sr.item.state.changed` v1: the tolerant `EventEnvelope` base plus the always-present lineage + aggregate identity of a new producer, PLUS a REQUIRED `aggregateVersion` (the learner's `learning_fact_stream` sequence, >= 1). The envelope MAJOR is pinned to this contract's x-contract.version (1).
type SrItemStateChangedEvent struct {
	EventID          string                            `json:"eventId"`               // required
	Type             SrItemStateChangedEventType       `json:"type"`                  // required
	Version          string                            `json:"version"`               // required
	OccurredAt       string                            `json:"occurredAt"`            // required
	TraceID          string                            `json:"traceId"`               // required
	Producer         string                            `json:"producer"`              // required
	Payload          SrItemStateChangedPayload         `json:"payload"`               // required
	CorrelationID    string                            `json:"correlationId"`         // required
	CausationID      *string                           `json:"causationId"`           // required, nullable
	AggregateType    LearnerLearningFactsAggregateType `json:"aggregateType"`         // required
	AggregateID      string                            `json:"aggregateId"`           // required
	AggregateVersion int64                             `json:"aggregateVersion"`      // required
	Traceparent      *string                           `json:"traceparent,omitempty"` // optional
	Tracestate       *string                           `json:"tracestate,omitempty"`  // optional
}

// Discriminant literal for this event contract (`sr.item.state.changed`).
type SrItemStateChangedEventType string

const (
	SrItemStateChangedEventTypeSrItemStateChanged SrItemStateChangedEventType = "sr.item.state.changed"
)

// The `sr.item.state.changed` payload: the learner, the review item id and either its complete state (`deleted: false`) or `state: null` (`deleted: true`; a cross-learner tombstone rides the foreign learner's stream). Emitted NEXT TO (never instead of) the existing `review.item.changed` v1 fact. `state` is `null` iff `deleted`.
type SrItemStateChangedPayload struct {
	UserID       string          `json:"userId"`       // required
	ReviewItemID string          `json:"reviewItemId"` // required
	Deleted      bool            `json:"deleted"`      // required
	State        SrItemFactState `json:"state"`        // required
}

// The complete state of ONE `sr_items` row after the write (C4: unlike `review.item.changed` v1 it carries `created_at` / `updated_at` and the raw, undegraded values), or `null` for a removed row.
type SrItemFactState struct {
	RefType        string  `json:"refType"`        // required
	TopicID        *string `json:"topicId"`        // required, nullable
	WrongAnswerID  *string `json:"wrongAnswerId"`  // required, nullable
	CurrentStep    int64   `json:"currentStep"`    // required
	NextReviewDate string  `json:"nextReviewDate"` // required
	Status         string  `json:"status"`         // required
	LapseCount     int64   `json:"lapseCount"`     // required
	CreatedAt      string  `json:"createdAt"`      // required
	UpdatedAt      string  `json:"updatedAt"`      // required
}

// The strict enriched-producer shape for `planner.program-day.state.changed` v1: the tolerant `EventEnvelope` base plus the always-present lineage + aggregate identity of a new producer, PLUS a REQUIRED `aggregateVersion` (the learner's `planner_fact_stream` sequence, >= 1). The envelope MAJOR is pinned to this contract's x-contract.version (1).
type PlannerProgramDayStateChangedEvent struct {
	EventID          string                                 `json:"eventId"`               // required
	Type             PlannerProgramDayStateChangedEventType `json:"type"`                  // required
	Version          string                                 `json:"version"`               // required
	OccurredAt       string                                 `json:"occurredAt"`            // required
	TraceID          string                                 `json:"traceId"`               // required
	Producer         string                                 `json:"producer"`              // required
	Payload          PlannerProgramDayStateChangedPayload   `json:"payload"`               // required
	CorrelationID    string                                 `json:"correlationId"`         // required
	CausationID      *string                                `json:"causationId"`           // required, nullable
	AggregateType    LearnerPlannerFactsAggregateType       `json:"aggregateType"`         // required
	AggregateID      string                                 `json:"aggregateId"`           // required
	AggregateVersion int64                                  `json:"aggregateVersion"`      // required
	Traceparent      *string                                `json:"traceparent,omitempty"` // optional
	Tracestate       *string                                `json:"tracestate,omitempty"`  // optional
}

// Discriminant literal for this event contract (`planner.program-day.state.changed`).
type PlannerProgramDayStateChangedEventType string

const (
	PlannerProgramDayStateChangedEventTypePlannerProgramDayStateChanged PlannerProgramDayStateChangedEventType = "planner.program-day.state.changed"
)

// Discriminant literal of the ONE Wave 8 per-learner Planner fact stream (T4): the learner's `program_days` and `tasks` row states. `aggregateId` = the learner's user id; `aggregateVersion` = `planner_fact_stream.last_sequence`, gapless per learner, allocated in the same local transaction as the legacy write. Distinct from `learner_planner_days` (`planner.day.changed` v1), which is untouched.
type LearnerPlannerFactsAggregateType string

const (
	LearnerPlannerFactsAggregateTypeLearnerPlannerFacts LearnerPlannerFactsAggregateType = "learner_planner_facts"
)

// The legacy Planner writer whose statement wrote the row (T4), shared by both Planner facts: `provisioned` = ensureProvisioned, `task_status_set` = setTaskStatus, `rest_day` = declareRestDay, `carryover` = carryOverPendingTasks, `sealed` = sealDay, `reconciled` = reconcileTasks, `appended` = appendTask, `imported` = importProgram. Producer-defined and CLOSED: a new value is a new version.
type PlannerFactCause string

const (
	PlannerFactCauseProvisioned   PlannerFactCause = "provisioned"
	PlannerFactCauseTaskStatusSet PlannerFactCause = "task_status_set"
	PlannerFactCauseRestDay       PlannerFactCause = "rest_day"
	PlannerFactCauseCarryover     PlannerFactCause = "carryover"
	PlannerFactCauseSealed_       PlannerFactCause = "sealed"
	PlannerFactCauseReconciled    PlannerFactCause = "reconciled"
	PlannerFactCauseAppended      PlannerFactCause = "appended"
	PlannerFactCauseImported      PlannerFactCause = "imported"
)

// The `planner.program-day.state.changed` payload: the learner, the writer (`cause`) and the COMPLETE state of one `program_days` row after the write (every column; `note` / `editNote` = the T19 `TextDigestOrNull` of `program_days.note` / `edit_note`, `null` iff SQL NULL; dates as T22 tokens), plus its `rowSha256`. `cause` (`PlannerFactCause`) names the legacy writer whose statement wrote the row (T4). Legacy has no `program_days` delete writer, so there is no tombstone form.
type PlannerProgramDayStateChangedPayload struct {
	UserID       string           `json:"userId"`       // required
	ProgramDayID string           `json:"programDayId"` // required
	Cause        PlannerFactCause `json:"cause"`        // required
	DayDate      string           `json:"dayDate"`      // required
	DayNumber    int64            `json:"dayNumber"`    // required
	Phase        string           `json:"phase"`        // required
	IsBuffer     bool             `json:"isBuffer"`     // required
	IsExamDay    bool             `json:"isExamDay"`    // required
	IsRestDay    bool             `json:"isRestDay"`    // required
	Note         TextDigestOrNull `json:"note"`         // required
	EditNote     TextDigestOrNull `json:"editNote"`     // required
	EditedAt     *string          `json:"editedAt"`     // required, nullable
	ClosedAt     *string          `json:"closedAt"`     // required, nullable
	CreatedAt    string           `json:"createdAt"`    // required
	UpdatedAt    string           `json:"updatedAt"`    // required
	RowSha256    string           `json:"rowSha256"`    // required
}

// The strict enriched-producer shape for `planner.task.state.changed` v1: the tolerant `EventEnvelope` base plus the always-present lineage + aggregate identity of a new producer, PLUS a REQUIRED `aggregateVersion` (the learner's `planner_fact_stream` sequence, >= 1). The envelope MAJOR is pinned to this contract's x-contract.version (1).
type PlannerTaskStateChangedEvent struct {
	EventID          string                           `json:"eventId"`               // required
	Type             PlannerTaskStateChangedEventType `json:"type"`                  // required
	Version          string                           `json:"version"`               // required
	OccurredAt       string                           `json:"occurredAt"`            // required
	TraceID          string                           `json:"traceId"`               // required
	Producer         string                           `json:"producer"`              // required
	Payload          PlannerTaskStateChangedPayload   `json:"payload"`               // required
	CorrelationID    string                           `json:"correlationId"`         // required
	CausationID      *string                          `json:"causationId"`           // required, nullable
	AggregateType    LearnerPlannerFactsAggregateType `json:"aggregateType"`         // required
	AggregateID      string                           `json:"aggregateId"`           // required
	AggregateVersion int64                            `json:"aggregateVersion"`      // required
	Traceparent      *string                          `json:"traceparent,omitempty"` // optional
	Tracestate       *string                          `json:"tracestate,omitempty"`  // optional
}

// Discriminant literal for this event contract (`planner.task.state.changed`).
type PlannerTaskStateChangedEventType string

const (
	PlannerTaskStateChangedEventTypePlannerTaskStateChanged PlannerTaskStateChangedEventType = "planner.task.state.changed"
)

// The `planner.task.state.changed` payload: the learner, the writer (`cause`), the COMPLETE state of one `tasks` row after the write (every column; `title` / `cancel_note` as T19 digests; an oversize topic key as `topicKeyOversize`; dates as T22 tokens), its `rowSha256`, and the recorded inputs. `cause` (`PlannerFactCause`) names the legacy writer whose statement wrote the row (T4); `title` = the T19 `TextDigest` of `tasks.title`; `cancelNote` = the `TextDigestOrNull` of `tasks.cancel_note` (`null` iff SQL NULL); `topicKeyOversize` = the `TextDigestOrNull` of a `topic_key` longer than 128 code points (T2), else `null`; `carryInput` (`PlannerTaskCarryInput`) is non-null only on the SOURCE-task fact of a carry (the row legacy marked `devredildi`) and `null` on the inserted child and on every `rest_day` fact (C19); `reconcileInput` (`PlannerTaskReconcileInput`) is non-null exactly on a `reconciled` fact. Legacy has no `tasks` delete writer, so there is no tombstone form. Schema-level couplings (`dependentSchemas`; every property is required, so each applies to every payload): (1) `topicKey` non-null => `topicKeyOversize` null; (2) `cause` other than `carryover` => `carryInput` null; (3) `cause` `reconciled` <=> `reconcileInput` non-null. The rule that only the carry SOURCE (never the inserted child) carries `carryInput` is a producer rule JSON Schema cannot see.
type PlannerTaskStateChangedPayload struct {
	UserID            string                    `json:"userId"`            // required
	TaskID            string                    `json:"taskId"`            // required
	ProgramDayID      string                    `json:"programDayId"`      // required
	Cause             PlannerFactCause          `json:"cause"`             // required
	SubjectKey        *string                   `json:"subjectKey"`        // required, nullable
	TopicKey          *string                   `json:"topicKey"`          // required, nullable
	TopicKeyOversize  TextDigestOrNull          `json:"topicKeyOversize"`  // required
	Type              string                    `json:"type"`              // required
	Title             TextDigest                `json:"title"`             // required
	TargetQuestions   *int64                    `json:"targetQuestions"`   // required, nullable
	Status            string                    `json:"status"`            // required
	CarriedFromTaskID *string                   `json:"carriedFromTaskId"` // required, nullable
	CarryCount        int64                     `json:"carryCount"`        // required
	SortOrder         int64                     `json:"sortOrder"`         // required
	CompletedAt       *string                   `json:"completedAt"`       // required, nullable
	CancelNote        TextDigestOrNull          `json:"cancelNote"`        // required
	CreatedAt         string                    `json:"createdAt"`         // required
	UpdatedAt         string                    `json:"updatedAt"`         // required
	RowSha256         string                    `json:"rowSha256"`         // required
	CarryInput        PlannerTaskCarryInput     `json:"carryInput"`        // required
	ReconcileInput    PlannerTaskReconcileInput `json:"reconcileInput"`    // required
}

// The inputs `decideTaskCarry` really used for the carried source task (T4, T10), so `LegacyCarryDecision` replays bit-exactly without a progress read: `completedQuestions` = the value legacy used (`questionCounts.get(id) ?? 0`; 0 when no progress read was made), `carryCountBefore` = the source's `carry_count` before the write, `targetQuestionsBefore` = its `target_questions` before the write. `null` on every fact that is not the source-task fact of a carry.
type PlannerTaskCarryInput struct {
	CompletedQuestions    int64  `json:"completedQuestions"`    // required
	CarryCountBefore      int64  `json:"carryCountBefore"`      // required
	TargetQuestionsBefore *int64 `json:"targetQuestionsBefore"` // required, nullable
}

// The input the reconcile decision really used (T4, T10 `LegacyReconcileDecision`): `progressTotal` = `counts.get(id) ?? 0`. `null` on every fact that is not a `reconciled` fact.
type PlannerTaskReconcileInput struct {
	ProgressTotal int64 `json:"progressTotal"` // required
}

// EventEnvelope narrowed to the `assessment.attempt.completed` fact in the strict enriched new-producer shape (as `assessment.exam.changed` v1: lineage + aggregate identity + a REQUIRED `aggregateVersion`). The envelope MAJOR is pinned to this contract's x-contract.version (1). The envelope stays open (tolerant reader); the payload is closed. Every envelope string is bounded so the whole envelope is bounded.
type AssessmentAttemptCompletedEvent struct {
	EventID          string                                  `json:"eventId"`               // required
	Type             AssessmentAttemptCompletedEventType     `json:"type"`                  // required
	Version          string                                  `json:"version"`               // required
	OccurredAt       string                                  `json:"occurredAt"`            // required
	TraceID          string                                  `json:"traceId"`               // required
	Producer         string                                  `json:"producer"`              // required
	Payload          AssessmentAttemptCompletedPayload       `json:"payload"`               // required
	CorrelationID    string                                  `json:"correlationId"`         // required
	CausationID      *string                                 `json:"causationId"`           // required, nullable
	AggregateType    AssessmentAttemptCompletedAggregateType `json:"aggregateType"`         // required
	AggregateID      string                                  `json:"aggregateId"`           // required
	AggregateVersion int64                                   `json:"aggregateVersion"`      // required
	Traceparent      *string                                 `json:"traceparent,omitempty"` // optional
	Tracestate       *string                                 `json:"tracestate,omitempty"`  // optional
}

// Discriminant literal for this event contract — the semantic fact 'one attempt was submitted and graded'.
type AssessmentAttemptCompletedEventType string

const (
	AssessmentAttemptCompletedEventTypeAssessmentAttemptCompleted AssessmentAttemptCompletedEventType = "assessment.attempt.completed"
)

// The aggregate kind: one Assessment attempt.
type AssessmentAttemptCompletedAggregateType string

const (
	AssessmentAttemptCompletedAggregateTypeAssessmentAttempt AssessmentAttemptCompletedAggregateType = "assessment_attempt"
)

// The deterministic per-question grade (T6): `CORRECT` iff the selected option is the keyed option, `BLANK` iff nothing was selected, else `WRONG`.
type AssessmentAttemptOutcome string

const (
	AssessmentAttemptOutcomeCORRECT AssessmentAttemptOutcome = "CORRECT"
	AssessmentAttemptOutcomeWRONG   AssessmentAttemptOutcome = "WRONG"
	AssessmentAttemptOutcomeBLANK   AssessmentAttemptOutcome = "BLANK"
)

// The graded tally of one Question Bank subject of the attempt (T6).
type AssessmentAttemptCompletedSection struct {
	Subject QuestionBankSubject `json:"subject"` // required
	Correct int64               `json:"correct"` // required
	Wrong   int64               `json:"wrong"`   // required
	Blank   int64               `json:"blank"`   // required
	Net     float64             `json:"net"`     // required
}

// One graded attempt question: its pinned question version and outcome ONLY (T6 payload bound). No selected option, no key, no content hash, no concept ids.
type AssessmentAttemptCompletedQuestion struct {
	QuestionVersionID string                   `json:"questionVersionId"` // required
	Outcome           AssessmentAttemptOutcome `json:"outcome"`           // required
}

// The CLOSED, bounded payload of one graded attempt.
type AssessmentAttemptCompletedPayload struct {
	AttemptID       string                               `json:"attemptId"`       // required
	UserID          string                               `json:"userId"`          // required
	PreparationID   string                               `json:"preparationId"`   // required
	ExamVersionID   string                               `json:"examVersionId"`   // required
	ScoringPolicyID string                               `json:"scoringPolicyId"` // required
	CompletedAt     string                               `json:"completedAt"`     // required
	Sections        []AssessmentAttemptCompletedSection  `json:"sections"`        // required
	Questions       []AssessmentAttemptCompletedQuestion `json:"questions"`       // required
}

// One tool invocation as sent to an owner Command. Every field is required.
type AiToolInvocation struct {
	ToolName     string                       `json:"toolName"`     // required
	ToolVersion  int64                        `json:"toolVersion"`  // required
	OperationID  string                       `json:"operationId"`  // required
	Scope        AiToolInvocationScope        `json:"scope"`        // required
	Args         interface{}                  `json:"args"`         // required
	Confirmation AiToolInvocationConfirmation `json:"confirmation"` // required
}

// The server-derived scope of the invocation: the authenticated learner and, when resolved, the Preparation. Both keys are required; `preparationId` is `null` when no Preparation is resolved.
type AiToolInvocationScope struct {
	UserID        string  `json:"userId"`        // required
	PreparationID *string `json:"preparationId"` // required, nullable
}

// `confirm_required` (default, D-W10-10): the owner is called only after a confirmation by the same principal. `suggest_only`: the proposal is shown and the owner is never called.
type AiToolConfirmationMode string

const (
	AiToolConfirmationModeConfirmRequired AiToolConfirmationMode = "confirm_required"
	AiToolConfirmationModeSuggestOnly     AiToolConfirmationMode = "suggest_only"
)

// The confirmation record. An invocation the gateway EXECUTES has `mode: confirm_required` and a non-null `confirmedAt` (`isExecutableAiToolInvocation`); a `suggest_only` invocation is never executed.
type AiToolInvocationConfirmation struct {
	Mode        AiToolConfirmationMode `json:"mode"`        // required
	ConfirmedAt *string                `json:"confirmedAt"` // required, nullable
}

// The LEARNER-FACING view of one QuestionVersion (Content Delivery, Node). CLOSED at every level. Carries the question exactly as a learner may see it BEFORE answering: the stem, the options {id, text} in the stored order, the difficulty, the measured concept ids and the rationale only when its release policy is ALWAYS (decision T7). Never the answer key, rubric, unreleased rationale or any correctness marker.
type LearnerQuestionArtifact struct {
	QuestionVersionID string                        `json:"questionVersionId"` // required
	Subject           QuestionBankSubject           `json:"subject"`           // required
	Stem              string                        `json:"stem"`              // required
	Options           []QuestionBankPublishedOption `json:"options"`           // required
	Difficulty        *string                       `json:"difficulty"`        // required, nullable
	ConceptIds        []string                      `json:"conceptIds"`        // required
	ReleasedRationale *string                       `json:"releasedRationale"` // required, nullable
}

// The question as Assessment (Spring) serves it inside an attempt: the learner-safe content pinned by its content hash plus the attempt metadata (question id, publish sequence, release policy — whether post-answer feedback may later be released from the secure plane). CLOSED at every level; no answer-key, rubric or correctness field.
type AttemptServingQuestionSnapshot struct {
	QuestionVersionID      string                             `json:"questionVersionId"`      // required
	QuestionID             string                             `json:"questionId"`             // required
	PublishSequence        int64                              `json:"publishSequence"`        // required
	ContentHash            string                             `json:"contentHash"`            // required
	Subject                QuestionBankSubject                `json:"subject"`                // required
	Stem                   string                             `json:"stem"`                   // required
	Options                []QuestionBankPublishedOption      `json:"options"`                // required
	Difficulty             *string                            `json:"difficulty"`             // required, nullable
	ConceptIds             []string                           `json:"conceptIds"`             // required
	RationaleReleasePolicy QuestionBankRationaleReleasePolicy `json:"rationaleReleasePolicy"` // required
}

// SECURE PLANE ONLY (Assessment grading; server-only, never public, never sent to a browser): the answer key, the rubric and both rationales of one QuestionVersion, pinned by its content hash. Derived only by the Question Bank deriver from the secure DataSource (decision T6).
type SecureGradingArtifact struct {
	QuestionVersionID      string                             `json:"questionVersionId"`      // required
	ContentHash            string                             `json:"contentHash"`            // required
	RationaleReleasePolicy QuestionBankRationaleReleasePolicy `json:"rationaleReleasePolicy"` // required
	AnswerKey              SecureGradingAnswerKey             `json:"answerKey"`              // required
	Rubric                 interface{}                        `json:"rubric"`                 // required
	ReleasedRationale      *string                            `json:"releasedRationale"`      // required, nullable
	UnreleasedRationale    *string                            `json:"unreleasedRationale"`    // required, nullable
}

// `question_version_secret.answer_key`: the id of the correct option (one of the version's option ids).
type SecureGradingAnswerKey struct {
	CorrectOptionID string `json:"correctOptionId"` // required
}

// The learner-safe projection of one published Knowledge Engine `assessment` block (decision D3: `correct_answer` stays in the KE block body; learners get this ALLOW-LIST projection only). Allowed: the block identity and version, the stem, the option texts in the authored order, `measured_lo` and the difficulty, and the block's outgoing edges of the learner edge types. Everything else in the open block body is dropped — `correct_answer`, `answer_rationale`, solution references (`worked_example`), distractor metadata, any per-option correctness marker — and `misconception` edges (which tie a distractor to the misconception it encodes) are dropped too. CLOSED at every level.
type KeAssessmentLearnerProjection struct {
	BlockID    string                      `json:"blockId"`    // required
	BlockType  string                      `json:"blockType"`  // required
	Version    string                      `json:"version"`    // required
	Stem       string                      `json:"stem"`       // required
	Options    []KeAssessmentLearnerOption `json:"options"`    // required
	MeasuredLo *string                     `json:"measuredLo"` // required, nullable
	Difficulty *string                     `json:"difficulty"` // required, nullable
	Edges      []KeAssessmentLearnerEdge   `json:"edges"`      // required
}

// One learner-visible option text — no correctness marker can exist here.
type KeAssessmentLearnerOption struct {
	Text string `json:"text"` // required
}

// One outgoing learner edge of the assessment block.
type KeAssessmentLearnerEdge struct {
	EdgeType KeAssessmentLearnerEdgeType `json:"edgeType"` // required
	ToID     string                      `json:"toId"`     // required
}

// The KE edge types a learner projection keeps — an allow-list of the ratified Core types (Content Spec §3.3). `misconception` is never kept (it encodes which option is a distractor); `contradicts` and `formulaOf` are not assessment learner edges.
type KeAssessmentLearnerEdgeType string

const (
	KeAssessmentLearnerEdgeTypeRequires   KeAssessmentLearnerEdgeType = "requires"
	KeAssessmentLearnerEdgeTypeRelatedTo  KeAssessmentLearnerEdgeType = "relatedTo"
	KeAssessmentLearnerEdgeTypeElaborates KeAssessmentLearnerEdgeType = "elaborates"
	KeAssessmentLearnerEdgeTypeExampleOf  KeAssessmentLearnerEdgeType = "exampleOf"
)

// The delivery projection version of every Wave 6 KE delivery body (T9). A different projection is a new version string, never a silent change.
type KeDeliveryProjectionVersion string

const (
	KeDeliveryProjectionVersionKeDeliveryV1 KeDeliveryProjectionVersion = "ke-delivery-v1"
)

// The delivery body of ONE KE ContentVersion: EXACTLY ONE of the four closed kind bodies. The kind is the enclosing response's `artifactKind`; only the two verbatim bodies (concept, fact_node) carry their own `kind` discriminant, the block and page bodies are told apart by their closed key sets. The `properties` below are the union of the four shapes (so every language target renders one flat record whose fields are optional); the `oneOf` is the authoritative rule — a body missing a field of its shape, mixing shapes, or carrying any undeclared key is rejected.
type KeDeliveryBody struct {
	Kind                *KeArtifactKind            `json:"kind,omitempty"`                // optional
	ArtifactID          *string                    `json:"artifactId,omitempty"`          // optional
	CanonicalName       *string                    `json:"canonicalName,omitempty"`       // optional
	ShortDefinition     *string                    `json:"shortDefinition,omitempty"`     // optional
	Subject             *KeSubject                 `json:"subject,omitempty"`             // optional
	Aliases             *[]string                  `json:"aliases,omitempty"`             // optional
	RedirectToConceptID *string                    `json:"redirectToConceptId,omitempty"` // optional, nullable
	ConceptID           *string                    `json:"conceptId,omitempty"`           // optional
	VolatilityTier      *KeVolatilityTier          `json:"volatilityTier,omitempty"`      // optional
	Version             *string                    `json:"version,omitempty"`             // optional
	CanonicalValue      *string                    `json:"canonicalValue,omitempty"`      // optional
	Type                *string                    `json:"type,omitempty"`                // optional
	Body                interface{}                `json:"body,omitempty"`                // optional
	Blocks              *[]KeDeliveryResolvedBlock `json:"blocks,omitempty"`              // optional
}

// The delivery body of a published block. CLOSED; every field required; no `kind` member (the enclosing response carries `artifactKind: block`). The block identity (`artifactId`), version and publish sequence are carried by the enclosing response / artifact (`KeGetContentVersionDeliveryResponse`), not repeated here.
type KeDeliveryBlockBody struct {
	Type string      `json:"type"` // required
	Body interface{} `json:"body"` // required
}

// The delivery body of a published page: its ordered RESOLVED block-CV set, frozen when the owner route answered (C7: a tracking pin resolves at fetch time). CLOSED; every field required; no `kind` member (the enclosing response carries `artifactKind: page`).
type KeDeliveryPageBody struct {
	Blocks []KeDeliveryResolvedBlock `json:"blocks"` // required
}

// One page composition pin resolved to the block ContentVersion it delivers (W6-K `PageBlockResolver`): pinned → the unique block CV whose `legacy_semver` equals `blockVersion` (ambiguity fails closed); tracking → the block CV with the max `publish_sequence` within the pin's MAJOR (Content_Specification §9.4), failing closed when that CV is older than the pin; missing → fails closed (no delivery body). CLOSED.
type KeDeliveryResolvedBlock struct {
	BlockID          string           `json:"blockId"`          // required
	BlockVersion     string           `json:"blockVersion"`     // required
	ResolutionMode   KeResolutionMode `json:"resolutionMode"`   // required
	ContentVersionID string           `json:"contentVersionId"` // required
	Position         int64            `json:"position"`         // required
}

// The manifest format discriminant.
type DeliveryManifestVersion string

const (
	DeliveryManifestVersionContentDeliveryManifestV1 DeliveryManifestVersion = "content-delivery.manifest.v1"
)

// The pointer (`CURRENT.json`) format discriminant.
type DeliveryPointerVersion string

const (
	DeliveryPointerVersionContentDeliveryPointerV1 DeliveryPointerVersion = "content-delivery.pointer.v1"
)

// The artifact kinds of a generation. `catalog`, `topic`, `secure_game_pool` come from the study-content baseline (g0, carried forward by every later generation); `ke_content_version` and `learner_question` are materialized from the Spring publication stream (W6-M).
type DeliveryArtifactKind string

const (
	DeliveryArtifactKindCatalog          DeliveryArtifactKind = "catalog"
	DeliveryArtifactKindTopic            DeliveryArtifactKind = "topic"
	DeliveryArtifactKindSecureGamePool   DeliveryArtifactKind = "secure_game_pool"
	DeliveryArtifactKindKeContentVersion DeliveryArtifactKind = "ke_content_version"
	DeliveryArtifactKindLearnerQuestion  DeliveryArtifactKind = "learner_question"
)

// `public` — servable by the public delivery routes and stored under `artifacts/`; `secure` — server-only, stored under `secure/`, answered 404 by every public route (never 403, T6). Fixed per kind (see DeliveryManifestEntry): `secure_game_pool` and `learner_question` are always `secure` (D-W6-13); the other kinds always `public`.
type DeliveryVisibility string

const (
	DeliveryVisibilityPublic_ DeliveryVisibility = "public"
	DeliveryVisibilitySecure  DeliveryVisibility = "secure"
)

// `STUDY_CONTENT_BASELINE` — g0, built from @kpss/study-content (fixed `createdAt` 1970-01-01T00:00:00.000Z so it is reproducible); `MATERIALIZED` — sealed by the materializer from the publication stream (wall-clock `createdAt`).
type DeliveryManifestOrigin string

const (
	DeliveryManifestOriginSTUDYCONTENTBASELINE DeliveryManifestOrigin = "STUDY_CONTENT_BASELINE"
	DeliveryManifestOriginMATERIALIZED         DeliveryManifestOrigin = "MATERIALIZED"
)

// `READY` — DELIVERY_READY (T5): fetched from the owner, hash-verified, leak-scan clean and (for a page) closed over its resolved blocks; only a READY public entry is ever served. `HELD` — recorded but never served (a per-artifact `publishSequence` gap, a page waiting for a block, or an owner answer NOT_DELIVERABLE), with `heldReason`.
type DeliveryEntryStatus string

const (
	DeliveryEntryStatusREADY DeliveryEntryStatus = "READY"
	DeliveryEntryStatusHELD  DeliveryEntryStatus = "HELD"
)

// The sealed manifest of ONE generation (`manifest.json`). Immutable once sealed; `manifestKey = sha256(JCS(this object))`. `entries` is sorted ascending by (`artifactKind`, `logicalKey`) as UTF-16 code units and holds at most one entry per (`artifactKind`, `logicalKey`); every `artifactKey` it names (READY, or HELD with a key) is present in the generation directory under the folder its `visibility` selects.
type DeliveryManifest struct {
	ManifestVersion    DeliveryManifestVersion `json:"manifestVersion"`    // required
	GenerationSequence int64                   `json:"generationSequence"` // required
	ParentManifestKey  *string                 `json:"parentManifestKey"`  // required, nullable
	CreatedAt          string                  `json:"createdAt"`          // required
	Origin             DeliveryManifestOrigin  `json:"origin"`             // required
	Sources            DeliveryManifestSources `json:"sources"`            // required
	Entries            []DeliveryManifestEntry `json:"entries"`            // required
}

// Where the generation's content came from. CLOSED; both fields required.
type DeliveryManifestSources struct {
	StudyContentRevision *string     `json:"studyContentRevision"` // required, nullable
	Backbone             interface{} `json:"backbone"`             // required
}

// The per-event-type keyset cursor of the materializer: event type → the last consumed `(appendXid, eventId)`. Keys are exactly the subscribed event types (C19 exact-type subscription); a type not consumed yet is absent.
type DeliveryBackboneCursors struct {
}

// One `platform_event_backbone` keyset position `(append_xid, event_id)` (the `KeBackboneReader` order). CLOSED.
type DeliveryBackboneCursor struct {
	AppendXid string `json:"appendXid"` // required
	EventID   string `json:"eventId"`   // required
}

// One artifact of a generation. CLOSED; every field required. Schema-level rules (the `if`/`then`/`else` below and in `dependentSchemas`): VISIBILITY — `artifactKind` ∈ {`secure_game_pool`, `learner_question`} ⇒ `visibility: "secure"` (D-W6-13); `artifactKind` ∈ {`catalog`, `topic`, `ke_content_version`} ⇒ `visibility: "public"`. KEY + PROVENANCE per kind — `catalog`: `logicalKey: "catalog"`; `secure_game_pool`: `logicalKey: "secure_game_pool"`; `topic`: `logicalKey` = the topic slug (= the artifact's `slug`); these three baseline kinds carry `sourceVersionId`, `sourcePublishSequence`, `sourceContentHash` and `projectionVersion` = `null`. `ke_content_version`: `logicalKey` = `sourceVersionId` = the ContentVersion id, `sourcePublishSequence` / `sourceContentHash` = the event payload's `publishSequence` / `contentHash`, `projectionVersion: "ke-delivery-v1"`. `learner_question`: `logicalKey` = `sourceVersionId` = the QuestionVersion id, `sourcePublishSequence` / `sourceContentHash` from the event payload, `projectionVersion: null`. STATUS — `READY` ⇒ `artifactKey` is a key and `heldReason` is `null`; `HELD` ⇒ `heldReason` is a non-empty reason and `artifactKey` names the withheld verified bytes, or is `null` when nothing deliverable exists (an owner answer NOT_DELIVERABLE). The `logicalKey = sourceVersionId` equality and the entry sort order are enforced by the runtime predicates (packages/contracts/src/content-delivery-contracts.ts).
type DeliveryManifestEntry struct {
	ArtifactKind          DeliveryArtifactKind `json:"artifactKind"`          // required
	LogicalKey            string               `json:"logicalKey"`            // required
	Visibility            DeliveryVisibility   `json:"visibility"`            // required
	ArtifactKey           *string              `json:"artifactKey"`           // required, nullable
	SourceVersionID       *string              `json:"sourceVersionId"`       // required, nullable
	SourcePublishSequence *int64               `json:"sourcePublishSequence"` // required, nullable
	SourceContentHash     *string              `json:"sourceContentHash"`     // required, nullable
	ProjectionVersion     *string              `json:"projectionVersion"`     // required, nullable
	Status                DeliveryEntryStatus  `json:"status"`                // required
	HeldReason            *string              `json:"heldReason"`            // required, nullable
}

// The Class-B pointer `<root>/CURRENT.json`: which sealed generation content-api serves. Swapped by write-temp + atomic rename (W6-A writer); rollback re-points to a re-verified earlier generation and sets `pinned` (T8); the materializer refuses to seal while `pinned` until `unpin`. CLOSED; every field required.
type DeliveryPointer struct {
	PointerVersion      DeliveryPointerVersion `json:"pointerVersion"`      // required
	GenerationSequence  int64                  `json:"generationSequence"`  // required
	ManifestKey         string                 `json:"manifestKey"`         // required
	PreviousManifestKey *string                `json:"previousManifestKey"` // required, nullable
	Pinned              bool                   `json:"pinned"`              // required
	SwitchedAt          string                 `json:"switchedAt"`          // required
	Reason              string                 `json:"reason"`              // required
}

// The legacy content version exactly as `/v1/content/version` answered it at HEAD (`getContentVersion()`); `revision` is kept unchanged (D-W6-8) and is never a cache key (C8). The additive `generationId` is NOT stored here: content-api adds it at serve time from the served generation. CLOSED.
type DeliveryContentVersion struct {
	Version        string `json:"version"`        // required
	Revision       string `json:"revision"`       // required
	TotalQuestions int64  `json:"totalQuestions"` // required
	TotalTopics    int64  `json:"totalTopics"`    // required
}

// The public catalog artifact (`artifactKind: catalog`, one per generation): the study-content catalog (`getCatalog()`, subjects in curriculum order, topics in lesson order) plus the legacy content version. `/v1/content/version`, `/v1/content/catalog`, `/v1/subjects`, `/v1/subjects/:slug/topics`, `/v1/meta`'s `contentVersion` and the internal-game scope label are derived from it alone. Learner-safe: no answer, prompt or item text. CLOSED.
type DeliveryCatalogArtifact struct {
	ContentVersion DeliveryContentVersion   `json:"contentVersion"` // required
	TotalItems     int64                    `json:"totalItems"`     // required
	TotalTopics    int64                    `json:"totalTopics"`    // required
	Subjects       []DeliveryCatalogSubject `json:"subjects"`       // required
}

// One catalog subject. CLOSED.
type DeliveryCatalogSubject struct {
	Slug      string                 `json:"slug"`      // required
	Label     string                 `json:"label"`     // required
	ItemCount int64                  `json:"itemCount"` // required
	Topics    []DeliveryCatalogTopic `json:"topics"`    // required
}

// One catalog topic summary. CLOSED.
type DeliveryCatalogTopic struct {
	Slug      string `json:"slug"`      // required
	Title     string `json:"title"`     // required
	ItemCount int64  `json:"itemCount"` // required
}

// The public topic-outline artifact (`artifactKind: topic`, one per playable lesson, `logicalKey` = `slug`): exactly the `/v1/topics/:slug` body. Sections pass through the explicit `{step, title, rule}` allow-list — never a challenge, an answer or a why-wrong text. CLOSED.
type DeliveryTopicArtifact struct {
	Slug         string                 `json:"slug"`         // required
	Title        string                 `json:"title"`        // required
	SubjectSlug  string                 `json:"subjectSlug"`  // required
	SubjectLabel string                 `json:"subjectLabel"` // required
	ItemCount    int64                  `json:"itemCount"`    // required
	Sections     []DeliveryTopicSection `json:"sections"`     // required
}

// One lesson section outline. CLOSED.
type DeliveryTopicSection struct {
	Step  int64  `json:"step"`  // required
	Title string `json:"title"` // required
	Rule  string `json:"rule"`  // required
}

// SERVER-ONLY (`artifactKind: secure_game_pool`, `logicalKey: secure_game_pool`, stored under `secure/`, answered 404 by every public route). The internal-game question pool in EXACT `getQuestionPool()` order, so `materializeRun` / `filterByScope` reproduce the legacy internal-game payload byte for byte (T7). EXEMPT from the learner key ban: it holds the authoritative answers game-api grades with. CLOSED.
type DeliverySecureGamePoolArtifact struct {
	Items []DeliveryGamePoolItem `json:"items"` // required
}

// One study-content pool item (`@kpss/study-content` `ItemCandidate`), verbatim. SERVER-ONLY. CLOSED.
type DeliveryGamePoolItem struct {
	ID           string                      `json:"id"`           // required
	SubjectSlug  string                      `json:"subjectSlug"`  // required
	SubjectLabel string                      `json:"subjectLabel"` // required
	TopicSlug    string                      `json:"topicSlug"`    // required
	TopicTitle   string                      `json:"topicTitle"`   // required
	SectionTitle string                      `json:"sectionTitle"` // required
	Prompt       string                      `json:"prompt"`       // required
	Correct      string                      `json:"correct"`      // required
	Distractors  []string                    `json:"distractors"`  // required
	Shape        DeliveryGamePoolAnswerShape `json:"shape"`        // required
	Explanation  DeliveryGamePoolExplanation `json:"explanation"`  // required
}

// `AnswerShape` of a pool item.
type DeliveryGamePoolAnswerShape string

const (
	DeliveryGamePoolAnswerShapeMetin DeliveryGamePoolAnswerShape = "metin"
	DeliveryGamePoolAnswerShapeSayi  DeliveryGamePoolAnswerShape = "sayi"
	DeliveryGamePoolAnswerShapeYil   DeliveryGamePoolAnswerShape = "yil"
	DeliveryGamePoolAnswerShapeTarih DeliveryGamePoolAnswerShape = "tarih"
)

// `ItemExplanation` of a pool item. SERVER-ONLY. CLOSED.
type DeliveryGamePoolExplanation struct {
	Kind DeliveryGamePoolExplanationKind `json:"kind"` // required
	Text string                          `json:"text"` // required
}

// `ItemExplanation.kind`.
type DeliveryGamePoolExplanationKind string

const (
	DeliveryGamePoolExplanationKindKural DeliveryGamePoolExplanationKind = "kural"
	DeliveryGamePoolExplanationKindHata  DeliveryGamePoolExplanationKind = "hata"
)

// The public `ke_content_version` artifact (`logicalKey` = the ContentVersion id): EXACTLY the knowledgeEngine.getContentVersionDelivery v1 response, stored verbatim (its artifact key = sha256(JCS(response))). Learner-safe by the ke-delivery-v1 projection.
type KeContentVersionDeliveryArtifact struct {
	ContentVersionID          string                      `json:"contentVersionId"`          // required
	ArtifactKind              KeArtifactKind              `json:"artifactKind"`              // required
	ArtifactID                string                      `json:"artifactId"`                // required
	PublishSequence           int64                       `json:"publishSequence"`           // required
	ContentHash               string                      `json:"contentHash"`               // required
	DeliveryProjectionVersion KeDeliveryProjectionVersion `json:"deliveryProjectionVersion"` // required
	DeliveryBody              KeDeliveryBody              `json:"deliveryBody"`              // required
	DeliveryHash              string                      `json:"deliveryHash"`              // required
	ResolvedBlocks            []KeDeliveryResolvedBlock   `json:"resolvedBlocks"`            // required
}

// The `learner_question` artifact (`logicalKey` = the QuestionVersion id): EXACTLY the questionBank.getLearnerQuestionArtifact v1 response, stored verbatim. SERVER-ONLY in Wave 6 (D-W6-13): always `visibility: secure`, stored under `secure/`, no public route serves it. It still carries no answer key (learner key ban applies).
type LearnerQuestionDeliveryArtifact struct {
	QuestionVersionID      string                             `json:"questionVersionId"`      // required
	QuestionID             string                             `json:"questionId"`             // required
	PublishSequence        int64                              `json:"publishSequence"`        // required
	RationaleReleasePolicy QuestionBankRationaleReleasePolicy `json:"rationaleReleasePolicy"` // required
	ContentHash            string                             `json:"contentHash"`            // required
	Artifact               LearnerQuestionArtifact            `json:"artifact"`               // required
}

// The closed list of scoring rule kinds (= the V022 CHECK). `NET_WRONG_PENALTY`: per section `net = correct - wrong / wrongAnswersPerDeduction` (blank = 0), exact at `netScale`. A new kind is a new contract version.
type ExamScoringRuleKind string

const (
	ExamScoringRuleKindNETWRONGPENALTY ExamScoringRuleKind = "NET_WRONG_PENALTY"
)

// One immutable scoring policy. CLOSED: a field added later is a deliberate contract change (a new versioned file). The cross-field rules JSON Schema cannot express — `policyHash` equals the hash of the content and `id` equals the deterministic identity — are checked by the hand-written predicates (`hasExamScoringPolicyIntegrity`) and by the Spring record (W9-K).
type ExamScoringPolicy struct {
	ID                       string              `json:"id"`                       // required
	ExamVersionID            string              `json:"examVersionId"`            // required
	RuleKind                 ExamScoringRuleKind `json:"ruleKind"`                 // required
	WrongAnswersPerDeduction int64               `json:"wrongAnswersPerDeduction"` // required
	NetScale                 int64               `json:"netScale"`                 // required
	PolicyHash               string              `json:"policyHash"`               // required
	Provenance               string              `json:"provenance"`               // required
}

// The attempt state (= the V021 `attempt.status` CHECK). `STARTED`: selections may still be recorded or replaced; `SUBMITTED`: graded, immutable.
type AssessmentAttemptStatus string

const (
	AssessmentAttemptStatusSTARTED   AssessmentAttemptStatus = "STARTED"
	AssessmentAttemptStatusSUBMITTED AssessmentAttemptStatus = "SUBMITTED"
)

// Where a stored result comes from (= the V021 `assessment_result.origin` CHECK): a graded Spring attempt, or one legacy exams-api deneme migrated as a baseline (never a fabricated attempt).
type AssessmentResultOrigin string

const (
	AssessmentResultOriginSPRINGATTEMPT     AssessmentResultOrigin = "SPRING_ATTEMPT"
	AssessmentResultOriginMIGRATIONBASELINE AssessmentResultOrigin = "MIGRATION_BASELINE"
)

// How a result section maps onto the Curriculum (= the V021 `result_section.mapping_status` CHECK, D-W9-4): `MAPPED` (a legacy subject id resolved through Curriculum v1 `legacy_subject_id`), `UNMAPPED` (kept verbatim, no invented mapping), `NOT_APPLICABLE` (a Spring attempt section, keyed by its Question Bank subject).
type AssessmentSectionMappingStatus string

const (
	AssessmentSectionMappingStatusMAPPED        AssessmentSectionMappingStatus = "MAPPED"
	AssessmentSectionMappingStatusUNMAPPED      AssessmentSectionMappingStatus = "UNMAPPED"
	AssessmentSectionMappingStatusNOTAPPLICABLE AssessmentSectionMappingStatus = "NOT_APPLICABLE"
)

// One question of an attempt at its position: the pinned learner-safe snapshot exactly as Question Bank derived it (`AttemptServingQuestionSnapshot`, closed, no key).
type LearnerAttemptQuestion struct {
	Position int64                          `json:"position"` // required
	Snapshot AttemptServingQuestionSnapshot `json:"snapshot"` // required
}

// The learner's own current selection for one question of the attempt (`attempt_answer`). Never a correctness marker.
type LearnerAttemptResponse struct {
	QuestionVersionID string  `json:"questionVersionId"` // required
	SelectedOptionID  *string `json:"selectedOptionId"`  // required, nullable
}

// One attempt as its owner sees it: the questions in position order and the selections recorded so far (a question with no row is unanswered). Identical before and after submit apart from `status`: the graded outcome is `LearnerResultView`, the answer key never appears.
type LearnerAttemptView struct {
	AttemptID string                   `json:"attemptId"` // required
	Status    AssessmentAttemptStatus  `json:"status"`    // required
	Questions []LearnerAttemptQuestion `json:"questions"` // required
	Responses []LearnerAttemptResponse `json:"responses"` // required
}

// The graded tally of one Question Bank subject of a submitted attempt (T6).
type LearnerResultSection struct {
	Subject    QuestionBankSubject `json:"subject"`    // required
	RightCount int64               `json:"rightCount"` // required
	WrongCount int64               `json:"wrongCount"` // required
	BlankCount int64               `json:"blankCount"` // required
	Net        float64             `json:"net"`        // required
}

// The graded result of one SUBMITTED attempt: per-subject tallies only. No per-question outcome, no key, no scoring-policy field (D-W9-8, T10).
type LearnerResultView struct {
	AttemptID   string                 `json:"attemptId"`   // required
	SubmittedAt string                 `json:"submittedAt"` // required
	Sections    []LearnerResultSection `json:"sections"`    // required
}

// One section of a stored result (`result_section`): a Spring attempt section (keyed by its Question Bank subject, `NOT_APPLICABLE`) or a migrated legacy subject result (keyed by the legacy `subject_id` verbatim, `MAPPED` / `UNMAPPED`).
type HistoricalResultSection struct {
	SectionKey          string                         `json:"sectionKey"`          // required
	CurriculumSubjectID *string                        `json:"curriculumSubjectId"` // required, nullable
	MappingStatus       AssessmentSectionMappingStatus `json:"mappingStatus"`       // required
	RightCount          int64                          `json:"rightCount"`          // required
	WrongCount          int64                          `json:"wrongCount"`          // required
	BlankCount          int64                          `json:"blankCount"`          // required
	Net                 float64                        `json:"net"`                 // required
}

// One stored result of the learner (`assessment_result` + its sections). Topic rows, `note`, timestamps, provenance columns and the scoring-policy pin stay server-side.
type HistoricalResultView struct {
	ID             string                    `json:"id"`             // required
	Origin         AssessmentResultOrigin    `json:"origin"`         // required
	ResultDate     string                    `json:"resultDate"`     // required
	Name           string                    `json:"name"`           // required
	Publisher      *string                   `json:"publisher"`      // required, nullable
	Type           *string                   `json:"type"`           // required, nullable
	TotalQuestions int64                     `json:"totalQuestions"` // required
	Sections       []HistoricalResultSection `json:"sections"`       // required
}

// Start an attempt (D-W9-6): an explicit ordered list of pinned question versions supplied by the BFF. The user and Preparation are server-derived (JWT `sub` → the baseline Preparation, D-W9-7); no selector exists.
type StartAttemptRequest struct {
	QuestionVersionIds []string `json:"questionVersionIds"` // required
}

// Record (or replace, before submit) the learner's selection for one attempt question; the attempt and question are path parameters.
type RecordAnswerRequest struct {
	SelectedOptionID *string `json:"selectedOptionId"` // required, nullable
}

// Expected answer shape of a game item (matches hand-written `AnswerShape`).
type RealtimeGameAnswerShape string

const (
	RealtimeGameAnswerShapeYil   RealtimeGameAnswerShape = "yil"
	RealtimeGameAnswerShapeTarih RealtimeGameAnswerShape = "tarih"
	RealtimeGameAnswerShapeSayi  RealtimeGameAnswerShape = "sayi"
	RealtimeGameAnswerShapeMetin RealtimeGameAnswerShape = "metin"
)

// Server-computed verdict for the learner's already-locked submission (`right` | `wrong` | `timeout`). Never names the correct option.
type RealtimeGameAnswerVerdict string

const (
	RealtimeGameAnswerVerdictRight   RealtimeGameAnswerVerdict = "right"
	RealtimeGameAnswerVerdictWrong   RealtimeGameAnswerVerdict = "wrong"
	RealtimeGameAnswerVerdictTimeout RealtimeGameAnswerVerdict = "timeout"
)

// Finalization progress reported to the client (§RT23): `pending_confirmation` is never reported as confirmed.
type RealtimeGameFinalizeState string

const (
	RealtimeGameFinalizeStatePendingConfirmation RealtimeGameFinalizeState = "pending_confirmation"
	RealtimeGameFinalizeStateConfirmed           RealtimeGameFinalizeState = "confirmed"
	RealtimeGameFinalizeStateRejected            RealtimeGameFinalizeState = "rejected"
)

// Typed terminal outcome on session termination (D-W12-7, D-W12-8, D-W12-17, D-W12-18).
type RealtimeGameTerminationOutcome string

const (
	RealtimeGameTerminationOutcomeFinished         RealtimeGameTerminationOutcome = "finished"
	RealtimeGameTerminationOutcomeExpired          RealtimeGameTerminationOutcome = "expired"
	RealtimeGameTerminationOutcomeSafeTerminated   RealtimeGameTerminationOutcome = "safe-terminated"
	RealtimeGameTerminationOutcomeIdentityMismatch RealtimeGameTerminationOutcome = "identity-mismatch"
	RealtimeGameTerminationOutcomeStartRejected    RealtimeGameTerminationOutcome = "start-rejected"
	RealtimeGameTerminationOutcomeOverloaded       RealtimeGameTerminationOutcome = "overloaded"
	RealtimeGameTerminationOutcomeDraining         RealtimeGameTerminationOutcome = "draining"
	RealtimeGameTerminationOutcomeProtocolError    RealtimeGameTerminationOutcome = "protocol-error"
)

// Server-only live session state stored in a §RT22 Class-C checkpoint.
type RealtimeGameCheckpointStatus string

const (
	RealtimeGameCheckpointStatusActive         RealtimeGameCheckpointStatus = "active"
	RealtimeGameCheckpointStatusFinalizing     RealtimeGameCheckpointStatus = "finalizing"
	RealtimeGameCheckpointStatusSafeTerminated RealtimeGameCheckpointStatus = "safe-terminated"
	RealtimeGameCheckpointStatusFinished       RealtimeGameCheckpointStatus = "finished"
	RealtimeGameCheckpointStatusExpired        RealtimeGameCheckpointStatus = "expired"
)

// Session start parameters inside `hello` (CLOSED). Mode and scope match Game Core (`gameCore.finalizeSession`).
type RealtimeGameHelloStart struct {
	Mode  GameCoreGameMode      `json:"mode"`  // required
	Scope GameCoreFinalizeScope `json:"scope"` // required
}

// Client -> server initial handshake to start a new realtime session (D-W12-7). Bearer travels ONLY in `token`, never in the WebSocket URL.
type RealtimeGameHelloMessage struct {
	Type  string                 `json:"type"`  // required
	Token string                 `json:"token"` // required
	Start RealtimeGameHelloStart `json:"start"` // required
}

// Client -> server reconnect handshake to rebind an existing realtime session (D-W12-7, §RT22). Verified `sub` must match the checkpoint's owner.
type RealtimeGameResumeMessage struct {
	Type        string `json:"type"`        // required
	Token       string `json:"token"`       // required
	SessionID   string `json:"sessionId"`   // required
	ResumeToken string `json:"resumeToken"` // required
}

// Client -> server submission for the current question item (D-W12-7). `choiceIndex` is `null` for a timeout.
type RealtimeGameAnswerMessage struct {
	Type        string `json:"type"`        // required
	ItemID      string `json:"itemId"`      // required
	ChoiceIndex *int64 `json:"choiceIndex"` // required, nullable
	ClientSeq   int64  `json:"clientSeq"`   // required
}

// Client -> server explicit leave notification (D-W12-7).
type RealtimeGameLeaveMessage struct {
	Type string `json:"type"` // required
}

// Client -> server keepalive ping (D-W12-7).
type RealtimeGamePingMessage struct {
	Type string `json:"type"` // required
}

// Server -> client handshake acknowledgement (D-W12-7). Never echoes `sub`.
type RealtimeGameWelcomeMessage struct {
	Type        string `json:"type"`        // required
	SessionID   string `json:"sessionId"`   // required
	ResumeToken string `json:"resumeToken"` // required
	ExpiresAt   string `json:"expiresAt"`   // required
	ItemCount   int64  `json:"itemCount"`   // required
}

// Client-visible question item delivered in `question` (D-W12-7). Carries NO answer key, NO correct index, and NO explanation.
type RealtimeGameQuestionItem struct {
	ItemID       string                  `json:"itemId"`               // required
	QuestionID   *string                 `json:"questionId,omitempty"` // optional
	SubjectSlug  string                  `json:"subjectSlug"`          // required
	SubjectLabel string                  `json:"subjectLabel"`         // required
	TopicSlug    string                  `json:"topicSlug"`            // required
	TopicTitle   string                  `json:"topicTitle"`           // required
	SectionTitle string                  `json:"sectionTitle"`         // required
	Prompt       string                  `json:"prompt"`               // required
	Options      []string                `json:"options"`              // required
	Shape        RealtimeGameAnswerShape `json:"shape"`                // required
	TimeLimitMs  int64                   `json:"timeLimitMs"`          // required
	Href         string                  `json:"href"`                 // required
}

// Server -> client question prompt (D-W12-7). `item` never carries an answer key.
type RealtimeGameQuestionMessage struct {
	Type  string                   `json:"type"`  // required
	Index int64                    `json:"index"` // required
	Item  RealtimeGameQuestionItem `json:"item"`  // required
}

// Server -> client advisory feedback for an already-accepted answer (D-W12-7). Never exposes the correct option index/id or explanation; durable score is authoritative only after Game Core finalize (§RT6/§RT23).
type RealtimeGameAnswerResultMessage struct {
	Type       string                    `json:"type"`       // required
	ItemID     string                    `json:"itemId"`     // required
	Verdict    RealtimeGameAnswerVerdict `json:"verdict"`    // required
	Points     int64                     `json:"points"`     // required
	ComboAfter int64                     `json:"comboAfter"` // required
	Advisory   bool                      `json:"advisory"`   // required
}

// Server -> client finalization lifecycle update (D-W12-7, §RT23).
type RealtimeGameFinalizeStatusMessage struct {
	Type  string                    `json:"type"`  // required
	State RealtimeGameFinalizeState `json:"state"` // required
}

// Server -> client session termination notice (D-W12-7).
type RealtimeGameTerminatedMessage struct {
	Type    string                         `json:"type"`    // required
	Outcome RealtimeGameTerminationOutcome `json:"outcome"` // required
}

// Server -> client non-fatal or pre-termination error frame (D-W12-7).
type RealtimeGameErrorMessage struct {
	Type    string `json:"type"`    // required
	Code    string `json:"code"`    // required
	Message string `json:"message"` // required
}

// Server -> client keepalive response (D-W12-7).
type RealtimeGamePongMessage struct {
	Type string `json:"type"` // required
}

// SERVER-ONLY session item stored inside `RealtimeGameCheckpoint`. Exempt from the client learner key ban: carries `correctIndex` so a rebound node can compute advisory live feedback.
type RealtimeGameServerItem struct {
	ItemID       string                  `json:"itemId"`               // required
	QuestionID   *string                 `json:"questionId,omitempty"` // optional
	SubjectSlug  string                  `json:"subjectSlug"`          // required
	SubjectLabel string                  `json:"subjectLabel"`         // required
	TopicSlug    string                  `json:"topicSlug"`            // required
	TopicTitle   string                  `json:"topicTitle"`           // required
	SectionTitle string                  `json:"sectionTitle"`         // required
	Prompt       string                  `json:"prompt"`               // required
	Options      []string                `json:"options"`              // required
	CorrectIndex int64                   `json:"correctIndex"`         // required
	Shape        RealtimeGameAnswerShape `json:"shape"`                // required
	TimeLimitMs  int64                   `json:"timeLimitMs"`          // required
	Href         string                  `json:"href"`                 // required
}

// SERVER-ONLY (§RT22 Class C) active-session recovery checkpoint. Never sent to the client and never a durable Game Core result (§RT6). Exempt from the client learner key ban because it carries `userId`, `evidence`, and `items[].correctIndex`.
type RealtimeGameCheckpoint struct {
	SessionID       string                       `json:"sessionId"`       // required
	UserID          string                       `json:"userId"`          // required
	Mode            GameCoreGameMode             `json:"mode"`            // required
	Scope           GameCoreFinalizeScope        `json:"scope"`           // required
	ScopeLabel      string                       `json:"scopeLabel"`      // required
	ResumeTokenHash string                       `json:"resumeTokenHash"` // required
	ExpiresAt       string                       `json:"expiresAt"`       // required
	CheckpointedAt  string                       `json:"checkpointedAt"`  // required
	CurrentIndex    int64                        `json:"currentIndex"`    // required
	Combo           int64                        `json:"combo"`           // required
	Score           int64                        `json:"score"`           // required
	Items           []RealtimeGameServerItem     `json:"items"`           // required
	Evidence        GameCoreFinalizeEvidence     `json:"evidence"`        // required
	Status          RealtimeGameCheckpointStatus `json:"status"`          // required
}

type SubmitSrReviewRequest struct {
	SrItemID string         `json:"srItemId"` // required
	Result   SrReviewResult `json:"result"`   // required
}

type SubmitSrReviewResponse struct {
	SrItemID       string              `json:"srItemId"`       // required
	StepBefore     int64               `json:"stepBefore"`     // required
	StepAfter      SrStep              `json:"stepAfter"`      // required
	StatusAfter    SrStatusAfterReview `json:"statusAfter"`    // required
	NextReviewDate string              `json:"nextReviewDate"` // required
}

// unuttum = forgot, kismen = partial, hatirladim = recalled.
type SrReviewResult string

const (
	SrReviewResultUnuttum    SrReviewResult = "unuttum"
	SrReviewResultKismen     SrReviewResult = "kismen"
	SrReviewResultHatirladim SrReviewResult = "hatirladim"
)

// Item status after applying the review (a review never freezes an item).
type SrStatusAfterReview string

const (
	SrStatusAfterReviewAktif  SrStatusAfterReview = "aktif"
	SrStatusAfterReviewKalici SrStatusAfterReview = "kalici"
)

// The command result: the account's `standing` after the request is accepted (expected to be `pending_deletion`), echoed for read-your-writes (§R6). Accepting the request does NOT mean any data was deleted or that the deletion workflow finished.
type RequestAccountDeletionResponse struct {
	UserID   string               `json:"userId"`   // required
	Standing AccountStandingState `json:"standing"` // required
}

// The account to suspend. Carries no credential, no admin-role string, and no Supabase-specific storage detail — only the target identity.
type SuspendAccountRequest struct {
	UserID string `json:"userId"` // required
}

// The command result: the target account's `standing` after suspension (expected to be `suspended`), echoed for read-your-writes (§R6).
type SuspendAccountResponse struct {
	UserID   string               `json:"userId"`   // required
	Standing AccountStandingState `json:"standing"` // required
}

// The account to reactivate. Carries no credential, no admin-role string, and no Supabase-specific storage detail — only the target identity.
type ReactivateAccountRequest struct {
	UserID string `json:"userId"` // required
}

// The command result: the target account's `standing` after reactivation (expected to be `active`), echoed for read-your-writes (§R6).
type ReactivateAccountResponse struct {
	UserID   string               `json:"userId"`   // required
	Standing AccountStandingState `json:"standing"` // required
}

// The ExamVersion to publish. `id` is supplied by the caller (deterministic-ID generation for a migration run, or freshly generated for a manually-authored version) rather than assigned by the command, so a migration slice can reproduce the same identity across restartable backfill attempts.
type PublishExamVersionRequest struct {
	ID               string               `json:"id"`               // required
	ExamDefinitionID string               `json:"examDefinitionId"` // required
	Sections         []ExamVersionSection `json:"sections"`         // required
}

// The published ExamVersion, echoed in full for read-your-writes (§R6).
type PublishExamVersionResponse struct {
	ExamVersion ExamVersion `json:"examVersion"` // required
}

// The CurriculumVersion to publish. `id` is caller-supplied (deterministic per §M13.2 for a migration run) so a restartable backfill can reproduce the same identity.
type PublishCurriculumVersionRequest struct {
	ID       string              `json:"id"`       // required
	Subjects []CurriculumSubject `json:"subjects"` // required
}

// The published CurriculumVersion, echoed in full for read-your-writes (§R6).
type PublishCurriculumVersionResponse struct {
	CurriculumVersion CurriculumVersion `json:"curriculumVersion"` // required
}

// The Preparation to create. `id` is caller-supplied so a `migration_baseline` backfill can reproduce the deterministic identity described in §M13.4 across restarts; a `user_created` Preparation supplies a freshly generated ID.
type CreatePreparationRequest struct {
	ID                  string            `json:"id"`                  // required
	UserID              string            `json:"userId"`              // required
	ExamVersionID       string            `json:"examVersionId"`       // required
	CurriculumVersionID string            `json:"curriculumVersionId"` // required
	Origin              PreparationOrigin `json:"origin"`              // required
}

// The created Preparation, echoed in full for read-your-writes (§R6).
type CreatePreparationResponse struct {
	Preparation Preparation `json:"preparation"` // required
}

// The new question: its caller-supplied identity, its subject, its two owners (fixed at creation; V017) and its first draft.
type QuestionBankCreateQuestionRequest struct {
	QuestionID    string              `json:"questionId"`    // required
	Subject       QuestionBankSubject `json:"subject"`       // required
	UnitOwnerID   string              `json:"unitOwnerId"`   // required
	DomainOwnerID string              `json:"domainOwnerId"` // required
	Draft         QuestionBankDraft   `json:"draft"`         // required
}

// The created question's authoring state, echoed for read-your-writes (§R6): status `draft`, latest revision 1.
type QuestionBankCreateQuestionResponse struct {
	QuestionID     string             `json:"questionId"`     // required
	Status         QuestionBankStatus `json:"status"`         // required
	LatestRevision int64              `json:"latestRevision"` // required
}

// One complete authoring draft (stored verbatim-normalized as one append-only `question_draft_revision.body`). AUTHORING PLANE ONLY: it holds the answer key, the rubric and the rationale. Rules JSON Schema cannot express (checked by the runtime predicate and the Spring domain): `correctOptionPosition` < the number of options; option texts pairwise distinct; and, checked by the Spring application at SUBMIT and again at PUBLISH (a draft in progress may still lack them): `conceptIds` non-empty (decision T9 — only a MIGRATION_BASELINE version may carry none) with every id USABLE per `knowledgeEngine.getConceptUsability`, and every exam mapping naming an ExamVersion (`examCatalog.getExamVersion`) one of whose `sections[].curriculumSubjectId` is the mapped subject (brief C14).
type QuestionBankDraft struct {
	Stem                   string                             `json:"stem"`                   // required
	Options                []QuestionBankDraftOption          `json:"options"`                // required
	CorrectOptionPosition  int64                              `json:"correctOptionPosition"`  // required
	Rubric                 interface{}                        `json:"rubric"`                 // required
	Rationale              *string                            `json:"rationale"`              // required, nullable
	RationaleReleasePolicy QuestionBankRationaleReleasePolicy `json:"rationaleReleasePolicy"` // required
	Difficulty             *string                            `json:"difficulty"`             // required, nullable
	ConceptIds             []string                           `json:"conceptIds"`             // required
	ExamMappings           []QuestionBankExamMapping          `json:"examMappings"`           // required
}

// One authored answer option: its text only (no id, no correctness flag — the id is minted at publish, the key is `correctOptionPosition`).
type QuestionBankDraftOption struct {
	Text string `json:"text"` // required
}

// One ID-only exam mapping (V017 `question_exam_mapping`, brief C14: there is no section key). CLOSED: it is also a field of the published event payload, so nothing else may ride along.
type QuestionBankExamMapping struct {
	ExamVersionID       string `json:"examVersionId"`       // required
	CurriculumSubjectID string `json:"curriculumSubjectId"` // required
}

// The question subject — exactly the V017 `chk_question_subject` list (the five fixed KE subjects), in order.
type QuestionBankSubject string

const (
	QuestionBankSubjectMatematik   QuestionBankSubject = "matematik"
	QuestionBankSubjectTarih       QuestionBankSubject = "tarih"
	QuestionBankSubjectCografya    QuestionBankSubject = "cografya"
	QuestionBankSubjectVatandaslik QuestionBankSubject = "vatandaslik"
	QuestionBankSubjectTurkce      QuestionBankSubject = "turkce"
)

// The question authoring status — exactly the V017 `chk_question_status` list: the KE content vocabulary plus `rejected` (the terminal outcome of a `reject` review). Transitions (W5-L): draft → review (submit); review → approved | draft | rejected (review approve / rework / reject); approved → published (publish); published → draft (revise: a new draft cycle — the published versions stay immutable and live).
type QuestionBankStatus string

const (
	QuestionBankStatusDraft      QuestionBankStatus = "draft"
	QuestionBankStatusReview     QuestionBankStatus = "review"
	QuestionBankStatusApproved   QuestionBankStatus = "approved"
	QuestionBankStatusPublished  QuestionBankStatus = "published"
	QuestionBankStatusRejected   QuestionBankStatus = "rejected"
	QuestionBankStatusDeprecated QuestionBankStatus = "deprecated"
	QuestionBankStatusArchived   QuestionBankStatus = "archived"
)

// The difficulty vocabulary — exactly the V017 `chk_question_version_difficulty` list, in order. A nullable difficulty field restates these values inline plus `null`.
type QuestionBankDifficulty string

const (
	QuestionBankDifficultyKolay QuestionBankDifficulty = "kolay"
	QuestionBankDifficultyOrta  QuestionBankDifficulty = "orta"
	QuestionBankDifficultyZor   QuestionBankDifficulty = "zor"
)

// When the rationale may reach a learner — exactly the V017 `chk_question_version_release_policy` list. Only ALWAYS releases it with the question itself (decision T7); AFTER_ANSWER / NEVER keep it in the secret table.
type QuestionBankRationaleReleasePolicy string

const (
	QuestionBankRationaleReleasePolicyALWAYS      QuestionBankRationaleReleasePolicy = "ALWAYS"
	QuestionBankRationaleReleasePolicyAFTERANSWER QuestionBankRationaleReleasePolicy = "AFTER_ANSWER"
	QuestionBankRationaleReleasePolicyNEVER       QuestionBankRationaleReleasePolicy = "NEVER"
)

// The closed typed failures of the five question-bank commands (every failure writes nothing). VALIDATION_FAILED — a malformed request or draft. QUESTION_NOT_FOUND — no such question. QUESTION_ALREADY_EXISTS — the create's `questionId` is taken. ROLE_NOT_GRANTED — the actor lacks the command's Question Bank role (author: create / revise / submit; reviewer: review; release_manager: publish) in the append-only role log. ILLEGAL_TRANSITION — the question's status does not allow the command. STALE_STATE — the request names a revision that is not the latest one, or a concurrent command moved the status first (compare-and-set lost). FOUR_EYES_VIOLATION — the reviewer authored the reviewed revision. REVIEW_APPROVAL_MISSING — publish found no `approve` review of the revision by someone other than its author (the W2-9 four-eyes-before-publish invariant). CONCEPT_NOT_USABLE — a concept id is not USABLE (or none was given for an AUTHORED question, T9). CONCEPT_USABILITY_UNAVAILABLE — the concept usability query is not ready (SHADOW_NOT_READY); nothing is treated as usable. EXAM_MAPPING_INVALID — an exam version is unknown or does not contain the mapped curriculum subject.
type QuestionBankCommandFailureCode string

const (
	QuestionBankCommandFailureCodeVALIDATIONFAILED            QuestionBankCommandFailureCode = "VALIDATION_FAILED"
	QuestionBankCommandFailureCodeQUESTIONNOTFOUND            QuestionBankCommandFailureCode = "QUESTION_NOT_FOUND"
	QuestionBankCommandFailureCodeQUESTIONALREADYEXISTS       QuestionBankCommandFailureCode = "QUESTION_ALREADY_EXISTS"
	QuestionBankCommandFailureCodeROLENOTGRANTED              QuestionBankCommandFailureCode = "ROLE_NOT_GRANTED"
	QuestionBankCommandFailureCodeILLEGALTRANSITION           QuestionBankCommandFailureCode = "ILLEGAL_TRANSITION"
	QuestionBankCommandFailureCodeSTALESTATE                  QuestionBankCommandFailureCode = "STALE_STATE"
	QuestionBankCommandFailureCodeFOUREYESVIOLATION           QuestionBankCommandFailureCode = "FOUR_EYES_VIOLATION"
	QuestionBankCommandFailureCodeREVIEWAPPROVALMISSING       QuestionBankCommandFailureCode = "REVIEW_APPROVAL_MISSING"
	QuestionBankCommandFailureCodeCONCEPTNOTUSABLE            QuestionBankCommandFailureCode = "CONCEPT_NOT_USABLE"
	QuestionBankCommandFailureCodeCONCEPTUSABILITYUNAVAILABLE QuestionBankCommandFailureCode = "CONCEPT_USABILITY_UNAVAILABLE"
	QuestionBankCommandFailureCodeEXAMMAPPINGINVALID          QuestionBankCommandFailureCode = "EXAM_MAPPING_INVALID"
)

// The question to revise, the revision the change is based on, and the complete new draft (a revision is never a patch).
type QuestionBankReviseQuestionRequest struct {
	QuestionID      string            `json:"questionId"`      // required
	BasedOnRevision int64             `json:"basedOnRevision"` // required
	Draft           QuestionBankDraft `json:"draft"`           // required
}

// The question's authoring state after the revision: status `draft`, latest revision = basedOnRevision + 1.
type QuestionBankReviseQuestionResponse struct {
	QuestionID     string             `json:"questionId"`     // required
	Status         QuestionBankStatus `json:"status"`         // required
	LatestRevision int64              `json:"latestRevision"` // required
}

// The question and the revision being submitted (must be the latest, else STALE_STATE).
type QuestionBankSubmitQuestionForReviewRequest struct {
	QuestionID string `json:"questionId"` // required
	Revision   int64  `json:"revision"`   // required
}

// The question's authoring state after the submit: status `review`.
type QuestionBankSubmitQuestionForReviewResponse struct {
	QuestionID     string             `json:"questionId"`     // required
	Status         QuestionBankStatus `json:"status"`         // required
	LatestRevision int64              `json:"latestRevision"` // required
}

// The question, the revision under review (must be the latest, else STALE_STATE), the outcome and an optional note.
type QuestionBankReviewQuestionRequest struct {
	QuestionID string                    `json:"questionId"` // required
	Revision   int64                     `json:"revision"`   // required
	Outcome    QuestionBankReviewOutcome `json:"outcome"`    // required
	Note       *string                   `json:"note"`       // required, nullable
}

// The recorded review and the question's status after it.
type QuestionBankReviewQuestionResponse struct {
	ReviewID   string                    `json:"reviewId"`   // required
	QuestionID string                    `json:"questionId"` // required
	Revision   int64                     `json:"revision"`   // required
	Outcome    QuestionBankReviewOutcome `json:"outcome"`    // required
	Status     QuestionBankStatus        `json:"status"`     // required
}

// The KE review vocabulary — exactly the V017 `chk_question_review_outcome` list: approve → approved, rework → draft, reject → rejected.
type QuestionBankReviewOutcome string

const (
	QuestionBankReviewOutcomeApprove QuestionBankReviewOutcome = "approve"
	QuestionBankReviewOutcomeRework  QuestionBankReviewOutcome = "rework"
	QuestionBankReviewOutcomeReject  QuestionBankReviewOutcome = "reject"
)

// The question and the approved revision to publish (must be the latest, else STALE_STATE).
type QuestionBankPublishQuestionRequest struct {
	QuestionID string `json:"questionId"` // required
	Revision   int64  `json:"revision"`   // required
}

// The minted QuestionVersion identity (learner-safe: no answer key) and the question's status after it (`published`).
type QuestionBankPublishQuestionResponse struct {
	QuestionVersionID string             `json:"questionVersionId"` // required
	QuestionID        string             `json:"questionId"`        // required
	PublishSequence   int64              `json:"publishSequence"`   // required
	ContentHash       string             `json:"contentHash"`       // required
	Status            QuestionBankStatus `json:"status"`            // required
}

// The finalization command. On the wire the `{sessionId}` path segment must equal `sessionId`. CLOSED.
type GameCoreFinalizeSessionRequest struct {
	SessionID           string                        `json:"sessionId"`           // required
	FinalizationVersion int64                         `json:"finalizationVersion"` // required
	Source              GameCoreFinalizeSessionSource `json:"source"`              // required
	Evidence            GameCoreFinalizeEvidence      `json:"evidence"`            // required
	RequestedAt         string                        `json:"requestedAt"`         // required
}

// Where the finalization comes from. `user-finish` — the bearer-scoped user `/finish` route (evidence built by the server from the stored answers; today's scoring). `realtime-game` — a service caller of the internal route (the server re-scores the evidence in order from its stored items).
type GameCoreFinalizeSessionSource string

const (
	GameCoreFinalizeSessionSourceUserFinish   GameCoreFinalizeSessionSource = "user-finish"
	GameCoreFinalizeSessionSourceRealtimeGame GameCoreFinalizeSessionSource = "realtime-game"
)

// The evidence the finalization is computed from. Its canonical JSON (keys sorted recursively, array order preserved) is the input of `evidenceDigest`. CLOSED.
type GameCoreFinalizeEvidence struct {
	Answers []GameCoreFinalizeEvidenceAnswer `json:"answers"` // required
}

// One answer of the evidence. It carries the CHOICE only, never a correctness flag, points, combo or the answer key: correctness is recomputed by the server from its stored session items. CLOSED.
type GameCoreFinalizeEvidenceAnswer struct {
	ItemID        string `json:"itemId"`        // required
	SelectedIndex *int64 `json:"selectedIndex"` // required, nullable
	ElapsedMs     int64  `json:"elapsedMs"`     // required
}

// `COMMITTED` — this call committed the finalization. `ALREADY_COMMITTED` — an earlier call committed the same `(finalizationVersion, evidenceDigest)` (or, user path only, a result written before migration 0002 exists); the stored result is returned and nothing is written.
type GameCoreFinalizeSessionStatus string

const (
	GameCoreFinalizeSessionStatusCOMMITTED        GameCoreFinalizeSessionStatus = "COMMITTED"
	GameCoreFinalizeSessionStatusALREADYCOMMITTED GameCoreFinalizeSessionStatus = "ALREADY_COMMITTED"
)

// The command result: the stored finalization and its server-computed result. CLOSED.
type GameCoreFinalizeSessionResponse struct {
	SessionID           string                        `json:"sessionId"`           // required
	FinalizationVersion int64                         `json:"finalizationVersion"` // required
	Status              GameCoreFinalizeSessionStatus `json:"status"`              // required
	EvidenceDigest      string                        `json:"evidenceDigest"`      // required
	Result              GameCoreFinalizeResult        `json:"result"`              // required
}

// The game mode (the hand-written `GameMode` of @kpss/contracts game.ts).
type GameCoreGameMode string

const (
	GameCoreGameModeHizliTur GameCoreGameMode = "hizli-tur"
)

// The session scope kind (the discriminant of the hand-written `GameScope`).
type GameCoreScopeMode string

const (
	GameCoreScopeModeKarisik GameCoreScopeMode = "karisik"
	GameCoreScopeModeDers    GameCoreScopeMode = "ders"
	GameCoreScopeModeKonu    GameCoreScopeMode = "konu"
)

// The session scope, as stored on the session (`game_sessions.scope`): `karisik` carries no slug, `ders` carries `subjectSlug`, `konu` carries `subjectSlug` and `topicSlug` (the hand-written `GameScope` union). CLOSED.
type GameCoreFinalizeScope struct {
	Mode        GameCoreScopeMode `json:"mode"`                  // required
	SubjectSlug *string           `json:"subjectSlug,omitempty"` // optional
	TopicSlug   *string           `json:"topicSlug,omitempty"`   // optional
}

// The server-computed game result (the `game_results` row; field-for-field the hand-written `GameResultDto`). Never computed from client-supplied scores. CLOSED.
type GameCoreFinalizeResult struct {
	SessionID    string                `json:"sessionId"`    // required
	UserID       string                `json:"userId"`       // required
	Mode         GameCoreGameMode      `json:"mode"`         // required
	Scope        GameCoreFinalizeScope `json:"scope"`        // required
	CorrectCount int64                 `json:"correctCount"` // required
	WrongCount   int64                 `json:"wrongCount"`   // required
	Accuracy     int64                 `json:"accuracy"`     // required
	BestCombo    int64                 `json:"bestCombo"`    // required
	BasePoints   int64                 `json:"basePoints"`   // required
	ComboPoints  int64                 `json:"comboPoints"`  // required
	PerfectBonus int64                 `json:"perfectBonus"` // required
	TotalScore   int64                 `json:"totalScore"`   // required
	IsPerfect    bool                  `json:"isPerfect"`    // required
	DurationMs   int64                 `json:"durationMs"`   // required
	CreatedAt    string                `json:"createdAt"`    // required
}

// The typed failures. `FINALIZATION_CONFLICT` (409) — a different evidence digest under the stored version, any other version after a commit, or (service path) a pre-0002 stored result; carries `storedVersion`. `SESSION_NOT_FOUND` (404) — no such session for the caller. `SESSION_NOT_FINALIZABLE` (409) — the session is `abandoned` or `expired`. `EVIDENCE_INVALID` (400) — the evidence names an item outside the session, repeats an `itemId`, or violates this schema; nothing is written.
type GameCoreFinalizeSessionFailureCode string

const (
	GameCoreFinalizeSessionFailureCodeFINALIZATIONCONFLICT  GameCoreFinalizeSessionFailureCode = "FINALIZATION_CONFLICT"
	GameCoreFinalizeSessionFailureCodeSESSIONNOTFOUND       GameCoreFinalizeSessionFailureCode = "SESSION_NOT_FOUND"
	GameCoreFinalizeSessionFailureCodeSESSIONNOTFINALIZABLE GameCoreFinalizeSessionFailureCode = "SESSION_NOT_FINALIZABLE"
	GameCoreFinalizeSessionFailureCodeEVIDENCEINVALID       GameCoreFinalizeSessionFailureCode = "EVIDENCE_INVALID"
)

// The typed failure detail of the command. `storedVersion` is present exactly when `code` is `FINALIZATION_CONFLICT`: the stored finalization version, or `null` when the stored result predates migration 0002 (no finalization row). CLOSED.
type GameCoreFinalizeSessionFailure struct {
	Code          GameCoreFinalizeSessionFailureCode `json:"code"`                    // required
	Message       string                             `json:"message"`                 // required
	StoredVersion *int64                             `json:"storedVersion,omitempty"` // optional, nullable
}

// Closed command request to reserve a realtime-owned session. Never carries `userId` (derived from verified Authorization Bearer, §RT14).
type GameCoreReserveRealtimeSessionRequest struct {
	ReserveRequestID string                `json:"reserveRequestId"` // required
	Mode             GameCoreGameMode      `json:"mode"`             // required
	Scope            GameCoreFinalizeScope `json:"scope"`            // required
}

// SERVER-ONLY answer key projection for live advisory grading in `services/realtime-game/`. Never sent to a client; exempt from the learner key ban.
type GameCoreReserveRealtimeSessionAnswerKey struct {
	CorrectIndex int64 `json:"correctIndex"` // required
}

// SERVER-ONLY reserved session item returned to `realtime-game`. Answer keys appear ONLY under `serverAnswerKey` (`x-visibility: server-only`); exempt from the learner key ban.
type GameCoreReserveRealtimeSessionItem struct {
	ItemID          string                                  `json:"itemId"`               // required
	QuestionID      *string                                 `json:"questionId,omitempty"` // optional
	SubjectSlug     string                                  `json:"subjectSlug"`          // required
	SubjectLabel    string                                  `json:"subjectLabel"`         // required
	TopicSlug       string                                  `json:"topicSlug"`            // required
	TopicTitle      string                                  `json:"topicTitle"`           // required
	SectionTitle    string                                  `json:"sectionTitle"`         // required
	Prompt          string                                  `json:"prompt"`               // required
	Options         []string                                `json:"options"`              // required
	Shape           RealtimeGameAnswerShape                 `json:"shape"`                // required
	TimeLimitMs     int64                                   `json:"timeLimitMs"`          // required
	Href            string                                  `json:"href"`                 // required
	ServerAnswerKey GameCoreReserveRealtimeSessionAnswerKey `json:"serverAnswerKey"`      // required
}

// Session-start projection returned by Game Core on reserve (201 created or 200 idempotent replay). CLOSED.
type GameCoreReserveRealtimeSessionResponse struct {
	SessionID  string                               `json:"sessionId"`  // required
	ExpiresAt  string                               `json:"expiresAt"`  // required
	Mode       GameCoreGameMode                     `json:"mode"`       // required
	Scope      GameCoreFinalizeScope                `json:"scope"`      // required
	ScopeLabel string                               `json:"scopeLabel"` // required
	Items      []GameCoreReserveRealtimeSessionItem `json:"items"`      // required
}

// `RESERVE_CONFLICT` (409) — same `(userId, reserveRequestId)` reused with a different `mode` or `scope`. `RESERVE_INVALID` (400) — malformed request or forbidden `userId` field. `INSUFFICIENT_QUESTIONS` (400) — selected scope has fewer than the required items.
type GameCoreReserveRealtimeSessionFailureCode string

const (
	GameCoreReserveRealtimeSessionFailureCodeRESERVECONFLICT       GameCoreReserveRealtimeSessionFailureCode = "RESERVE_CONFLICT"
	GameCoreReserveRealtimeSessionFailureCodeRESERVEINVALID        GameCoreReserveRealtimeSessionFailureCode = "RESERVE_INVALID"
	GameCoreReserveRealtimeSessionFailureCodeINSUFFICIENTQUESTIONS GameCoreReserveRealtimeSessionFailureCode = "INSUFFICIENT_QUESTIONS"
)

// Typed failure detail for `gameCore.reserveRealtimeSession` v1. CLOSED.
type GameCoreReserveRealtimeSessionFailure struct {
	Code    GameCoreReserveRealtimeSessionFailureCode `json:"code"`    // required
	Message string                                    `json:"message"` // required
}

// Query parameters. `today` defaults to the server's current date when omitted.
type GetDueReviewsSummaryRequest struct {
	Today *string `json:"today,omitempty"` // optional
}

type GetDueReviewsSummaryResponse struct {
	DueTodayCount    int64    `json:"dueTodayCount"`    // required
	OverdueCount     int64    `json:"overdueCount"`     // required
	TotalActiveCount int64    `json:"totalActiveCount"` // required
	Items            []SrItem `json:"items"`            // required
}

// The learner whose source slice is requested, plus the continuation cursor and page size. `userId` is accepted only from an authenticated internal service caller. `cursor` is opaque, versioned and bound to the same `userId` it was issued for: a cursor presented for a different learner, a malformed cursor or an unsupported cursor version is rejected with INVALID_CURSOR. Pagination is keyset (stable ascending `studySessionId`), never offset.
type GetStudySessionSnapshotRequest struct {
	UserID string  `json:"userId"`           // required
	Cursor *string `json:"cursor,omitempty"` // optional
	Limit  *int64  `json:"limit,omitempty"`  // optional
}

// One page of the learner's authoritative study sessions in ascending `studySessionId` order, with the stream sequence the page is consistent with. Every page of one complete snapshot carries the SAME `streamSequence`; a page whose sequence differs is never returned (SNAPSHOT_STALE instead).
type GetStudySessionSnapshotResponse struct {
	UserID         string                     `json:"userId"`         // required
	StreamSequence int64                      `json:"streamSequence"` // required
	Items          []StudySessionSnapshotItem `json:"items"`          // required
	NextCursor     *string                    `json:"nextCursor"`     // required, nullable
}

// The projection-relevant authoritative state of one existing study session — exactly the non-deleted `study.session.changed` payload state field set (`studySessionId`, `date`, `subjectId`, `topicId`, `questionCount`, `correct`, `wrong`, `blank`, `durationMin`) without the event-only `userId` / `deleted` fields. No task link, no free-text source, no preparation id.
type StudySessionSnapshotItem struct {
	StudySessionID string `json:"studySessionId"` // required
	Date           string `json:"date"`           // required
	SubjectID      string `json:"subjectId"`      // required
	TopicID        string `json:"topicId"`        // required
	QuestionCount  int64  `json:"questionCount"`  // required
	Correct        int64  `json:"correct"`        // required
	Wrong          int64  `json:"wrong"`          // required
	Blank          int64  `json:"blank"`          // required
	DurationMin    *int64 `json:"durationMin"`    // required, nullable
}

// The typed failures of this query, carried as the stable `code` of the repository's canonical error taxonomy (Node ServiceError detail code). `SNAPSHOT_STALE`: a continuation page was requested after the learner's stream sequence moved past the sequence the cursor was issued at — the snapshot is no longer a single consistent state; the caller MUST restart from the first page. `INVALID_CURSOR`: the cursor is malformed, of an unsupported version, or was issued for a different learner. Never a silent stitch of pages from different source states.
type GetStudySessionSnapshotFailureCode string

const (
	GetStudySessionSnapshotFailureCodeSNAPSHOTSTALE GetStudySessionSnapshotFailureCode = "SNAPSHOT_STALE"
	GetStudySessionSnapshotFailureCodeINVALIDCURSOR GetStudySessionSnapshotFailureCode = "INVALID_CURSOR"
)

// The learner whose planner source slice is requested, plus the continuation cursor and page size. `userId` is accepted only from an authenticated internal service caller. `cursor` is opaque, versioned and bound to the same `userId` and the same W it was issued for: a cursor presented for a different learner, a malformed cursor or an unsupported cursor version is rejected with INVALID_CURSOR.
type GetPlannerDaySnapshotRequest struct {
	UserID string  `json:"userId"`           // required
	Cursor *string `json:"cursor,omitempty"` // optional
	Limit  *int64  `json:"limit,omitempty"`  // optional
}

// One page of the learner's authoritative program days in ascending `date` order, each with all of its tasks, with the stream sequence the page is consistent with. Every page of one complete snapshot carries the SAME `streamSequence`; a page whose sequence differs is never returned (SNAPSHOT_STALE instead).
type GetPlannerDaySnapshotResponse struct {
	UserID         string            `json:"userId"`         // required
	StreamSequence int64             `json:"streamSequence"` // required
	Days           []PlannerDayState `json:"days"`           // required
	NextCursor     *string           `json:"nextCursor"`     // required, nullable
}

// The typed failures of this query, carried as the stable `code` of the repository's canonical error taxonomy (Node ServiceError detail code). `SNAPSHOT_STALE`: a continuation page was requested after the learner's planner stream sequence moved past the sequence the cursor was issued at — the snapshot is no longer a single consistent state; the caller MUST restart from the first page. `INVALID_CURSOR`: the cursor is malformed, of an unsupported version, or was issued for a different learner. Never a silent stitch of pages from different source states.
type GetPlannerDaySnapshotFailureCode string

const (
	GetPlannerDaySnapshotFailureCodeSNAPSHOTSTALE GetPlannerDaySnapshotFailureCode = "SNAPSHOT_STALE"
	GetPlannerDaySnapshotFailureCodeINVALIDCURSOR GetPlannerDaySnapshotFailureCode = "INVALID_CURSOR"
)

// One baseline page request: an ascending uuid keyset cursor and the page size. CLOSED: no learner selector other than the keyset, no Preparation key, no client identity.
type GetPlannerBaselineRequest struct {
	AfterUserID *string `json:"afterUserId,omitempty"` // optional
	Limit       int64   `json:"limit"`                 // required
}

// One baseline page: learners in strictly ascending user id order (at most `limit`), each with its rows and stream positions, all read in ONE `REPEATABLE READ READ ONLY` transaction; `nextAfterUserId` is the cursor of the next page or `null` on the last page.
type GetPlannerBaselineResponse struct {
	Learners        []PlannerBaselineLearner `json:"learners"`        // required
	NextAfterUserID *string                  `json:"nextAfterUserId"` // required, nullable
}

// One learner's legacy Planner state: every `program_days` and `tasks` row RAW and both stream positions, read in the same snapshot. No Preparation key anywhere (T8).
type PlannerBaselineLearner struct {
	UserID                    string                      `json:"userId"`                    // required
	PlannerStreamPosition     int64                       `json:"plannerStreamPosition"`     // required
	PlannerFactStreamPosition int64                       `json:"plannerFactStreamPosition"` // required
	Days                      []PlannerBaselineProgramDay `json:"days"`                      // required
	Tasks                     []PlannerBaselineTask       `json:"tasks"`                     // required
}

// One `program_days` row: every column in its T22 type, free text raw plus digest, and the row's `rowSha256`. `noteDigest` / `editNoteDigest` are the T19 digests (`TextDigestOrNull`) of `note` / `editNote`, `null` iff the raw value is `null`: exactly the values the facts carry as `note` / `editNote`.
type PlannerBaselineProgramDay struct {
	ProgramDayID   string           `json:"programDayId"`   // required
	DayDate        string           `json:"dayDate"`        // required
	DayNumber      int64            `json:"dayNumber"`      // required
	Phase          string           `json:"phase"`          // required
	IsBuffer       bool             `json:"isBuffer"`       // required
	IsExamDay      bool             `json:"isExamDay"`      // required
	IsRestDay      bool             `json:"isRestDay"`      // required
	Note           *string          `json:"note"`           // required, nullable
	NoteDigest     TextDigestOrNull `json:"noteDigest"`     // required
	EditNote       *string          `json:"editNote"`       // required, nullable
	EditNoteDigest TextDigestOrNull `json:"editNoteDigest"` // required
	EditedAt       *string          `json:"editedAt"`       // required, nullable
	ClosedAt       *string          `json:"closedAt"`       // required, nullable
	CreatedAt      string           `json:"createdAt"`      // required
	UpdatedAt      string           `json:"updatedAt"`      // required
	RowSha256      string           `json:"rowSha256"`      // required
}

// One `tasks` row: every column in its T22 type, free text raw plus digest, the topic key in its T2 / T19 form, and the row's `rowSha256`. `titleDigest` (`TextDigest`) and `cancelNoteDigest` (`TextDigestOrNull`, `null` iff `cancelNote` is `null`) are the T19 digests of `title` / `cancelNote`: exactly the values the facts carry as `title` / `cancelNote`. `topicKeyOversize` (`TextDigestOrNull`) is the digest of a `topic_key` longer than 128 code points (then `topicKey` is `null`), else `null`.
type PlannerBaselineTask struct {
	TaskID            string           `json:"taskId"`            // required
	ProgramDayID      string           `json:"programDayId"`      // required
	SubjectKey        *string          `json:"subjectKey"`        // required, nullable
	TopicKey          *string          `json:"topicKey"`          // required, nullable
	TopicKeyOversize  TextDigestOrNull `json:"topicKeyOversize"`  // required
	Type              string           `json:"type"`              // required
	Title             string           `json:"title"`             // required
	TitleDigest       TextDigest       `json:"titleDigest"`       // required
	TargetQuestions   *int64           `json:"targetQuestions"`   // required, nullable
	Status            string           `json:"status"`            // required
	CarriedFromTaskID *string          `json:"carriedFromTaskId"` // required, nullable
	CarryCount        int64            `json:"carryCount"`        // required
	SortOrder         int64            `json:"sortOrder"`         // required
	CompletedAt       *string          `json:"completedAt"`       // required, nullable
	CancelNote        *string          `json:"cancelNote"`        // required, nullable
	CancelNoteDigest  TextDigestOrNull `json:"cancelNoteDigest"`  // required
	CreatedAt         string           `json:"createdAt"`         // required
	UpdatedAt         string           `json:"updatedAt"`         // required
	RowSha256         string           `json:"rowSha256"`         // required
}

// The learner whose exams source slice is requested, plus the continuation cursor and page size. `userId` is accepted only from an authenticated internal service caller. `cursor` is opaque, versioned and bound to the same `userId` and the same W it was issued for: a cursor presented for a different learner, a malformed cursor or an unsupported cursor version is rejected with INVALID_CURSOR.
type GetAssessmentExamSnapshotRequest struct {
	UserID string  `json:"userId"`           // required
	Cursor *string `json:"cursor,omitempty"` // optional
	Limit  *int64  `json:"limit,omitempty"`  // optional
}

// One page of the learner's authoritative live exams in snapshot order (`date` descending, `createdAt` descending, `examId` ascending), each with all of its subject results, with the stream sequence the page is consistent with. Every page of one complete snapshot carries the SAME `streamSequence`; a page whose sequence differs is never returned (SNAPSHOT_STALE instead).
type GetAssessmentExamSnapshotResponse struct {
	UserID         string                    `json:"userId"`         // required
	StreamSequence int64                     `json:"streamSequence"` // required
	Exams          []AssessmentExamLiveState `json:"exams"`          // required
	NextCursor     *string                   `json:"nextCursor"`     // required, nullable
}

// The typed failures of this query, carried as the stable `code` of the repository's canonical error taxonomy (Node ServiceError detail code). `SNAPSHOT_STALE`: a continuation page was requested after the learner's exams stream sequence moved past the sequence the cursor was issued at — the snapshot is no longer a single consistent state; the caller MUST restart from the first page. `INVALID_CURSOR`: the cursor is malformed, of an unsupported version, or was issued for a different learner. Never a silent stitch of pages from different source states.
type GetAssessmentExamSnapshotFailureCode string

const (
	GetAssessmentExamSnapshotFailureCodeSNAPSHOTSTALE GetAssessmentExamSnapshotFailureCode = "SNAPSHOT_STALE"
	GetAssessmentExamSnapshotFailureCodeINVALIDCURSOR GetAssessmentExamSnapshotFailureCode = "INVALID_CURSOR"
)

// One baseline page request: an ascending uuid keyset cursor and the page size. CLOSED: no user selector other than the keyset, no Preparation key, no client identity.
type GetHistoricalResultsBaselineRequest struct {
	AfterUserID *string `json:"afterUserId,omitempty"` // optional
	Limit       int64   `json:"limit"`                 // required
}

// One baseline page: users in strictly ascending user id order (at most `limit`), each with the full exam set and watermark, all read in ONE `REPEATABLE READ READ ONLY` transaction; `nextAfterUserId` is the cursor of the next page (the last user's id) or `null` on the last page.
type GetHistoricalResultsBaselineResponse struct {
	Users           []HistoricalBaselineUser `json:"users"`           // required
	NextAfterUserID *string                  `json:"nextAfterUserId"` // required, nullable
}

// One user of the baseline user set with the FULL exam set (possibly empty) and the source watermark, read in the same snapshot. No Preparation key.
type HistoricalBaselineUser struct {
	UserID    string                   `json:"userId"`    // required
	Watermark int64                    `json:"watermark"` // required
	Exams     []HistoricalBaselineExam `json:"exams"`     // required
}

// One legacy `exams` row with all of its results: EXACTLY the T7 record members (the canonical hash input, `net` aside, which the hash encodes as a 2-fraction-digit string). Nullability follows the exams DDL.
type HistoricalBaselineExam struct {
	ID             string                            `json:"id"`             // required
	UserID         string                            `json:"userId"`         // required
	Date           string                            `json:"date"`           // required
	Name           string                            `json:"name"`           // required
	Publisher      *string                           `json:"publisher"`      // required, nullable
	Note           *string                           `json:"note"`           // required, nullable
	Type           string                            `json:"type"`           // required
	DurationMin    *int64                            `json:"durationMin"`    // required, nullable
	TotalQuestions int64                             `json:"totalQuestions"` // required
	CreatedAt      string                            `json:"createdAt"`      // required
	UpdatedAt      string                            `json:"updatedAt"`      // required
	Subjects       []HistoricalBaselineSubjectResult `json:"subjects"`       // required
	Topics         []HistoricalBaselineTopicResult   `json:"topics"`         // required
}

// One `exam_subject_results` row: the legacy subject id verbatim, the counts and the RECORDED net. Row id, owner ids and timestamps are not carried.
type HistoricalBaselineSubjectResult struct {
	SubjectID string  `json:"subjectId"` // required
	Correct   int64   `json:"correct"`   // required
	Wrong     int64   `json:"wrong"`     // required
	Blank     int64   `json:"blank"`     // required
	Net       float64 `json:"net"`       // required
}

// One `exam_topic_results` row: the legacy topic id verbatim and the counts (the legacy table has no net).
type HistoricalBaselineTopicResult struct {
	TopicID      string `json:"topicId"`      // required
	CorrectCount int64  `json:"correctCount"` // required
	WrongCount   int64  `json:"wrongCount"`   // required
	BlankCount   int64  `json:"blankCount"`   // required
}

// The learner whose review-item source slice is requested, plus the continuation cursor and page size. `userId` is accepted only from an authenticated internal service caller. `cursor` is opaque, versioned and bound to the same `userId` and the same W it was issued for: a cursor presented for a different learner, a malformed cursor or an unsupported cursor version is rejected with INVALID_CURSOR.
type GetReviewItemSnapshotRequest struct {
	UserID string  `json:"userId"`           // required
	Cursor *string `json:"cursor,omitempty"` // optional
	Limit  *int64  `json:"limit,omitempty"`  // optional
}

// One page of the learner's authoritative live review items in snapshot order (`nextReviewDate` ascending, then `reviewItemId` ascending), with the review-item stream sequence the page is consistent with. Every page of one complete snapshot carries the SAME `streamSequence`; a page whose sequence differs is never returned (SNAPSHOT_STALE instead).
type GetReviewItemSnapshotResponse struct {
	UserID         string                `json:"userId"`         // required
	StreamSequence int64                 `json:"streamSequence"` // required
	ReviewItems    []ReviewItemLiveState `json:"reviewItems"`    // required
	NextCursor     *string               `json:"nextCursor"`     // required, nullable
}

// The typed failures of this query, carried as the stable `code` of the repository's canonical error taxonomy (Node ServiceError detail code). `SNAPSHOT_STALE`: a continuation page was requested after the learner's review-item stream sequence moved past the sequence the cursor was issued at — the snapshot is no longer a single consistent state; the caller MUST restart from the first page. `INVALID_CURSOR`: the cursor is malformed, of an unsupported version, or was issued for a different learner. Never a silent stitch of pages from different source states.
type GetReviewItemSnapshotFailureCode string

const (
	GetReviewItemSnapshotFailureCodeSNAPSHOTSTALE GetReviewItemSnapshotFailureCode = "SNAPSHOT_STALE"
	GetReviewItemSnapshotFailureCodeINVALIDCURSOR GetReviewItemSnapshotFailureCode = "INVALID_CURSOR"
)

// One baseline page request: an ascending uuid keyset cursor and the page size. CLOSED: no learner selector other than the keyset, no Preparation key, no client identity.
type GetLearningBaselineRequest struct {
	AfterUserID *string `json:"afterUserId,omitempty"` // optional
	Limit       int64   `json:"limit"`                 // required
}

// One baseline page: learners in strictly ascending user id order (at most `limit`), each with its five legacy datasets and its stream watermark, all read in ONE `REPEATABLE READ READ ONLY` transaction; `nextAfterUserId` is the cursor of the next page or `null` on the last page.
type GetLearningBaselineResponse struct {
	Learners        []LearningBaselineLearner `json:"learners"`        // required
	NextAfterUserID *string                   `json:"nextAfterUserId"` // required, nullable
}

// One learner's legacy Learning state: the five progress-api datasets RAW (free text included) and the three per-stream positions read in the same snapshot. No Preparation key anywhere (T8).
type LearningBaselineLearner struct {
	UserID        string                          `json:"userId"`        // required
	Watermark     LearningBaselineWatermark       `json:"watermark"`     // required
	StudySessions []LearningBaselineStudySession  `json:"studySessions"` // required
	WrongAnswers  []LearningBaselineWrongAnswer   `json:"wrongAnswers"`  // required
	SrItems       []LearningBaselineSrItem        `json:"srItems"`       // required
	SrReviews     []LearningBaselineSrReview      `json:"srReviews"`     // required
	TopicProgress []LearningBaselineTopicProgress `json:"topicProgress"` // required
}

// The learner's three per-stream positions read in the SAME snapshot as the rows (C5): 0 when the learner has no row on that stream yet. The Spring shadow's cursor base is `learningFactStream` (T4); the other two are provenance.
type LearningBaselineWatermark struct {
	StudySessionStream int64 `json:"studySessionStream"` // required
	ReviewItemStream   int64 `json:"reviewItemStream"`   // required
	LearningFactStream int64 `json:"learningFactStream"` // required
}

// One `study_sessions` row: every column in its T22 type, `source` raw.
type LearningBaselineStudySession struct {
	StudySessionID string  `json:"studySessionId"` // required
	Date           string  `json:"date"`           // required
	SubjectID      string  `json:"subjectId"`      // required
	TopicID        string  `json:"topicId"`        // required
	TaskID         *string `json:"taskId"`         // required, nullable
	QuestionCount  int64   `json:"questionCount"`  // required
	Correct        int64   `json:"correct"`        // required
	Wrong          int64   `json:"wrong"`          // required
	Blank          int64   `json:"blank"`          // required
	DurationMin    *int64  `json:"durationMin"`    // required, nullable
	Source         *string `json:"source"`         // required, nullable
	CreatedAt      string  `json:"createdAt"`      // required
}

// One `wrong_answers` row: every column in its T22 type, free text raw, `photo_path` reduced to `hasPhoto`, `tags` as PostgreSQL `to_jsonb(tags)` renders it.
type LearningBaselineWrongAnswer struct {
	WrongAnswerID      string        `json:"wrongAnswerId"`      // required
	SubjectID          string        `json:"subjectId"`          // required
	TopicID            string        `json:"topicId"`            // required
	HasPhoto           bool          `json:"hasPhoto"`           // required
	Source             *string       `json:"source"`             // required, nullable
	Difficulty         string        `json:"difficulty"`         // required
	MistakeReason      string        `json:"mistakeReason"`      // required
	CorrectReasoning   string        `json:"correctReasoning"`   // required
	Tags               []interface{} `json:"tags"`               // required
	Status             string        `json:"status"`             // required
	ConsecutiveCorrect int64         `json:"consecutiveCorrect"` // required
	ExamID             *string       `json:"examId"`             // required, nullable
	CreatedAt          string        `json:"createdAt"`          // required
	UpdatedAt          string        `json:"updatedAt"`          // required
}

// One `sr_items` row: every column in its T22 type.
type LearningBaselineSrItem struct {
	ReviewItemID   string  `json:"reviewItemId"`   // required
	RefType        string  `json:"refType"`        // required
	TopicID        *string `json:"topicId"`        // required, nullable
	WrongAnswerID  *string `json:"wrongAnswerId"`  // required, nullable
	CurrentStep    int64   `json:"currentStep"`    // required
	NextReviewDate string  `json:"nextReviewDate"` // required
	Status         string  `json:"status"`         // required
	LapseCount     int64   `json:"lapseCount"`     // required
	CreatedAt      string  `json:"createdAt"`      // required
	UpdatedAt      string  `json:"updatedAt"`      // required
}

// One `sr_reviews` row: every column in its T22 type.
type LearningBaselineSrReview struct {
	SrReviewID   string `json:"srReviewId"`   // required
	ReviewItemID string `json:"reviewItemId"` // required
	Result       string `json:"result"`       // required
	StepBefore   int64  `json:"stepBefore"`   // required
	StepAfter    int64  `json:"stepAfter"`    // required
	ReviewedAt   string `json:"reviewedAt"`   // required
}

// One `user_topic_progress` row: every column in its T22 type, `mastery_components` as its PostgreSQL `::text` rendering (T19: the exact bytes the fact digests), `mastery_input_version` (BIGINT) as decimal text so no value above 2^53 is rounded. `progressId`, `masteryInputVersion` and `updatedAt` are outside the canonical mirror form (T19, D-W7-14) but are returned raw like every other column.
type LearningBaselineTopicProgress struct {
	ProgressID            string  `json:"progressId"`            // required
	TopicKey              string  `json:"topicKey"`              // required
	IsCompleted           bool    `json:"isCompleted"`           // required
	MasteryScore          int64   `json:"masteryScore"`          // required
	MasteryComponentsText *string `json:"masteryComponentsText"` // required, nullable
	MasteryCalculatedAt   *string `json:"masteryCalculatedAt"`   // required, nullable
	MasteryInputVersion   string  `json:"masteryInputVersion"`   // required
	CreatedAt             string  `json:"createdAt"`             // required
	UpdatedAt             string  `json:"updatedAt"`             // required
}

// The learner whose insight source slice is requested, plus the continuation cursor and page size. `userId` is accepted only from an authenticated internal service caller. `cursor` is opaque, versioned and bound to the same `userId` and the same W it was issued for: a cursor presented for a different learner, a malformed cursor or an unsupported cursor version is rejected with INVALID_CURSOR.
type GetInsightSnapshotRequest struct {
	UserID string  `json:"userId"`           // required
	Cursor *string `json:"cursor,omitempty"` // optional
	Limit  *int64  `json:"limit,omitempty"`  // optional
}

// One page of the learner's authoritative insights (all statuses) in snapshot order (`createdAt` descending, then `insightId` ascending), with the insight stream sequence the page is consistent with. Every page of one complete snapshot carries the SAME `streamSequence`; a page whose sequence differs is never returned (SNAPSHOT_STALE instead).
type GetInsightSnapshotResponse struct {
	UserID         string             `json:"userId"`         // required
	StreamSequence int64              `json:"streamSequence"` // required
	Insights       []InsightLiveState `json:"insights"`       // required
	NextCursor     *string            `json:"nextCursor"`     // required, nullable
}

// The typed failures of this query, carried as the stable `code` of the repository's canonical error taxonomy (Node ServiceError detail code). `SNAPSHOT_STALE`: a continuation page was requested after the learner's insight stream sequence moved past the sequence the cursor was issued at — the snapshot is no longer a single consistent state; the caller MUST restart from the first page. `INVALID_CURSOR`: the cursor is malformed, of an unsupported version, or was issued for a different learner. Never a silent stitch of pages from different source states.
type GetInsightSnapshotFailureCode string

const (
	GetInsightSnapshotFailureCodeSNAPSHOTSTALE GetInsightSnapshotFailureCode = "SNAPSHOT_STALE"
	GetInsightSnapshotFailureCodeINVALIDCURSOR GetInsightSnapshotFailureCode = "INVALID_CURSOR"
)

// The ExamVersion to fetch.
type GetExamVersionRequest struct {
	ID string `json:"id"` // required
}

// The requested ExamVersion.
type GetExamVersionResponse struct {
	ExamVersion ExamVersion `json:"examVersion"` // required
}

// The CurriculumVersion to fetch.
type GetCurriculumVersionRequest struct {
	ID string `json:"id"` // required
}

// The requested CurriculumVersion.
type GetCurriculumVersionResponse struct {
	CurriculumVersion CurriculumVersion `json:"curriculumVersion"` // required
}

// The Preparation to fetch.
type GetPreparationRequest struct {
	ID string `json:"id"` // required
}

// The requested Preparation.
type GetPreparationResponse struct {
	Preparation Preparation `json:"preparation"` // required
}

// Deliberately carries NO field. The subject of the query is the authenticated caller — the verified end-user principal (`sub`), established by the runtime's authentication, never by a client-supplied value. There is no user identifier, owner identifier, token or selector here, so there is no impersonation surface and nothing a caller could spoof. The object is deliberately CLOSED (`additionalProperties: false`): it is an EXACT-EMPTY request, so ANY property — not merely a banned name — makes it invalid. This is an explicit, narrow exception to the repository's open-schema (tolerant-reader) default, justified by the security invariant that a selected-Preparation request carries no client-controlled selector; a future field here is a deliberate contract change, never an additive one.
type GetSelectedPreparationRequest struct {
}

// The caller's selected Preparation, in the one accepted canonical Preparation representation (shared/preparation.v1.json) — its pinned `examVersionId` / `curriculumVersionId` travel with it. A caller with no resolvable selected Preparation does NOT receive a success: the query fails closed with GetSelectedPreparationFailureCode.
type GetSelectedPreparationResponse struct {
	Preparation Preparation `json:"preparation"` // required
}

// The typed failure of this query, carried as the stable `code` of the repository's canonical error taxonomy (Spring PlatformException / ApiError; Node ServiceError detail code) under the `NOT_FOUND` category. `NO_SELECTED_PREPARATION`: the caller has no resolvable selected Preparation (no pointer, or a pointer that does not target a Preparation the caller owns). Never an empty success, never a deterministic-baseline / first / newest Preparation fallback.
type GetSelectedPreparationFailureCode string

const (
	GetSelectedPreparationFailureCodeNOSELECTEDPREPARATION GetSelectedPreparationFailureCode = "NO_SELECTED_PREPARATION"
)

// The learner whose migrated baseline Preparation is requested. `userId` is accepted ONLY from an authenticated, allowlisted internal workload (never from a browser, an end-user token or a forwarded identity header). No other field selects or filters the answer: a consumer cannot ask for 'the selected', 'the newest' or a specific Preparation through this query.
type GetMigratedBaselinePreparationRequest struct {
	UserID string `json:"userId"` // required
}

// The identity and provenance of the learner's migrated baseline Preparation — nothing else. It deliberately carries no full Preparation, no selected pointer, no ExamVersion/CurriculumVersion pins, no timestamps and no migration metadata: the consumer needs the attribution key and proof that it is the baseline, no more. A consumer that later needs pins reads them through an owner contract, not from this response.
type GetMigratedBaselinePreparationResponse struct {
	UserID        string                            `json:"userId"`        // required
	PreparationID string                            `json:"preparationId"` // required
	Origin        MigratedBaselinePreparationOrigin `json:"origin"`        // required
}

// The provenance discriminant, constrained to exactly `migration_baseline` (the `migration_baseline` value of preparation.v1 PreparationOrigin). A `user_created` Preparation is unrepresentable in this response: this query can never return one.
type MigratedBaselinePreparationOrigin string

const (
	MigratedBaselinePreparationOriginMigrationBaseline MigratedBaselinePreparationOrigin = "migration_baseline"
)

// The typed failures of this query, carried as the stable `code` of the repository's canonical error taxonomy (Spring PlatformException / ApiError; Node ServiceError detail code). `NO_MIGRATED_BASELINE_PREPARATION` (NOT_FOUND): the authoritative migration state proves there is no migrated baseline for this user — never a fallback to the selected, oldest, newest or any other Preparation, never a deterministic-id calculation. `MIGRATION_BASELINE_INTEGRITY_VIOLATION` (CONFLICT): the persisted Preparation / migration records contradict the §M13.4 invariants (a missing or disagreeing compatibility record, a non-baseline target, more than one baseline, or provenance that does not match the accepted baseline definition) — fail closed: the caller MUST NOT retry as if transient and MUST NOT pick a candidate. A malformed `userId` and authentication/authorization failures are NOT contract failure codes: they use the shared VALIDATION and auth taxonomy.
type GetMigratedBaselinePreparationFailureCode string

const (
	GetMigratedBaselinePreparationFailureCodeNOMIGRATEDBASELINEPREPARATION       GetMigratedBaselinePreparationFailureCode = "NO_MIGRATED_BASELINE_PREPARATION"
	GetMigratedBaselinePreparationFailureCodeMIGRATIONBASELINEINTEGRITYVIOLATION GetMigratedBaselinePreparationFailureCode = "MIGRATION_BASELINE_INTEGRITY_VIOLATION"
)

// The learner whose materialization eligibility is requested. `userId` is accepted ONLY from an authenticated, allowlisted internal workload (never from a browser, an end-user token or a forwarded identity header). No other field selects, filters or widens the answer.
type GetMaterializationEligibilityRequest struct {
	UserID string `json:"userId"` // required
}

// The one positive fact: this learner MAY be materialized. It is returned ONLY when the owner's policy classifies the learner's authoritative standing as materializable; every other situation is a typed failure, never `eligible: false`. It deliberately carries no standing, no statusVersion, no timestamps and no metadata.
type GetMaterializationEligibilityResponse struct {
	UserID   string `json:"userId"`   // required
	Eligible bool   `json:"eligible"` // required
}

// The typed failures of this query, carried as the stable `code` of the repository's canonical error taxonomy (Spring PlatformException / ApiError; Node ServiceError detail code). `MATERIALIZATION_NOT_ELIGIBLE` (CONFLICT): the authoritative standing is one the owner policy does not allow to be materialized (today: pending_deletion and terminated — the deletion tombstone is set); it does NOT reveal which. The caller MUST NOT materialize, backfill or resurrect, and MUST NOT retry as if transient. `MATERIALIZATION_ELIGIBILITY_NOT_ESTABLISHED` (NOT_FOUND): the owner holds NO authoritative standing for this learner (never initialized, or unknown) — fail closed; it does NOT assert that the learner does not exist or is not deleted, and the owner never creates or infers one. The caller MUST NOT materialize; it may re-ask later, after Account Lifecycle has established a standing. A malformed `userId` and authentication / authorization failures are NOT contract failure codes: they use the shared VALIDATION and auth taxonomy.
type GetMaterializationEligibilityFailureCode string

const (
	GetMaterializationEligibilityFailureCodeMATERIALIZATIONNOTELIGIBLE               GetMaterializationEligibilityFailureCode = "MATERIALIZATION_NOT_ELIGIBLE"
	GetMaterializationEligibilityFailureCodeMATERIALIZATIONELIGIBILITYNOTESTABLISHED GetMaterializationEligibilityFailureCode = "MATERIALIZATION_ELIGIBILITY_NOT_ESTABLISHED"
)

// The learner whose home read model is requested. `userId` is accepted only from an authenticated internal service caller (the BFF, after it authenticated the session). The Preparation is NOT a request field: read-api resolves the learner's selected Preparation itself (§R5.2) — a caller can never point the read at another Preparation.
type GetLearnerHomeRequest struct {
	UserID string `json:"userId"` // required
}

// The learner's home read model for ONE Preparation (§R5.2 — never an aggregate across Preparations) with its freshness metadata (§R7): the projection version, the composition instant, the TRT calendar date the tiles were computed for, and per source the applied watermark and stream state.
type GetLearnerHomeResponse struct {
	UserID            string                       `json:"userId"`            // required
	PreparationID     interface{}                  `json:"preparationId"`     // required
	ProjectionVersion int64                        `json:"projectionVersion"` // required
	AsOf              string                       `json:"asOf"`              // required
	Today             string                       `json:"today"`             // required
	Sources           []LearnerHomeSourceFreshness `json:"sources"`           // required
	Tiles             LearnerHomeTiles             `json:"tiles"`             // required
}

// The ordered projection sources a LearnerHome tile is composed from — exactly the read-api source names (`services/read-api/src/projection/*-source.ts`).
type LearnerHomeSourceName string

const (
	LearnerHomeSourceNameProgressStudySessions LearnerHomeSourceName = "progress.study_sessions"
	LearnerHomeSourceNamePlannerDays           LearnerHomeSourceName = "planner.days"
	LearnerHomeSourceNameAssessmentExams       LearnerHomeSourceName = "assessment.exams"
	LearnerHomeSourceNameProgressReviewItems   LearnerHomeSourceName = "progress.review_items"
	LearnerHomeSourceNameAnalyticsInsights     LearnerHomeSourceName = "analytics.insights"
)

// The learner's stream state of one source in read-api (`projection_checkpoints.stream_state`). WARMING: no baseline applied yet — the dependent tiles are `warming` (§R5.1). LIVE: applied in order. GAP / QUARANTINED: the last applied state is served (a last-known projection, §R5.1) while the stream reconciles.
type LearnerHomeStreamState string

const (
	LearnerHomeStreamStateWARMING     LearnerHomeStreamState = "WARMING"
	LearnerHomeStreamStateLIVE        LearnerHomeStreamState = "LIVE"
	LearnerHomeStreamStateGAP         LearnerHomeStreamState = "GAP"
	LearnerHomeStreamStateQUARANTINED LearnerHomeStreamState = "QUARANTINED"
)

// The freshness of one source for this learner (§R7).
type LearnerHomeSourceFreshness struct {
	Source      LearnerHomeSourceName  `json:"source"`      // required
	Watermark   int64                  `json:"watermark"`   // required
	StreamState LearnerHomeStreamState `json:"streamState"` // required
}

// `ready`: the tile carries its `value`. `warming`: a source the tile depends on is WARMING (or the Preparation is not yet resolved) — the tile carries no value and the caller shows a warming state or its own fallback (§R5.1).
type LearnerHomeTileStatus string

const (
	LearnerHomeTileStatusReady   LearnerHomeTileStatus = "ready"
	LearnerHomeTileStatusWarming LearnerHomeTileStatus = "warming"
)

// The `ready` branch of every tile: `status` is `ready` and `value` is present (its shape is the enclosing tile's `value`).
type LearnerHomeReadyTile struct {
	Status string      `json:"status"` // required
	Value  interface{} `json:"value"`  // required
}

// The `warming` branch of every tile: `status` is `warming` and there is NO `value` (never a guess).
type LearnerHomeWarmingTile struct {
	Status string `json:"status"` // required
}

// One task of today's program day (dashboard `DashboardTask`).
type LearnerHomeTask struct {
	ID     string            `json:"id"`     // required
	Title  string            `json:"title"`  // required
	Type   PlannerTaskType   `json:"type"`   // required
	Status PlannerTaskStatus `json:"status"` // required
}

// The program has not started yet: its first day lies `startsInDays` (>= 1) days after `today` (dashboard `ProgramStartInfo`).
type LearnerHomeProgramStart struct {
	StartsInDays int64  `json:"startsInDays"` // required
	StartDate    string `json:"startDate"`    // required
}

// The week window `today-7 .. today-1` (dashboard `WeekSummary`): task totals and questions target from the planner days of the window, questions answered from the study sessions of the window. `reviewsDone` / `reviewsDue` mirror the canonical daily formula, which derives both as 0.
type LearnerHomeWeekSummary struct {
	TasksCompleted  int64 `json:"tasksCompleted"`  // required
	TasksTotal      int64 `json:"tasksTotal"`      // required
	TasksCarried    int64 `json:"tasksCarried"`    // required
	QuestionsActual int64 `json:"questionsActual"` // required
	QuestionsTarget int64 `json:"questionsTarget"` // required
	ReviewsDone     int64 `json:"reviewsDone"`     // required
	ReviewsDue      int64 `json:"reviewsDue"`      // required
}

// One due review item of the 'forgetting risk' tile. The display label is NOT carried: the BFF renders it from `topicId` with the static curriculum catalog exactly as the fan-out does (`<subject> · <topic>`, or a generic label when the key is unknown or null).
type LearnerHomeAtRiskTopic struct {
	ID      string  `json:"id"`      // required
	TopicID *string `json:"topicId"` // required, nullable
}

// The total net of the latest exam and of the one before it (dashboard `ExamTrend`; newest first by exam date, then creation instant).
type LearnerHomeExamTrend struct {
	LatestNet   float64  `json:"latestNet"`   // required
	PreviousNet *float64 `json:"previousNet"` // required, nullable
}

// The insight strip: the first `aktif` insight by severity (kritik > uyari > bilgi), then most recent (dashboard `ActiveInsight`).
type LearnerHomeActiveInsight struct {
	ID       string          `json:"id"`       // required
	Title    string          `json:"title"`    // required
	Body     string          `json:"body"`     // required
	Severity InsightSeverity `json:"severity"` // required
}

// Today's tasks (empty when today has no program day). Sources: planner.days.
type LearnerHomeTodayTasksTile struct {
	Status LearnerHomeTileStatus `json:"status"`          // required
	Value  *[]LearnerHomeTask    `json:"value,omitempty"` // optional
}

// The not-yet-started program notice; `null` when the program has started or has no day. Sources: planner.days.
type LearnerHomeProgramStartTile struct {
	Status LearnerHomeTileStatus `json:"status"`          // required
	Value  interface{}           `json:"value,omitempty"` // optional
}

// The week summary; `null` when the window has neither a planned task nor a questions target. Sources: planner.days, progress.study_sessions.
type LearnerHomeWeekSummaryTile struct {
	Status LearnerHomeTileStatus `json:"status"`          // required
	Value  interface{}           `json:"value,omitempty"` // optional
}

// The first 3 due review items (`nextReviewDate <= today`, earliest first). Sources: progress.review_items.
type LearnerHomeAtRiskTopicsTile struct {
	Status LearnerHomeTileStatus     `json:"status"`          // required
	Value  *[]LearnerHomeAtRiskTopic `json:"value,omitempty"` // optional
}

// The number of due review items, each counted ONCE. Sources: progress.review_items.
type LearnerHomeReviewQueueCountTile struct {
	Status LearnerHomeTileStatus `json:"status"`          // required
	Value  *int64                `json:"value,omitempty"` // optional
}

// The exam trend; `null` when the learner has no exam. Sources: assessment.exams.
type LearnerHomeExamTrendTile struct {
	Status LearnerHomeTileStatus `json:"status"`          // required
	Value  interface{}           `json:"value,omitempty"` // optional
}

// The insight strip; `null` when the learner has no `aktif` insight. Sources: analytics.insights.
type LearnerHomeActiveInsightTile struct {
	Status LearnerHomeTileStatus `json:"status"`          // required
	Value  interface{}           `json:"value,omitempty"` // optional
}

// Today's discipline score (0–100), or `null` on a neutral day or a day without planned tasks. Sources: planner.days, progress.study_sessions.
type LearnerHomeDisciplineScoreTile struct {
	Status LearnerHomeTileStatus `json:"status"`          // required
	Value  *int64                `json:"value,omitempty"` // optional, nullable
}

// The streak ending today (neutral days are transparent, an inactive non-neutral day breaks it). Sources: planner.days, progress.study_sessions.
type LearnerHomeStreakTile struct {
	Status LearnerHomeTileStatus `json:"status"`          // required
	Value  *int64                `json:"value,omitempty"` // optional
}

// Every dashboard tile of the read model; each is `{ status: 'ready', value }` or `{ status: 'warming' }`.
type LearnerHomeTiles struct {
	TodayTasks       LearnerHomeTodayTasksTile       `json:"todayTasks"`       // required
	ProgramStart     LearnerHomeProgramStartTile     `json:"programStart"`     // required
	WeekSummary      LearnerHomeWeekSummaryTile      `json:"weekSummary"`      // required
	AtRiskTopics     LearnerHomeAtRiskTopicsTile     `json:"atRiskTopics"`     // required
	ReviewQueueCount LearnerHomeReviewQueueCountTile `json:"reviewQueueCount"` // required
	ExamTrend        LearnerHomeExamTrendTile        `json:"examTrend"`        // required
	ActiveInsight    LearnerHomeActiveInsightTile    `json:"activeInsight"`    // required
	DisciplineScore  LearnerHomeDisciplineScoreTile  `json:"disciplineScore"`  // required
	Streak           LearnerHomeStreakTile           `json:"streak"`           // required
}

// The learner whose AI learner context is requested. `userId` is accepted only from the authenticated internal caller `ai-api`. The Preparation is NOT a request field: read-api resolves the learner's selected Preparation itself (§R5.2) — a caller can never point the read at another Preparation. CLOSED: no other selector.
type GetAiLearnerContextRequest struct {
	UserID string `json:"userId"` // required
}

// The learner's AI learner context for ONE Preparation (§R5.2 — never an aggregate across Preparations) with its freshness metadata (§R7). `status` is `warming` exactly when the Preparation is not yet resolved (`preparationId` null) or any source is still WARMING; then NO data field is present (never a guess) and the caller falls back to its owner Queries. `status` is `ready` exactly when the Preparation is resolved and no source is warming; then `dueReviewsCount`, `todayProgram` and `recentExams` are present and `todayActivity` / `studySummary` are present unless W10-P left them out of v1 (§7). `sources` lists every `AiLearnerContextSourceName` exactly once, in that enum's order (a predicate-level rule: `isGetAiLearnerContextResponse`).
type GetAiLearnerContextResponse struct {
	Status            string                            `json:"status"`                    // required
	PreparationID     *string                           `json:"preparationId"`             // required, nullable
	ProjectionVersion int64                             `json:"projectionVersion"`         // required
	Today             string                            `json:"today"`                     // required
	Sources           []AiLearnerContextSourceFreshness `json:"sources"`                   // required
	TodayActivity     *AiLearnerContextTodayActivity    `json:"todayActivity,omitempty"`   // optional
	StudySummary      *AiLearnerContextStudySummary     `json:"studySummary,omitempty"`    // optional
	DueReviewsCount   *int64                            `json:"dueReviewsCount,omitempty"` // optional
	TodayProgram      *AiLearnerContextTodayProgram     `json:"todayProgram,omitempty"`    // optional
	RecentExams       *[]AiLearnerContextExam           `json:"recentExams,omitempty"`     // optional
}

// The ordered L4 sources the AI learner context is composed from — exactly the read-api source names (`services/read-api/src/projection/*-source.ts`) of the tables it reads (the insight source is not read).
type AiLearnerContextSourceName string

const (
	AiLearnerContextSourceNameProgressStudySessions AiLearnerContextSourceName = "progress.study_sessions"
	AiLearnerContextSourceNamePlannerDays           AiLearnerContextSourceName = "planner.days"
	AiLearnerContextSourceNameAssessmentExams       AiLearnerContextSourceName = "assessment.exams"
	AiLearnerContextSourceNameProgressReviewItems   AiLearnerContextSourceName = "progress.review_items"
)

// The freshness of one source for this learner, mapped from `projection_checkpoints.stream_state`: `LIVE` → `fresh`; `GAP` / `QUARANTINED` → `stale` (the last applied state is served, §R5.1); `WARMING` → `warming` (no baseline applied yet).
type AiLearnerContextFreshness string

const (
	AiLearnerContextFreshnessFresh   AiLearnerContextFreshness = "fresh"
	AiLearnerContextFreshnessStale   AiLearnerContextFreshness = "stale"
	AiLearnerContextFreshnessWarming AiLearnerContextFreshness = "warming"
)

// The freshness of one source for this learner (§R7), read in the same snapshot as the data.
type AiLearnerContextSourceFreshness struct {
	Source    AiLearnerContextSourceName `json:"source"`    // required
	Watermark int64                      `json:"watermark"` // required
	Freshness AiLearnerContextFreshness  `json:"freshness"` // required
}

// Today's study activity — the legacy `todayQuestions` / `todayStudyMinutes` of progress `ai-context` (sums over the learner's sessions dated `today`, same rounding).
type AiLearnerContextTodayActivity struct {
	Questions    int64 `json:"questions"`    // required
	StudyMinutes int64 `json:"studyMinutes"` // required
}

// The legacy recent study summary of progress `ai-context`: ALL-TIME sums over every session of the learner (no date window), labelled `periodDays: 14` exactly as Core labels them (D-W10-19). `successRatePercentage` is derived by the consumer, not carried.
type AiLearnerContextStudySummary struct {
	PeriodDays     int64 `json:"periodDays"`     // required
	TotalQuestions int64 `json:"totalQuestions"` // required
	Correct        int64 `json:"correct"`        // required
	Wrong          int64 `json:"wrong"`          // required
	Blank          int64 `json:"blank"`          // required
	StudyMinutes   int64 `json:"studyMinutes"`   // required
}

// Today's program day (legacy planner today read): `dayNumber` null, `isRestDay` false and no task when the learner has no program day dated `today`.
type AiLearnerContextTodayProgram struct {
	DayNumber *int64                 `json:"dayNumber"` // required, nullable
	IsRestDay bool                   `json:"isRestDay"` // required
	Tasks     []AiLearnerContextTask `json:"tasks"`     // required
}

// One task of today's program day. The title is the ONLY free text of this contract.
type AiLearnerContextTask struct {
	Title      string  `json:"title"`      // required
	SubjectKey *string `json:"subjectKey"` // required, nullable
	Status     string  `json:"status"`     // required
}

// One recent practice exam: type, date and net only (L4 holds no exam name or duration, D-W10-15).
type AiLearnerContextExam struct {
	ExamDate string  `json:"examDate"` // required
	ExamType string  `json:"examType"` // required
	TotalNet float64 `json:"totalNet"` // required
}

// The page position and size. Nothing names a learner: the query enumerates; it never answers for one specific user.
type GetLegacyLearnerStateEvidenceRequest struct {
	AfterUserID *string `json:"afterUserId,omitempty"` // optional
	Limit       *int64  `json:"limit,omitempty"`       // optional
}

// One page of learner-state evidence from ONE owner.
type GetLegacyLearnerStateEvidenceResponse struct {
	Owner           LegacyLearnerStateOwner      `json:"owner"`           // required
	Learners        []LegacyLearnerStateEvidence `json:"learners"`        // required
	NextAfterUserID *string                      `json:"nextAfterUserId"` // required, nullable
}

// One learner and the labels of the owner's datasets that hold at least one of that learner's rows. Nothing else — no row, no count, no timestamp.
type LegacyLearnerStateEvidence struct {
	UserID   string                      `json:"userId"`   // required
	Datasets []LegacyLearnerStateDataset `json:"datasets"` // required
}

// The responding legacy owner: `progress` (progress-api: USER_TOPIC_PROGRESS, STUDY_SESSIONS, WRONG_ANSWERS, SR_ITEMS, SR_REVIEWS), `planner` (planner-api: PROGRAM_DAYS, TASKS), `assessment` (exams-api: EXAMS, EXAM_SUBJECT_RESULTS, EXAM_TOPIC_RESULTS).
type LegacyLearnerStateOwner string

const (
	LegacyLearnerStateOwnerProgress   LegacyLearnerStateOwner = "progress"
	LegacyLearnerStateOwnerPlanner    LegacyLearnerStateOwner = "planner"
	LegacyLearnerStateOwnerAssessment LegacyLearnerStateOwner = "assessment"
)

// The legacy datasets whose rows PROVE a learner has KPSS learner-state — exactly the Spring `LegacyLearnerStateDataset` enum (platform-preparation), in its order. Deliberately NOT here: auth.users / profiles (an account, not a learner), settings / preferences, derived insights / daily metrics and content tables.
type LegacyLearnerStateDataset string

const (
	LegacyLearnerStateDatasetUSERTOPICPROGRESS  LegacyLearnerStateDataset = "USER_TOPIC_PROGRESS"
	LegacyLearnerStateDatasetSTUDYSESSIONS      LegacyLearnerStateDataset = "STUDY_SESSIONS"
	LegacyLearnerStateDatasetWRONGANSWERS       LegacyLearnerStateDataset = "WRONG_ANSWERS"
	LegacyLearnerStateDatasetSRITEMS            LegacyLearnerStateDataset = "SR_ITEMS"
	LegacyLearnerStateDatasetSRREVIEWS          LegacyLearnerStateDataset = "SR_REVIEWS"
	LegacyLearnerStateDatasetPROGRAMDAYS        LegacyLearnerStateDataset = "PROGRAM_DAYS"
	LegacyLearnerStateDatasetTASKS              LegacyLearnerStateDataset = "TASKS"
	LegacyLearnerStateDatasetEXAMS              LegacyLearnerStateDataset = "EXAMS"
	LegacyLearnerStateDatasetEXAMSUBJECTRESULTS LegacyLearnerStateDataset = "EXAM_SUBJECT_RESULTS"
	LegacyLearnerStateDatasetEXAMTOPICRESULTS   LegacyLearnerStateDataset = "EXAM_TOPIC_RESULTS"
)

// The page position. First page: omit `watermark` and `cursor` — the exporter fixes W and returns it. Every following page: pass the `watermark` of the first page AND the previous page's `nextCursor`. A `cursor` without a `watermark`, or a cursor issued for another watermark, is `INVALID_CURSOR`; a watermark the source can no longer serve consistently is `SNAPSHOT_STALE` (restart from the first page).
type KeGetAuthoringSnapshotRequest struct {
	Watermark *int64  `json:"watermark,omitempty"` // optional
	Cursor    *string `json:"cursor,omitempty"`    // optional
	Limit     *int64  `json:"limit,omitempty"`     // optional
}

// ONE page: rows of exactly one table at watermark W.
type KeGetAuthoringSnapshotResponse struct {
	Watermark      int64            `json:"watermark"`      // required
	Table          KeAuthoringTable `json:"table"`          // required
	TableRowOffset int64            `json:"tableRowOffset"` // required
	Rows           []interface{}    `json:"rows"`           // required
	NextCursor     *string          `json:"nextCursor"`     // required, nullable
}

// `SNAPSHOT_STALE` — the source can no longer serve watermark W consistently (the snapshot transaction ended or the export directory belongs to another W): restart from the first page. `INVALID_CURSOR` — the cursor is malformed, was issued for another watermark, or was sent without a watermark.
type KeAuthoringSnapshotFailureCode string

const (
	KeAuthoringSnapshotFailureCodeSNAPSHOTSTALE KeAuthoringSnapshotFailureCode = "SNAPSHOT_STALE"
	KeAuthoringSnapshotFailureCodeINVALIDCURSOR KeAuthoringSnapshotFailureCode = "INVALID_CURSOR"
)

// The concept ids to check.
type KeGetConceptUsabilityRequest struct {
	ConceptIds []string `json:"conceptIds"` // required
}

// Exactly one entry per requested id.
type KeGetConceptUsabilityResponse struct {
	AppliedSequence int64                `json:"appliedSequence"` // required
	Concepts        []KeConceptUsability `json:"concepts"`        // required
}

// The verdict for ONE concept id. `lifecycleStatus` is present iff the concept is known.
type KeConceptUsability struct {
	ConceptID           string                    `json:"conceptId"`                 // required
	Usability           KeConceptUsabilityVerdict `json:"usability"`                 // required
	LifecycleStatus     *KeStatus                 `json:"lifecycleStatus,omitempty"` // optional
	RedirectToConceptID *string                   `json:"redirectToConceptId"`       // required, nullable
}

// `USABLE` — the concept exists, its lifecycle status is `published` and it has no redirect. `NOT_USABLE` — the concept exists but is not `published` or is redirected (see `redirectToConceptId`). `UNKNOWN` — no such concept in the KE shadow.
type KeConceptUsabilityVerdict string

const (
	KeConceptUsabilityVerdictUSABLE    KeConceptUsabilityVerdict = "USABLE"
	KeConceptUsabilityVerdictNOTUSABLE KeConceptUsabilityVerdict = "NOT_USABLE"
	KeConceptUsabilityVerdictUNKNOWN   KeConceptUsabilityVerdict = "UNKNOWN"
)

// `SHADOW_NOT_READY` — the KE shadow has not completed its baseline backfill, so `UNKNOWN` would be misleading; the caller must not treat any id as unknown.
type KeConceptUsabilityFailureCode string

const (
	KeConceptUsabilityFailureCodeSHADOWNOTREADY KeConceptUsabilityFailureCode = "SHADOW_NOT_READY"
)

// The ContentVersion to deliver (on the wire: the `{contentVersionId}` path segment).
type KeGetContentVersionDeliveryRequest struct {
	ContentVersionID string `json:"contentVersionId"` // required
}

// The learner-safe delivery of ONE published ContentVersion. CLOSED; every field required. This exact object is also the content-api `ke_content_version` artifact body (`KeContentVersionDeliveryArtifact`, content-delivery.v1), whose artifact key is sha256(JCS(this object)).
type KeGetContentVersionDeliveryResponse struct {
	ContentVersionID          string                      `json:"contentVersionId"`          // required
	ArtifactKind              KeArtifactKind              `json:"artifactKind"`              // required
	ArtifactID                string                      `json:"artifactId"`                // required
	PublishSequence           int64                       `json:"publishSequence"`           // required
	ContentHash               string                      `json:"contentHash"`               // required
	DeliveryProjectionVersion KeDeliveryProjectionVersion `json:"deliveryProjectionVersion"` // required
	DeliveryBody              KeDeliveryBody              `json:"deliveryBody"`              // required
	DeliveryHash              string                      `json:"deliveryHash"`              // required
	ResolvedBlocks            []KeDeliveryResolvedBlock   `json:"resolvedBlocks"`            // required
}

// The typed failures, carried as the stable `code` of the repository's canonical error taxonomy. `NOT_FOUND` — no ContentVersion with that id. `NOT_DELIVERABLE` — the ContentVersion exists but the `ke-delivery-v1` projection refuses it (T9: `question_type`, `worked_example`, `common_mistake`, a plane mismatch, an unknown block type, a forbidden key/value scan hit, or a page whose pin cannot be resolved unambiguously); a consumer records a HELD entry and never serves it (T5) — not an incident. `INTEGRITY_FAILURE` — the stored body does not hash to `content_version.content_hash` (fail closed; never served). `FORBIDDEN` — the caller is not the allowlisted `content-api` workload (same answer for every other caller).
type KeContentVersionDeliveryFailureCode string

const (
	KeContentVersionDeliveryFailureCodeNOTFOUND         KeContentVersionDeliveryFailureCode = "NOT_FOUND"
	KeContentVersionDeliveryFailureCodeNOTDELIVERABLE   KeContentVersionDeliveryFailureCode = "NOT_DELIVERABLE"
	KeContentVersionDeliveryFailureCodeINTEGRITYFAILURE KeContentVersionDeliveryFailureCode = "INTEGRITY_FAILURE"
	KeContentVersionDeliveryFailureCodeFORBIDDEN        KeContentVersionDeliveryFailureCode = "FORBIDDEN"
)

// The QuestionVersion to deliver (on the wire: the `{questionVersionId}` path segment).
type QuestionBankGetLearnerQuestionArtifactRequest struct {
	QuestionVersionID string `json:"questionVersionId"` // required
}

// The learner artifact of ONE published QuestionVersion plus the metadata that lets a consumer verify it. CLOSED at every level; no answer key, correctness marker, rubric or unreleased rationale can exist here. This exact object is also the content-api `learner_question` artifact body (`LearnerQuestionDeliveryArtifact`, content-delivery.v1; server-only in Wave 6, D-W6-13).
type QuestionBankGetLearnerQuestionArtifactResponse struct {
	QuestionVersionID      string                             `json:"questionVersionId"`      // required
	QuestionID             string                             `json:"questionId"`             // required
	PublishSequence        int64                              `json:"publishSequence"`        // required
	RationaleReleasePolicy QuestionBankRationaleReleasePolicy `json:"rationaleReleasePolicy"` // required
	ContentHash            string                             `json:"contentHash"`            // required
	Artifact               LearnerQuestionArtifact            `json:"artifact"`               // required
}

// The typed failures, carried as the stable `code` of the repository's canonical error taxonomy. `NOT_FOUND` — no published QuestionVersion with that id. `FORBIDDEN` — the caller is not the allowlisted `content-api` workload (same answer for every other caller). A stored row that fails its own verification is refused by the owner (fail closed, never served).
type QuestionBankLearnerQuestionArtifactFailureCode string

const (
	QuestionBankLearnerQuestionArtifactFailureCodeNOTFOUND  QuestionBankLearnerQuestionArtifactFailureCode = "NOT_FOUND"
	QuestionBankLearnerQuestionArtifactFailureCodeFORBIDDEN QuestionBankLearnerQuestionArtifactFailureCode = "FORBIDDEN"
)

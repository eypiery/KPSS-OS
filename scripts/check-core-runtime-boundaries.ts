import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
import {
  MIGRATION_STATES as canonicalMigrationStates,
  type MigrationState,
} from "../src/lib/migration/types";

// ============================================================================
// MACHINE-READABLE ARCHITECTURE INVENTORY & DEFINITIONS
// ============================================================================

export interface ClosedTable {
  drizzle: string;
  sql: string;
}

export type DomainCutoverStatus = "SEALED" | "PARTIAL_RESIDUAL_GAP" | "ACTIVE_CORE_RESIDENT";

export { canonicalMigrationStates };

export type TargetRuntime = "spring" | "node" | "go";

export interface MigrationGovernanceContext {
  label: string;
  targetRuntime: TargetRuntime;
  migrationState: MigrationState;
  currentAuthority: string;
  currentExtractionStatus?: DomainCutoverStatus;
  domainDefinitionKey?: string;
  notes: string;
}

export interface MigrationGovernanceCandidate {
  label?: unknown;
  targetRuntime?: unknown;
  migrationState?: unknown;
  currentAuthority?: unknown;
  notes?: unknown;
}

export interface DomainDefinition {
  label: string;
  status: DomainCutoverStatus;
  tables: ClosedTable[];
  serviceDir?: string;
  serviceDbPrefix?: string;
  clientPath?: string;
  serviceSecretEnvVars?: string[];
  servicePort?: string;
  knownActiveCoreFiles?: string[];
}

/**
 * Canonical M8 Current -> Target migration governance.
 *
 * This is intentionally separate from DomainCutoverStatus: the older status
 * tracks current Node->Node extraction/boundary-seal evidence, while
 * migrationState tracks target-architecture authority transfer.
 */
export const migrationGovernance: Record<string, MigrationGovernanceContext> = {
  "account-lifecycle": {
    label: "Account Lifecycle",
    targetRuntime: "spring",
    migrationState: "LEGACY_AUTHORITY",
    currentAuthority: "Core profiles table / Supabase Auth-adjacent application state",
    notes:
      "Wave 2 Spring pilot is built LOCAL / DEV only (non-authoritative): own schema + role, restartable backfill, event-fed shadow, Stage 5 validation and Stage 6 canary prep. The full standing transition matrix and the global_lock / step_up_required restrictions (W2-OWN-1 / W2-OWN-2), the 30-day default deletion grace window (W2-OWN-5, validated 1..365 at startup) and the Node producer -> Spring consumer registration proof are built locally. No authority has moved, DEV_READY(2) is PASS, CLOSED (WAVE2_CLOSURE.md) as a local qualification only (closure approved under W2-OWN-4, decided 2026-11-11 by delegated owner authority), and no stage is EXTERNAL_CERTIFIED; Core profiles + Supabase Auth stay authoritative. profiles.ke_role later becomes a Knowledge Engine grant.",
  },
  preparation: {
    label: "Preparation",
    targetRuntime: "spring",
    migrationState: "LEGACY_AUTHORITY",
    currentAuthority: "Core and Node services with single-user KPSS assumptions",
    notes:
      "Wave 3 Spring Preparation (many per user, selected pointer, restartable migration_baseline) is built LOCAL / DEV only and is non-authoritative; the BFF can bind its LearnerHome read to the selected Preparation over the bound route only behind the default-off SELECTED_PREPARATION_ADAPTER flag, and no Node learner schema carries a preparation_id yet (forwarding the key to the learner services is a Wave 7 / M19-M20 obligation). DEV_READY(3) is PASS, CLOSED (WAVE3_CLOSURE.md) as a local qualification only: the scope-binding reading of the user-scoped -> Preparation adapter was accepted (W3-OWN-5) and the topic->concept mapping is carved out (W3-OWN-1).",
  },
  "exam-catalog": {
    label: "Exam Catalog",
    targetRuntime: "spring",
    migrationState: "LEGACY_AUTHORITY",
    currentAuthority: "Core curriculum rows and exams-api scoring/result logic (no live Wave 9 traffic)",
    notes:
      "Wave 3 Spring Exam Catalog publishes an immutable KPSS ExamVersion v1 LOCAL / DEV only (non-authoritative); scoring authority stays in exams-api and DEV_READY(3) is PASS, CLOSED (WAVE3_CLOSURE.md) as a local qualification only, with the topic->concept mapping carved out (W3-OWN-1). Wave 9 adds V022__exam_catalog_scoring_policy.sql and ExamScoringPolicy (off by default, local only, non-authoritative; no stage is EXTERNAL_CERTIFIED) in WAVE9_CLOSURE.md.",
  },
  "curriculum-registry": {
    label: "Curriculum Registry",
    targetRuntime: "spring",
    migrationState: "LEGACY_AUTHORITY",
    currentAuthority: "Core subjects/topics plus @kpss/curriculum projection",
    notes:
      "Wave 3 Spring Curriculum Registry publishes an immutable CurriculumVersion v1 LOCAL / DEV only (non-authoritative); Core subjects/topics stay authoritative (written only by src/db/seed/**), the reviewed topic->concept mapping does not exist (carved out by W3-OWN-1; it is a human owner task, W3-OWN-2, and blocks Wave 7 local re-keying) and DEV_READY(3) is PASS, CLOSED (WAVE3_CLOSURE.md) as a local qualification only.",
  },
  "knowledge-engine": {
    label: "Knowledge Engine",
    targetRuntime: "spring",
    migrationState: "LEGACY_AUTHORITY",
    currentAuthority: "Core Knowledge Engine tables in Core schema public (Core KE is the only writer)",
    notes:
      "Wave 5 Spring Knowledge Engine (schema knowledge_engine: snapshot backfill at a watermark, baseline ContentVersion publication with legacy_ke_artifact_map, shadow apply of the Core authoring-fact stream, operator parity report) is built LOCAL / DEV only and is non-authoritative; every Spring KE bean is off by default and the shadow consumer is not wired. Wave 6 adds the pure ke-delivery-v1 projection and an off-by-default internal content-version delivery route whose only caller is content-api. No authority has moved, DEV_READY(5) is PASS, CLOSED (WAVE5_CLOSURE.md) as a local qualification only (closure approved under W5-OWN-1, decided 2026-11-13 by delegated owner authority), and no stage is EXTERNAL_CERTIFIED; Core KE (schema public) stays the only writer and the authoring-authority cutover stays blocked (WAVE6_CLOSURE.md).",
  },
  "question-bank": {
    label: "Question Bank",
    targetRuntime: "spring",
    migrationState: "LEGACY_AUTHORITY",
    currentAuthority:
      "no Question Bank authority yet; the legacy question material is the compiled @kpss/study-content pool (487 practice items) that content-api serves to game-api only",
    notes:
      "Wave 5 Spring Question Bank (schema question_bank: draft -> review -> publish with four-eyes, immutable QuestionVersion, an answer-key table readable only by the secure role, MIGRATION_BASELINE import of the 487-item pool) is built LOCAL / DEV only and is non-authoritative; every Spring QB bean is off by default. Wave 6 adds an off-by-default internal learner-artifact route whose only caller is content-api; the delivery materializer keeps learner question artifacts secure-only and no route serves them (D-W6-13). No authority has moved, DEV_READY(5) is PASS, CLOSED (WAVE5_CLOSURE.md) as a local qualification only (closure approved under W5-OWN-1, decided 2026-11-13 by delegated owner authority), and no stage is EXTERNAL_CERTIFIED; no learner path reads Spring.",
  },
  learning: {
    label: "Learning",
    targetRuntime: "spring",
    migrationState: "LEGACY_AUTHORITY",
    currentAuthority: "progress-api",
    currentExtractionStatus: "SEALED",
    domainDefinitionKey: "progress",
    notes:
      "Wave 7 Spring Learning (schema learning, V019: append-only learning_evidence, canonical mirrors, GLK with glk_contributor, GlobalSRState with sr_merge_audit, topic and concept PreparationProgress, backfill runner, unwired shadow consumer and operator parity CLI) is built LOCAL / DEV only and is non-authoritative; progress-api stays authoritative (no learning.* fact, no learning.platform_outbox, every Spring bean off by default) and the local writer-fence drill (W7-N) is pre-authority only. DEV_READY(7) is PASS, CLOSED (WAVE7_CLOSURE.md) as a local qualification only (no stage is EXTERNAL_CERTIFIED), with real topic->concept re-keying carved out under W7-OWN-1 (proven only on a synthetic mapping; needs W7-HUM-TOPIC-CONCEPT-MAPPING), readiness/historical-snapshot model carved out under W7-OWN-2, pre-migration point-in-time query carved out under W7-OWN-3, and domain rules pending sign-off (W7-HUM-SR-MERGE-SIGNOFF, W7-HUM-GLK-RULE-SIGNOFF, W7-HUM-PREP-CONCEPT-RULE-SIGNOFF, W7-HUM-GUNCEL-KE-SUBJECT).",
  },
  planner: {
    label: "Planner",
    targetRuntime: "spring",
    migrationState: "LEGACY_AUTHORITY",
    currentAuthority: "planner-api",
    currentExtractionStatus: "SEALED",
    domainDefinitionKey: "planner",
    notes:
      "Wave 8 Spring Planner (schema planner, V020: lossless planner_program_day/planner_task mirrors, append-only planner_sealed_day and planner_post_seal_change, bit-exact Java carryover/rest-day/reconcile/seal ports, ProgramSliceV1 over canonical-program-v1.json, backfill runner, unwired shadow consumer, operator parity CLI and local pre-authority writer fence drill W8-N; plus off-by-default planner-api platform relay and planner.get-planner-baseline) is built LOCAL / DEV only and is non-authoritative; every Spring Planner bean and the platform relay stay off by default and planner-api remains authoritative. DEV_READY(8) is PASS, CLOSED (WAVE8_CLOSURE.md) as a local qualification only (off by default, no production deployment, no stage is EXTERNAL_CERTIFIED), with post-cutover task question totals carved out under W8-OWN-1, PreparationConceptPriority carved out under W8-OWN-2, and human policy items carved out under W8-HUM-PROGRAM-CYCLE and W8-HUM-SEALED-DAY-POLICY.",
  },
  assessment: {
    label: "Assessment",
    targetRuntime: "spring",
    migrationState: "LEGACY_AUTHORITY",
    currentAuthority: "exams-api (practice-exam results and trend inputs; no live attempt engine in production)",
    currentExtractionStatus: "SEALED",
    domainDefinitionKey: "exams",
    notes:
      "Wave 9 Spring Assessment (schema assessment, V021: pinned_question, grading_key, attempt engine with deterministic server-side grading, MIGRATION_BASELINE backfill, shadow TrendInputProjection, assessment.attempt.completed v1 outbox, parity CLI and local pre-authority W9-N fence/census; plus Exam Catalog V022 ExamScoringPolicy and off-by-default exams-api historical-results-baseline route) is built LOCAL / DEV only and is non-authoritative (every Spring Assessment/pinning/backfill/route bean is off by default, no production deployment, exams-api stays LEGACY_AUTHORITY). DEV_READY(9) is PASS, CLOSED (WAVE9_CLOSURE.md) as a local qualification only (no stage is EXTERNAL_CERTIFIED), with learning fold, review projection, blueprint/timer, multi-Preparation attempts and trend tie-break carved out under W9-OWN-1 and historical topic->concept mapping carved out under W3-OWN-2.",
  },
  "content-delivery": {
    label: "Content Delivery",
    targetRuntime: "node",
    migrationState: "LEGACY_AUTHORITY",
    currentAuthority:
      "content-api serving immutable generations (g0 baked from @kpss/study-content); Core /notlar filesystem reader fenced by W11-CD",
    notes:
      "Wave 6 content-api serves its legacy routes and the version-keyed delivery routes from an immutable, hash-verified generation store (file generations + an atomically swapped CURRENT.json pointer; g0 baked from @kpss/study-content, later generations sealed by the off-by-default one-shot materializer from Spring-published KE / QB versions; rollback = repoint + hold). Wave 11 W11-CD formalizes the published-plane contract and fences Core /notlar filesystem access (/notlar UI move carved out under W11-OWN-6). This is built LOCAL / DEV only, local and off by default, non-authoritative, with no production deployment; the Node target runtime already matches, so no routed authority flips (no MIGRATION_CONTEXTS entry, D-W6-10), and QB learner artifacts are materialized secure-only and never served (D-W6-13). DEV_READY(6) is PASS, CLOSED (WAVE6_CLOSURE.md) as a local qualification only (closure approved under W6-OWN-1, decided 2026-11-18 by delegated owner authority), DEV_READY(11) is PASS, CLOSED (WAVE11_CLOSURE.md) as a local qualification only (W11-OWN-1..W11-OWN-11 carved out, W11-OWN-12), and no stage is EXTERNAL_CERTIFIED.",
  },
  "ai-platform": {
    label: "AI Platform",
    targetRuntime: "node",
    migrationState: "LEGACY_AUTHORITY",
    currentAuthority:
      "ai-api persistence plus Core orchestration fallback (flag-on ai-api orchestration/projection/retrieval/tool-gateway built locally off by default)",
    currentExtractionStatus: "SEALED",
    domainDefinitionKey: "ai",
    notes:
      "Wave 10 hardens ai-api (consolidated orchestration + /v1/chat fail-closed re-host, published-plane lexical retrieval, validated tool gateway with H caller ceiling across owner routes, and read-api AI learner-context projection + PG17 equivalence) behind off-by-default flags with synthetic credentials, fake providers and local services (LOCAL / DEV only, non-authoritative, no production deployment). Core orchestration remains the flag-off fallback (carved out under W10-OWN-3), Learning ai-context/Prep scope/tool binding/released-review remain carved out under W10-OWN-1..5 and human policies remain open under W10-HUM-*. DEV_READY(10) is PASS, CLOSED (WAVE10_CLOSURE.md) as a local qualification only, and no stage is EXTERNAL_CERTIFIED.",
  },
  social: {
    label: "Social",
    targetRuntime: "node",
    migrationState: "LEGACY_AUTHORITY",
    currentAuthority: "social-api (posts, comments, social_notifications inbox, plus local moderation & social_outbox off by default)",
    currentExtractionStatus: "SEALED",
    domainDefinitionKey: "social",
    notes:
      "Wave 11 builds Social-owned moderation (social_moderators, social_reports, social_moderation_actions, local CLI, moderation UI carved out under W11-OWN-2) and transactional social_outbox (notification.created relay, off by default) while keeping social_notifications inbox in social-api (inbox move carved out under W11-OWN-1). This is LOCAL / DEV only, local and off by default, non-authoritative, with no production deployment. DEV_READY(11) is PASS, CLOSED (WAVE11_CLOSURE.md) as a local qualification only (W11-OWN-1..W11-OWN-11 carved out, W11-OWN-12), and no stage is EXTERNAL_CERTIFIED.",
  },
  notifications: {
    label: "Notifications",
    targetRuntime: "node",
    migrationState: "LEGACY_AUTHORITY",
    currentAuthority: "notifications-api (local durable record, mock push/email worker & backbone consumer off by default; Social social_notifications inbox stays authoritative in social-api)",
    notes:
      "Wave 11 builds the local greenfield services/notifications-api service (own DB, durable record, bounded retry/DLQ over mock-push/mock-email, and platform_event_backbone consumer; off by default). Social inbox and Core /sosyal/bildirimler stay in social-api (carved out under W11-OWN-1) and no user delivery route exists (D-W11-3). This is LOCAL / DEV only, local and off by default, non-authoritative, with no production deployment. DEV_READY(11) is PASS, CLOSED (WAVE11_CLOSURE.md) as a local qualification only (W11-OWN-1..W11-OWN-11 carved out, W11-OWN-12), and no stage is EXTERNAL_CERTIFIED.",
  },
  "game-core": {
    label: "Game Core",
    targetRuntime: "node",
    migrationState: "LEGACY_AUTHORITY",
    currentAuthority:
      "game-api (user hizli-tur rounds authoritative; internal ReserveRealtimeSession & FinalizeGameSession commands and game_outbox local only, off by default)",
    notes:
      "Wave 11 adds transactional versioned user /finish, idempotent FinalizeGameSession internal command (GAME_FINALIZE_COMMAND_ENABLED off by default), transactional game_outbox (GAME_PLATFORM_RELAY_ENABLED off by default), and GameServiceClient.finishSessionOutcome (UI wiring carved out under W11-OWN-9). This is LOCAL / DEV only, local and off by default, non-authoritative, with no production deployment. DEV_READY(11) is PASS, CLOSED (WAVE11_CLOSURE.md) as a local qualification only (W11-OWN-1..W11-OWN-11 carved out, W11-OWN-12). Wave 12 adds migration 0003 (session authority & reserve_request_id unique index), idempotent ReserveRealtimeSession internal command (GAME_RESERVE_COMMAND_ENABLED off by default) and single-owner authority guard (carved out under W12-OWN-1..W12-OWN-6); DEV_READY(12) is PASS, CLOSED (WAVE12_CLOSURE.md) as a local qualification only, and no stage is EXTERNAL_CERTIFIED.",
  },
  preferences: {
    label: "Preferences",
    targetRuntime: "node",
    migrationState: "LEGACY_AUTHORITY",
    currentAuthority: "settings-api (public.settings_refresh_schedule split locally; D5 dispatcher & W11-HUM-C7 open)",
    currentExtractionStatus: "SEALED",
    domainDefinitionKey: "settings",
    notes:
      "Wave 11 splits scheduler markers into public.settings_refresh_schedule inside settings-api while keeping export/import byte-compatible (E6 PARTIAL: blocked on D5 dispatcher and W11-HUM-C7; W3/W7/W8 debt carved out under W11-OWN-3). This is LOCAL / DEV only, local and off by default, non-authoritative, with no production deployment. DEV_READY(11) is PASS, CLOSED (WAVE11_CLOSURE.md) as a local qualification only (W11-OWN-1..W11-OWN-11 carved out, W11-OWN-12), and no stage is EXTERNAL_CERTIFIED.",
  },
  "external-integrations": {
    label: "External Integrations",
    targetRuntime: "node",
    migrationState: "LEGACY_AUTHORITY",
    currentAuthority: "no production consumer; @kpss/external-integrations boundary library built locally only (SSRF-safe fetch, webhook verifier, OAuth state, credential envelope, MockProvider)",
    notes:
      "Wave 11 builds @kpss/external-integrations boundary library with mock-provider and local webhook/OAuth/SSRF tests only (no DB, no runtime consumer; W11-OWN-8 package extraction carved out); live OAuth/webhook round-trip and KMS are deferred to DEFERRED_EXTERNAL_GATES.md §4H. This is LOCAL / DEV only, local and off by default, non-authoritative, with no production deployment. DEV_READY(11) is PASS, CLOSED (WAVE11_CLOSURE.md) as a local qualification only (W11-OWN-1..W11-OWN-11 carved out, W11-OWN-12), and no stage is EXTERNAL_CERTIFIED.",
  },
  "realtime-game": {
    label: "Realtime Game",
    targetRuntime: "go",
    migrationState: "LEGACY_AUTHORITY",
    currentAuthority: "no Go runtime authority; local Go foundation DEV_READY (off by default); game-api user sessions remain authoritative",
    notes:
      "Wave 12 builds the stdlib-only Go services/realtime-game server, TS reference model, reserve/finalize cross-language clients, Class-C checkpoint/lease/drain/caps and local load/soak harness with synthetic credentials (LOCAL / DEV only, local and off by default, non-authoritative, no production deployment). Linux go test -race is deferred to W12-EXT-HOSTED-CI (W12-HUM-CGO absent) and owner items remain carved out under W12-OWN-1..W12-OWN-6; DEV_READY(12) is PASS, CLOSED (WAVE12_CLOSURE.md) as a local qualification only, and no stage is EXTERNAL_CERTIFIED.",
  },
};

export function validateMigrationGovernance(
  governance: Record<string, MigrationGovernanceCandidate> = migrationGovernance,
): string[] {
  const validStates = new Set<string>(canonicalMigrationStates);
  const validTargetRuntimes = new Set<string>(["spring", "node", "go"]);
  const violations: string[] = [];

  for (const [contextKey, context] of Object.entries(governance)) {
    if (!context || typeof context !== "object") {
      violations.push(`${contextKey}: context definition must be an object`);
      continue;
    }

    if (!context.migrationState) {
      violations.push(`${contextKey}: migrationState is required`);
    } else if (typeof context.migrationState !== "string" || !validStates.has(context.migrationState)) {
      violations.push(`${contextKey}: migrationState '${context.migrationState}' is not canonical`);
    }

    if (!context.label) violations.push(`${contextKey}: label is required`);
    if (!context.targetRuntime) {
      violations.push(`${contextKey}: targetRuntime is required`);
    } else if (typeof context.targetRuntime !== "string" || !validTargetRuntimes.has(context.targetRuntime)) {
      violations.push(`${contextKey}: targetRuntime '${context.targetRuntime}' is not canonical`);
    }

    if (!context.currentAuthority) violations.push(`${contextKey}: currentAuthority is required`);
    if (!context.notes) violations.push(`${contextKey}: notes are required`);
  }

  return violations;
}

export type CoreTableClassification = "ACTIVE_RESIDUAL" | "LEGACY" | "FUTURE_EXTRACTION_CANDIDATE" | "LEGACY_PHYSICAL_COMPATIBILITY";

export interface ResidualCoreTable {
  classification: CoreTableClassification;
  removable?: boolean;
  notes: string;
}

export interface AllowedLegacyFile {
  path: string;
  domains: string[];
  reason: string;
}

export interface DbConnectionOwner {
  ownerKey: string;
  label: string;
  envVars: string[];
  allowedPathPrefixes: string[];
}

export interface DbConnectionAccessException {
  path: string;
  owners: string[];
  reason: string;
}

export interface DynamicEnvAccessException {
  path: string;
  expression: string;
  allowedPurpose: string;
}

export interface DbConnectionViolation {
  file: string;
  category:
    | "CROSS_CONTEXT_DB_ENV"
    | "UNKNOWN_DB_ENV"
    | "CROSS_CONTEXT_DB_IMPORT"
    | "DYNAMIC_ENV_ACCESS_UNGOVERNED";
  owner: string;
  identifier: string;
  message: string;
  detail: string;
}

/**
 * Domain definitions categorized honestly by actual runtime call graph.
 */
export const domainDefinitions: Record<string, DomainDefinition> = {
  planner: {
    label: "Planner",
    status: "SEALED",
    tables: [
      { drizzle: "programDays", sql: "program_days" },
      { drizzle: "tasks", sql: "tasks" },
    ],
    serviceDir: "services/planner-api/src",
    serviceDbPrefix: "PLANNER",
    clientPath: "src/lib/api-edge/planner-client.ts",
    serviceSecretEnvVars: ["PLANNER_SERVICE_SECRET"],
    servicePort: "3009",
    knownActiveCoreFiles: [],
  },
  settings: {
    label: "Settings",
    status: "SEALED",
    tables: [
      { drizzle: "settings", sql: "settings" },
      // W11-P (row entered by W11-N, WAVE11 §3.2): scheduler state split out of the Preferences aggregate (D-W11-1).
      { drizzle: "settingsRefreshSchedule", sql: "settings_refresh_schedule" },
    ],
    serviceDir: "services/settings-api/src",
    serviceDbPrefix: "SETTINGS",
    clientPath: "src/lib/api-edge/settings-client.ts",
    serviceSecretEnvVars: ["SETTINGS_SERVICE_SECRET"],
    servicePort: "3008",
    knownActiveCoreFiles: [],
  },
  insights: {
    label: "Insights",
    status: "SEALED",
    tables: [{ drizzle: "insights", sql: "insights" }],
    serviceDir: "services/analytics-api/src",
    serviceDbPrefix: "ANALYTICS",
    clientPath: "src/lib/api-edge/analytics-client.ts",
    serviceSecretEnvVars: ["ANALYTICS_SERVICE_SECRET"],
    servicePort: "3006",
    knownActiveCoreFiles: [],
  },
  social: {
    label: "Social",
    status: "SEALED",
    tables: [
      { drizzle: "socialProfiles", sql: "social_profiles" },
      { drizzle: "socialFollows", sql: "social_follows" },
      { drizzle: "socialBlocks", sql: "social_blocks" },
      { drizzle: "socialPosts", sql: "social_posts" },
      { drizzle: "socialPostLikes", sql: "social_post_likes" },
      { drizzle: "socialPostBookmarks", sql: "social_post_bookmarks" },
      { drizzle: "socialPostComments", sql: "social_post_comments" },
      { drizzle: "socialNotifications", sql: "social_notifications" },
      { drizzle: "socialReports", sql: "social_reports" },
      { drizzle: "socialMentions", sql: "social_mentions" },
      // W11-S (row entered by W11-N, WAVE11 §3.2): Social-owned moderation and the social outbox.
      { drizzle: "socialModerators", sql: "social_moderators" },
      { drizzle: "socialModerationActions", sql: "social_moderation_actions" },
      { drizzle: "socialOutbox", sql: "social_outbox" },
    ],
    serviceDir: "services/social-api/src",
    serviceDbPrefix: "SOCIAL",
    clientPath: "src/lib/api-edge/social-client.ts",
    serviceSecretEnvVars: [],
    servicePort: "3003",
    knownActiveCoreFiles: [],
  },
  exams: {
    label: "Exams",
    status: "SEALED",
    tables: [
      { drizzle: "exams", sql: "exams" },
      { drizzle: "examSubjectResults", sql: "exam_subject_results" },
      { drizzle: "examTopicResults", sql: "exam_topic_results" },
    ],
    serviceDir: "services/exams-api/src",
    serviceDbPrefix: "EXAMS",
    clientPath: "src/lib/api-edge/exams-client.ts",
    serviceSecretEnvVars: ["EXAMS_SERVICE_SECRET"],
    servicePort: "3007",
    knownActiveCoreFiles: [],
  },
  progress: {
    label: "Progress",
    status: "SEALED",
    tables: [
      { drizzle: "studySessions", sql: "study_sessions" },
      { drizzle: "wrongAnswers", sql: "wrong_answers" },
      { drizzle: "srItems", sql: "sr_items" },
      { drizzle: "srReviews", sql: "sr_reviews" },
      { drizzle: "userTopicProgress", sql: "user_topic_progress" },
    ],
    serviceDir: "services/progress-api/src",
    serviceDbPrefix: "PROGRESS",
    clientPath: "src/lib/api-edge/progress-client.ts",
    serviceSecretEnvVars: ["PROGRESS_SERVICE_SECRET"],
    servicePort: "3005",
    knownActiveCoreFiles: [],
  },
  ai: {
    label: "AI persistence",
    status: "SEALED",
    tables: [
      { drizzle: "aiCoachThreads", sql: "ai_coach_threads" },
      { drizzle: "aiCoachMessages", sql: "ai_coach_messages" },
      { drizzle: "aiCoachUsage", sql: "ai_coach_usage" },
      { drizzle: "aiCoachRateLimits", sql: "ai_coach_rate_limits" },
    ],
    serviceDir: "services/ai-api/src",
    serviceDbPrefix: "AI",
    clientPath: "src/lib/api-edge/ai-client.ts",
    serviceSecretEnvVars: ["AI_SERVICE_SECRET"],
    servicePort: "3002",
    knownActiveCoreFiles: [],
  },
  // W11-N — the Notifications context's own service and database (WAVE11 §3.2). Core never calls it (the in-app
  // inbox stays in Social, D-W11-3), so there is no clientPath and no service secret.
  notifications: {
    label: "Notifications",
    status: "SEALED",
    tables: [
      { drizzle: "notificationRecords", sql: "notification_records" },
      { drizzle: "notificationDeliveries", sql: "notification_deliveries" },
      { drizzle: "notificationDeadLetters", sql: "notification_dead_letters" },
    ],
    serviceDir: "services/notifications-api/src",
    serviceDbPrefix: "NOTIFICATIONS",
    serviceSecretEnvVars: [],
    servicePort: "3011",
    knownActiveCoreFiles: [],
  },
};

/**
 * Residual Core tables inventory — categorized by current runtime evidence.
 */
export const residualCoreTables: Record<string, ResidualCoreTable> = {
  profiles: { classification: "ACTIVE_RESIDUAL", notes: "Identity and authentication profiles" },
  subjects: { classification: "ACTIVE_RESIDUAL", notes: "Canonical curriculum subject taxonomy" },
  topics: { classification: "ACTIVE_RESIDUAL", notes: "Canonical curriculum topic taxonomy" },
  domain_outbox: { classification: "ACTIVE_RESIDUAL", notes: "Transactional outbox for domain event publishing" },
  knowledge_engine: { classification: "ACTIVE_RESIDUAL", notes: "Knowledge Engine graph and governance entities" },
  daily_metrics: { classification: "LEGACY_PHYSICAL_COMPATIBILITY", removable: true, notes: "Daily aggregated metric snapshots (physically dropped in migration 0051; zero active runtime reads/writes)" },
  workbook_cards: { classification: "FUTURE_EXTRACTION_CANDIDATE", notes: "Workbook flashcards (future extraction candidate)" },
  write_rate_limits: { classification: "ACTIVE_RESIDUAL", notes: "Durable per-identity write rate-limit counters (public + authenticated)" },
};

/**
 * Acceptable allowlist entries for closed domains.
 * ONLY: historical migration/schema, test-only fixtures, or explicitly unreachable legacy helpers with zero active callers.
 * ZERO active runtime files allowed here.
 */
export const allowedLegacyFiles: AllowedLegacyFile[] = [
  // Historical schema & DB infrastructure
  { path: "src/db/", domains: ["planner", "settings", "progress", "exams", "insights", "social", "ai"], reason: "Schema definitions and DB infrastructure" },
  // Planner legacy unreachable code
  { path: "src/application/program.ts", domains: ["planner"], reason: "Legacy @deprecated planner code — unreachable from runtime" },
  { path: "src/application/tasks.ts", domains: ["planner"], reason: "Legacy @deprecated planner code — unreachable from runtime" },
  { path: "src/application/task-schemas.ts", domains: ["planner"], reason: "Legacy @deprecated planner code — unreachable from runtime" },
  { path: "src/application/program-provisioning.ts", domains: ["planner", "settings"], reason: "Legacy @deprecated provisioning — unreachable from runtime" },
  { path: "src/application/legacy-resnapshot-inputs.ts", domains: ["planner", "progress"], reason: "Legacy rollback code — unreachable from runtime" },
  // Progress legacy unreachable code (actions/topics.ts, actions/sr.ts, actions/wrong-answers.ts, actions/study-sessions.ts use progressServiceClient)
  { path: "src/application/topics.ts", domains: ["progress"], reason: "Legacy progress code — unreachable from runtime (actions/topics.ts routes to progressServiceClient)" },
  { path: "src/application/sr.ts", domains: ["progress"], reason: "Legacy progress code — unreachable from runtime (actions/sr.ts routes to progressServiceClient)" },
  { path: "src/application/wrong-answers.ts", domains: ["progress"], reason: "Legacy progress code — unreachable from runtime (actions/wrong-answers.ts routes to progressServiceClient)" },
  { path: "src/application/study-sessions.ts", domains: ["progress", "planner"], reason: "Legacy progress code — unreachable from runtime (actions/study-sessions.ts routes to progressServiceClient)" },
  { path: "src/lib/import-resnapshot-inputs.ts", domains: ["progress"], reason: "Legacy import rollback shim — unreachable from normal runtime" },
  // Exams legacy unreachable code (actions/exams.ts routes to examsServiceClient)
  { path: "src/application/exams.ts", domains: ["exams", "planner"], reason: "Legacy @deprecated exams code — unreachable from runtime (actions/exams.ts routes to examsServiceClient)" },
  // Social legacy unreachable code (all 13 actions/social/* route to socialServiceClient)
  { path: "src/application/social/", domains: ["social", "exams", "progress"], reason: "Legacy social application code — unreachable from runtime (all 13 actions/social/* route to socialServiceClient)" },
];

export const allServiceDbUrls = [
  "DATABASE_URL",
  "TEST_DATABASE_URL",
  "DATABASE_READ_URL",
  "GAME_DATABASE_URL",
  "TEST_GAME_DATABASE_URL",
  "SOCIAL_DATABASE_URL",
  "TEST_SOCIAL_DATABASE_URL",
  "PROGRESS_DATABASE_URL",
  "TEST_PROGRESS_DATABASE_URL",
  "PLANNER_DATABASE_URL",
  "TEST_PLANNER_DATABASE_URL",
  "SETTINGS_DATABASE_URL",
  "TEST_SETTINGS_DATABASE_URL",
  "EXAMS_DATABASE_URL",
  "TEST_EXAMS_DATABASE_URL",
  "ANALYTICS_DATABASE_URL",
  "TEST_ANALYTICS_DATABASE_URL",
  "AI_DATABASE_URL",
  "TEST_AI_DATABASE_URL",
  // W11-N — the Notifications context's OWN database (services/notifications-api).
  "NOTIFICATIONS_DATABASE_URL",
  "TEST_NOTIFICATIONS_DATABASE_URL",
  // W5-E — the platform event backbone the KE authoring-fact relay publishes into.
  "PLATFORM_EVENT_BACKBONE_DATABASE_URL",
  // W5-F23 / W6-F15 / W13-RA (D-W13-15) — the Node event backbone DB (`event_backbone.messages`).
  "EVENT_BACKBONE_DATABASE_URL",
  // W4-B — the Read API & Operational Projections capability's OWN L4 operational read store.
  "READ_API_DATABASE_URL",
  "TEST_READ_API_DATABASE_URL",
];

export const dbConnectionOwnership: DbConnectionOwner[] = [
  {
    ownerKey: "core",
    label: "Core / residual database",
    envVars: ["DATABASE_URL", "TEST_DATABASE_URL", "DATABASE_READ_URL"],
    // W3-N3: the LOCAL-only, read-only Core curriculum snapshot exporter (refuses any non-local DATABASE_URL).
    // W5-A: the build-time KE schema-manifest generator imports only the Core Drizzle KE table definitions
    // (never opens a connection) to emit the Spring V016 mirror manifest.
    allowedPathPrefixes: [
      "src/",
      "scripts/check-test-env.ts",
      "scripts/migrate-test-db.ts",
      "scripts/export-curriculum-snapshot.ts",
      "services/spring-platform/scripts/generate-ke-schema-manifest.ts",
      // W5-E: the LOCAL-only KE authoring-fact relay and authoring-snapshot exporter (both refuse a
      // non-local DATABASE_URL via assertLocalPostgresUrl, like export-curriculum-snapshot.ts).
      "scripts/ke/export-authoring-snapshot.ts",
      "scripts/ke/run-authoring-relay.ts",
    ],
  },
  {
    ownerKey: "planner",
    label: "Planner service database",
    envVars: ["PLANNER_DATABASE_URL", "TEST_PLANNER_DATABASE_URL"],
    allowedPathPrefixes: ["services/planner-api/"],
  },
  {
    ownerKey: "settings",
    label: "Settings service database",
    envVars: ["SETTINGS_DATABASE_URL", "TEST_SETTINGS_DATABASE_URL"],
    allowedPathPrefixes: ["services/settings-api/"],
  },
  {
    ownerKey: "analytics",
    label: "Analytics service database",
    envVars: ["ANALYTICS_DATABASE_URL", "TEST_ANALYTICS_DATABASE_URL"],
    allowedPathPrefixes: ["services/analytics-api/"],
  },
  {
    ownerKey: "social",
    label: "Social service database",
    envVars: ["SOCIAL_DATABASE_URL", "TEST_SOCIAL_DATABASE_URL"],
    allowedPathPrefixes: ["services/social-api/"],
  },
  {
    ownerKey: "exams",
    label: "Exams service database",
    envVars: ["EXAMS_DATABASE_URL", "TEST_EXAMS_DATABASE_URL"],
    allowedPathPrefixes: ["services/exams-api/"],
  },
  {
    ownerKey: "progress",
    label: "Progress service database",
    envVars: ["PROGRESS_DATABASE_URL", "TEST_PROGRESS_DATABASE_URL"],
    allowedPathPrefixes: ["services/progress-api/"],
  },
  {
    ownerKey: "ai",
    label: "AI service database",
    envVars: ["AI_DATABASE_URL", "TEST_AI_DATABASE_URL"],
    allowedPathPrefixes: ["services/ai-api/"],
  },
  {
    ownerKey: "game",
    label: "Game service database",
    envVars: ["GAME_DATABASE_URL", "TEST_GAME_DATABASE_URL"],
    allowedPathPrefixes: ["services/game-api/"],
  },
  {
    // W11-N — the Notifications context's own database (WAVE11 §3.2). Only services/notifications-api/ may name it;
    // inside the service only src/config.ts reads it (D-W11-15).
    ownerKey: "notifications",
    label: "Notifications service database",
    envVars: ["NOTIFICATIONS_DATABASE_URL", "TEST_NOTIFICATIONS_DATABASE_URL"],
    allowedPathPrefixes: ["services/notifications-api/"],
  },
  {
    // W4-B — "Read API & Operational Projections" (PLATFORM_ARCHITECTURE §R4): its own durable L4
    // operational read store, a DISTINCT logical database from every domain and from the event
    // backbone. Only `services/read-api/` may name these variables.
    ownerKey: "read-api",
    label: "Read API operational read store (L4) database",
    envVars: ["READ_API_DATABASE_URL", "TEST_READ_API_DATABASE_URL"],
    allowedPathPrefixes: ["services/read-api/"],
  },
  {
    // W5-E — the shared platform event backbone (kpss_platform_backbone) that the KE authoring-fact
    // relay publishes into. A distinct logical database; only the relay entry point may name it.
    // W6-M — the content-api materializer reads the backbone (read-only use) to build delivery
    // generations. Only its single env-reading module may name the variable (exact file, not a
    // prefix of the content-api tree: the HTTP serving graph stays DB-free, W6-E fence).
    // W7-T — the off-by-default progress-api → platform backbone relay of the five Learning facts: only its single
    // env-reading module may name the variable (exact file; check 2 carves the variable out for this owner's files).
    // W11-R — the off-by-default game-api and social-api outbox relays and the notifications-api `notification.created`
    // consumer (WAVE11_EXECUTION_BRIEF §3.2, D-W11-2, D-W11-15): one exact config file each, created in the same
    // working-tree change as this widening.
    ownerKey: "platform-event-backbone",
    label: "Platform event backbone database",
    envVars: ["PLATFORM_EVENT_BACKBONE_DATABASE_URL"],
    allowedPathPrefixes: [
      "scripts/ke/run-authoring-relay.ts",
      "services/content-api/src/materializer/config.ts",
      "services/progress-api/src/events/platform-relay-config.ts",
      "services/planner-api/src/events/platform-relay-config.ts",
      "services/game-api/src/events/platform-relay-config.ts",
      "services/social-api/src/events/platform-relay-config.ts",
      "services/notifications-api/src/backbone/consumer-config.ts",
    ],
  },
  {
    // W5-F23 / W6-F15 / W13-RA (D-W13-15): the accepted Node event-backbone transport DB (`event_backbone.messages`).
    // Only the 4 service relay configs and read-api's config read it (via injected `env`); no other route/service may.
    ownerKey: "node-event-backbone",
    label: "Node event backbone database (M9.3, `event_backbone.messages`)",
    envVars: ["EVENT_BACKBONE_DATABASE_URL"],
    allowedPathPrefixes: [
      "services/analytics-api/src/events/relay-config.ts",
      "services/exams-api/src/events/relay-config.ts",
      "services/planner-api/src/events/relay-config.ts",
      "services/progress-api/src/events/relay-config.ts",
      "services/read-api/src/config.ts",
    ],
  },
];

export const dbConnectionAccessExceptions: DbConnectionAccessException[] = [
  {
    path: "scripts/backfill-curriculum-identity.ts",
    owners: ["progress", "analytics"],
    reason: "One-off curriculum identity migration tool reads Progress and Analytics DBs to backfill canonical curriculum keys.",
  },
  {
    path: "scripts/migrate-service-db.ts",
    owners: ["planner", "progress", "analytics", "exams", "settings", "social", "ai", "game", "notifications"],
    reason:
      "E1 SERVICE TEST TOPOLOGY — platform-deterministic wrapper that imports each extracted service's own exported migrate<Svc>Db() and runs it against that service's isolated TEST database. It never opens a Core connection and never crosses a service boundary at runtime; it only invokes each owner's own repo-native migration runner for the critical-journey CI gate + the local topology proof.",
  },
];

/**
 * Narrow, explicit safe exceptions for legitimate non-DB dynamic process.env access.
 * Broad allowlists are strictly forbidden.
 */
export const dynamicEnvAccessExceptions: DynamicEnvAccessException[] = [
  {
    path: "src/application/ai/models.ts",
    expression: "entry.envVar",
    allowedPurpose: "Lookup AI model role override env var (AI_MODEL_FAST, etc.) - non-DB",
  },
  {
    path: "services/ai-api/src/domain/models.ts",
    expression: "entry.envVar",
    allowedPurpose: "Lookup AI model role override env var (AI_MODEL_FAST, etc.) - non-DB",
  },
  {
    path: "src/lib/migration/config.ts",
    expression: "ENV_MIGRATION_ROUTING",
    allowedPurpose: "Migration routing state env var name constant (MIGRATION_ROUTING_STATES) - non-DB",
  },
  {
    path: "src/lib/migration/config.ts",
    expression: "ENV_MIGRATION_KILL_SWITCH",
    allowedPurpose: "Migration kill switch env var name constant (MIGRATION_KILL_SWITCH) - non-DB",
  },
];

// ============================================================================
// HELPER UTILITIES
// ============================================================================

/** Directories never scanned: dependencies, build/test output and local tooling artefacts (none hold shipped TS sources). */
const SKIPPED_DIRS = new Set(["node_modules", "dist", ".next", "__tests__", "target", "coverage", "graphify-out", ".worktrees"]);

export function getAllTsFiles(dirPath: string, arrayOfFiles: string[] = []): string[] {
  if (!fs.existsSync(dirPath)) return arrayOfFiles;

  // withFileTypes avoids one stat() per entry, which dominates the scan time on Windows.
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    const fullPath = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      if (!SKIPPED_DIRS.has(entry.name)) getAllTsFiles(fullPath, arrayOfFiles);
    } else if (entry.name.endsWith(".ts") || entry.name.endsWith(".tsx")) {
      arrayOfFiles.push(fullPath);
    }
  }

  return arrayOfFiles;
}

function normalizeProjectPath(filePath: string): string {
  return filePath.replace(/\\/g, "/").replace(/^\.\/+/, "");
}

function findDbOwnerByEnvVar(
  envVar: string,
  ownership: readonly DbConnectionOwner[] = dbConnectionOwnership,
): DbConnectionOwner | undefined {
  return ownership.find((owner) => owner.envVars.includes(envVar));
}

function isDbAccessAllowed(
  filePath: string,
  ownerKey: string,
  ownership: readonly DbConnectionOwner[] = dbConnectionOwnership,
): boolean {
  const normalized = normalizeProjectPath(filePath);
  const owner = ownership.find((entry) => entry.ownerKey === ownerKey);
  if (owner?.allowedPathPrefixes.some((prefix) => normalized.startsWith(prefix))) {
    return true;
  }

  return dbConnectionAccessExceptions.some(
    (entry) => entry.path === normalized && entry.owners.includes(ownerKey),
  );
}

function resolveImportPath(importerPath: string, source: string): string {
  if (source.startsWith("@/")) {
    return normalizeProjectPath(source.replace(/^@\//, "src/"));
  }
  if (source.startsWith(".")) {
    const baseDir = path.posix.dirname(normalizeProjectPath(importerPath));
    return normalizeProjectPath(path.posix.normalize(path.posix.join(baseDir, source)));
  }
  return normalizeProjectPath(source);
}

function dbOwnerFromImport(importerPath: string, source: string): DbConnectionOwner | undefined {
  const resolved = resolveImportPath(importerPath, source)
    .replace(/\.(js|ts|tsx)$/, "")
    .replace(/\/index$/, "");

  if (resolved === "src/db" || resolved.startsWith("src/db/")) {
    return dbConnectionOwnership.find((owner) => owner.ownerKey === "core");
  }

  const serviceDbMatch = resolved.match(/^services\/([^/]+)\/src\/db(?:\/|$)/);
  if (!serviceDbMatch) return undefined;

  const servicePath = `services/${serviceDbMatch[1]}/`;
  return dbConnectionOwnership.find((owner) =>
    owner.allowedPathPrefixes.some((prefix) => prefix === servicePath),
  );
}

function isProcessEnvExpression(expr: ts.Expression): boolean {
  return (
    ts.isPropertyAccessExpression(expr) &&
    ts.isIdentifier(expr.expression) &&
    expr.expression.text === "process" &&
    expr.name.text === "env"
  );
}

function isInjectedEnvExpression(expr: ts.Expression): boolean {
  if (isProcessEnvExpression(expr)) return false;
  if (ts.isIdentifier(expr)) {
    return expr.text === "env" || expr.text.endsWith("Env");
  }
  if (ts.isPropertyAccessExpression(expr)) {
    return expr.name.text === "env" || expr.name.text.endsWith("Env");
  }
  return false;
}

function extractBindingPropNames(pattern: ts.ObjectBindingPattern, sourceFile: ts.SourceFile): string[] {
  const names: string[] = [];
  for (const element of pattern.elements) {
    if (element.propertyName) {
      const propName =
        ts.isIdentifier(element.propertyName) || ts.isStringLiteral(element.propertyName)
          ? element.propertyName.text
          : element.propertyName.getText(sourceFile).replace(/["']/g, "");
      if (propName) names.push(propName);
    } else if (ts.isIdentifier(element.name)) {
      names.push(element.name.text);
    }
  }
  return names;
}

function extractAssignmentPropNames(left: ts.ObjectLiteralExpression, sourceFile: ts.SourceFile): string[] {
  const names: string[] = [];
  for (const prop of left.properties) {
    if (ts.isShorthandPropertyAssignment(prop)) {
      names.push(prop.name.text);
    } else if (ts.isPropertyAssignment(prop)) {
      const propName =
        ts.isIdentifier(prop.name) || ts.isStringLiteral(prop.name)
          ? prop.name.text
          : prop.name.getText(sourceFile).replace(/["']/g, "");
      if (propName) names.push(propName);
    }
  }
  return names;
}

export interface InjectedDbEnvHit {
  file: string;
  line: number;
  identifier: string;
  owner: string;
  form: "property" | "element" | "destructuring" | "assignment-destructuring";
}

function collectInjectedDbEnvReads(
  normalizedFile: string,
  sourceFile: ts.SourceFile,
  ownership: readonly DbConnectionOwner[],
): InjectedDbEnvHit[] {
  const hits: InjectedDbEnvHit[] = [];

  function record(node: ts.Node, identifier: string, form: InjectedDbEnvHit["form"]) {
    if (!identifier.endsWith("DATABASE_URL") && !findDbOwnerByEnvVar(identifier, ownership)) return;
    const owner = findDbOwnerByEnvVar(identifier, ownership)?.ownerKey ?? "unknown";
    const line = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1;
    hits.push({ file: normalizedFile, line, identifier, owner, form });
  }

  function visit(node: ts.Node) {
    if (ts.isPropertyAccessExpression(node) && isInjectedEnvExpression(node.expression)) {
      record(node, node.name.text, "property");
    } else if (
      ts.isElementAccessExpression(node) &&
      isInjectedEnvExpression(node.expression) &&
      (ts.isStringLiteral(node.argumentExpression) || ts.isNoSubstitutionTemplateLiteral(node.argumentExpression))
    ) {
      record(node, node.argumentExpression.text, "element");
    } else if (
      ts.isVariableDeclaration(node) &&
      node.initializer &&
      isInjectedEnvExpression(node.initializer) &&
      ts.isObjectBindingPattern(node.name)
    ) {
      for (const propName of extractBindingPropNames(node.name, sourceFile)) {
        record(node, propName, "destructuring");
      }
    } else if (
      ts.isBinaryExpression(node) &&
      node.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
      isInjectedEnvExpression(node.right) &&
      ts.isObjectLiteralExpression(node.left)
    ) {
      for (const propName of extractAssignmentPropNames(node.left, sourceFile)) {
        record(node, propName, "assignment-destructuring");
      }
    }
    ts.forEachChild(node, visit);
  }

  visit(sourceFile);
  return hits;
}

export function findInjectedDbEnvReads(
  filePath: string,
  content: string,
  ownership: readonly DbConnectionOwner[] = dbConnectionOwnership,
): InjectedDbEnvHit[] {
  const normalizedFile = normalizeProjectPath(filePath);
  let sourceFile: ts.SourceFile;
  try {
    sourceFile = ts.createSourceFile(normalizedFile, content, ts.ScriptTarget.Latest, true);
  } catch {
    return [];
  }
  return collectInjectedDbEnvReads(normalizedFile, sourceFile, ownership);
}

function isAllowedDynamicEnv(normalizedFile: string, argText: string): boolean {
  return dynamicEnvAccessExceptions.some(
    (ex) => ex.path === normalizedFile && (ex.expression === argText || argText.includes(ex.expression)),
  );
}

export function auditDbConnectionAccess(
  filePath: string,
  content: string,
  ownership: readonly DbConnectionOwner[] = dbConnectionOwnership,
): DbConnectionViolation[] {
  const normalizedFile = normalizeProjectPath(filePath);
  const violations: DbConnectionViolation[] = [];

  function checkEnvVar(envVar: string) {
    if (!envVar.endsWith("DATABASE_URL")) return;
    const owner = findDbOwnerByEnvVar(envVar, ownership);
    if (!owner) {
      violations.push({
        file: normalizedFile,
        category: "UNKNOWN_DB_ENV",
        owner: "unknown",
        identifier: envVar,
        message: `Unknown service-specific database URL '${envVar}' is not in dbConnectionOwnership`,
        detail: "New DB connection identifiers must be assigned to exactly one owner before use.",
      });
      return;
    }

    if (!isDbAccessAllowed(normalizedFile, owner.ownerKey, ownership)) {
      violations.push({
        file: normalizedFile,
        category: "CROSS_CONTEXT_DB_ENV",
        owner: owner.ownerKey,
        identifier: envVar,
        message: `File uses ${owner.label} env var outside its owned paths`,
        detail: `${envVar} may only be used by ${owner.ownerKey} paths or a narrow migration exception.`,
      });
    }
  }

  function checkImport(source: string) {
    const owner = dbOwnerFromImport(normalizedFile, source);
    if (!owner) return;

    if (!isDbAccessAllowed(normalizedFile, owner.ownerKey, ownership)) {
      violations.push({
        file: normalizedFile,
        category: "CROSS_CONTEXT_DB_IMPORT",
        owner: owner.ownerKey,
        identifier: source,
        message: `File imports ${owner.label} DB module outside its owned paths`,
        detail: "Contexts must call each other through contracts, events, or approved APIs, not DB modules.",
      });
    }
  }

  let sourceFile: ts.SourceFile;
  try {
    sourceFile = ts.createSourceFile(normalizedFile, content, ts.ScriptTarget.Latest, true);
  } catch {
    return violations;
  }

  function visit(node: ts.Node) {
    // 1. Dot access: process.env.PROGRESS_DATABASE_URL
    if (ts.isPropertyAccessExpression(node) && isProcessEnvExpression(node.expression)) {
      checkEnvVar(node.name.text);
    }

    // 2. Bracket access: process.env["PROGRESS_DATABASE_URL"] or dynamic process.env[key]
    else if (ts.isElementAccessExpression(node) && isProcessEnvExpression(node.expression)) {
      if (ts.isStringLiteral(node.argumentExpression) || ts.isNoSubstitutionTemplateLiteral(node.argumentExpression)) {
        checkEnvVar(node.argumentExpression.text);
      } else {
        const argText = node.argumentExpression.getText(sourceFile).trim();
        if (!isAllowedDynamicEnv(normalizedFile, argText)) {
          violations.push({
            file: normalizedFile,
            category: "DYNAMIC_ENV_ACCESS_UNGOVERNED",
            owner: "unknown",
            identifier: `process.env[${argText}]`,
            message: `Ungoverned dynamic process.env access '${argText}' bypasses DB connection governance`,
            detail: "Dynamic computed env access is forbidden in governed runtime roots. Use static env property or literal bracket access.",
          });
        }
      }
    }

    // 3 & 4. Destructuring: const { PROGRESS_DATABASE_URL } = process.env or const { PROGRESS_DATABASE_URL: dbUrl } = process.env
    else if (
      ts.isVariableDeclaration(node) &&
      node.initializer &&
      isProcessEnvExpression(node.initializer) &&
      ts.isObjectBindingPattern(node.name)
    ) {
      for (const element of node.name.elements) {
        let propName = "";
        if (element.propertyName) {
          propName =
            ts.isIdentifier(element.propertyName) || ts.isStringLiteral(element.propertyName)
              ? element.propertyName.text
              : element.propertyName.getText(sourceFile).replace(/["']/g, "");
        } else if (ts.isIdentifier(element.name)) {
          propName = element.name.text;
        }
        if (propName) {
          checkEnvVar(propName);
        }
      }
    }

    // Assignment destructuring: ({ PROGRESS_DATABASE_URL } = process.env)
    else if (
      ts.isBinaryExpression(node) &&
      node.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
      isProcessEnvExpression(node.right) &&
      ts.isObjectLiteralExpression(node.left)
    ) {
      for (const prop of node.left.properties) {
        let propName = "";
        if (ts.isShorthandPropertyAssignment(prop)) {
          propName = prop.name.text;
        } else if (ts.isPropertyAssignment(prop)) {
          propName =
            ts.isIdentifier(prop.name) || ts.isStringLiteral(prop.name)
              ? prop.name.text
              : prop.name.getText(sourceFile).replace(/["']/g, "");
        }
        if (propName) {
          checkEnvVar(propName);
        }
      }
    }

    // 5, 6, 7. Imports
    // Static ES import: import ... from "..."
    else if (ts.isImportDeclaration(node) && node.moduleSpecifier) {
      if (ts.isStringLiteral(node.moduleSpecifier) || ts.isNoSubstitutionTemplateLiteral(node.moduleSpecifier)) {
        checkImport(node.moduleSpecifier.text);
      }
    }

    // Export declaration: export ... from "..."
    else if (ts.isExportDeclaration(node) && node.moduleSpecifier) {
      if (ts.isStringLiteral(node.moduleSpecifier) || ts.isNoSubstitutionTemplateLiteral(node.moduleSpecifier)) {
        checkImport(node.moduleSpecifier.text);
      }
    }

    // Dynamic import() or CommonJS require()
    else if (ts.isCallExpression(node) && node.arguments.length > 0) {
      const firstArg = node.arguments[0];
      const isString = ts.isStringLiteral(firstArg) || ts.isNoSubstitutionTemplateLiteral(firstArg);
      if (isString) {
        if (node.expression.kind === ts.SyntaxKind.ImportKeyword) {
          checkImport(firstArg.text);
        } else if (ts.isIdentifier(node.expression) && node.expression.text === "require") {
          checkImport(firstArg.text);
        }
      }
    }

    ts.forEachChild(node, visit);
  }

  visit(sourceFile);
  for (const hit of collectInjectedDbEnvReads(normalizedFile, sourceFile, ownership)) {
    checkEnvVar(hit.identifier);
  }
  return violations;
}

export function getDbAuditFiles(root: string = path.resolve(__dirname, "..")): string[] {
  const candidateRoots = [
    path.join(root, "src/actions"),
    path.join(root, "src/app"),
    path.join(root, "src/application"),
    path.join(root, "src/db"),
    path.join(root, "src/lib"),
    path.join(root, "src/repositories"),
    path.join(root, "services"),
    path.join(root, "scripts"),
  ];

  return candidateRoots
    .flatMap((scanRoot) => getAllTsFiles(scanRoot))
    .filter((filePath) => !/[/\\]__tests__[/\\]/.test(filePath) && !/\.test\.tsx?$/.test(filePath))
    .filter((filePath) => normalizeProjectPath(path.relative(root, filePath)) !== "scripts/check-core-runtime-boundaries.ts");
}

// ============================================================================
// W3-N5 — CORE CURRICULUM TABLES ARE READ-ONLY OUTSIDE THE SEED
// ============================================================================

/** The Core curriculum tables Wave 3 treats as read-only reference data (MIGRATION_ROADMAP §M13.2). */
export const CORE_CURRICULUM_TABLES = ["subjects", "topics"] as const;

/** The only path prefix allowed to write `subjects` / `topics`. */
export const CORE_CURRICULUM_WRITER_PREFIX = "src/db/seed/";

export interface CurriculumWriteViolation {
  file: string;
  category: "CORE_CURRICULUM_WRITE";
  table: string;
  detail: string;
}

const CURRICULUM_RAW_WRITE_RE =
  /\b(insert\s+into|update|delete\s+from|truncate(?:\s+table)?|merge\s+into|alter\s+table|drop\s+table)\s+(?:only\s+)?(?:"?public"?\s*\.\s*)?"?(subjects|topics)"?(?![\w"])/i;

/**
 * W3-N5 — flags every write to the Core `subjects` / `topics` tables outside `src/db/seed/**`.
 *
 * Wave 3 published the curriculum into the Spring Curriculum Registry / Exam Catalog as immutable versions copied from
 * the authored source; a Core-side write would silently diverge the two runtimes. Two shapes are detected:
 *  - drizzle: `.insert(x)` / `.update(x)` / `.delete(x)` where `x` is the `subjects` / `topics` table imported from
 *    `db/schema` (aliases resolved), or `ns.subjects` / `ns.topics` / `ns["topics"]` where `ns` is a namespace import
 *    of a `db/schema` module;
 *  - raw SQL in string / template literals: insert-into / update / delete-from / truncate / merge-into / alter-table /
 *    drop-table statements on `subjects` / `topics` (optionally `public.`-qualified or quoted), including the drizzle
 *    form that interpolates the table object (`sql\`update ${topics} set …\``, `${schema.topics}`).
 *
 * The DATABASE-level lock (revoking writes from every runtime role) is production writer fencing and stays EXTERNAL;
 * this is the code-level guard only. Migrations (`.sql`) are schema history, not runtime writers, and are not scanned.
 */
export function auditCurriculumTableWrites(filePath: string, content: string): CurriculumWriteViolation[] {
  const normalized = normalizeProjectPath(filePath);
  if (normalized.startsWith(CORE_CURRICULUM_WRITER_PREFIX)) return [];
  const tables = new Set<string>(CORE_CURRICULUM_TABLES);
  const violations: CurriculumWriteViolation[] = [];
  const sourceFile = ts.createSourceFile(normalized, content, ts.ScriptTarget.Latest, true);

  // local identifiers bound to the Core curriculum drizzle tables (aliases included), and namespace imports of a Core
  // drizzle schema module (`import * as schema from "@/db/schema"` → `schema.topics`)
  const tableBindings = new Map<string, string>();
  const schemaNamespaces = new Set<string>();
  for (const statement of sourceFile.statements) {
    if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier)) continue;
    // "@/db/schema", "../db/schema/topics", "../schema/legacy", "./schema" — any Core drizzle schema module
    if (!/(^|\/)schema(\/|$)/.test(statement.moduleSpecifier.text)) continue;
    const bindings = statement.importClause?.namedBindings;
    if (!bindings) continue;
    if (ts.isNamespaceImport(bindings)) {
      schemaNamespaces.add(bindings.name.text);
      continue;
    }
    for (const element of bindings.elements) {
      const imported = (element.propertyName ?? element.name).text;
      if (tables.has(imported)) tableBindings.set(element.name.text, imported);
    }
  }

  /** The Core curriculum table an expression denotes (`topics`, an alias, `schema.topics`, `schema["topics"]`), or null. */
  function curriculumTableOf(expression: ts.Expression): string | null {
    let inner: ts.Expression = expression;
    while (ts.isParenthesizedExpression(inner) || ts.isAsExpression(inner) || ts.isNonNullExpression(inner)) {
      inner = inner.expression;
    }
    if (ts.isIdentifier(inner)) return tableBindings.get(inner.text) ?? null;
    if (ts.isPropertyAccessExpression(inner) && ts.isIdentifier(inner.expression) && schemaNamespaces.has(inner.expression.text)) {
      return tables.has(inner.name.text) ? inner.name.text : null;
    }
    if (
      ts.isElementAccessExpression(inner) &&
      ts.isIdentifier(inner.expression) &&
      schemaNamespaces.has(inner.expression.text) &&
      (ts.isStringLiteral(inner.argumentExpression) || ts.isNoSubstitutionTemplateLiteral(inner.argumentExpression))
    ) {
      return tables.has(inner.argumentExpression.text) ? inner.argumentExpression.text : null;
    }
    return null;
  }

  // a `${...}` span that interpolates a Core curriculum table (drizzle renders it as the table name) is read as that
  // name, so `sql\`update ${topics} set …\`` is the same write as `sql\`update topics set …\``; any other span is a `?`
  function rawSqlText(node: ts.Node): string | null {
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text;
    if (ts.isTemplateExpression(node)) {
      return node.templateSpans.reduce((text, span) => {
        const table = curriculumTableOf(span.expression);
        return `${text}${table === null ? " ? " : ` ${table} `}${span.literal.text}`;
      }, node.head.text);
    }
    return null;
  }

  function visit(node: ts.Node): void {
    const drizzleTable =
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      ["insert", "update", "delete"].includes(node.expression.name.text) &&
      node.arguments.length >= 1
        ? curriculumTableOf(node.arguments[0])
        : null;
    if (drizzleTable !== null && ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
      violations.push({
        file: normalized,
        category: "CORE_CURRICULUM_WRITE",
        table: drizzleTable,
        detail: `drizzle .${node.expression.name.text}(${node.arguments[0].getText(sourceFile)}) writes Core ${drizzleTable}`,
      });
    } else if (
      ts.isTaggedTemplateExpression(node) ||
      ts.isStringLiteral(node) ||
      ts.isNoSubstitutionTemplateLiteral(node) ||
      ts.isTemplateExpression(node)
    ) {
      const text = ts.isTaggedTemplateExpression(node) ? rawSqlText(node.template) : rawSqlText(node);
      const match = text ? CURRICULUM_RAW_WRITE_RE.exec(text) : null;
      if (match) {
        violations.push({
          file: normalized,
          category: "CORE_CURRICULUM_WRITE",
          table: match[2].toLowerCase(),
          detail: `raw SQL "${match[0].replace(/\s+/g, " ")}" writes Core ${match[2].toLowerCase()}`,
        });
      }
      if (ts.isTaggedTemplateExpression(node)) return; // the template itself was inspected as a whole
    }
    ts.forEachChild(node, visit);
  }

  visit(sourceFile);
  return violations;
}

function getCurriculumWriteAuditFiles(root: string): string[] {
  return [path.join(root, "src"), path.join(root, "services"), path.join(root, "packages"), path.join(root, "scripts")]
    .flatMap((scanRoot) => getAllTsFiles(scanRoot))
    .filter((filePath) => /\.tsx?$/.test(filePath))
    .filter((filePath) => !/[/\\]__tests__[/\\]/.test(filePath) && !/\.test\.tsx?$/.test(filePath))
    .filter((filePath) => !/[/\\]src[/\\]test[/\\]/.test(filePath))
    .filter((filePath) => normalizeProjectPath(path.relative(root, filePath)) !== "scripts/check-core-runtime-boundaries.ts");
}

export interface BoundaryViolation {
  file: string;
  category:
    | "SCHEMA_IMPORT"
    | "DRIZZLE_OP"
    | "RAW_SQL"
    | "ENV_FALLBACK"
    | "CROSS_SERVICE_IMPORT"
    | "CLIENT_SECRET_LEAK"
    | "FORBIDDEN_NEXT_PUBLIC"
    | "SERVICE_AUTH_DIRECT_HEADER"
    | "SERVICE_AUTH_LEGACY_GUARD"
    | "SERVICE_AUTH_REGISTRY_MISSING"
    | "SERVICE_AUTH_CALLER_MISSING"
    | "SERVICE_AUTH_UNIVERSAL_CONFIG"
    | CurriculumWriteViolation["category"]
    | DbConnectionViolation["category"];
  domain: string;
  message: string;
  detail: string;
  isKnownGap: boolean;
}

export interface BoundaryCheckResult {
  passed: boolean;
  totalFilesScanned: number;
  sealedDomains: string[];
  domainsWithGaps: string[];
  migrationGovernanceViolations: string[];
  violations: BoundaryViolation[];
  knownGaps: BoundaryViolation[];
  unexpectedViolations: BoundaryViolation[];
}

export function checkCoreRuntimeBoundaries(projectRoot?: string): BoundaryCheckResult {
  const root = projectRoot ? path.resolve(projectRoot) : path.resolve(__dirname, "..");
  const violations: BoundaryViolation[] = [];

  const runtimeRoots = [
    path.join(root, "src/actions"),
    path.join(root, "src/app"),
    path.join(root, "src/application"),
    path.join(root, "src/lib"),
  ];

  const allRuntimeFiles = runtimeRoots
    .flatMap((r) => getAllTsFiles(r))
    .filter((f) => f.endsWith(".ts") || f.endsWith(".tsx"))
    .filter((f) => !/[/\\]__tests__[/\\]/.test(f) && !/\.test\.tsx?$/.test(f));

  let totalFilesScanned = allRuntimeFiles.length;

  // 1. Check closed domain table access in active runtime (NO ACTIVE RUNTIME ALLOWLISTING)
  for (const [domainKey, domain] of Object.entries(domainDefinitions)) {
    // Only apply legacy unreachable allowlist — zero active runtime allowlisting
    const allowlist = allowedLegacyFiles
      .filter((entry) => entry.domains.includes(domainKey))
      .map((entry) => entry.path);

    const targetFiles = allRuntimeFiles.filter((f) => {
      const rel = path.relative(root, f).replace(/\\/g, "/");
      return !allowlist.some((allow) => rel.startsWith(allow) || rel === allow);
    });

    for (const filePath of targetFiles) {
      const content = fs.readFileSync(filePath, "utf-8");
      const relPath = path.relative(root, filePath).replace(/\\/g, "/");
      const isKnownGap = (domain.knownActiveCoreFiles ?? []).some(
        (gapFile) => relPath === gapFile || relPath.startsWith(gapFile)
      );

      for (const table of domain.tables) {
        // Schema import check
        if (/\/db\/schema/.test(content)) {
          const importPattern = new RegExp(
            `import\\s*(?:type\\s*)?\\{[^}]*\\b${table.drizzle}\\b[^}]*\\}\\s*from\\s+["'][^"']*\\/db\\/schema`
          );
          if (importPattern.test(content)) {
            violations.push({
              file: relPath,
              category: "SCHEMA_IMPORT",
              domain: domainKey,
              message: `Active runtime imports Core schema symbol '${table.drizzle}' (${domain.label} domain)`,
              detail: `Import of ${table.drizzle} from db/schema violates sealed domain boundary.`,
              isKnownGap,
            });
          }
        }

        // Drizzle ORM operations
        const drizzleOps = [
          new RegExp(`\\.from\\(\\s*${table.drizzle}\\s*[),]`),
          new RegExp(`\\.insert\\(\\s*${table.drizzle}\\s*[),]`),
          new RegExp(`\\.update\\(\\s*${table.drizzle}\\s*[),]`),
          new RegExp(`\\.delete\\(\\s*${table.drizzle}\\s*[),]`),
        ];
        for (const pattern of drizzleOps) {
          if (pattern.test(content)) {
            violations.push({
              file: relPath,
              category: "DRIZZLE_OP",
              domain: domainKey,
              message: `Active runtime executes Drizzle operation on '${table.drizzle}' (${domain.label} domain)`,
              detail: `Pattern '${pattern}' matched in file.`,
              isKnownGap,
            });
          }
        }

        // Raw SQL queries
        const sqlOps = [
          new RegExp(`\\bFROM\\s+${table.sql}\\b`, "i"),
          new RegExp(`\\bJOIN\\s+${table.sql}\\b`, "i"),
          new RegExp(`\\bINSERT\\s+INTO\\s+${table.sql}\\b`, "i"),
          new RegExp(`\\bUPDATE\\s+${table.sql}\\s+SET\\b`, "i"),
          new RegExp(`\\bDELETE\\s+FROM\\s+${table.sql}\\b`, "i"),
          new RegExp(`\\bINTO\\s+${table.sql}\\b`, "i"),
        ];
        for (const pattern of sqlOps) {
          if (pattern.test(content)) {
            violations.push({
              file: relPath,
              category: "RAW_SQL",
              domain: domainKey,
              message: `Active runtime executes raw SQL on '${table.sql}' (${domain.label} domain)`,
              detail: `Pattern '${pattern}' matched in file.`,
              isKnownGap,
            });
          }
        }
      }
    }
  }

  // 2. Check service DB fallback & isolation
  for (const [domainKey, domain] of Object.entries(domainDefinitions)) {
    if (!domain.serviceDir) continue;
    const serviceFullPath = path.join(root, domain.serviceDir);
    if (!fs.existsSync(serviceFullPath)) continue;

    const serviceFiles = getAllTsFiles(serviceFullPath).filter(
      (f) => !/[/\\]__tests__[/\\]/.test(f) && !/\.test\.tsx?$/.test(f)
    );
    totalFilesScanned += serviceFiles.length;

    const ownPrefix = domain.serviceDbPrefix;
    const forbiddenUrls = allServiceDbUrls.filter((url) => {
      if (!ownPrefix) return true;
      return !url.startsWith(ownPrefix) && !url.startsWith(`TEST_${ownPrefix}`);
    });

    const envPattern = new RegExp(`process\\.env\\.(${forbiddenUrls.join("|")})(?!_\\w)`);
    // W7-T carve-out (WAVE7_EXECUTION_BRIEF §3.2): PLATFORM_EVENT_BACKBONE_DATABASE_URL leaves a file's forbidden list
    // only when the `platform-event-backbone` owner allows that file (check 6); every other URL and file is unchanged.
    const backboneAllowedEnvPattern = new RegExp(
      `process\\.env\\.(${forbiddenUrls.filter((url) => url !== "PLATFORM_EVENT_BACKBONE_DATABASE_URL").join("|")})(?!_\\w)`,
    );
    const coreImportPatterns = [
      /from\s+["']@\/db/,
      /from\s+["']\.\.\/\.\.\/\.\.\/src\/db\//,
      /from\s+["']\.\.\/\.\.\/\.\.\/\.\.\/src\/db\//,
      /from\s+["']@\/actions\//,
      /from\s+["']\.\.\/\.\.\/\.\.\/src\/actions\//,
      /from\s+["']\.\.\/\.\.\/\.\.\/\.\.\/src\/actions\//,
    ];

    for (const filePath of serviceFiles) {
      const content = fs.readFileSync(filePath, "utf-8");
      const relPath = path.relative(root, filePath).replace(/\\/g, "/");

      const filePattern = isDbAccessAllowed(relPath, "platform-event-backbone") ? backboneAllowedEnvPattern : envPattern;
      if (filePattern.test(content)) {
        violations.push({
          file: relPath,
          category: "ENV_FALLBACK",
          domain: domainKey,
          message: `Standalone service references forbidden database URL`,
          detail: `File matches pattern '${filePattern}'.`,
          isKnownGap: false,
        });
      }

      for (const pattern of coreImportPatterns) {
        if (pattern.test(content)) {
          violations.push({
            file: relPath,
            category: "CROSS_SERVICE_IMPORT",
            domain: domainKey,
            message: `Standalone service imports Core DB or Actions`,
            detail: `File matches pattern '${pattern}'.`,
            isKnownGap: false,
          });
        }
      }
    }
  }

  // 3. Client security checks
  const clientFiles = getAllTsFiles(path.join(root, "src")).filter((f) => {
    if (/[/\\]__tests__[/\\]/.test(f) || /\.test\.tsx?$/.test(f)) return false;
    const c = fs.readFileSync(f, "utf-8");
    return /^["']use client["']/m.test(c);
  });
  totalFilesScanned += clientFiles.length;

  const serverOnlyClients = [
    "analytics-client",
    "progress-client",
    "planner-client",
    "settings-client",
    "exams-client",
    "social-client",
    "ai-client",
    "content-client",
    "service-credentials",
    "read-api-client",
  ];

  const leakPatterns = [
    /ANALYTICS_SERVICE_SECRET/,
    /ANALYTICS_API_BASE_URL/,
    /PROGRESS_SERVICE_SECRET/,
    /PROGRESS_API_BASE_URL/,
    /PLANNER_SERVICE_SECRET/,
    /PLANNER_API_BASE_URL/,
    /SETTINGS_SERVICE_SECRET/,
    /SETTINGS_API_BASE_URL/,
    /EXAMS_API_BASE_URL/,
    /EXAMS_SERVICE_SECRET/,
    /SOCIAL_API_BASE_URL/,
    /AI_API_BASE_URL/,
    /AI_SERVICE_SECRET/,
    /CONTENT_SERVICE_SECRET/,
    /SERVICE_AUTH_CALLERS_JSON/,
    /READ_API_SERVICE_SECRET/,
    /READ_API_BASE_URL/,
    /CAUSAL_HIGHWATER_SECRET/,
    /@\/lib\/causal-highwater/,
    /analytics-api:/,
    /progress-api:/,
    /planner-api:/,
    /settings-api:/,
    /exams-api:/,
    /social-api:/,
    /ai-api:/,
    /read-api:/,
    /\b:300[1-9]\b/,
    /\b:3010\b/,
  ];

  for (const filePath of clientFiles) {
    const content = fs.readFileSync(filePath, "utf-8");
    const relPath = path.relative(root, filePath).replace(/\\/g, "/");

    for (const clientName of serverOnlyClients) {
      const importPat = new RegExp(`from\\s+["']@\\/lib\\/api-edge\\/${clientName}["']`);
      if (importPat.test(content)) {
        violations.push({
          file: relPath,
          category: "CLIENT_SECRET_LEAK",
          domain: "client",
          message: `Client component imports server-only client '${clientName}'`,
          detail: `Direct import of ${clientName} in client component is forbidden.`,
          isKnownGap: false,
        });
      }
    }

    for (const pat of leakPatterns) {
      if (pat.test(content)) {
        violations.push({
          file: relPath,
          category: "CLIENT_SECRET_LEAK",
          domain: "client",
          message: `Client component references internal service detail`,
          detail: `Pattern '${pat}' found in client component.`,
          isKnownGap: false,
        });
      }
    }
  }

  // 4. NEXT_PUBLIC checks
  const nonTestSrcFiles = getAllTsFiles(path.join(root, "src")).filter(
    (f) => !/[/\\]__tests__[/\\]/.test(f) && !/\.test\.tsx?$/.test(f)
  );
  const envFiles = [".env.example", ".env.test.local"]
    .map((f) => path.join(root, f))
    .filter((f) => fs.existsSync(f));

  const forbiddenNextPublicPatterns = [
    /NEXT_PUBLIC_.*SERVICE_SECRET/,
    /NEXT_PUBLIC_.*_API_BASE_URL/,
    /NEXT_PUBLIC_PLANNER/,
    /NEXT_PUBLIC_PROGRESS/,
    /NEXT_PUBLIC_SETTINGS/,
    /NEXT_PUBLIC_EXAMS/,
    /NEXT_PUBLIC_SOCIAL(?!_)/,
    /NEXT_PUBLIC_ANALYTICS/,
    /NEXT_PUBLIC_AI(?!_)/,
    /NEXT_PUBLIC_GAME/,
    /NEXT_PUBLIC_CONTENT/,
  ];

  for (const filePath of [...nonTestSrcFiles, ...envFiles]) {
    let content: string;
    try {
      content = fs.readFileSync(filePath, "utf-8");
    } catch {
      continue;
    }
    const relPath = path.relative(root, filePath).replace(/\\/g, "/");
    for (const pattern of forbiddenNextPublicPatterns) {
      if (pattern.test(content)) {
        violations.push({
          file: relPath,
          category: "FORBIDDEN_NEXT_PUBLIC",
          domain: "client",
          message: `Forbidden NEXT_PUBLIC service variable found`,
          detail: `Pattern '${pattern}' matched in file.`,
          isKnownGap: false,
        });
      }
    }
  }

  // 5. M9.5 workload-identity boundary: production code must route all
  // credential transport through the protected shared helper, every callee
  // must expose its own Stage-1 registry slot, and every real caller must bind
  // a stable runtime identity. This block only runs for a real KPSS-OS tree so
  // the checker remains usable with the deliberately small synthetic fixtures.
  const serviceAuthPrimitivePath = path.join(root, "packages/service-core/src/service-auth.ts");
  if (fs.existsSync(serviceAuthPrimitivePath)) {
    const serviceAuthFiles = [
      ...getAllTsFiles(path.join(root, "packages")),
      ...getAllTsFiles(path.join(root, "services")),
      ...getAllTsFiles(path.join(root, "src/lib/api-edge")),
    ].filter(
      (filePath) =>
        !/[/\\]__tests__[/\\]/.test(filePath) &&
        !/\.test\.tsx?$/.test(filePath) &&
        path.resolve(filePath) !== path.resolve(serviceAuthPrimitivePath),
    );

    for (const filePath of serviceAuthFiles) {
      const relPath = normalizeProjectPath(path.relative(root, filePath));
      const content = fs.readFileSync(filePath, "utf-8");
      const sourceFile = ts.createSourceFile(
        filePath,
        content,
        ts.ScriptTarget.Latest,
        true,
        filePath.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
      );

      function visitServiceAuth(node: ts.Node): void {
        const isStringToken = ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node);
        const isHeaderProperty =
          isStringToken &&
          ((ts.isPropertyAssignment(node.parent) && node.parent.name === node) ||
            (ts.isElementAccessExpression(node.parent) && node.parent.argumentExpression === node));
        const isHeaderSetterArgument =
          isStringToken &&
          ts.isCallExpression(node.parent) &&
          node.parent.arguments[0] === node &&
          ts.isPropertyAccessExpression(node.parent.expression) &&
          ["set", "append"].includes(node.parent.expression.name.text);
        if (
          isStringToken &&
          node.text.toLowerCase() === "x-service-auth" &&
          (isHeaderProperty || isHeaderSetterArgument)
        ) {
          violations.push({
            file: relPath,
            category: "SERVICE_AUTH_DIRECT_HEADER",
            domain: "service-auth",
            message: "Production code emits the service credential header directly",
            detail: "Use createServiceAuthHeaders/createCoreServiceAuthHeaders so caller identity cannot be omitted or overridden.",
            isKnownGap: false,
          });
        }

        if (
          (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) &&
          node.text === "SERVICE_AUTH_CALLERS_JSON"
        ) {
          violations.push({
            file: relPath,
            category: "SERVICE_AUTH_UNIVERSAL_CONFIG",
            domain: "service-auth",
            message: "Universal Stage-1 registry configuration is forbidden",
            detail: "Each callee must own a distinct <CALLEE>_SERVICE_AUTH_CALLERS_JSON slot.",
            isKnownGap: false,
          });
        }

        if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
          const guardName = node.expression.text;
          if (guardName === "requireServiceAuth" || guardName === "hasValidServiceAuth") {
            const policyArg = node.arguments[1];
            const isPolicyIdentifier =
              policyArg !== undefined &&
              ts.isIdentifier(policyArg) &&
              policyArg.text.toLowerCase().includes("policy");
            const isPolicyFactory =
              policyArg !== undefined &&
              ts.isCallExpression(policyArg) &&
              ts.isIdentifier(policyArg.expression) &&
              policyArg.expression.text === "createServiceAuthPolicy";
            if (!isPolicyIdentifier && !isPolicyFactory) {
              violations.push({
                file: relPath,
                category: "SERVICE_AUTH_LEGACY_GUARD",
                domain: "service-auth",
                message: `${guardName} is not bound to a Stage-1-capable policy`,
                detail: "Direct single-secret route guards are forbidden after M9.5.",
                isKnownGap: false,
              });
            }
          }
        }

        ts.forEachChild(node, visitServiceAuth);
      }

      visitServiceAuth(sourceFile);
    }

    const calleeRegistrySlots = [
      ["services/progress-api/src/config.ts", "PROGRESS_SERVICE_AUTH_CALLERS_JSON"],
      ["services/planner-api/src/config.ts", "PLANNER_SERVICE_AUTH_CALLERS_JSON"],
      ["services/settings-api/src/config.ts", "SETTINGS_SERVICE_AUTH_CALLERS_JSON"],
      ["services/analytics-api/src/config.ts", "ANALYTICS_SERVICE_AUTH_CALLERS_JSON"],
      ["services/exams-api/src/config.ts", "EXAMS_SERVICE_AUTH_CALLERS_JSON"],
      ["services/ai-api/src/config.ts", "AI_SERVICE_AUTH_CALLERS_JSON"],
      ["services/content-api/src/config.ts", "CONTENT_SERVICE_AUTH_CALLERS_JSON"],
      // W11-G's internal finalize route (row entered by W11-N, WAVE11 §3.2; D-W11-13): read in that exact file.
      ["services/game-api/src/config.ts", "GAME_SERVICE_AUTH_CALLERS_JSON"],
    ] as const;
    for (const [relPath, registryEnv] of calleeRegistrySlots) {
      const filePath = path.join(root, relPath);
      const content = fs.existsSync(filePath) ? fs.readFileSync(filePath, "utf-8") : "";
      if (!content.includes(`process.env.${registryEnv}`)) {
        violations.push({
          file: relPath,
          category: "SERVICE_AUTH_REGISTRY_MISSING",
          domain: "service-auth",
          message: `Callee does not expose its Stage-1 registry slot ${registryEnv}`,
          detail: "Every service-authenticated callee must own a distinct caller-to-credential registry.",
          isKnownGap: false,
        });
      }
    }

    const realCallerBindings = [
      ["src/lib/api-edge/progress-client.ts", ["createCoreServiceAuthHeaders", 'import "server-only"']],
      ["src/lib/api-edge/planner-client.ts", ["createCoreServiceAuthHeaders", 'import "server-only"']],
      ["src/lib/api-edge/settings-client.ts", ["createCoreServiceAuthHeaders", 'import "server-only"']],
      ["src/lib/api-edge/analytics-client.ts", ["createCoreServiceAuthHeaders", 'import "server-only"']],
      ["src/lib/api-edge/exams-client.ts", ["createCoreServiceAuthHeaders", 'import "server-only"']],
      ["src/lib/api-edge/ai-client.ts", ["createCoreServiceAuthHeaders", 'import "server-only"']],
      ["src/lib/api-edge/content-client.ts", ["createCoreServiceAuthHeaders", 'import "server-only"']],
      ["services/planner-api/src/adapters/providers.ts", ['callerId: "planner-api"']],
      ["services/game-api/src/adapters/content-question-provider.ts", ['callerId: "game-api"']],
      ["services/ai-api/src/sources/owner-http.ts", ['callerId: "ai-api"']],
    ] as const;
    for (const [relPath, requiredBindings] of realCallerBindings) {
      const filePath = path.join(root, relPath);
      const content = fs.existsSync(filePath) ? fs.readFileSync(filePath, "utf-8") : "";
      const missingBinding = requiredBindings.find((binding) => !content.includes(binding));
      if (missingBinding) {
        violations.push({
          file: relPath,
          category: "SERVICE_AUTH_CALLER_MISSING",
          domain: "service-auth",
          message: "Known system caller is not bound to its configured Stage-1 identity",
          detail: `Expected protected caller binding: ${missingBinding}.`,
          isKnownGap: false,
        });
      }
    }
  }

  // 6. DB connection ownership audit: no runtime may open another context's DB.
  const dbAuditFiles = getDbAuditFiles(root);
  totalFilesScanned += dbAuditFiles.length;

  for (const filePath of dbAuditFiles) {
    const relPath = path.relative(root, filePath).replace(/\\/g, "/");
    const content = fs.readFileSync(filePath, "utf-8");
    for (const violation of auditDbConnectionAccess(relPath, content)) {
      violations.push({
        file: violation.file,
        category: violation.category,
        domain: violation.owner,
        message: violation.message,
        detail: violation.detail,
        isKnownGap: false,
      });
    }
  }

  // W3-N5 — only src/db/seed/** may write the Core curriculum tables (subjects / topics).
  for (const filePath of getCurriculumWriteAuditFiles(root)) {
    const relPath = normalizeProjectPath(path.relative(root, filePath));
    for (const violation of auditCurriculumTableWrites(relPath, fs.readFileSync(filePath, "utf-8"))) {
      violations.push({
        file: violation.file,
        category: violation.category,
        domain: "curriculum-registry",
        message: `Core ${violation.table} is read-only outside ${CORE_CURRICULUM_WRITER_PREFIX}** (Wave 3: the curriculum is published into the Spring Curriculum Registry / Exam Catalog).`,
        detail: violation.detail,
        isKnownGap: false,
      });
    }
  }

  const knownGaps = violations.filter((v) => v.isKnownGap);
  const unexpectedViolations = violations.filter((v) => !v.isKnownGap);
  const migrationGovernanceViolations = validateMigrationGovernance();
  const sealedDomains = Object.entries(domainDefinitions)
    .filter(([, d]) => d.status === "SEALED")
    .map(([k]) => k);
  const domainsWithGaps = Object.entries(domainDefinitions)
    .filter(([, d]) => d.status !== "SEALED")
    .map(([k]) => k);

  return {
    passed: unexpectedViolations.length === 0 && migrationGovernanceViolations.length === 0,
    totalFilesScanned,
    sealedDomains,
    domainsWithGaps,
    migrationGovernanceViolations,
    violations,
    knownGaps,
    unexpectedViolations,
  };
}

// CLI Execution Entry Point
if (require.main === module || (typeof process !== "undefined" && process.argv[1]?.endsWith("check-core-runtime-boundaries.ts"))) {
  const result = checkCoreRuntimeBoundaries();

  console.log("==================================================");
  console.log("KPSS-OS CORE RUNTIME BOUNDARY CHECKER (AUDIT MODE)");
  console.log("==================================================");
  console.log(`Files scanned: ${result.totalFilesScanned}`);
  console.log(`\n--- M8 MIGRATION STATES ---`);
  for (const [contextKey, context] of Object.entries(migrationGovernance)) {
    console.log(`  - ${contextKey}: ${context.migrationState} -> target ${context.targetRuntime}`);
  }

  console.log(`\n--- SEALED DOMAINS (0 Active Core Access) ---`);
  for (const d of result.sealedDomains) {
    console.log(`  ✓ ${domainDefinitions[d].label}: SEALED`);
  }

  console.log(`\n--- DOMAINS WITH KNOWN RESIDUAL GAPS ---`);
  for (const d of result.domainsWithGaps) {
    const def = domainDefinitions[d];
    console.log(`  ⚠ ${def.label} [${def.status}]:`);
    for (const f of def.knownActiveCoreFiles ?? []) {
      console.log(`    - ${f}`);
    }
  }

  console.log(`\n--- RESIDUAL CORE INVENTORY ---`);
  for (const [table, info] of Object.entries(residualCoreTables)) {
    console.log(`  • ${table} [${info.classification}] ${info.removable ? "(removable)" : ""} — ${info.notes}`);
  }

  if (result.migrationGovernanceViolations.length > 0 || result.unexpectedViolations.length > 0) {
    if (result.migrationGovernanceViolations.length > 0) {
      console.error(`\n[FAIL] Found ${result.migrationGovernanceViolations.length} migration governance violation(s):`);
      for (const violation of result.migrationGovernanceViolations) {
        console.error(`  - ${violation}`);
      }
    }

    if (result.unexpectedViolations.length > 0) {
      console.error(`\n[FAIL] Found ${result.unexpectedViolations.length} UNEXPECTED boundary violation(s):`);
    }

    for (const v of result.unexpectedViolations) {
      console.error(`\n[${v.category}] ${v.file} (${v.domain})`);
      console.error(`  ${v.message}`);
      console.error(`  Detail: ${v.detail}`);
    }
    process.exit(1);
  } else {
    console.log(`\n[PASS] No unexpected boundary violations found.`);
    console.log(`Total known residual gaps explicitly audited: ${result.knownGaps.length}`);
    process.exit(0);
  }
}

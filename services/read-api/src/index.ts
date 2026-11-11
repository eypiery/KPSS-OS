/**
 * @fileoverview Public library surface of the Read API & Operational Projections
 * capability (W4-B — the consumer-side reliability SUBSTRATE). A barrel of library
 * exports ONLY: there is no HTTP server, no worker loop and no process entrypoint that
 * starts consuming events here, and no real source is bound. (The W4-K worker and the W4-O
 * read server are separate process entries — `src/runner-index.ts`, `src/server-index.ts` —
 * and neither they nor the read model are re-exported here.)
 */

export {
  MAX_SOURCE_ATTEMPTS_CEILING,
  resolveAnalyticsApiBaseUrl,
  resolveAnalyticsSourceConfig,
  resolveReadApiConfig,
  resolveReadApiDatabaseUrl,
  resolveEventBackboneDatabaseUrl,
  resolveExamsApiBaseUrl,
  resolveExamsSourceConfig,
  resolvePlatformApiBaseUrl,
  resolvePlatformServiceSecret,
  resolvePlatformSourceConfig,
  resolvePlannerApiBaseUrl,
  resolvePlannerSourceConfig,
  resolveProgressApiBaseUrl,
  resolveProgressSourceConfig,
  resolveReadApiAnalyticsServiceSecret,
  resolveReadApiExamsServiceSecret,
  resolveReadApiPlannerServiceSecret,
  resolveReadApiPort,
  resolveReadApiProgressServiceSecret,
  resolveReadApiServerConfig,
  resolveReadApiServiceAuthCallersJson,
  resolveSourceMaxAttempts,
  resolveSourceTimeoutMs,
} from "./config.js";
export type {
  AnalyticsSourceConfig,
  ExamsSourceConfig,
  PlannerSourceConfig,
  PlatformSourceConfig,
  ProgressSourceConfig,
  ReadApiRuntimeConfig,
  ReadApiServerConfig,
} from "./config.js";
export {
  MAX_SOURCE_RESPONSE_BYTES,
  MAX_SOURCE_RESPONSE_BYTES_CEILING,
  MAX_SOURCE_RESPONSE_BYTES_EXTENDED_CEILING,
  SOURCE_CALLER_ID,
  buildSourceUrl,
  createSourceHttpClient,
  type SourceBody,
  type SourceGetRequest,
  type SourceHttpClient,
  type SourceHttpClientOptions,
  type SourceHttpResult,
  type SourceResponseBoundCeiling,
  type SourceTraceContext,
} from "./sources/http-source-client.js";
export {
  ACCOUNT_MATERIALIZATION_ELIGIBILITY_PATH,
  createMaterializationEligibilityClient,
  type MaterializationEligibilityClient,
  type MaterializationEligibilityClientOptions,
  type MaterializationEligibilityObservation,
  type MaterializationEligibilityResolution,
  type MaterializationInvalidReason,
  type MaterializationOutcomeLabel,
} from "./sources/account-materialization-client.js";
export {
  MIGRATED_BASELINE_PREPARATION_PATH,
  createMigratedBaselineClient,
  type InvalidResponseReason,
  type MigratedBaselineClient,
  type MigratedBaselineClientOptions,
  type MigratedBaselineObservation,
  type MigratedBaselineOutcomeLabel,
  type MigratedBaselineResolution,
} from "./sources/preparation-baseline-client.js";
export {
  PROGRESS_SNAPSHOT_MAX_RESPONSE_BYTES,
  PROGRESS_SNAPSHOT_PATH,
  createProgressSnapshotClient,
  type ProgressSnapshotClient,
  type ProgressSnapshotClientOptions,
  type ProgressSnapshotInvalidReason,
  type ProgressSnapshotObservation,
  type ProgressSnapshotOutcomeLabel,
  type StudySessionSnapshotPageRequest,
  type StudySessionSnapshotPageResult,
} from "./sources/progress-snapshot-client.js";
export {
  PLANNER_SNAPSHOT_MAX_RESPONSE_BYTES,
  PLANNER_SNAPSHOT_PATH,
  createPlannerSnapshotClient,
  type PlannerDaySnapshotPageRequest,
  type PlannerDaySnapshotPageResult,
  type PlannerSnapshotClient,
  type PlannerSnapshotClientOptions,
  type PlannerSnapshotInvalidReason,
  type PlannerSnapshotObservation,
  type PlannerSnapshotOutcomeLabel,
} from "./sources/planner-snapshot-client.js";
export {
  EXAMS_SNAPSHOT_MAX_RESPONSE_BYTES,
  EXAMS_SNAPSHOT_PATH,
  createExamsSnapshotClient,
  type ExamSnapshotPageRequest,
  type ExamSnapshotPageResult,
  type ExamsSnapshotClient,
  type ExamsSnapshotClientOptions,
  type ExamsSnapshotInvalidReason,
  type ExamsSnapshotObservation,
  type ExamsSnapshotOutcomeLabel,
} from "./sources/exams-snapshot-client.js";
export {
  REVIEW_ITEM_SNAPSHOT_MAX_RESPONSE_BYTES,
  REVIEW_ITEM_SNAPSHOT_PATH,
  createReviewItemSnapshotClient,
  type ReviewItemSnapshotClient,
  type ReviewItemSnapshotClientOptions,
  type ReviewItemSnapshotInvalidReason,
  type ReviewItemSnapshotObservation,
  type ReviewItemSnapshotOutcomeLabel,
  type ReviewItemSnapshotPageRequest,
  type ReviewItemSnapshotPageResult,
} from "./sources/review-item-snapshot-client.js";
export {
  INSIGHTS_SNAPSHOT_MAX_RESPONSE_BYTES,
  INSIGHTS_SNAPSHOT_PATH,
  createInsightsSnapshotClient,
  type InsightsSnapshotClient,
  type InsightsSnapshotClientOptions,
  type InsightsSnapshotInvalidReason,
  type InsightsSnapshotObservation,
  type InsightsSnapshotOutcomeLabel,
  type InsightsSnapshotPageRequest,
  type InsightsSnapshotPageResult,
} from "./sources/insights-snapshot-client.js";
export { SourceClientUsageError, isRetryableStatus, type SourceTransportFailureReason } from "./sources/source-errors.js";
export { createReadApiDbClient, createBackboneClient, checkReadApiDbHealth } from "./db/client.js";
export { runReadApiMigrations, migrateReadApiDb } from "./db/migrate.js";

export * from "./projection/model.js";
export * from "./projection/errors.js";
export { sanitizeReason, MAX_REASON_LENGTH } from "./projection/sanitize.js";
export {
  defineOrderedSourceBinding,
  extractOrderedEvent,
  type EventSubscription,
  type ExtractionResult,
  type OrderedSourceBinding,
  type OrderedSourceBindingSpec,
  type TransportMessage,
} from "./projection/ordered-source.js";
export {
  applyOrderedEvent,
  attachSnapshotAtWatermark,
  quarantineUnroutableEvent,
  redriveQuarantinedEvent,
  type ApplyOptions,
  type ApplyOutcome,
  type AttachOptions,
  type AttachOutcome,
  type BlockedBy,
  type RedriveOptions,
  type RedriveOutcome,
  type UnroutableQuarantineOptions,
} from "./projection/apply-engine.js";
export { L4_TABLE_INVENTORY, fenceAndPurgeUser, type PurgeOptions, type PurgeResult, type UserPurger } from "./projection/subject-fence.js";
export {
  getProjectionStats,
  getStreamFreshness,
  type ProjectionStats,
  type StatsFilter,
  type StreamFreshness,
} from "./projection/observability.js";

export { BackboneReader, type BackboneMessage } from "./backbone/backbone-reader.js";
export {
  consumeBatchOnce,
  type BoundSource,
  type ConsumeBatchOptions,
  type ConsumeBatchResult,
  type ConsumerFailpoints,
} from "./backbone/consumer-batch.js";

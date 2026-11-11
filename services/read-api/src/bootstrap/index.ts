/**
 * @fileoverview W4-J public surface of the historical bootstrap: domain types, the three components and the orchestrator that
 * composes them. W4-L generalised them per source (one paged-snapshot core with a Progress and a Planner adapter, one attacher
 * core with a study-session and a planner binding, one per-source orchestrator); W4-M adds the Exams adapter and attacher on the
 * same cores, W4-N the Progress review-item and the Analytics insight ones. Library exports only; no worker, scheduler or
 * entrypoint.
 */

export {
  BOOTSTRAP_FAILURE_CODES,
  BootstrapInvariantError,
  assertConsistentPageWatermarks,
  assertPaginatedSnapshotPage,
  assertProgressSnapshotWatermark,
  assertSourceSnapshotPayload,
  assertStudySessionSnapshotPayload,
  isAttached,
  isProgressSnapshotWatermark,
  type BootstrapFailureCode,
  type BootstrapOrchestrationResult,
  type LearnerAccountEligibility,
  type PaginatedSnapshotPage,
  type PreparationBaselineResult,
  type ProgressSnapshotWatermark,
  type SnapshotWatermark,
  type SourceSnapshotPayload,
  type StudySessionSnapshotPayload,
} from "./types.js";
export {
  createPreconditionResolver,
  type AccountEligibilityPort,
  type BaselinePreparationPort,
  type PreconditionFailureCode,
  type PreconditionResolution,
  type PreconditionResolver,
  type PreconditionResolverDeps,
} from "./precondition-resolver.js";
export {
  DEFAULT_MAX_PAGES,
  DEFAULT_MAX_STALE_RESTARTS,
  DEFAULT_STALE_BACKOFF_MS,
  createPagedSnapshotFetcher,
  type PagedSnapshotFetchRequest,
  type PagedSnapshotFetchResult,
  type PagedSnapshotFetcher,
  type PagedSnapshotFetcherTuning,
  type SnapshotPageOutcome,
  type SnapshotPageRequest,
  type SnapshotPageSource,
} from "./paged-snapshot-fetcher.js";
export {
  createProgressSnapshotFetcher,
  type ProgressSnapshotFetchRequest,
  type ProgressSnapshotFetchResult,
  type ProgressSnapshotFetcher,
  type ProgressSnapshotFetcherOptions,
} from "./progress-snapshot-fetcher.js";
export {
  PLANNER_SNAPSHOT_PAGE_DAYS,
  createPlannerSnapshotFetcher,
  type PlannerSnapshotFetchResult,
  type PlannerSnapshotFetcher,
  type PlannerSnapshotFetcherOptions,
} from "./planner-snapshot-fetcher.js";
export {
  EXAMS_SNAPSHOT_PAGE_EXAMS,
  createExamsSnapshotFetcher,
  type ExamsSnapshotFetchResult,
  type ExamsSnapshotFetcher,
  type ExamsSnapshotFetcherOptions,
} from "./exams-snapshot-fetcher.js";
export {
  REVIEW_ITEM_SNAPSHOT_PAGE_ITEMS,
  createReviewItemSnapshotFetcher,
  type ReviewItemSnapshotFetchResult,
  type ReviewItemSnapshotFetcher,
  type ReviewItemSnapshotFetcherOptions,
} from "./review-item-snapshot-fetcher.js";
export {
  INSIGHTS_SNAPSHOT_PAGE_INSIGHTS,
  createInsightsSnapshotFetcher,
  type InsightsSnapshotFetchResult,
  type InsightsSnapshotFetcher,
  type InsightsSnapshotFetcherOptions,
} from "./insights-snapshot-fetcher.js";
export {
  createL4SnapshotAttacher,
  createSourceL4SnapshotAttacher,
  type L4AttachFunction,
  type L4SnapshotAttachResult,
  type L4SnapshotAttacher,
  type L4SnapshotAttacherOptions,
  type SourceL4AttachFunction,
  type SourceL4AttachRequest,
  type SourceL4SnapshotAttacher,
  type SourceL4SnapshotAttacherOptions,
} from "./l4-snapshot-attacher.js";
export {
  createPlannerSnapshotAttacher,
  type PlannerL4AttachFunction,
  type PlannerSnapshotAttacher,
  type PlannerSnapshotAttacherOptions,
} from "./planner-snapshot-attacher.js";
export {
  createExamsSnapshotAttacher,
  type ExamsL4AttachFunction,
  type ExamsSnapshotAttacher,
  type ExamsSnapshotAttacherOptions,
} from "./exams-snapshot-attacher.js";
export {
  createReviewItemSnapshotAttacher,
  type ReviewItemL4AttachFunction,
  type ReviewItemSnapshotAttacher,
  type ReviewItemSnapshotAttacherOptions,
} from "./review-item-snapshot-attacher.js";
export {
  createInsightsSnapshotAttacher,
  type InsightsL4AttachFunction,
  type InsightsSnapshotAttacher,
  type InsightsSnapshotAttacherOptions,
} from "./insights-snapshot-attacher.js";
export {
  createSourceBootstrapOrchestrator,
  type SourceBootstrapOrchestrator,
  type SourceBootstrapOrchestratorDeps,
  type SourceBootstrapRequest,
  type SourceSnapshotFetcher,
} from "./source-bootstrap-orchestrator.js";
export {
  createStudySessionBootstrapOrchestrator,
  type StudySessionBootstrapOrchestrator,
  type StudySessionBootstrapOrchestratorDeps,
  type StudySessionBootstrapRequest,
  type StudySessionBootstrapResult,
} from "./study-session-bootstrap-orchestrator.js";

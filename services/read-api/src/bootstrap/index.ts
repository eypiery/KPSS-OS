/**
 * @fileoverview W4-J public surface of the historical study-session bootstrap: domain types, the three components and
 * the orchestrator that composes them. Library exports only; no worker, scheduler or entrypoint.
 */

export {
  BOOTSTRAP_FAILURE_CODES,
  BootstrapInvariantError,
  assertConsistentPageWatermarks,
  assertPaginatedSnapshotPage,
  assertProgressSnapshotWatermark,
  assertStudySessionSnapshotPayload,
  isAttached,
  isProgressSnapshotWatermark,
  type BootstrapFailureCode,
  type BootstrapOrchestrationResult,
  type LearnerAccountEligibility,
  type PaginatedSnapshotPage,
  type PreparationBaselineResult,
  type ProgressSnapshotWatermark,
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
  createProgressSnapshotFetcher,
  type ProgressSnapshotFetchRequest,
  type ProgressSnapshotFetchResult,
  type ProgressSnapshotFetcher,
  type ProgressSnapshotFetcherOptions,
} from "./progress-snapshot-fetcher.js";
export {
  createL4SnapshotAttacher,
  type L4AttachFunction,
  type L4SnapshotAttachResult,
  type L4SnapshotAttacher,
  type L4SnapshotAttacherOptions,
} from "./l4-snapshot-attacher.js";
export {
  createStudySessionBootstrapOrchestrator,
  type StudySessionBootstrapOrchestrator,
  type StudySessionBootstrapOrchestratorDeps,
  type StudySessionBootstrapRequest,
  type StudySessionBootstrapResult,
} from "./study-session-bootstrap-orchestrator.js";

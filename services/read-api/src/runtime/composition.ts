/**
 * @fileoverview W4-K — the Read API composition root: the ONE place that binds the real backbone, the L4 store, the ordered
 * sources and the owner clients into a runnable projection. W4-L binds the SECOND source: the Planner day stream next to the
 * Progress study-session stream, each with its own projector, snapshot client, fetcher adapter, attacher and orchestrator,
 * all sharing the one backbone pass, the one precondition resolver and the one L4 projection identity. W4-M binds the THIRD:
 * the Assessment exam stream, wired the same way. W4-N binds the FOURTH and FIFTH: the Progress review-item stream (a second
 * route of the SAME Progress destination, so its client is configured from the Progress settings) and the Analytics insight
 * stream (its own destination). W4-O: the one baseline port also refreshes the learner's cached LearnerHome Preparation
 * scope (the read model's §R5.2 gate) from the owner's answer, and a SIXTH runner duty — the Preparation-scope repair —
 * re-resolves it for an attached learner that has none (e.g. attached before the scope cache existed), so no learner can
 * stay `warming` forever.
 *
 * Everything is configured explicitly from the fail-closed resolvers in `config.ts`; nothing here reads the
 * environment itself. The owner clients stay uncomposed with one another — only this root wires them, through the
 * structural ports of the W4-J components.
 */

import type postgres from "postgres";
import { BackboneReader } from "../backbone/backbone-reader.js";
import { consumeBatchOnce, type BoundSource } from "../backbone/consumer-batch.js";
import {
  createExamsSnapshotAttacher,
  createExamsSnapshotFetcher,
  createInsightsSnapshotAttacher,
  createInsightsSnapshotFetcher,
  createL4SnapshotAttacher,
  createPlannerSnapshotAttacher,
  createPlannerSnapshotFetcher,
  createPreconditionResolver,
  createProgressSnapshotFetcher,
  createReviewItemSnapshotAttacher,
  createReviewItemSnapshotFetcher,
  createSourceBootstrapOrchestrator,
  createStudySessionBootstrapOrchestrator,
  type SourceBootstrapOrchestrator,
  type StudySessionBootstrapOrchestrator,
} from "../bootstrap/index.js";
import type { AnalyticsSourceConfig, ExamsSourceConfig, PlannerSourceConfig, PlatformSourceConfig, ProgressSourceConfig } from "../config.js";
import { createReadApiDbClient, createBackboneClient } from "../db/client.js";
import { createAnalyticsInsightProjector } from "../projection/analytics-insight-projector.js";
import { ANALYTICS_INSIGHTS_SOURCE_NAME, analyticsInsightsSourceBinding } from "../projection/analytics-insights-source.js";
import { createAssessmentExamProjector } from "../projection/assessment-exam-projector.js";
import { listLearnersMissingPreparationScope, recordLearnerHomePreparation } from "../projection/learner-home-read-model.js";
import { ASSESSMENT_EXAMS_SOURCE_NAME, assessmentExamsSourceBinding } from "../projection/assessment-exams-source.js";
import type { RetryPolicy } from "../projection/model.js";
import { getProjectionStats } from "../projection/observability.js";
import type { OrderedSourceBinding } from "../projection/ordered-source.js";
import { createPlannerDayProjector } from "../projection/planner-day-projector.js";
import { PLANNER_DAYS_SOURCE_NAME, plannerDaysSourceBinding } from "../projection/planner-days-source.js";
import { createProgressReviewItemProjector } from "../projection/progress-review-item-projector.js";
import { PROGRESS_REVIEW_ITEMS_SOURCE_NAME, progressReviewItemsSourceBinding } from "../projection/progress-review-items-source.js";
import { createStudySessionProjector } from "../projection/study-session-projector.js";
import { LEARNER_HOME_PROJECTION, STUDY_SESSIONS_SOURCE_NAME, studySessionsSourceBinding } from "../projection/study-session-source.js";
import { createMaterializationEligibilityClient } from "../sources/account-materialization-client.js";
import { createExamsSnapshotClient } from "../sources/exams-snapshot-client.js";
import { createInsightsSnapshotClient } from "../sources/insights-snapshot-client.js";
import { createPlannerSnapshotClient } from "../sources/planner-snapshot-client.js";
import { createMigratedBaselineClient } from "../sources/preparation-baseline-client.js";
import { createProgressSnapshotClient } from "../sources/progress-snapshot-client.js";
import { createReviewItemSnapshotClient } from "../sources/review-item-snapshot-client.js";
import type { BootstrapDutyOutcome, BootstrapTarget, ConsumePassResult, ProjectionRunnerOptions, RunnerLogger } from "./projection-runner.js";
import { listWarmingLearners } from "./warming-learners.js";

/** The backbone consumer identity of this runtime (its receipts are keyed by it). */
export const READ_API_CONSUMER_NAME = "read-api.learner-home";

/** Worker-safety session timeouts of the runtime's pools: a blocked statement fails into the runner's failure path. */
export const RUNTIME_STATEMENT_TIMEOUT_MS = 30_000;
export const RUNTIME_LOCK_TIMEOUT_MS = 10_000;

export interface ReadApiRuntimeSettings {
  readonly readApiDatabaseUrl: string;
  readonly eventBackboneDatabaseUrl: string;
  readonly platform: PlatformSourceConfig;
  readonly progress: ProgressSourceConfig;
  readonly planner: PlannerSourceConfig;
  readonly exams: ExamsSourceConfig;
  readonly analytics: AnalyticsSourceConfig;
  /** In-L4 apply retry policy. Default 3 attempts. */
  readonly retry?: RetryPolicy;
  /** Backbone messages per pass. Default 100. */
  readonly batchSize?: number;
}

/** The same wiring over already-open database handles (the URL-based factory below opens them). */
export interface ReadApiRuntimeParts {
  readonly l4: postgres.Sql;
  readonly backbone: postgres.Sql;
  readonly platform: PlatformSourceConfig;
  readonly progress: ProgressSourceConfig;
  readonly planner: PlannerSourceConfig;
  readonly exams: ExamsSourceConfig;
  readonly analytics: AnalyticsSourceConfig;
  readonly retry?: RetryPolicy;
  readonly batchSize?: number;
}

/**
 * W4-O: the runner duty that re-resolves the LearnerHome Preparation scope of an attached learner without one. It is not a
 * source (no stream, no checkpoint); the name only keys the runner's backoff and labels its logs.
 */
export const PREPARATION_SCOPE_REPAIR_DUTY = "learner_home.preparation_scope";

/** The sources this runtime binds, in a fixed order. */
export const RUNTIME_SOURCE_NAMES = [
  STUDY_SESSIONS_SOURCE_NAME,
  PLANNER_DAYS_SOURCE_NAME,
  ASSESSMENT_EXAMS_SOURCE_NAME,
  PROGRESS_REVIEW_ITEMS_SOURCE_NAME,
  ANALYTICS_INSIGHTS_SOURCE_NAME,
] as const;
export type RuntimeSourceName = (typeof RUNTIME_SOURCE_NAMES)[number];

export interface ReadApiRuntime {
  readonly l4: postgres.Sql;
  readonly backbone: postgres.Sql;
  /** The study-session historical bootstrap (W4-J). */
  readonly orchestrator: StudySessionBootstrapOrchestrator;
  /** The planner historical bootstrap (W4-L). */
  readonly plannerOrchestrator: SourceBootstrapOrchestrator;
  /** The exams historical bootstrap (W4-M). */
  readonly examsOrchestrator: SourceBootstrapOrchestrator;
  /** The review-item historical bootstrap (W4-N). */
  readonly reviewItemsOrchestrator: SourceBootstrapOrchestrator;
  /** The insight historical bootstrap (W4-N). */
  readonly insightsOrchestrator: SourceBootstrapOrchestrator;
  /** One bootstrap duty per SNAPSHOT_REQUIRED source, then the W4-O Preparation-scope repair, for the runner's sweep. */
  readonly bootstrapTargets: readonly BootstrapTarget[];
  /**
   * W4-O: re-resolves ONE attached learner's Preparation scope through the shared precondition resolver (eligibility, then the
   * owner's baseline — whose port records the answer). `attached` = the scope is now recorded; anything else is backed off.
   */
  refreshPreparationScope(userId: string): Promise<BootstrapDutyOutcome>;
  /** One bounded backbone pass over EVERY bound source. */
  consume(): Promise<ConsumePassResult>;
  /** WARMING learners of one source (default: the study sessions). */
  listWarmingLearners(limit: number, exclude?: readonly string[], sourceName?: RuntimeSourceName): Promise<string[]>;
  /**
   * Aggregate projection health: L4 counts / lags / ages plus the backbone backlog of this consumer, overall and per source
   * (`bySource`, keyed by the low-cardinality source name). No identifiers.
   */
  projectionStats(): Promise<Record<string, unknown>>;
  close(): Promise<void>;
}

export function composeReadApiRuntime(parts: ReadApiRuntimeParts): ReadApiRuntime {
  const { l4, backbone } = parts;
  const retry = parts.retry ?? { maxAttempts: 3 };
  const batchSize = parts.batchSize ?? 100;
  const reader = new BackboneReader(backbone, READ_API_CONSUMER_NAME);
  const studySessions = studySessionsSourceBinding();
  const plannerDays = plannerDaysSourceBinding();
  const assessmentExams = assessmentExamsSourceBinding();
  const reviewItems = progressReviewItemsSourceBinding();
  const insights = analyticsInsightsSourceBinding();
  const bound: readonly BoundSource[] = [
    { binding: studySessions, projector: createStudySessionProjector(LEARNER_HOME_PROJECTION) },
    { binding: plannerDays, projector: createPlannerDayProjector(LEARNER_HOME_PROJECTION) },
    { binding: assessmentExams, projector: createAssessmentExamProjector(LEARNER_HOME_PROJECTION) },
    { binding: reviewItems, projector: createProgressReviewItemProjector(LEARNER_HOME_PROJECTION) },
    { binding: insights, projector: createAnalyticsInsightProjector(LEARNER_HOME_PROJECTION) },
  ];

  const eligibilityClient = createMaterializationEligibilityClient({ ...parts.platform });
  const baselineClient = createMigratedBaselineClient({ ...parts.platform });
  const progressPages = createProgressSnapshotClient({ ...parts.progress });
  const plannerPages = createPlannerSnapshotClient({ ...parts.planner });
  const examPages = createExamsSnapshotClient({ ...parts.exams });
  // the review-item snapshot is a second route of the SAME Progress destination: same base URL, same pair credential
  const reviewItemPages = createReviewItemSnapshotClient({ ...parts.progress });
  const insightPages = createInsightsSnapshotClient({ ...parts.analytics });

  // ONE precondition resolver: eligibility and the baseline gate apply to the learner, whatever the source
  const preconditions = createPreconditionResolver({
    eligibility: { check: (userId) => eligibilityClient.resolveMaterializationEligibility(userId) },
    // W4-O: every owner baseline answer also refreshes the learner's cached LearnerHome Preparation scope (§R5.2) — the
    // owner's id as stated, never derived; a proven absence clears it. A failed write fails this resolution (retried later).
    baseline: {
      resolve: async (userId) => {
        const answer = await baselineClient.resolveMigratedBaseline(userId);
        if (answer.outcome === "SUCCESS") await recordLearnerHomePreparation(l4, LEARNER_HOME_PROJECTION, userId, answer.preparationId);
        else if (answer.outcome === "NO_BASELINE") await recordLearnerHomePreparation(l4, LEARNER_HOME_PROJECTION, userId, null);
        return answer;
      },
    },
  });

  const orchestrator = createStudySessionBootstrapOrchestrator({
    preconditions,
    fetcher: createProgressSnapshotFetcher({ client: progressPages }),
    attacher: createL4SnapshotAttacher({
      sql: l4,
      projection: LEARNER_HOME_PROJECTION,
      sourceName: STUDY_SESSIONS_SOURCE_NAME,
      bootstrapMode: studySessions.bootstrapMode,
      retry,
    }),
  });

  const plannerOrchestrator = createSourceBootstrapOrchestrator({
    preconditions,
    fetcher: createPlannerSnapshotFetcher({ client: plannerPages }),
    attacher: createPlannerSnapshotAttacher({
      sql: l4,
      projection: LEARNER_HOME_PROJECTION,
      sourceName: PLANNER_DAYS_SOURCE_NAME,
      bootstrapMode: plannerDays.bootstrapMode,
      retry,
    }),
  });

  const examsOrchestrator = createSourceBootstrapOrchestrator({
    preconditions,
    fetcher: createExamsSnapshotFetcher({ client: examPages }),
    attacher: createExamsSnapshotAttacher({
      sql: l4,
      projection: LEARNER_HOME_PROJECTION,
      sourceName: ASSESSMENT_EXAMS_SOURCE_NAME,
      bootstrapMode: assessmentExams.bootstrapMode,
      retry,
    }),
  });

  const reviewItemsOrchestrator = createSourceBootstrapOrchestrator({
    preconditions,
    fetcher: createReviewItemSnapshotFetcher({ client: reviewItemPages }),
    attacher: createReviewItemSnapshotAttacher({
      sql: l4,
      projection: LEARNER_HOME_PROJECTION,
      sourceName: PROGRESS_REVIEW_ITEMS_SOURCE_NAME,
      bootstrapMode: reviewItems.bootstrapMode,
      retry,
    }),
  });

  const insightsOrchestrator = createSourceBootstrapOrchestrator({
    preconditions,
    fetcher: createInsightsSnapshotFetcher({ client: insightPages }),
    attacher: createInsightsSnapshotAttacher({
      sql: l4,
      projection: LEARNER_HOME_PROJECTION,
      sourceName: ANALYTICS_INSIGHTS_SOURCE_NAME,
      bootstrapMode: insights.bootstrapMode,
      retry,
    }),
  });

  const warming = (sourceName: RuntimeSourceName) => (limit: number, exclude: readonly string[] = []) =>
    listWarmingLearners(l4, { projection: LEARNER_HOME_PROJECTION, sourceName, limit, excludeUserIds: exclude });

  // W4-O scope repair: the same resolution the bootstrap runs, for a learner whose sources are already attached
  const refreshPreparationScope = async (userId: string): Promise<BootstrapDutyOutcome> => {
    const resolution = await preconditions.resolve(userId);
    switch (resolution.status) {
      case "ready":
        return { status: "attached" };
      case "ineligible":
        return { status: "skipped_ineligible" };
      case "no_baseline":
        return { status: "skipped_no_baseline" };
      default:
        return { status: "failed", code: resolution.code };
    }
  };

  const bootstrapTargets: readonly BootstrapTarget[] = [
    { source: STUDY_SESSIONS_SOURCE_NAME, listWarmingLearners: warming(STUDY_SESSIONS_SOURCE_NAME), bootstrapLearner: (userId) => orchestrator.bootstrapLearner({ userId }) },
    { source: PLANNER_DAYS_SOURCE_NAME, listWarmingLearners: warming(PLANNER_DAYS_SOURCE_NAME), bootstrapLearner: (userId) => plannerOrchestrator.bootstrapLearner({ userId }) },
    { source: ASSESSMENT_EXAMS_SOURCE_NAME, listWarmingLearners: warming(ASSESSMENT_EXAMS_SOURCE_NAME), bootstrapLearner: (userId) => examsOrchestrator.bootstrapLearner({ userId }) },
    {
      source: PROGRESS_REVIEW_ITEMS_SOURCE_NAME,
      listWarmingLearners: warming(PROGRESS_REVIEW_ITEMS_SOURCE_NAME),
      bootstrapLearner: (userId) => reviewItemsOrchestrator.bootstrapLearner({ userId }),
    },
    { source: ANALYTICS_INSIGHTS_SOURCE_NAME, listWarmingLearners: warming(ANALYTICS_INSIGHTS_SOURCE_NAME), bootstrapLearner: (userId) => insightsOrchestrator.bootstrapLearner({ userId }) },
    {
      source: PREPARATION_SCOPE_REPAIR_DUTY,
      listWarmingLearners: (limit, exclude) => listLearnersMissingPreparationScope(l4, { projection: LEARNER_HOME_PROJECTION, limit, excludeUserIds: exclude }),
      bootstrapLearner: refreshPreparationScope,
    },
  ];

  async function sourceStats(binding: OrderedSourceBinding): Promise<Record<string, unknown>> {
    const [stats, backlog] = await Promise.all([
      getProjectionStats(l4, { projectionName: LEARNER_HOME_PROJECTION.name, projectionVersion: LEARNER_HOME_PROJECTION.version, sourceName: binding.sourceName }),
      reader.backlog([binding.subscription]),
    ]);
    return { ...stats, backbonePending: backlog.pendingCount, backboneOldestPendingAgeSeconds: backlog.oldestPendingAgeSeconds };
  }

  return {
    l4,
    backbone,
    orchestrator,
    plannerOrchestrator,
    examsOrchestrator,
    reviewItemsOrchestrator,
    insightsOrchestrator,
    bootstrapTargets,
    refreshPreparationScope,
    consume: () => consumeBatchOnce({ reader, l4, projection: LEARNER_HOME_PROJECTION, sources: bound, retry, batchSize }),
    listWarmingLearners: (limit, exclude = [], sourceName = STUDY_SESSIONS_SOURCE_NAME) => warming(sourceName)(limit, exclude),
    projectionStats: async () => {
      const [l4Stats, backlog, ...perSource] = await Promise.all([
        getProjectionStats(l4, { projectionName: LEARNER_HOME_PROJECTION.name, projectionVersion: LEARNER_HOME_PROJECTION.version }),
        reader.backlog(bound.map((s) => s.binding.subscription)),
        ...bound.map((s) => sourceStats(s.binding)),
      ]);
      const bySource = Object.fromEntries(bound.map((s, i) => [s.binding.sourceName, perSource[i]]));
      return { ...l4Stats, backbonePending: backlog.pendingCount, backboneOldestPendingAgeSeconds: backlog.oldestPendingAgeSeconds, bySource };
    },
    async close() {
      await Promise.allSettled([l4.end({ timeout: 3 }), backbone.end({ timeout: 3 })]);
    },
  };
}

/** The runner options for a composed runtime: every duty, each source's bootstrap and the observability hook come from it. */
export function runnerOptionsFor(runtime: ReadApiRuntime, signal: AbortSignal, logger: RunnerLogger): ProjectionRunnerOptions {
  return {
    signal,
    logger,
    consume: runtime.consume,
    bootstrapTargets: runtime.bootstrapTargets,
    projectionStats: runtime.projectionStats,
  };
}

/** Opens the L4 and backbone connections from their (already validated, distinct) URLs and composes the runtime. */
export function createReadApiRuntime(settings: ReadApiRuntimeSettings): ReadApiRuntime {
  const timeouts = { statementTimeoutMs: RUNTIME_STATEMENT_TIMEOUT_MS, lockTimeoutMs: RUNTIME_LOCK_TIMEOUT_MS };
  return composeReadApiRuntime({
    l4: createReadApiDbClient(settings.readApiDatabaseUrl, timeouts),
    backbone: createBackboneClient(settings.eventBackboneDatabaseUrl, timeouts),
    platform: settings.platform,
    progress: settings.progress,
    planner: settings.planner,
    exams: settings.exams,
    analytics: settings.analytics,
    ...(settings.retry === undefined ? {} : { retry: settings.retry }),
    ...(settings.batchSize === undefined ? {} : { batchSize: settings.batchSize }),
  });
}

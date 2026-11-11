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
 * W4-T: the projection VERSION is no longer fixed. Every duty resolves the version the read pointer names
 * (`projection_pointer`): the bootstrap sweep and the scope repair work on the active version, and the consume pass resolves
 * its targets AFTER each fetch — the active version plus, while a rebuild builds it, `v_next` (dual-apply). The per-version
 * wiring (the precondition resolver recording that version's Preparation scope, the five orchestrators and projectors) is
 * built once per version over the SAME owner clients, and the `RebuildProjection` workflow (`runtime.rebuild`) bootstraps
 * learners INTO `v_next` through exactly that wiring. Every one of those writes (consume, dual-apply, bootstrap attach, the
 * Preparation-scope record of the bootstrap and of the scope repair) proves inside its own L4 transaction that its version
 * is still writable (the version write guard, `projection-pointer.ts`), so a duty that resolved a version just before a
 * switch, retire or cancel can never write it afterwards.
 *
 * Everything is configured explicitly from the fail-closed resolvers in `config.ts`; nothing here reads the
 * environment itself. The owner clients stay uncomposed with one another — only this root wires them, through the
 * structural ports of the W4-J components.
 */

import type postgres from "postgres";
import { BackboneReader } from "../backbone/backbone-reader.js";
import { consumeBatchOnce, type BoundSource, type ConsumerFailpoints, type ConsumeTarget } from "../backbone/consumer-batch.js";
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
  type BootstrapOrchestrationResult,
  type PreconditionResolver,
  type SourceBootstrapOrchestrator,
  type StudySessionBootstrapOrchestrator,
} from "../bootstrap/index.js";
import type { AnalyticsSourceConfig, ExamsSourceConfig, PlannerSourceConfig, PlatformSourceConfig, ProgressSourceConfig } from "../config.js";
import { createReadApiDbClient, createBackboneClient } from "../db/client.js";
import { createAnalyticsInsightProjector } from "../projection/analytics-insight-projector.js";
import { ANALYTICS_INSIGHTS_SOURCE_NAME, analyticsInsightsSourceBinding } from "../projection/analytics-insights-source.js";
import { createAssessmentExamProjector } from "../projection/assessment-exam-projector.js";
import { compareLearnerHomeVersions, listLearnersMissingPreparationScope, recordLearnerHomePreparation } from "../projection/learner-home-read-model.js";
import { ASSESSMENT_EXAMS_SOURCE_NAME, assessmentExamsSourceBinding } from "../projection/assessment-exams-source.js";
import type { ProjectionIdentity, RetryPolicy } from "../projection/model.js";
import { getProjectionStats } from "../projection/observability.js";
import type { OrderedSourceBinding } from "../projection/ordered-source.js";
import { createPlannerDayProjector } from "../projection/planner-day-projector.js";
import { PLANNER_DAYS_SOURCE_NAME, plannerDaysSourceBinding } from "../projection/planner-days-source.js";
import { createProgressReviewItemProjector } from "../projection/progress-review-item-projector.js";
import { PROGRESS_REVIEW_ITEMS_SOURCE_NAME, progressReviewItemsSourceBinding } from "../projection/progress-review-items-source.js";
import { readActiveProjectionVersion } from "../projection/projection-pointer.js";
import { createStudySessionProjector } from "../projection/study-session-projector.js";
import { LEARNER_HOME_PROJECTION, STUDY_SESSIONS_SOURCE_NAME, studySessionsSourceBinding } from "../projection/study-session-source.js";
import {
  createProjectionRebuild,
  readLiveProjectionVersions,
  type ProjectionRebuild,
  type RebuildHooks,
  type RebuildSourcePort,
  type RebuildTuning,
} from "../rebuild/projection-rebuild.js";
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
  /** W4-T rebuild tuning (work-list batch, validation sample, optional extra retire delay). */
  readonly rebuild?: RebuildTuning;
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
  /** W4-T rebuild tuning (work-list batch, validation sample, optional extra retire delay). */
  readonly rebuild?: RebuildTuning;
  /** W4-T rebuild test seams. */
  readonly rebuildHooks?: RebuildHooks;
  /** Consume-pass test seams (crash windows, a pass stalled after its target resolution). */
  readonly consumeFailpoints?: ConsumerFailpoints;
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
  /** The study-session historical bootstrap (W4-J), into the ACTIVE version. */
  readonly orchestrator: StudySessionBootstrapOrchestrator;
  /** The planner historical bootstrap (W4-L), into the ACTIVE version. */
  readonly plannerOrchestrator: SourceBootstrapOrchestrator;
  /** The exams historical bootstrap (W4-M), into the ACTIVE version. */
  readonly examsOrchestrator: SourceBootstrapOrchestrator;
  /** The review-item historical bootstrap (W4-N), into the ACTIVE version. */
  readonly reviewItemsOrchestrator: SourceBootstrapOrchestrator;
  /** The insight historical bootstrap (W4-N), into the ACTIVE version. */
  readonly insightsOrchestrator: SourceBootstrapOrchestrator;
  /** One bootstrap duty per SNAPSHOT_REQUIRED source, then the W4-O Preparation-scope repair, for the runner's sweep. */
  readonly bootstrapTargets: readonly BootstrapTarget[];
  /**
   * W4-O: re-resolves ONE attached learner's Preparation scope through the shared precondition resolver (eligibility, then the
   * owner's baseline — whose port records the answer). `attached` = the scope is now recorded; anything else is backed off.
   */
  refreshPreparationScope(userId: string): Promise<BootstrapDutyOutcome>;
  /** One bounded backbone pass over EVERY bound source (W4-T: into the active version and, while built, `v_next`). */
  consume(): Promise<ConsumePassResult>;
  /** WARMING learners of one source (default: the study sessions) at the ACTIVE version. */
  listWarmingLearners(limit: number, exclude?: readonly string[], sourceName?: RuntimeSourceName): Promise<string[]>;
  /**
   * Aggregate projection health of the ACTIVE version: L4 counts / lags / ages plus the backbone backlog of this consumer,
   * overall and per source (`bySource`, keyed by the low-cardinality source name), and the served version. No identifiers.
   */
  projectionStats(): Promise<Record<string, unknown>>;
  /** W4-T: the `RebuildProjection` workflow of the LearnerHome projection (start / run / switch / cancel / retire / status). */
  readonly rebuild: ProjectionRebuild;
  close(): Promise<void>;
}

/**
 * Everything bound to ONE projection version: its precondition resolver (recording that version's Preparation scope), its five
 * orchestrators and its five projectors — all over the runtime's one set of owner clients.
 */
interface VersionWiring {
  readonly projection: ProjectionIdentity;
  readonly preconditions: PreconditionResolver;
  readonly orchestrator: StudySessionBootstrapOrchestrator;
  readonly plannerOrchestrator: SourceBootstrapOrchestrator;
  readonly examsOrchestrator: SourceBootstrapOrchestrator;
  readonly reviewItemsOrchestrator: SourceBootstrapOrchestrator;
  readonly insightsOrchestrator: SourceBootstrapOrchestrator;
  readonly bound: readonly BoundSource[];
  bootstrapSource(source: RuntimeSourceName, userId: string): Promise<BootstrapOrchestrationResult>;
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

  const eligibilityClient = createMaterializationEligibilityClient({ ...parts.platform });
  const baselineClient = createMigratedBaselineClient({ ...parts.platform });
  const progressPages = createProgressSnapshotClient({ ...parts.progress });
  const plannerPages = createPlannerSnapshotClient({ ...parts.planner });
  const examPages = createExamsSnapshotClient({ ...parts.exams });
  // the review-item snapshot is a second route of the SAME Progress destination: same base URL, same pair credential
  const reviewItemPages = createReviewItemSnapshotClient({ ...parts.progress });
  const insightPages = createInsightsSnapshotClient({ ...parts.analytics });

  function wireVersion(projection: ProjectionIdentity): VersionWiring {
    // ONE precondition resolver per version: eligibility and the baseline gate apply to the learner, whatever the source
    const preconditions = createPreconditionResolver({
      eligibility: { check: (userId) => eligibilityClient.resolveMaterializationEligibility(userId) },
      // W4-O: every owner baseline answer also refreshes the learner's cached LearnerHome Preparation scope (§R5.2) — the
      // owner's id as stated, never derived; a proven absence clears it. A failed write fails this resolution (retried later).
      // W4-T: the scope is recorded at THIS wiring's version (a rebuild records v_next's scope while it bootstraps v_next).
      baseline: {
        resolve: async (userId) => {
          const answer = await baselineClient.resolveMigratedBaseline(userId);
          if (answer.outcome === "SUCCESS") await recordLearnerHomePreparation(l4, projection, userId, answer.preparationId);
          else if (answer.outcome === "NO_BASELINE") await recordLearnerHomePreparation(l4, projection, userId, null);
          return answer;
        },
      },
    });

    const orchestrator = createStudySessionBootstrapOrchestrator({
      preconditions,
      fetcher: createProgressSnapshotFetcher({ client: progressPages }),
      attacher: createL4SnapshotAttacher({ sql: l4, projection, sourceName: STUDY_SESSIONS_SOURCE_NAME, bootstrapMode: studySessions.bootstrapMode, retry }),
    });
    const plannerOrchestrator = createSourceBootstrapOrchestrator({
      preconditions,
      fetcher: createPlannerSnapshotFetcher({ client: plannerPages }),
      attacher: createPlannerSnapshotAttacher({ sql: l4, projection, sourceName: PLANNER_DAYS_SOURCE_NAME, bootstrapMode: plannerDays.bootstrapMode, retry }),
    });
    const examsOrchestrator = createSourceBootstrapOrchestrator({
      preconditions,
      fetcher: createExamsSnapshotFetcher({ client: examPages }),
      attacher: createExamsSnapshotAttacher({ sql: l4, projection, sourceName: ASSESSMENT_EXAMS_SOURCE_NAME, bootstrapMode: assessmentExams.bootstrapMode, retry }),
    });
    const reviewItemsOrchestrator = createSourceBootstrapOrchestrator({
      preconditions,
      fetcher: createReviewItemSnapshotFetcher({ client: reviewItemPages }),
      attacher: createReviewItemSnapshotAttacher({ sql: l4, projection, sourceName: PROGRESS_REVIEW_ITEMS_SOURCE_NAME, bootstrapMode: reviewItems.bootstrapMode, retry }),
    });
    const insightsOrchestrator = createSourceBootstrapOrchestrator({
      preconditions,
      fetcher: createInsightsSnapshotFetcher({ client: insightPages }),
      attacher: createInsightsSnapshotAttacher({ sql: l4, projection, sourceName: ANALYTICS_INSIGHTS_SOURCE_NAME, bootstrapMode: insights.bootstrapMode, retry }),
    });
    const bySource: Readonly<Record<RuntimeSourceName, SourceBootstrapOrchestrator>> = {
      [STUDY_SESSIONS_SOURCE_NAME]: orchestrator,
      [PLANNER_DAYS_SOURCE_NAME]: plannerOrchestrator,
      [ASSESSMENT_EXAMS_SOURCE_NAME]: examsOrchestrator,
      [PROGRESS_REVIEW_ITEMS_SOURCE_NAME]: reviewItemsOrchestrator,
      [ANALYTICS_INSIGHTS_SOURCE_NAME]: insightsOrchestrator,
    };
    return {
      projection,
      preconditions,
      orchestrator,
      plannerOrchestrator,
      examsOrchestrator,
      reviewItemsOrchestrator,
      insightsOrchestrator,
      bound: [
        { binding: studySessions, projector: createStudySessionProjector(projection) },
        { binding: plannerDays, projector: createPlannerDayProjector(projection) },
        { binding: assessmentExams, projector: createAssessmentExamProjector(projection) },
        { binding: reviewItems, projector: createProgressReviewItemProjector(projection) },
        { binding: insights, projector: createAnalyticsInsightProjector(projection) },
      ],
      bootstrapSource: (source, userId) => bySource[source].bootstrapLearner({ userId }),
    };
  }

  // the wiring of each version is built once (the owner clients are shared by every version)
  const wiringByVersion = new Map<number, VersionWiring>();
  const wiringAt = (version: number): VersionWiring => {
    const known = wiringByVersion.get(version);
    if (known) return known;
    const wiring = wireVersion({ name: LEARNER_HOME_PROJECTION.name, version });
    wiringByVersion.set(version, wiring);
    return wiring;
  };
  /** W4-T: the version the read pointer names, read at the moment a duty needs it. */
  const activeProjection = async (): Promise<ProjectionIdentity> => ({
    name: LEARNER_HOME_PROJECTION.name,
    version: await readActiveProjectionVersion(l4, LEARNER_HOME_PROJECTION.name, LEARNER_HOME_PROJECTION.version),
  });
  const active = async (): Promise<VersionWiring> => wiringAt((await activeProjection()).version);

  // the public orchestrators bootstrap into the ACTIVE version
  const orchestrator: StudySessionBootstrapOrchestrator = { bootstrapLearner: async (request) => (await active()).orchestrator.bootstrapLearner(request) };
  const plannerOrchestrator: SourceBootstrapOrchestrator = { bootstrapLearner: async (request) => (await active()).plannerOrchestrator.bootstrapLearner(request) };
  const examsOrchestrator: SourceBootstrapOrchestrator = { bootstrapLearner: async (request) => (await active()).examsOrchestrator.bootstrapLearner(request) };
  const reviewItemsOrchestrator: SourceBootstrapOrchestrator = {
    bootstrapLearner: async (request) => (await active()).reviewItemsOrchestrator.bootstrapLearner(request),
  };
  const insightsOrchestrator: SourceBootstrapOrchestrator = { bootstrapLearner: async (request) => (await active()).insightsOrchestrator.bootstrapLearner(request) };

  const warming = (sourceName: RuntimeSourceName) => async (limit: number, exclude: readonly string[] = []) =>
    listWarmingLearners(l4, { projection: await activeProjection(), sourceName, limit, excludeUserIds: exclude });

  // W4-O scope repair: the same resolution the bootstrap runs, for a learner whose sources are already attached
  const refreshPreparationScope = async (userId: string): Promise<BootstrapDutyOutcome> => {
    const { preconditions } = await active();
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
      listWarmingLearners: async (limit, exclude) => listLearnersMissingPreparationScope(l4, { projection: await activeProjection(), limit, excludeUserIds: exclude }),
      bootstrapLearner: refreshPreparationScope,
    },
  ];

  // W4-T dual-apply: the consume pass's targets, resolved AFTER each fetch — the active version, plus v_next while it is built
  const consumeTargets = async (): Promise<readonly ConsumeTarget[]> => {
    const live = await readLiveProjectionVersions(l4, LEARNER_HOME_PROJECTION.name, LEARNER_HOME_PROJECTION.version);
    const versions = live.building === null ? [live.active] : [live.active, live.building];
    return versions.map((version) => {
      const wiring = wiringAt(version);
      return { projection: wiring.projection, sources: wiring.bound };
    });
  };

  const rebuild = createProjectionRebuild({
    sql: l4,
    projectionName: LEARNER_HOME_PROJECTION.name,
    initialVersion: LEARNER_HOME_PROJECTION.version,
    sources: RUNTIME_SOURCE_NAMES,
    sourcesAt: (version): readonly RebuildSourcePort[] => {
      const wiring = wiringAt(version);
      return RUNTIME_SOURCE_NAMES.map((source) => ({ source, bootstrapLearner: (userId: string) => wiring.bootstrapSource(source, userId) }));
    },
    compareLearner: (userId, fromVersion, toVersion, now) => compareLearnerHomeVersions(l4, userId, fromVersion, toVersion, now),
    ...(parts.rebuild === undefined ? {} : { tuning: parts.rebuild }),
    ...(parts.rebuildHooks === undefined ? {} : { hooks: parts.rebuildHooks }),
  });

  async function sourceStats(projection: ProjectionIdentity, binding: OrderedSourceBinding): Promise<Record<string, unknown>> {
    const [stats, backlog] = await Promise.all([
      getProjectionStats(l4, { projectionName: projection.name, projectionVersion: projection.version, sourceName: binding.sourceName }),
      reader.backlog([binding.subscription]),
    ]);
    return { ...stats, backbonePending: backlog.pendingCount, backboneOldestPendingAgeSeconds: backlog.oldestPendingAgeSeconds };
  }

  // the fetch filter: every version binds the same five subscriptions
  const subscriptionSources = wiringAt(LEARNER_HOME_PROJECTION.version).bound;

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
    consume: () =>
      consumeBatchOnce({
        reader,
        l4,
        projection: LEARNER_HOME_PROJECTION,
        sources: subscriptionSources,
        resolveTargets: consumeTargets,
        retry,
        batchSize,
        ...(parts.consumeFailpoints === undefined ? {} : { failpoints: parts.consumeFailpoints }),
      }),
    listWarmingLearners: (limit, exclude = [], sourceName = STUDY_SESSIONS_SOURCE_NAME) => warming(sourceName)(limit, exclude),
    projectionStats: async () => {
      const projection = await activeProjection();
      const bound = wiringAt(projection.version).bound;
      const [l4Stats, backlog, ...perSource] = await Promise.all([
        getProjectionStats(l4, { projectionName: projection.name, projectionVersion: projection.version }),
        reader.backlog(bound.map((s) => s.binding.subscription)),
        ...bound.map((s) => sourceStats(projection, s.binding)),
      ]);
      const bySource = Object.fromEntries(bound.map((s, i) => [s.binding.sourceName, perSource[i]]));
      return {
        ...l4Stats,
        projectionVersion: projection.version,
        backbonePending: backlog.pendingCount,
        backboneOldestPendingAgeSeconds: backlog.oldestPendingAgeSeconds,
        bySource,
      };
    },
    rebuild,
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
    ...(settings.rebuild === undefined ? {} : { rebuild: settings.rebuild }),
  });
}

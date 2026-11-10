/**
 * @fileoverview W4-K — the Read API composition root: the ONE place that binds the real backbone, the L4 store, the
 * Progress study-session source and the three owner clients into a runnable projection.
 *
 * Everything is configured explicitly from the fail-closed resolvers in `config.ts`; nothing here reads the
 * environment itself. The owner clients stay uncomposed with one another — only this root wires them, through the
 * structural ports of the W4-J components.
 */

import type postgres from "postgres";
import { BackboneReader } from "../backbone/backbone-reader.js";
import { consumeBatchOnce } from "../backbone/consumer-batch.js";
import {
  createL4SnapshotAttacher,
  createPreconditionResolver,
  createProgressSnapshotFetcher,
  createStudySessionBootstrapOrchestrator,
  type StudySessionBootstrapOrchestrator,
} from "../bootstrap/index.js";
import type { PlatformSourceConfig, ProgressSourceConfig } from "../config.js";
import { createReadApiDbClient, createBackboneClient } from "../db/client.js";
import type { RetryPolicy } from "../projection/model.js";
import { getProjectionStats } from "../projection/observability.js";
import { createStudySessionProjector } from "../projection/study-session-projector.js";
import { LEARNER_HOME_PROJECTION, STUDY_SESSIONS_SOURCE_NAME, studySessionsSourceBinding } from "../projection/study-session-source.js";
import { createMaterializationEligibilityClient } from "../sources/account-materialization-client.js";
import { createMigratedBaselineClient } from "../sources/preparation-baseline-client.js";
import { createProgressSnapshotClient } from "../sources/progress-snapshot-client.js";
import type { ConsumePassResult, ProjectionRunnerOptions, RunnerLogger } from "./projection-runner.js";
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
  readonly retry?: RetryPolicy;
  readonly batchSize?: number;
}

export interface ReadApiRuntime {
  readonly l4: postgres.Sql;
  readonly backbone: postgres.Sql;
  readonly orchestrator: StudySessionBootstrapOrchestrator;
  consume(): Promise<ConsumePassResult>;
  listWarmingLearners(limit: number, exclude?: readonly string[]): Promise<string[]>;
  /** Aggregate projection health: L4 counts / lags / ages plus the backbone backlog of this consumer (no identifiers). */
  projectionStats(): Promise<Record<string, unknown>>;
  close(): Promise<void>;
}

export function composeReadApiRuntime(parts: ReadApiRuntimeParts): ReadApiRuntime {
  const { l4, backbone } = parts;
  const retry = parts.retry ?? { maxAttempts: 3 };
  const batchSize = parts.batchSize ?? 100;
  const reader = new BackboneReader(backbone, READ_API_CONSUMER_NAME);
  const binding = studySessionsSourceBinding();
  const projector = createStudySessionProjector(LEARNER_HOME_PROJECTION);

  const eligibilityClient = createMaterializationEligibilityClient({ ...parts.platform });
  const baselineClient = createMigratedBaselineClient({ ...parts.platform });
  const pageClient = createProgressSnapshotClient({ ...parts.progress });

  const orchestrator = createStudySessionBootstrapOrchestrator({
    preconditions: createPreconditionResolver({
      eligibility: { check: (userId) => eligibilityClient.resolveMaterializationEligibility(userId) },
      baseline: { resolve: (userId) => baselineClient.resolveMigratedBaseline(userId) },
    }),
    fetcher: createProgressSnapshotFetcher({ client: pageClient }),
    attacher: createL4SnapshotAttacher({
      sql: l4,
      projection: LEARNER_HOME_PROJECTION,
      sourceName: STUDY_SESSIONS_SOURCE_NAME,
      bootstrapMode: binding.bootstrapMode,
      retry,
    }),
  });

  return {
    l4,
    backbone,
    orchestrator,
    consume: () => consumeBatchOnce({ reader, l4, projection: LEARNER_HOME_PROJECTION, sources: [{ binding, projector }], retry, batchSize }),
    listWarmingLearners: (limit, exclude = []) =>
      listWarmingLearners(l4, { projection: LEARNER_HOME_PROJECTION, sourceName: STUDY_SESSIONS_SOURCE_NAME, limit, excludeUserIds: exclude }),
    projectionStats: async () => {
      const [l4Stats, backlog] = await Promise.all([
        getProjectionStats(l4, { projectionName: LEARNER_HOME_PROJECTION.name, projectionVersion: LEARNER_HOME_PROJECTION.version }),
        reader.backlog([binding.subscription]),
      ]);
      return { ...l4Stats, backbonePending: backlog.pendingCount, backboneOldestPendingAgeSeconds: backlog.oldestPendingAgeSeconds };
    },
    async close() {
      await Promise.allSettled([l4.end({ timeout: 3 }), backbone.end({ timeout: 3 })]);
    },
  };
}

/** The runner options for a composed runtime: every duty and the observability hook come from the runtime itself. */
export function runnerOptionsFor(runtime: ReadApiRuntime, signal: AbortSignal, logger: RunnerLogger): ProjectionRunnerOptions {
  return {
    signal,
    logger,
    consume: runtime.consume,
    listWarmingLearners: (limit, exclude) => runtime.listWarmingLearners(limit, exclude),
    bootstrapLearner: (userId) => runtime.orchestrator.bootstrapLearner({ userId }),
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
    ...(settings.retry === undefined ? {} : { retry: settings.retry }),
    ...(settings.batchSize === undefined ? {} : { batchSize: settings.batchSize }),
  });
}

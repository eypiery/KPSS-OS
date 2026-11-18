/**
 * @fileoverview W7-T — the SECOND relay target of progress-api: the five Learning facts (`learning_fact_stream`, T4)
 * from `domain_outbox` into the platform event backbone (`platform_event_backbone`, the table every Spring consumer
 * reads by `(append_xid, event_id)` below `pg_snapshot_xmin`). WAVE7_EXECUTION_BRIEF §2 T5, §4 W7-T. OFF by default:
 * {@link runPlatformRelayIfEnabled} opens no connection unless `platform-relay-config.ts` says enabled.
 *
 *  - EXACT type list ({@link PLATFORM_RELAY_EVENT_TYPES}): `topic.progress.changed`, `wrong.answer.changed`,
 *    `sr.review.recorded`, `study.session.state.changed`, `sr.item.state.changed` — never `study.session.*` v1/v2 or
 *    `review.item.changed`.
 *  - Delivery tracking = `domain_outbox_platform_delivery(event_id PK, delivered_at)` and an ANTI-JOIN on
 *    `domain_outbox.event_id`: no cursor, so an outbox row that commits late (after a later one was delivered) is still
 *    picked up by the next pass. The Node relay's `processed_at` / `attempt_count` / `last_error` are never touched.
 *  - Each pass publishes at most {@link PLATFORM_BACKBONE_MAX_TRANSACTION_ENVELOPES} (500) envelopes in ONE platform
 *    transaction (committed before the next pass starts), so an `importBackup` of thousands of facts reaches the
 *    backbone as consecutive transactions of <= 500 rows (the Spring reader fails closed above 500).
 *  - Publish BEFORE mark (at-least-once): the delivery rows are written only after the platform transaction committed;
 *    a crash between the two re-publishes next pass as ALREADY_PRESENT.
 *  - Every row passes the Progress source-authority fence (`checkProgressSourceRow`, the concrete v1 contract + the
 *    aggregate identity rule) and the 8 192-byte bound before it is published. A rejected row, or one whose `event_id`
 *    the backbone already holds with a DIFFERENT canonical envelope (CONFLICT), is never delivered: it stays undelivered
 *    and is reported every pass (fail closed, no overwrite, no skip-and-forget).
 *  - Single-flight: one transaction-scoped advisory lock on the Progress database; a second relay pass returns `busy`.
 *  - The stored `domain_outbox.envelope` is read tolerantly: a jsonb OBJECT (current writers) or a legacy jsonb STRING
 *    scalar holding the JSON text (pre-F-JSONB writers on real PostgreSQL) are both accepted.
 */

import type postgres from "postgres";
import type { StructuredLogger } from "@kpss/service-core";
import {
  SR_ITEM_STATE_CHANGED_EVENT_TYPE,
  SR_REVIEW_RECORDED_EVENT_TYPE,
  STUDY_SESSION_STATE_CHANGED_EVENT_TYPE,
  TOPIC_PROGRESS_CHANGED_EVENT_TYPE,
  WRONG_ANSWER_CHANGED_EVENT_TYPE,
} from "@kpss/contracts";
import type { OutboxRow } from "./progress-outbox-store.js";
import { checkProgressSourceRow } from "./progress-source-contract.js";
import {
  PLATFORM_BACKBONE_MAX_TRANSACTION_ENVELOPES,
  PlatformEnvelopeRejectedError,
  preparePlatformEnvelope,
  publishPlatformTransaction,
  type PlatformPublishableEnvelope,
} from "./platform-backbone-publisher.js";
import type { PlatformRelayConfig } from "./platform-relay-config.js";
import { clampSourceLockTimeoutMs, clampSourceStatementTimeoutMs } from "./source-query.js";

/** The exact five `learning_fact_stream` types this relay publishes (T4), sorted. Nothing else ever crosses. */
export const PLATFORM_RELAY_EVENT_TYPES: readonly string[] = Object.freeze(
  [
    SR_ITEM_STATE_CHANGED_EVENT_TYPE,
    SR_REVIEW_RECORDED_EVENT_TYPE,
    STUDY_SESSION_STATE_CHANGED_EVENT_TYPE,
    TOPIC_PROGRESS_CHANGED_EVENT_TYPE,
    WRONG_ANSWER_CHANGED_EVENT_TYPE,
  ].sort(),
);

/** The single-flight advisory-lock name (hashed by PostgreSQL `hashtextextended`). */
export const PLATFORM_RELAY_LOCK_NAME = "kpss.progress-api.platform-outbox-relay";

export interface PlatformRelayFailure {
  readonly eventId: string;
  readonly reason: string;
}

export interface PlatformRelayDrainResult {
  /** Another relay pass holds the single-flight lock; nothing was read or published. */
  busy: boolean;
  /** Undelivered rows of the five types read this pass (<= the batch size). */
  selected: number;
  published: number;
  alreadyPresent: number;
  /** Rows marked delivered this pass (published + alreadyPresent). */
  delivered: number;
  /** Rows refused before publishing (source-authority fence, size bound, no canonical form). */
  rejected: number;
  /** Rows whose event id the backbone holds with a DIFFERENT canonical envelope. */
  conflicts: number;
  /** Platform transactions committed this pass (0 or 1). */
  platformTransactions: number;
  failures: PlatformRelayFailure[];
}

export interface PlatformRelayDrainOptions {
  /** Rows per pass = envelopes per platform transaction. Default and maximum 500. */
  batchSize?: number;
  /** Transaction-local `statement_timeout` (ms) on both transactions (worker safety). Default 5000, clamped. */
  statementTimeoutMs?: number;
  /** Transaction-local `lock_timeout` (ms) on both transactions (worker safety). Default 2000, clamped. */
  lockTimeoutMs?: number;
}

const EMPTY = (): PlatformRelayDrainResult => ({
  busy: false,
  selected: 0,
  published: 0,
  alreadyPresent: 0,
  delivered: 0,
  rejected: 0,
  conflicts: 0,
  platformTransactions: 0,
  failures: [],
});

export function clampPlatformBatchSize(n: number | undefined): number {
  if (n === undefined || !Number.isFinite(n) || n < 1) return PLATFORM_BACKBONE_MAX_TRANSACTION_ENVELOPES;
  return Math.min(Math.trunc(n), PLATFORM_BACKBONE_MAX_TRANSACTION_ENVELOPES);
}

/** A stored `domain_outbox.envelope`: a jsonb object, or a legacy jsonb string scalar holding the JSON text. */
export function parseStoredEnvelope(raw: unknown): unknown {
  if (typeof raw === "string") {
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }
  return raw;
}

/** Resolve after `ms`, or at once when `signal` aborts (no import of the Node relay runner: no module cycle). */
function abortableSleep(ms: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted || ms <= 0) return Promise.resolve();
  return new Promise((resolve) => {
    const finish = () => {
      clearTimeout(timer);
      signal.removeEventListener("abort", finish);
      resolve();
    };
    const timer = setTimeout(finish, ms);
    signal.addEventListener("abort", finish, { once: true });
  });
}

function toIso(value: unknown): string {
  return value instanceof Date ? value.toISOString() : new Date(String(value)).toISOString();
}

/**
 * ONE bounded pass: read up to `batchSize` undelivered rows of the five types (anti-join), fence them, publish the
 * accepted ones in ONE platform transaction, then record their delivery. Resolves with the pass counters; rejects (and
 * records nothing) on a database error.
 */
export async function platformRelayDrainOnce(
  progressSql: postgres.Sql,
  platformSql: postgres.Sql,
  options: PlatformRelayDrainOptions = {},
): Promise<PlatformRelayDrainResult> {
  const batchSize = clampPlatformBatchSize(options.batchSize);
  const statementTimeoutMs = clampSourceStatementTimeoutMs(options.statementTimeoutMs);
  const lockTimeoutMs = clampSourceLockTimeoutMs(options.lockTimeoutMs);
  const [t0, t1, t2, t3, t4] = PLATFORM_RELAY_EVENT_TYPES;

  const result = await progressSql.begin(async (tx) => {
    await tx`
      SELECT set_config('statement_timeout', ${String(statementTimeoutMs)}, true),
             set_config('lock_timeout', ${String(lockTimeoutMs)}, true)
    `;
    const [lock] = await tx<{ locked: boolean }[]>`
      SELECT pg_try_advisory_xact_lock(hashtextextended(${PLATFORM_RELAY_LOCK_NAME}, 0)) AS locked
    `;
    const out = EMPTY();
    if (!lock?.locked) {
      out.busy = true;
      return out;
    }

    // Ordered for contiguous per-learner runs: one import (one transaction, one created_at) reaches the backbone in
    // aggregate-version order, so a 500-row cut splits it into consecutive prefixes. A legacy string-scalar row has no
    // readable version in SQL and sorts last within its learner (the Spring shadow holds a transient gap, T5).
    const rows = await tx<Record<string, unknown>[]>`
      SELECT o.event_id::text AS event_id, o.event_type, o.contract_version, o.aggregate_type, o.aggregate_id,
             o.envelope, o.created_at, o.attempt_count
      FROM domain_outbox o
      WHERE o.event_type IN (${t0}, ${t1}, ${t2}, ${t3}, ${t4})
        AND NOT EXISTS (SELECT 1 FROM domain_outbox_platform_delivery d WHERE d.event_id = o.event_id)
      ORDER BY o.created_at, o.aggregate_id,
               CASE WHEN jsonb_typeof(o.envelope -> 'aggregateVersion') = 'number'
                    THEN (o.envelope ->> 'aggregateVersion')::numeric END NULLS LAST,
               o.event_id
      LIMIT ${batchSize}
    `;
    out.selected = rows.length;
    if (rows.length === 0) return out;

    const accepted: PlatformPublishableEnvelope[] = [];
    for (const r of rows) {
      const row: OutboxRow = {
        eventId: String(r.event_id),
        eventType: String(r.event_type),
        contractVersion: String(r.contract_version),
        aggregateType: String(r.aggregate_type),
        aggregateId: String(r.aggregate_id),
        envelope: parseStoredEnvelope(r.envelope),
        createdAt: toIso(r.created_at),
        attemptCount: Number(r.attempt_count ?? 0),
      };
      if (!PLATFORM_RELAY_EVENT_TYPES.includes(row.eventType)) {
        out.rejected += 1;
        out.failures.push({ eventId: row.eventId, reason: `type ${row.eventType} is not relayed to the platform backbone` });
        continue;
      }
      const check = checkProgressSourceRow(row);
      if (!check.ok) {
        out.rejected += 1;
        out.failures.push({ eventId: row.eventId, reason: `source-authority: ${check.reason}` });
        continue;
      }
      const envelope = row.envelope as PlatformPublishableEnvelope;
      try {
        preparePlatformEnvelope(envelope);
      } catch (err) {
        if (!(err instanceof PlatformEnvelopeRejectedError)) throw err;
        out.rejected += 1;
        out.failures.push({ eventId: row.eventId, reason: err.reason });
        continue;
      }
      accepted.push(envelope);
    }
    if (accepted.length === 0) return out;

    const published = await publishPlatformTransaction(platformSql, accepted, { statementTimeoutMs, lockTimeoutMs });
    out.platformTransactions = 1;
    const deliveredIds: string[] = [];
    for (const { eventId, outcome } of published.outcomes) {
      if (outcome === "CONFLICT") {
        out.conflicts += 1;
        out.failures.push({ eventId, reason: "CONFLICT: the platform backbone holds a different envelope under this event id" });
        continue;
      }
      if (outcome === "PUBLISHED") out.published += 1;
      else out.alreadyPresent += 1;
      deliveredIds.push(eventId);
    }
    if (deliveredIds.length > 0) {
      await tx`
        INSERT INTO domain_outbox_platform_delivery (event_id, delivered_at)
        SELECT ids.id::uuid, NOW() FROM jsonb_array_elements_text(${tx.json(deliveredIds)}::jsonb) AS ids(id)
        ON CONFLICT (event_id) DO NOTHING
      `;
    }
    out.delivered = deliveredIds.length;
    return out;
  });
  return result as PlatformRelayDrainResult;
}

export interface PlatformRelayRunnerOptions extends PlatformRelayDrainOptions {
  signal: AbortSignal;
  /** Sleep after a pass that found nothing (or was busy). Default 1000 ms. */
  idleSleepMs?: number;
  /** Sleep after a pass that threw, or that delivered nothing while rows were waiting. Default 2000 ms. */
  failureSleepMs?: number;
  logger?: Pick<StructuredLogger, "info" | "warn" | "error">;
  /** Test hook — invoked once per completed pass. */
  onBatch?: (result: PlatformRelayDrainResult) => void;
}

export interface PlatformRelayRunSummary {
  passes: number;
  published: number;
  alreadyPresent: number;
  rejected: number;
  conflicts: number;
}

/**
 * Consecutive thrown passes after which the loop reports `platform_relay_stalled` (and again on every further
 * multiple). Known stop condition (WAVE7 §7, W7-T T-8): the anti-join read has no index serving it and nothing prunes
 * delivered rows at runtime, so its cost grows with the whole `domain_outbox` history; at volume every pass hits the
 * clamped `statement_timeout` and the relay makes no progress. This makes that state a distinct, countable signal. It
 * does NOT exit the worker (that would also stop the Node relay); the fix is the lead's (index + runtime prune).
 */
export const PLATFORM_RELAY_STALL_AFTER_FAILURES = 5;

/** PostgreSQL `query_canceled` (57014): what a `statement_timeout` raises. */
function isStatementTimeout(err: unknown): boolean {
  return typeof err === "object" && err !== null && (err as { code?: unknown }).code === "57014";
}

/** Runs passes until `signal` aborts; bounded sleeps, no busy spin. A thrown pass is logged and retried. */
export async function runPlatformRelayLoop(
  progressSql: postgres.Sql,
  platformSql: postgres.Sql,
  options: PlatformRelayRunnerOptions,
): Promise<PlatformRelayRunSummary> {
  const { signal, logger, onBatch } = options;
  const idleSleepMs = options.idleSleepMs ?? 1000;
  const failureSleepMs = options.failureSleepMs ?? 2000;
  const summary: PlatformRelayRunSummary = { passes: 0, published: 0, alreadyPresent: 0, rejected: 0, conflicts: 0 };
  let consecutiveFailures = 0;

  while (!signal.aborted) {
    let result: PlatformRelayDrainResult;
    try {
      result = await platformRelayDrainOnce(progressSql, platformSql, options);
    } catch (err) {
      consecutiveFailures += 1;
      const statementTimeout = isStatementTimeout(err);
      logger?.error("platform_relay_pass_error", err, { failureSleepMs, consecutiveFailures, statementTimeout });
      if (consecutiveFailures % PLATFORM_RELAY_STALL_AFTER_FAILURES === 0) {
        logger?.error("platform_relay_stalled", err, { consecutiveFailures, statementTimeout });
      }
      await abortableSleep(failureSleepMs, signal);
      continue;
    }
    consecutiveFailures = 0;
    summary.passes += 1;
    summary.published += result.published;
    summary.alreadyPresent += result.alreadyPresent;
    summary.rejected += result.rejected;
    summary.conflicts += result.conflicts;
    onBatch?.(result);

    if (result.failures.length > 0) {
      logger?.warn("platform_relay_rows_not_delivered", {
        rejected: result.rejected,
        conflicts: result.conflicts,
        eventIds: result.failures.map((f) => f.eventId).slice(0, 20).join(","),
      });
    }
    if (result.busy || result.selected === 0) {
      await abortableSleep(idleSleepMs, signal);
    } else if (result.delivered === 0 || result.failures.length > 0) {
      await abortableSleep(failureSleepMs, signal);
    } else {
      logger?.info("platform_relay_pass_delivered", { delivered: result.delivered, published: result.published });
    }
  }
  return summary;
}

/** Fails closed unless the platform backbone table exists with the columns this relay writes and the reader orders by. */
export async function assertPlatformBackboneProvisioned(platformSql: postgres.Sql): Promise<void> {
  const [row] = await platformSql<{ n: number }[]>`
    SELECT count(*)::int AS n FROM information_schema.columns
    WHERE table_schema = current_schema() AND table_name = 'platform_event_backbone'
      AND column_name IN ('event_id', 'event_type', 'canonical_envelope', 'envelope', 'append_xid')
  `;
  if (Number(row?.n ?? 0) !== 5) {
    throw new Error(
      "platform relay: platform_event_backbone is not provisioned on the platform backbone database (the Spring foundation provisions it)",
    );
  }
}

export interface PlatformRelayStartDeps {
  progressSql: postgres.Sql;
  /** Opens the platform backbone client. Called ONLY when the relay is enabled. */
  connect: (platformBackboneDatabaseUrl: string) => postgres.Sql;
  signal: AbortSignal;
  logger?: Pick<StructuredLogger, "info" | "warn" | "error">;
  loop?: Omit<PlatformRelayRunnerOptions, "signal" | "logger">;
}

/**
 * The relay worker's entry: disabled → resolves `null` at once, opening NO connection and writing nothing (§3.6).
 * Enabled → connects, checks the backbone table, runs the loop until `signal` aborts and closes its client.
 */
export async function runPlatformRelayIfEnabled(
  config: PlatformRelayConfig,
  deps: PlatformRelayStartDeps,
): Promise<PlatformRelayRunSummary | null> {
  if (!config.enabled) return null;
  const platformSql = deps.connect(config.platformBackboneDatabaseUrl);
  try {
    await assertPlatformBackboneProvisioned(platformSql);
    deps.logger?.info("platform_relay_started", { types: PLATFORM_RELAY_EVENT_TYPES.join(",") });
    return await runPlatformRelayLoop(deps.progressSql, platformSql, { ...deps.loop, signal: deps.signal, logger: deps.logger });
  } finally {
    await platformSql.end({ timeout: 3 });
  }
}

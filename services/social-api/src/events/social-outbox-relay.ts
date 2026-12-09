/**
 * @fileoverview W11-R — the social-api relay: `social_outbox` (written by W11-S inside the follow / like / comment
 * transaction) → `platform_event_backbone` (WAVE11_EXECUTION_BRIEF §4 W11-R, D-W11-2, D-W11-10). OFF by default:
 * {@link runSocialRelayIfEnabled} opens no connection unless `platform-relay-config.ts` says enabled.
 *
 * Copied (not extracted) from W7-T's `services/progress-api/src/events/platform-outbox-relay.ts`, with the claim shape
 * this outbox was built for (`published_at` + `idx_social_outbox_unpublished`):
 *
 *  - CLAIM: one social-DB transaction selects up to {@link PLATFORM_BACKBONE_MAX_TRANSACTION_ENVELOPES} (500)
 *    unpublished rows ordered by `(created_at, id)` `FOR UPDATE SKIP LOCKED` (a concurrent relay skips them, never
 *    double-claims).
 *  - FENCE: every row must hold a valid `notification.created` v1 envelope (W11-C validator + aggregate identity)
 *    whose `eventId` equals the row's `event_id`, within the 8 192-byte bound. A rejected row is never published: it
 *    stays unpublished and is reported every pass (fail closed, never skip-and-forget).
 *  - PUBLISH: the accepted envelopes go out in ONE platform transaction (`ON CONFLICT (event_id) DO NOTHING` +
 *    canonical read-back: PUBLISHED / ALREADY_PRESENT / CONFLICT).
 *  - MARK (publish BEFORE mark, at-least-once): `published_at` is set only after the platform transaction committed,
 *    in the claim transaction. A crash between the two leaves the rows unpublished; the next pass gets
 *    ALREADY_PRESENT and marks them. A CONFLICT row is never marked.
 *  - The stored `social_outbox.envelope` is read tolerantly: a jsonb OBJECT or a jsonb STRING scalar holding the JSON text.
 */

import type postgres from "postgres";
import {
  NOTIFICATION_CREATED_EVENT_TYPE,
  hasNotificationCreatedAggregateIdentity,
  validateNotificationCreatedV1Event,
} from "@kpss/contracts";
import {
  PLATFORM_BACKBONE_MAX_TRANSACTION_ENVELOPES,
  PlatformEnvelopeRejectedError,
  preparePlatformEnvelope,
  publishPlatformTransaction,
  type PlatformPublishOutcome,
  type PlatformPublishableEnvelope,
} from "./platform-backbone-publisher.js";
import type { SocialPlatformRelayConfig } from "./platform-relay-config.js";

/** The one event type this relay publishes. */
export const SOCIAL_RELAY_EVENT_TYPE = NOTIFICATION_CREATED_EVENT_TYPE;

export interface SocialRelayFailure {
  readonly eventId: string;
  readonly reason: string;
}

export interface SocialRelayDrainResult {
  /** Unpublished rows claimed this pass (<= the batch size). */
  claimed: number;
  published: number;
  alreadyPresent: number;
  /** Rows marked published this pass (published + alreadyPresent). */
  marked: number;
  /** Rows refused before publishing (wrong type, invalid envelope, size bound, no canonical form). */
  rejected: number;
  /** Rows whose event id the backbone holds with a DIFFERENT canonical envelope. */
  conflicts: number;
  /** Platform transactions committed this pass (0 or 1). */
  platformTransactions: number;
  failures: SocialRelayFailure[];
}

/** Test seam: runs after the platform transaction committed and before the rows are marked (crash injection). */
export interface SocialRelayHooks {
  afterPublish?: (outcomes: ReadonlyArray<{ eventId: string; outcome: PlatformPublishOutcome }>) => void | Promise<void>;
}

export interface SocialRelayDrainOptions {
  /** Rows per pass = envelopes per platform transaction. Default and maximum 500. */
  batchSize?: number;
  /** Transaction-local `statement_timeout` (ms) on both transactions. Default 5000, clamped to [1, 60000]. */
  statementTimeoutMs?: number;
  /** Transaction-local `lock_timeout` (ms) on both transactions. Default 2000, clamped to [1, 60000]. */
  lockTimeoutMs?: number;
  hooks?: SocialRelayHooks;
}

const EMPTY = (): SocialRelayDrainResult => ({
  claimed: 0,
  published: 0,
  alreadyPresent: 0,
  marked: 0,
  rejected: 0,
  conflicts: 0,
  platformTransactions: 0,
  failures: [],
});

export function clampSocialRelayBatchSize(n: number | undefined): number {
  if (n === undefined || !Number.isFinite(n) || n < 1) return PLATFORM_BACKBONE_MAX_TRANSACTION_ENVELOPES;
  return Math.min(Math.trunc(n), PLATFORM_BACKBONE_MAX_TRANSACTION_ENVELOPES);
}

function clampTimeout(n: number | undefined, fallback: number): number {
  if (n === undefined || !Number.isFinite(n) || n < 1) return fallback;
  return Math.min(Math.trunc(n), 60_000);
}

/** A stored envelope: a jsonb object, or a jsonb string scalar holding the JSON text. */
export function parseStoredSocialEnvelope(raw: unknown): unknown {
  if (typeof raw === "string") {
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }
  return raw;
}

/** Why a stored row may not be published, or null when it may. */
export function checkSocialOutboxRow(row: { eventId: string; eventType: string; envelope: unknown }): string | null {
  if (row.eventType !== SOCIAL_RELAY_EVENT_TYPE) return `type ${row.eventType} is not relayed by social-api`;
  const envelope = row.envelope;
  if (!validateNotificationCreatedV1Event(envelope)) return "envelope does not validate against notification.created v1";
  if (!hasNotificationCreatedAggregateIdentity(envelope)) return "aggregateId differs from payload.sourceKey";
  if (String(envelope.eventId).toLowerCase() !== row.eventId.toLowerCase()) return "envelope eventId differs from the row event_id";
  return null;
}

/**
 * ONE bounded pass: claim up to `batchSize` unpublished rows, fence them, publish the accepted ones in ONE platform
 * transaction, then mark them published. Resolves with the pass counters; rejects (and marks nothing) on a database
 * error.
 */
export async function socialRelayDrainOnce(
  socialSql: postgres.Sql,
  platformSql: postgres.Sql,
  options: SocialRelayDrainOptions = {},
): Promise<SocialRelayDrainResult> {
  const batchSize = clampSocialRelayBatchSize(options.batchSize);
  const statementTimeoutMs = clampTimeout(options.statementTimeoutMs, 5000);
  const lockTimeoutMs = clampTimeout(options.lockTimeoutMs, 2000);

  const result = await socialSql.begin(async (tx) => {
    await tx`
      SELECT set_config('statement_timeout', ${String(statementTimeoutMs)}, true),
             set_config('lock_timeout', ${String(lockTimeoutMs)}, true)
    `;
    const out = EMPTY();
    const rows = await tx<{ id: string; event_id: string; event_type: string; envelope: unknown }[]>`
      SELECT id::text AS id, event_id::text AS event_id, event_type, envelope
      FROM social_outbox
      WHERE published_at IS NULL
      ORDER BY created_at, id
      LIMIT ${batchSize}
      FOR UPDATE SKIP LOCKED
    `;
    out.claimed = rows.length;
    if (rows.length === 0) return out;

    const accepted: PlatformPublishableEnvelope[] = [];
    for (const r of rows) {
      const eventId = String(r.event_id);
      const envelope = parseStoredSocialEnvelope(r.envelope);
      const reason = checkSocialOutboxRow({ eventId, eventType: String(r.event_type), envelope });
      if (reason) {
        out.rejected += 1;
        out.failures.push({ eventId, reason });
        continue;
      }
      const publishable = envelope as PlatformPublishableEnvelope;
      try {
        preparePlatformEnvelope(publishable);
      } catch (err) {
        if (!(err instanceof PlatformEnvelopeRejectedError)) throw err;
        out.rejected += 1;
        out.failures.push({ eventId, reason: err.reason });
        continue;
      }
      accepted.push(publishable);
    }
    if (accepted.length === 0) return out;

    const published = await publishPlatformTransaction(platformSql, accepted, { statementTimeoutMs, lockTimeoutMs });
    out.platformTransactions = 1;
    await options.hooks?.afterPublish?.(published.outcomes);

    const markIds: string[] = [];
    for (const { eventId, outcome } of published.outcomes) {
      if (outcome === "CONFLICT") {
        out.conflicts += 1;
        out.failures.push({ eventId, reason: "CONFLICT: the platform backbone holds a different envelope under this event id" });
        continue;
      }
      if (outcome === "PUBLISHED") out.published += 1;
      else out.alreadyPresent += 1;
      markIds.push(eventId);
    }
    for (const eventId of markIds) {
      await tx`UPDATE social_outbox SET published_at = NOW() WHERE event_id = ${eventId}::uuid AND published_at IS NULL`;
    }
    out.marked = markIds.length;
    return out;
  });
  return result as SocialRelayDrainResult;
}

export interface SocialRelayLogger {
  info(event: string, data?: Record<string, unknown>): void;
  warn(event: string, data?: Record<string, unknown>): void;
  error(event: string, err?: unknown, data?: Record<string, unknown>): void;
}

export interface SocialRelayRunnerOptions extends SocialRelayDrainOptions {
  signal: AbortSignal;
  /** Sleep after a pass that found nothing. Default 1000 ms. */
  idleSleepMs?: number;
  /** Sleep after a pass that threw, or that marked nothing while rows were waiting. Default 2000 ms. */
  failureSleepMs?: number;
  logger?: SocialRelayLogger;
  /** Test hook — invoked once per completed pass. */
  onBatch?: (result: SocialRelayDrainResult) => void;
}

export interface SocialRelayRunSummary {
  passes: number;
  failedPasses: number;
  published: number;
  alreadyPresent: number;
  rejected: number;
  conflicts: number;
}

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

/** Runs passes until `signal` aborts; bounded sleeps, no busy spin. A thrown pass is logged and retried. */
export async function runSocialRelayLoop(
  socialSql: postgres.Sql,
  platformSql: postgres.Sql,
  options: SocialRelayRunnerOptions,
): Promise<SocialRelayRunSummary> {
  const { signal, logger, onBatch } = options;
  const idleSleepMs = options.idleSleepMs ?? 1000;
  const failureSleepMs = options.failureSleepMs ?? 2000;
  const summary: SocialRelayRunSummary = { passes: 0, failedPasses: 0, published: 0, alreadyPresent: 0, rejected: 0, conflicts: 0 };

  while (!signal.aborted) {
    let result: SocialRelayDrainResult;
    try {
      result = await socialRelayDrainOnce(socialSql, platformSql, options);
    } catch (err) {
      summary.failedPasses += 1;
      logger?.error("social_relay_pass_error", err, { failureSleepMs });
      await abortableSleep(failureSleepMs, signal);
      continue;
    }
    summary.passes += 1;
    summary.published += result.published;
    summary.alreadyPresent += result.alreadyPresent;
    summary.rejected += result.rejected;
    summary.conflicts += result.conflicts;
    onBatch?.(result);

    if (result.failures.length > 0) {
      logger?.warn("social_relay_rows_not_published", {
        rejected: result.rejected,
        conflicts: result.conflicts,
        eventIds: result.failures.map((f) => f.eventId).slice(0, 20).join(","),
      });
    }
    if (result.claimed === 0) {
      await abortableSleep(idleSleepMs, signal);
    } else if (result.marked === 0 || result.failures.length > 0) {
      await abortableSleep(failureSleepMs, signal);
    } else {
      logger?.info("social_relay_pass_published", { marked: result.marked, published: result.published });
    }
  }
  return summary;
}

/** Fails closed unless the platform backbone table exists with the columns this relay writes and readers order by. */
export async function assertPlatformBackboneProvisioned(platformSql: postgres.Sql): Promise<void> {
  const [row] = await platformSql<{ n: number }[]>`
    SELECT count(*)::int AS n FROM information_schema.columns
    WHERE table_schema = current_schema() AND table_name = 'platform_event_backbone'
      AND column_name IN ('event_id', 'event_type', 'canonical_envelope', 'envelope', 'append_xid')
  `;
  if (Number(row?.n ?? 0) !== 5) {
    throw new Error(
      "social relay: platform_event_backbone is not provisioned on the platform backbone database (the Spring foundation provisions it)",
    );
  }
}

export interface SocialRelayStartDeps {
  /** Opens (or returns) the Social DB client. Called ONLY when the relay is enabled. */
  getSocialSql: () => postgres.Sql;
  /** Opens the platform backbone client. Called ONLY when the relay is enabled. */
  connect: (platformBackboneDatabaseUrl: string) => postgres.Sql;
  signal: AbortSignal;
  logger?: SocialRelayLogger;
  loop?: Omit<SocialRelayRunnerOptions, "signal" | "logger">;
}

/**
 * The relay worker's entry: disabled → resolves `null` at once, opening NO connection and writing nothing (§3.6).
 * Enabled → connects, checks the backbone table, runs the loop until `signal` aborts and closes the platform client.
 */
export async function runSocialRelayIfEnabled(
  config: SocialPlatformRelayConfig,
  deps: SocialRelayStartDeps,
): Promise<SocialRelayRunSummary | null> {
  if (!config.enabled) return null;
  const socialSql = deps.getSocialSql();
  const platformSql = deps.connect(config.platformBackboneDatabaseUrl);
  try {
    await assertPlatformBackboneProvisioned(platformSql);
    deps.logger?.info("social_relay_started", { type: SOCIAL_RELAY_EVENT_TYPE });
    return await runSocialRelayLoop(socialSql, platformSql, { ...deps.loop, signal: deps.signal, logger: deps.logger });
  } finally {
    await platformSql.end({ timeout: 3 });
  }
}

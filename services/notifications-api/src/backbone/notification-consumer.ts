/**
 * @fileoverview W11-R — the Notifications consumer of `notification.created` v1 from `platform_event_backbone`
 * (WAVE11_EXECUTION_BRIEF §4 W11-R, D-W11-2). OFF by default: {@link runNotificationConsumerIfEnabled} opens no
 * connection unless `consumer-config.ts` says enabled.
 *
 * One pass = ONE Notifications-DB transaction:
 *   1. ensure and lock the cursor row `backbone_consumer_cursor(consumer_name, event_type)` `FOR UPDATE` (two consumers
 *      with the same name serialize here; the second re-reads the advanced cursor);
 *   2. read the next bounded batch from the backbone (`platform-backbone-reader.ts`: `(event_type, append_xid,
 *      event_id)` keyset below `pg_snapshot_xmin`, whole backbone transactions, ≤ 500 rows);
 *   3. `recordNotification(tx, envelope)` per event (idempotent on the envelope's `eventId`; one delivery per enabled
 *      channel, created only by the first record);
 *   4. advance the cursor to the last row read;
 *   5. commit.
 * A failure anywhere rolls the records and the cursor back together; the next pass re-reads the same rows.
 *
 * An envelope that is not JSON, whose `eventId` differs from the row, that fails the W11-C validator, or that conflicts
 * with an existing record under the same `eventId` is written as a durable incident
 * (`backbone_consumer_incidents`, idempotent per consumer and event) in the SAME transaction and the cursor passes it:
 * never silently skipped, never a record. Database errors are never caught.
 *
 * The cursor only ever covers the subscribed type: other event types are never read and never move it.
 */

import type postgres from "postgres";
import {
  InvalidNotificationEnvelopeError,
  NotificationRecordConflictError,
  recordNotification,
} from "../domain/record-notification.js";
import type { NotificationChannel } from "../domain/types.js";
import {
  BACKBONE_MAX_BATCH,
  BACKBONE_START_CURSOR,
  NOTIFICATIONS_SUBSCRIBED_EVENT_TYPE,
  pollBackbone,
  postgresBackboneQueryPort,
  type BackboneCursor,
  type BackboneQueryPort,
  type BackboneRow,
} from "./platform-backbone-reader.js";
import type { NotificationsConsumerConfig } from "./consumer-config.js";

/** The default consumer name (one logical consumer of `notification.created`). */
export const NOTIFICATIONS_CONSUMER_NAME = "notifications-api.notification-created";

export const CONSUMER_INCIDENT_REASONS = [
  "ENVELOPE_NOT_JSON",
  "ENVELOPE_EVENT_ID_MISMATCH",
  "ENVELOPE_INVALID",
  "RECORD_CONFLICT",
] as const;
export type ConsumerIncidentReason = (typeof CONSUMER_INCIDENT_REASONS)[number];

export interface ConsumerIncident {
  readonly eventId: string;
  readonly appendXid: string;
  readonly reason: ConsumerIncidentReason;
}

export interface NotificationConsumePassResult {
  /** Backbone rows read this pass (≤ 500). */
  rowsRead: number;
  /** Records created this pass. */
  recorded: number;
  /** Envelopes whose record already existed (replay after a rewind or a redelivery): no new delivery. */
  alreadyRecorded: number;
  /** Deliveries created this pass. */
  deliveriesCreated: number;
  incidents: ConsumerIncident[];
  cursorBefore: BackboneCursor;
  cursorAfter: BackboneCursor;
}

/** Test seam: runs after every record of the batch and before the cursor advances (crash injection). */
export interface NotificationConsumerHooks {
  beforeCursorAdvance?: (result: NotificationConsumePassResult) => void | Promise<void>;
}

export interface NotificationConsumeOptions {
  /** The enabled channels (`config.enabledChannels`), handed to `recordNotification`. Required. */
  channels: readonly NotificationChannel[];
  consumerName?: string;
  /** Rows per pass. Default and maximum 500. */
  batchSize?: number;
  /** Transaction-local `statement_timeout` (ms). Default 10000, clamped to [1, 60000]. */
  statementTimeoutMs?: number;
  /** Transaction-local `lock_timeout` (ms) — bounds the wait for the cursor row. Default 5000, clamped to [1, 60000]. */
  lockTimeoutMs?: number;
  hooks?: NotificationConsumerHooks;
}

function clamp(n: number | undefined, fallback: number, max: number): number {
  if (n === undefined || !Number.isFinite(n) || n < 1) return fallback;
  return Math.min(Math.trunc(n), max);
}

function classify(row: BackboneRow): { envelope: unknown } | { reason: ConsumerIncidentReason } {
  let envelope: unknown;
  try {
    envelope = JSON.parse(row.envelopeJson) as unknown;
  } catch {
    return { reason: "ENVELOPE_NOT_JSON" };
  }
  const id = (envelope as { eventId?: unknown } | null)?.eventId;
  if (typeof id !== "string" || id.toLowerCase() !== row.eventId.toLowerCase()) return { reason: "ENVELOPE_EVENT_ID_MISMATCH" };
  return { envelope };
}

async function writeIncident(
  tx: postgres.TransactionSql,
  consumerName: string,
  row: BackboneRow,
  reason: ConsumerIncidentReason,
  detail: string,
): Promise<void> {
  await tx`
    INSERT INTO backbone_consumer_incidents (consumer_name, event_id, event_type, append_xid, reason, detail)
    VALUES (${consumerName}, ${row.eventId}::uuid, ${row.eventType}, ${row.appendXid}::xid8, ${reason}, ${detail.slice(0, 1000)})
    ON CONFLICT (consumer_name, event_id) DO NOTHING
  `;
}

/**
 * ONE pass (see the file header). Resolves with the pass counters after the commit; rejects (records and cursor rolled
 * back together) on any database error or hook failure.
 */
export async function consumeNotificationsOnce(
  notificationsSql: postgres.Sql,
  backbone: BackboneQueryPort,
  options: NotificationConsumeOptions,
): Promise<NotificationConsumePassResult> {
  if (!Array.isArray(options?.channels) || options.channels.length === 0) {
    throw new Error("consumeNotificationsOnce: the enabled channel list is required (pass config.enabledChannels)");
  }
  const consumerName = options.consumerName ?? NOTIFICATIONS_CONSUMER_NAME;
  const eventType = NOTIFICATIONS_SUBSCRIBED_EVENT_TYPE;
  const batchSize = clamp(options.batchSize, BACKBONE_MAX_BATCH, BACKBONE_MAX_BATCH);
  const statementTimeoutMs = clamp(options.statementTimeoutMs, 10_000, 60_000);
  const lockTimeoutMs = clamp(options.lockTimeoutMs, 5000, 60_000);

  const result = await notificationsSql.begin(async (tx) => {
    await tx`
      SELECT set_config('statement_timeout', ${String(statementTimeoutMs)}, true),
             set_config('lock_timeout', ${String(lockTimeoutMs)}, true)
    `;
    await tx`
      INSERT INTO backbone_consumer_cursor (consumer_name, event_type, last_append_xid, last_event_id)
      VALUES (${consumerName}, ${eventType}, ${BACKBONE_START_CURSOR.appendXid}::xid8, ${BACKBONE_START_CURSOR.eventId}::uuid)
      ON CONFLICT (consumer_name, event_type) DO NOTHING
    `;
    const [cursorRow] = await tx<{ last_append_xid: string; last_event_id: string }[]>`
      SELECT last_append_xid::text AS last_append_xid, last_event_id::text AS last_event_id
      FROM backbone_consumer_cursor
      WHERE consumer_name = ${consumerName} AND event_type = ${eventType}
      FOR UPDATE
    `;
    if (!cursorRow) throw new Error("notification consumer: cursor row missing after insert");
    const cursorBefore: BackboneCursor = { appendXid: cursorRow.last_append_xid, eventId: cursorRow.last_event_id };

    const rows = await pollBackbone(backbone, eventType, cursorBefore, batchSize);
    const out: NotificationConsumePassResult = {
      rowsRead: rows.length,
      recorded: 0,
      alreadyRecorded: 0,
      deliveriesCreated: 0,
      incidents: [],
      cursorBefore,
      cursorAfter: cursorBefore,
    };
    if (rows.length === 0) return out;

    for (const row of rows) {
      if (row.eventType !== eventType) {
        // The keyset query filters by type; a different type here is a reader defect, never consumed (fail closed).
        throw new Error(`notification consumer: backbone row ${row.eventId} has type ${row.eventType}, polled ${eventType}`);
      }
      const parsed = classify(row);
      if ("reason" in parsed) {
        await writeIncident(tx, consumerName, row, parsed.reason, parsed.reason);
        out.incidents.push({ eventId: row.eventId, appendXid: row.appendXid, reason: parsed.reason });
        continue;
      }
      try {
        const recorded = await recordNotification(tx, parsed.envelope, { channels: options.channels });
        if (recorded.status === "RECORDED") {
          out.recorded += 1;
          out.deliveriesCreated += recorded.deliveries.length;
        } else {
          out.alreadyRecorded += 1;
        }
      } catch (err) {
        // Only the two domain errors are incidents; both are thrown before or without a failing statement, so the
        // transaction is still usable. Anything else (a database error) propagates and rolls the pass back.
        let reason: ConsumerIncidentReason;
        if (err instanceof InvalidNotificationEnvelopeError) reason = "ENVELOPE_INVALID";
        else if (err instanceof NotificationRecordConflictError) reason = "RECORD_CONFLICT";
        else throw err;
        await writeIncident(tx, consumerName, row, reason, err.message);
        out.incidents.push({ eventId: row.eventId, appendXid: row.appendXid, reason });
      }
    }

    const last = rows[rows.length - 1]!;
    out.cursorAfter = { appendXid: last.appendXid, eventId: last.eventId };
    await options.hooks?.beforeCursorAdvance?.(out);
    await tx`
      UPDATE backbone_consumer_cursor
      SET last_append_xid = ${out.cursorAfter.appendXid}::xid8,
          last_event_id = ${out.cursorAfter.eventId}::uuid,
          updated_at = NOW()
      WHERE consumer_name = ${consumerName} AND event_type = ${eventType}
    `;
    return out;
  });
  return result as NotificationConsumePassResult;
}

export interface NotificationConsumerLogger {
  info(event: string, data?: Record<string, unknown>): void;
  warn(event: string, data?: Record<string, unknown>): void;
  error(event: string, err?: unknown, data?: Record<string, unknown>): void;
}

export interface NotificationConsumerLoopOptions extends NotificationConsumeOptions {
  signal: AbortSignal;
  /** Sleep after a pass that read nothing. Default 1000 ms. */
  idleSleepMs?: number;
  /** Sleep after a pass that threw. Default 2000 ms. */
  failureSleepMs?: number;
  logger?: NotificationConsumerLogger;
  /** Test hook — invoked once per committed pass. */
  onPass?: (result: NotificationConsumePassResult) => void;
}

export interface NotificationConsumerRunSummary {
  passes: number;
  failedPasses: number;
  rowsRead: number;
  recorded: number;
  alreadyRecorded: number;
  incidents: number;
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
export async function runNotificationConsumerLoop(
  notificationsSql: postgres.Sql,
  backbone: BackboneQueryPort,
  options: NotificationConsumerLoopOptions,
): Promise<NotificationConsumerRunSummary> {
  const { signal, logger, onPass } = options;
  const idleSleepMs = options.idleSleepMs ?? 1000;
  const failureSleepMs = options.failureSleepMs ?? 2000;
  const summary: NotificationConsumerRunSummary = {
    passes: 0,
    failedPasses: 0,
    rowsRead: 0,
    recorded: 0,
    alreadyRecorded: 0,
    incidents: 0,
  };
  while (!signal.aborted) {
    let result: NotificationConsumePassResult;
    try {
      result = await consumeNotificationsOnce(notificationsSql, backbone, options);
    } catch (err) {
      summary.failedPasses += 1;
      logger?.error("notification_consumer_pass_error", err, { failureSleepMs });
      await abortableSleep(failureSleepMs, signal);
      continue;
    }
    summary.passes += 1;
    summary.rowsRead += result.rowsRead;
    summary.recorded += result.recorded;
    summary.alreadyRecorded += result.alreadyRecorded;
    summary.incidents += result.incidents.length;
    onPass?.(result);
    if (result.incidents.length > 0) {
      logger?.warn("notification_consumer_incidents", {
        count: result.incidents.length,
        eventIds: result.incidents.map((i) => i.eventId).slice(0, 20).join(","),
      });
    }
    if (result.rowsRead === 0) await abortableSleep(idleSleepMs, signal);
  }
  return summary;
}

/** Fails closed unless the backbone table exists with the columns the reader selects and orders by. */
export async function assertBackboneReadable(backboneSql: postgres.Sql): Promise<void> {
  const [row] = await backboneSql<{ n: number }[]>`
    SELECT count(*)::int AS n FROM information_schema.columns
    WHERE table_schema = current_schema() AND table_name = 'platform_event_backbone'
      AND column_name IN ('event_id', 'event_type', 'envelope', 'append_xid')
  `;
  if (Number(row?.n ?? 0) !== 4) {
    throw new Error(
      "notification consumer: platform_event_backbone is not provisioned on the platform backbone database (the Spring foundation provisions it)",
    );
  }
}

export interface NotificationConsumerStartDeps {
  /** Opens (or returns) the Notifications DB client. Called ONLY when the consumer is enabled. */
  getNotificationsSql: () => postgres.Sql;
  /** Opens the (read-only) backbone client. Called ONLY when the consumer is enabled. */
  connect: (platformBackboneDatabaseUrl: string) => postgres.Sql;
  channels: readonly NotificationChannel[];
  signal: AbortSignal;
  logger?: NotificationConsumerLogger;
  loop?: Omit<NotificationConsumerLoopOptions, "signal" | "logger" | "channels">;
}

/**
 * The consumer worker's entry: disabled → resolves `null` at once, opening NO connection and writing nothing (§3.6).
 * Enabled → connects, checks the backbone table, runs the loop until `signal` aborts and closes the backbone client.
 */
export async function runNotificationConsumerIfEnabled(
  config: NotificationsConsumerConfig,
  deps: NotificationConsumerStartDeps,
): Promise<NotificationConsumerRunSummary | null> {
  if (!config.enabled) return null;
  const notificationsSql = deps.getNotificationsSql();
  const backboneSql = deps.connect(config.platformBackboneDatabaseUrl);
  try {
    await assertBackboneReadable(backboneSql);
    deps.logger?.info("notification_consumer_started", { type: NOTIFICATIONS_SUBSCRIBED_EVENT_TYPE });
    return await runNotificationConsumerLoop(notificationsSql, postgresBackboneQueryPort(backboneSql), {
      ...deps.loop,
      channels: deps.channels,
      signal: deps.signal,
      logger: deps.logger,
    });
  } finally {
    await backboneSql.end({ timeout: 3 });
  }
}

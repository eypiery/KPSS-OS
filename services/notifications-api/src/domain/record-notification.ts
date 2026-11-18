/**
 * @fileoverview W11-N — `recordNotification(tx, envelope)`: the durable Notifications record (§J18, D-W11-2).
 *
 * - Validates the envelope against the W11-C `notification.created` v1 validator (strict enriched envelope, closed
 *   payload, closed `kind` vocabulary) and the cross-field rule `aggregateId === payload.sourceKey` BEFORE any SQL:
 *   an invalid envelope throws {@link InvalidNotificationEnvelopeError} and nothing is written.
 * - Idempotent on the envelope's `eventId` (`notification_records.source_event_id` UNIQUE): a replay returns
 *   `ALREADY_RECORDED` and creates no delivery. A replay whose content differs from the stored record fails closed
 *   ({@link NotificationRecordConflictError}); the backbone's canonical read-back should make that impossible.
 * - Creates exactly one delivery per ENABLED channel IN THE SAME TRANSACTION, keyed `<record_id>:<channel>`. The
 *   enabled channels are a REQUIRED argument (the caller passes `config.enabledChannels`, the same list the delivery
 *   worker claims): there is no default, so a record can never get a delivery for a channel no worker claims (such a
 *   delivery would stay `pending` forever, never sent and never dead-lettered).
 * - Takes the CALLER's transaction, so W11-R's consumer can advance its cursor in that same transaction.
 *
 * No provider is called here; delivery is the worker's job and never touches the record.
 */

import { randomUUID } from "node:crypto";
import type postgres from "postgres";
import {
  hasNotificationCreatedAggregateIdentity,
  validateNotificationCreatedV1Event,
  type NotificationCreatedV1Event,
} from "@kpss/contracts";
import { NOTIFICATION_CHANNELS, deliveryIdempotencyKey, type NotificationChannel } from "./types.js";

export class InvalidNotificationEnvelopeError extends Error {
  readonly code = "NOTIFICATION_ENVELOPE_INVALID" as const;
  constructor(reason: string) {
    super(`notification.created envelope rejected: ${reason}`);
    this.name = "InvalidNotificationEnvelopeError";
  }
}

export class NotificationRecordConflictError extends Error {
  readonly code = "NOTIFICATION_RECORD_CONFLICT" as const;
  constructor(readonly sourceEventId: string) {
    super(`notification record for eventId ${sourceEventId} already exists with different content (fail closed)`);
    this.name = "NotificationRecordConflictError";
  }
}

export interface RecordNotificationOptions {
  /**
   * The ENABLED channels (`NotificationsApiConfig.enabledChannels`, i.e. `NOTIFICATIONS_CHANNELS`); one delivery each.
   * Required, no default. Must be non-empty and known.
   */
  channels: readonly NotificationChannel[];
}

export interface RecordNotificationResult {
  status: "RECORDED" | "ALREADY_RECORDED";
  recordId: string;
  /** Deliveries created by THIS call (empty on a replay). */
  deliveries: { id: string; channel: NotificationChannel; idempotencyKey: string }[];
}

/** Validates without touching any database. Throws {@link InvalidNotificationEnvelopeError}. */
export function assertValidNotificationEnvelope(envelope: unknown): asserts envelope is NotificationCreatedV1Event {
  if (!validateNotificationCreatedV1Event(envelope)) {
    throw new InvalidNotificationEnvelopeError("does not validate against notification.created v1");
  }
  if (!hasNotificationCreatedAggregateIdentity(envelope)) {
    throw new InvalidNotificationEnvelopeError("aggregateId differs from payload.sourceKey");
  }
}

function resolveChannels(channels: readonly NotificationChannel[] | undefined): NotificationChannel[] {
  if (!Array.isArray(channels)) {
    // Fail closed for an untyped caller: never guess the enabled channels.
    throw new Error("recordNotification: the enabled channel list is required (pass config.enabledChannels)");
  }
  const list = [...new Set(channels)];
  if (list.length === 0) throw new Error("recordNotification: at least one channel is required");
  for (const c of list) {
    if (!(NOTIFICATION_CHANNELS as readonly string[]).includes(c)) {
      throw new Error(`recordNotification: unknown channel ${String(c)}`);
    }
  }
  return list;
}

function sameParams(a: unknown, b: Record<string, string>): boolean {
  const left = typeof a === "string" ? (JSON.parse(a) as unknown) : a;
  if (typeof left !== "object" || left === null || Array.isArray(left)) return false;
  const l = left as Record<string, unknown>;
  const lk = Object.keys(l).sort();
  const bk = Object.keys(b).sort();
  return lk.length === bk.length && lk.every((k, i) => k === bk[i] && l[k] === b[k]);
}

/**
 * Records one `notification.created` v1 envelope on the caller's transaction. Throws on any failure, so the caller's
 * transaction (and, for W11-R, its cursor advance) rolls back with it.
 */
export async function recordNotification(
  tx: postgres.TransactionSql,
  envelope: unknown,
  options: RecordNotificationOptions
): Promise<RecordNotificationResult> {
  assertValidNotificationEnvelope(envelope);
  const channels = resolveChannels(options?.channels);
  const p = envelope.payload;
  const recordId = randomUUID();

  const inserted = await tx<{ id: string }[]>`
    INSERT INTO notification_records
      (id, recipient_user_id, kind, source_context, source_key, source_event_id, params)
    VALUES (
      ${recordId}::uuid, ${p.recipientUserId}::uuid, ${p.kind}, ${p.sourceContext}, ${p.sourceKey},
      ${envelope.eventId}::uuid, ${tx.json(p.params as postgres.JSONValue)}
    )
    ON CONFLICT ON CONSTRAINT notification_records_source_event_uq DO NOTHING
    RETURNING id
  `;

  if (inserted.length === 0) {
    const [existing] = await tx<
      { id: string; recipient_user_id: string; kind: string; source_context: string; source_key: string; params: unknown }[]
    >`
      SELECT id, recipient_user_id, kind, source_context, source_key, params
      FROM notification_records
      WHERE source_event_id = ${envelope.eventId}::uuid
    `;
    if (!existing) {
      // The conflicting row is not visible to this transaction (a concurrent insert not yet committed is impossible
      // here: ON CONFLICT waits for it). Fail closed rather than guess.
      throw new NotificationRecordConflictError(envelope.eventId);
    }
    const same =
      String(existing.recipient_user_id).toLowerCase() === p.recipientUserId.toLowerCase() &&
      existing.kind === p.kind &&
      existing.source_context === p.sourceContext &&
      existing.source_key === p.sourceKey &&
      sameParams(existing.params, p.params);
    if (!same) throw new NotificationRecordConflictError(envelope.eventId);
    return { status: "ALREADY_RECORDED", recordId: String(existing.id), deliveries: [] };
  }

  const deliveries: RecordNotificationResult["deliveries"] = [];
  for (const channel of channels) {
    const id = randomUUID();
    const idempotencyKey = deliveryIdempotencyKey(recordId, channel);
    await tx`
      INSERT INTO notification_deliveries (id, record_id, channel, status, attempts, idempotency_key)
      VALUES (${id}::uuid, ${recordId}::uuid, ${channel}, 'pending', 0, ${idempotencyKey})
    `;
    deliveries.push({ id, channel, idempotencyKey });
  }

  return { status: "RECORDED", recordId, deliveries };
}

/** Convenience for callers without their own transaction: one short Notifications-DB transaction per envelope. */
export async function recordNotificationInTransaction(
  sql: postgres.Sql,
  envelope: unknown,
  options: RecordNotificationOptions
): Promise<RecordNotificationResult> {
  assertValidNotificationEnvelope(envelope);
  resolveChannels(options?.channels);
  return (await sql.begin((tx) => recordNotification(tx, envelope, options))) as RecordNotificationResult;
}

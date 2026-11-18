/**
 * @fileoverview W11-S — social outbox WRITE helper (no relay; the relay is W11-R, off by default).
 *
 * `notification.created` v1 (W11-C contract; D-W11-2, D-W11-12, D-W11-14) is written into `social_outbox` INSIDE the
 * same transaction as the follow / like / comment that caused it, so the fact exists if and only if the business
 * action committed. The row stays inert until a relay publishes it (`published_at` stays NULL); nothing here opens a
 * backbone connection.
 *
 * The envelope is the strict enriched new-producer shape (M9.2): `aggregateType` `notification-source`,
 * `aggregateId` = `payload.sourceKey` (the producer-unique key of the causing fact). Every envelope is validated
 * against the W11-C validator and the 8 192-byte outbox bound BEFORE the insert; an invalid envelope throws, so the
 * business transaction rolls back (fail closed, never a silently dropped or malformed event).
 */

import { randomUUID } from "node:crypto";
import type postgres from "postgres";
import {
  NOTIFICATION_CREATED_AGGREGATE_TYPE,
  NOTIFICATION_CREATED_EVENT_TYPE,
  NOTIFICATION_CREATED_SOCIAL_PRODUCER,
  NOTIFICATION_CREATED_V1_EVENT_VERSION,
  hasNotificationCreatedAggregateIdentity,
  validateNotificationCreatedV1Event,
  type NotificationCreatedV1Event,
  type NotificationKind,
} from "@kpss/contracts";

/** The `social_outbox.envelope` CHECK bound (`pg_column_size(envelope) <= 8192`). */
export const SOCIAL_OUTBOX_ENVELOPE_MAX_BYTES = 8192 as const;

const UUID_RE = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
const LINEAGE_RE = /^[A-Za-z0-9_-]{1,64}$/;

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_RE.test(value);
}

/** What a Social action hands the builder. */
export interface SocialNotificationFact {
  kind: NotificationKind;
  /** Producer-unique key of the causing fact (comment id for `social.comment`; inbox row id for follow / like). */
  sourceKey: string;
  recipientUserId: string;
  params: Record<string, string>;
  occurredAt: string;
}

/** Inbound lineage a caller may hand the builder; anything unsafe is dropped, never forwarded. */
export interface SocialEventLineage {
  correlationId?: string | null;
  causationId?: string | null;
}

/** One `social_outbox` row as written by the business transaction. */
export interface SocialOutboxRow {
  id: string;
  eventId: string;
  eventType: string;
  aggregateId: string;
  envelope: NotificationCreatedV1Event;
  createdAt: Date;
}

export class InvalidSocialOutboxEnvelopeError extends Error {
  constructor(reason: string) {
    super(`social_outbox envelope rejected: ${reason}`);
    this.name = "InvalidSocialOutboxEnvelopeError";
  }
}

export function buildNotificationCreatedEnvelope(
  fact: SocialNotificationFact,
  options?: { eventId?: string; lineage?: SocialEventLineage }
): NotificationCreatedV1Event {
  const eventId = options?.eventId ?? randomUUID();
  const rawCorrelation = options?.lineage?.correlationId;
  const correlationId =
    typeof rawCorrelation === "string" && LINEAGE_RE.test(rawCorrelation) ? rawCorrelation : randomUUID();
  const rawCausation = options?.lineage?.causationId;
  const causationId =
    typeof rawCausation === "string" &&
    LINEAGE_RE.test(rawCausation) &&
    rawCausation !== eventId &&
    rawCausation !== correlationId
      ? rawCausation
      : null;

  const envelope: NotificationCreatedV1Event = {
    eventId,
    type: NOTIFICATION_CREATED_EVENT_TYPE,
    version: NOTIFICATION_CREATED_V1_EVENT_VERSION,
    occurredAt: fact.occurredAt,
    traceId: correlationId,
    producer: NOTIFICATION_CREATED_SOCIAL_PRODUCER,
    payload: {
      sourceContext: "social",
      sourceKey: fact.sourceKey,
      recipientUserId: fact.recipientUserId,
      kind: fact.kind,
      params: { ...fact.params },
      occurredAt: fact.occurredAt,
    },
    correlationId,
    causationId,
    aggregateType: NOTIFICATION_CREATED_AGGREGATE_TYPE,
    aggregateId: fact.sourceKey,
  };

  if (!validateNotificationCreatedV1Event(envelope)) {
    throw new InvalidSocialOutboxEnvelopeError("does not validate against notification.created v1");
  }
  if (!hasNotificationCreatedAggregateIdentity(envelope)) {
    throw new InvalidSocialOutboxEnvelopeError("aggregateId differs from payload.sourceKey");
  }
  return envelope;
}

export function buildSocialOutboxRow(envelope: NotificationCreatedV1Event, createdAt: Date): SocialOutboxRow {
  const serializedBytes = Buffer.byteLength(JSON.stringify(envelope), "utf8");
  if (serializedBytes > SOCIAL_OUTBOX_ENVELOPE_MAX_BYTES) {
    // Fail closed before the database CHECK would: the action must not commit without its event.
    throw new InvalidSocialOutboxEnvelopeError(`exceeds ${SOCIAL_OUTBOX_ENVELOPE_MAX_BYTES} bytes`);
  }
  return {
    id: randomUUID(),
    eventId: envelope.eventId,
    eventType: envelope.type,
    aggregateId: envelope.aggregateId,
    envelope,
    createdAt,
  };
}

/** Writes one row on the given transaction. Throws on any failure, rolling the whole business action back. */
export type SocialOutboxWriter = (tx: postgres.Sql | postgres.TransactionSql, row: SocialOutboxRow) => Promise<void>;

export const insertSocialOutboxRow: SocialOutboxWriter = async (tx, row) => {
  await tx`
    INSERT INTO social_outbox (id, event_id, event_type, aggregate_id, envelope, created_at)
    VALUES (
      ${row.id}::uuid,
      ${row.eventId}::uuid,
      ${row.eventType},
      ${row.aggregateId},
      ${tx.json(row.envelope as unknown as postgres.JSONValue)},
      ${row.createdAt.toISOString()}::timestamptz
    )
  `;
};

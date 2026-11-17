/**
 * @fileoverview W11-G — game outbox WRITE helper (no relay; the relay is W11-R).
 *
 * `game.session.completed` v1 (D-W11-12, §FTA24) is written into `game_outbox` INSIDE the finalization transaction
 * (`GameSessionRepository.commitFinalization`), so the fact exists if and only if the finalization committed (E2).
 * The row stays inert until a relay publishes it (`published_at` stays NULL); nothing here opens a backbone
 * connection.
 *
 * The envelope is the strict enriched new-producer shape (M9.2, `shared/event-envelope.v1`): `aggregateType`
 * `game-session`, `aggregateId` = the session id, no `aggregateVersion` (the stream is not ordered).
 */

import { randomUUID } from "node:crypto";
import postgres from "postgres";
import {
  GAME_SESSION_COMPLETED_AGGREGATE_TYPE,
  GAME_SESSION_COMPLETED_EVENT_TYPE,
  GAME_SESSION_COMPLETED_PRODUCER,
  GAME_SESSION_COMPLETED_V1_EVENT_VERSION,
  type GameSessionCompletedV1Event,
  type GameSessionCompletedV1Payload,
} from "@kpss/contracts";
import type { FinalizationRecord, ServerGameResult } from "../domain/types.js";

export {
  GAME_SESSION_COMPLETED_AGGREGATE_TYPE,
  GAME_SESSION_COMPLETED_EVENT_TYPE,
  GAME_SESSION_COMPLETED_PRODUCER,
  GAME_SESSION_COMPLETED_V1_EVENT_VERSION,
};

/** The `game_outbox.envelope` CHECK bound (`pg_column_size(envelope) <= 8192`, the `domain_outbox` precedent). */
export const GAME_OUTBOX_ENVELOPE_MAX_BYTES = 8192 as const;

/** `game.session.completed` v1 payload / envelope (W11-C contract types). */
export type GameSessionCompletedPayload = GameSessionCompletedV1Payload;
export type GameSessionCompletedEnvelope = GameSessionCompletedV1Event;

/** Strict LineageId (the W11-C envelope domain for correlationId / causationId / traceId). */
const LINEAGE_RE = /^[A-Za-z0-9_-]{1,64}$/;

function isLineageId(v: unknown): v is string {
  return typeof v === "string" && LINEAGE_RE.test(v);
}

/** One `game_outbox` row as written by the finalization transaction. */
export interface GameOutboxRow {
  id: string;
  eventId: string;
  eventType: string;
  aggregateId: string;
  envelope: GameSessionCompletedEnvelope;
  createdAt: Date;
}

/** Inbound lineage a caller may hand the builder; anything unsafe is dropped, never forwarded. */
export interface GameEventLineage {
  correlationId?: string | null;
  causationId?: string | null;
}

export function buildGameSessionCompletedEnvelope(input: {
  finalization: FinalizationRecord;
  result: ServerGameResult;
  lineage?: GameEventLineage;
  eventId?: string;
}): GameSessionCompletedEnvelope {
  const { finalization, result } = input;
  const eventId = input.eventId ?? randomUUID();
  const rawCorrelation = input.lineage?.correlationId;
  const correlationId = isLineageId(rawCorrelation) ? rawCorrelation : randomUUID();
  const rawCausation = input.lineage?.causationId;
  const causationId =
    isLineageId(rawCausation) && rawCausation !== eventId && rawCausation !== correlationId ? rawCausation : null;
  const completedAt = finalization.committedAt.toISOString();

  return {
    eventId,
    type: GAME_SESSION_COMPLETED_EVENT_TYPE,
    version: GAME_SESSION_COMPLETED_V1_EVENT_VERSION,
    occurredAt: completedAt,
    traceId: correlationId,
    producer: GAME_SESSION_COMPLETED_PRODUCER,
    payload: {
      sessionId: finalization.sessionId,
      userId: result.userId,
      mode: result.mode as GameSessionCompletedPayload["mode"],
      finalizationVersion: finalization.finalizationVersion,
      totalScore: result.totalScore,
      correctCount: result.correctCount,
      wrongCount: result.wrongCount,
      isPerfect: result.isPerfect,
      durationMs: result.durationMs,
      completedAt,
    },
    correlationId,
    causationId,
    aggregateType: GAME_SESSION_COMPLETED_AGGREGATE_TYPE,
    aggregateId: finalization.sessionId,
  };
}

export function buildGameOutboxRow(envelope: GameSessionCompletedEnvelope, createdAt: Date): GameOutboxRow {
  const serializedBytes = Buffer.byteLength(JSON.stringify(envelope), "utf8");
  if (serializedBytes > GAME_OUTBOX_ENVELOPE_MAX_BYTES) {
    // Fail closed before the database CHECK would: the finalization must not commit without its event.
    throw new Error(`game_outbox envelope exceeds ${GAME_OUTBOX_ENVELOPE_MAX_BYTES} bytes`);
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

/** Writes one row on the given transaction. Throws on any failure, rolling the whole finalization back. */
export type GameOutboxWriter = (tx: postgres.Sql | postgres.TransactionSql, row: GameOutboxRow) => Promise<void>;

export const insertGameOutboxRow: GameOutboxWriter = async (tx, row) => {
  await tx`
    INSERT INTO game_outbox (id, event_id, event_type, aggregate_id, envelope, created_at)
    VALUES (
      ${row.id},
      ${row.eventId},
      ${row.eventType},
      ${row.aggregateId},
      ${tx.json(row.envelope as unknown as postgres.JSONValue)},
      ${row.createdAt}
    )
  `;
};

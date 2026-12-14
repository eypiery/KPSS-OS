/**
 * @fileoverview W8-T — the publisher of the planner-api → `platform_event_backbone` relay (WAVE8_EXECUTION_BRIEF §2 T5,
 * §4 W8-T; mirrors W7-T `services/progress-api/src/events/platform-backbone-publisher.ts`).
 *
 *  - ONE platform transaction per call, holding AT MOST {@link PLATFORM_BACKBONE_MAX_TRANSACTION_ENVELOPES} (500)
 *    envelopes: the Spring `PlannerBackboneReader` (KeBackboneReader semantics) fails closed on a single backbone
 *    transaction above 500 rows, so a larger delivery is split by the caller into consecutive transactions.
 *  - IDEMPOTENT + FAIL-CLOSED: `INSERT … ON CONFLICT (event_id) DO NOTHING`; a present row whose `canonical_envelope`
 *    equals ours is ALREADY_PRESENT, a different one is a CONFLICT (never overwritten, never delivered).
 *  - `canonical_envelope` is the RFC 8785 canonical JSON (`keCanonicalJson`, sha256-identical to Spring's
 *    `CanonicalJson`) — the text the Planner shadow reads. `envelope` (JSONB) is bound as TEXT and cast in SQL
 *    (`::text::jsonb`), so postgres.js never encodes it a second time (the stored value is a jsonb OBJECT).
 *  - Every envelope must serialize to at most {@link PLATFORM_RELAY_MAX_ENVELOPE_BYTES} (8 192, the Planner fact
 *    envelope bound T4; `platform_event_backbone` itself has none, C13). A larger one is rejected here.
 */

import type postgres from "postgres";
import { keCanonicalJson, PLANNER_FACT_MAX_SERIALIZED_BYTES } from "@kpss/contracts";

/** The Spring reader's `MAX_BATCH`: one platform transaction never carries more rows than this. */
export const PLATFORM_BACKBONE_MAX_TRANSACTION_ENVELOPES = 500;

/** The T4 serialized bound (bytes) every relayed Planner fact envelope is held to (8 192 B). */
export const PLATFORM_RELAY_MAX_ENVELOPE_BYTES = PLANNER_FACT_MAX_SERIALIZED_BYTES;

/** The envelope fields the publisher reads (the full envelope is published unchanged). */
export interface PlatformPublishableEnvelope {
  readonly eventId: string;
  readonly type: string;
  readonly [key: string]: unknown;
}

export type PlatformPublishOutcome = "PUBLISHED" | "ALREADY_PRESENT" | "CONFLICT";

export interface PlatformPublishResult {
  /** One entry per input envelope, in input order. */
  readonly outcomes: ReadonlyArray<{ readonly eventId: string; readonly outcome: PlatformPublishOutcome }>;
}

export class PlatformBackboneTransactionTooLargeError extends Error {
  constructor(readonly size: number) {
    super(`a platform backbone transaction may hold at most ${PLATFORM_BACKBONE_MAX_TRANSACTION_ENVELOPES} envelopes (got ${size})`);
    this.name = "PlatformBackboneTransactionTooLargeError";
  }
}

export class PlatformEnvelopeRejectedError extends Error {
  constructor(
    readonly eventId: string,
    readonly reason: "OVERSIZE" | "NOT_CANONICALIZABLE",
  ) {
    super(`envelope ${eventId} cannot be relayed: ${reason}`);
    this.name = "PlatformEnvelopeRejectedError";
  }
}

/** The canonical text + serialized size of one envelope; throws {@link PlatformEnvelopeRejectedError}. */
export function preparePlatformEnvelope(envelope: PlatformPublishableEnvelope): { canonical: string; bytes: number } {
  let canonical: string;
  try {
    canonical = keCanonicalJson(envelope);
  } catch {
    throw new PlatformEnvelopeRejectedError(String(envelope.eventId), "NOT_CANONICALIZABLE");
  }
  const bytes = Math.max(Buffer.byteLength(JSON.stringify(envelope), "utf8"), Buffer.byteLength(canonical, "utf8"));
  if (bytes > PLATFORM_RELAY_MAX_ENVELOPE_BYTES) throw new PlatformEnvelopeRejectedError(String(envelope.eventId), "OVERSIZE");
  return { canonical, bytes };
}

export interface PlatformPublishOptions {
  /** Transaction-local `statement_timeout` (ms) on the platform transaction. Default 5000. */
  statementTimeoutMs?: number;
  /** Transaction-local `lock_timeout` (ms) on the platform transaction. Default 2000. */
  lockTimeoutMs?: number;
}

/**
 * Publishes `envelopes` in ONE platform transaction (committed when this resolves). A CONFLICT row is left as it is and
 * reported; the other rows of the transaction still commit. Throws (nothing committed) on a too-large batch, a rejected
 * envelope or any database error.
 */
export async function publishPlatformTransaction(
  platformSql: postgres.Sql,
  envelopes: readonly PlatformPublishableEnvelope[],
  options: PlatformPublishOptions = {},
): Promise<PlatformPublishResult> {
  if (envelopes.length > PLATFORM_BACKBONE_MAX_TRANSACTION_ENVELOPES) {
    throw new PlatformBackboneTransactionTooLargeError(envelopes.length);
  }
  if (envelopes.length === 0) return { outcomes: [] };
  const prepared = envelopes.map((e) => ({ envelope: e, ...preparePlatformEnvelope(e) }));
  const statementTimeoutMs = Math.max(1, Math.trunc(options.statementTimeoutMs ?? 5000));
  const lockTimeoutMs = Math.max(1, Math.trunc(options.lockTimeoutMs ?? 2000));

  const outcomes = await platformSql.begin(async (tx) => {
    await tx`
      SELECT set_config('statement_timeout', ${String(statementTimeoutMs)}, true),
             set_config('lock_timeout', ${String(lockTimeoutMs)}, true)
    `;
    const out: Array<{ eventId: string; outcome: PlatformPublishOutcome }> = [];
    for (const { envelope, canonical } of prepared) {
      const eventId = String(envelope.eventId);
      const inserted = await tx<{ event_id: string }[]>`
        INSERT INTO platform_event_backbone (event_id, event_type, canonical_envelope, envelope)
        VALUES (${eventId}::uuid, ${String(envelope.type)}, ${canonical}, ${canonical}::text::jsonb)
        ON CONFLICT (event_id) DO NOTHING
        RETURNING event_id::text AS event_id
      `;
      if (inserted.length === 1) {
        out.push({ eventId, outcome: "PUBLISHED" });
        continue;
      }
      const existing = await tx<{ canonical_envelope: string }[]>`
        SELECT canonical_envelope FROM platform_event_backbone WHERE event_id = ${eventId}::uuid
      `;
      out.push({
        eventId,
        outcome: existing.length === 1 && existing[0].canonical_envelope === canonical ? "ALREADY_PRESENT" : "CONFLICT",
      });
    }
    return out;
  });
  return { outcomes: outcomes as PlatformPublishResult["outcomes"] };
}

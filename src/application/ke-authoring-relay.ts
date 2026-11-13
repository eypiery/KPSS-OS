/**
 * @fileoverview W5-E (WAVE5_EXECUTION_BRIEF §4 "W5-E", §1 C9/C10, §7 W2-1) — the Core Knowledge Engine AUTHORING FACT
 * RELAY: Core `ke_authoring_fact` (migration 0054) → the local platform event backbone (`platform_event_backbone`, the
 * table the Spring foundation provisions — `PostgresEventBackbone.ensureSchema`), which the W5-H shadow consumer reads
 * with the `(append_xid, event_id)` keyset.
 *
 * Follows the `src/lib/account-lifecycle/registration-relay.ts` pattern (two injected SQL runners, `FOR UPDATE SKIP
 * LOCKED` claim inside a Core transaction, `INSERT … ON CONFLICT (event_id) DO NOTHING` publish, mark processed, bounded
 * sanitised `last_error`), with what an ORDERED stream needs on top:
 *
 *  - ALLOW-LIST: exactly `knowledge_engine.legacy.mutation_recorded` v1 (type filter in the claim, plus the strict W5-C
 *    admission predicate on every envelope). Nothing else is ever read or published.
 *  - SEQUENCE ORDER: rows are claimed ordered by the bigint `ke_authoring_fact.sequence` COLUMN (qualified on purpose:
 *    the select list renders `sequence::text`, and a bare `ORDER BY sequence` would bind to that text alias and sort
 *    "10" before "2", stalling the head-of-line check at every digit boundary), and the relay is SINGLE-FLIGHT (a transaction-scoped advisory
 *    lock; a second concurrent pass returns `busy` and claims nothing). Every fact is published in ITS OWN backbone
 *    transaction, sequentially, so the backbone `append_xid` order equals the sequence order (one multi-row backbone
 *    transaction would share one `append_xid` and the consumer would order those rows by random `event_id`).
 *  - HEAD-OF-LINE: the claimed batch must start at the lowest unprocessed sequence and be contiguous; the pass stops at
 *    the FIRST fact that cannot be published (that row gets `attempt_count + 1` and `last_error`; every later fact stays
 *    unclaimed), because publishing past it would hand the consumer a gap. A poison fact therefore halts the stream
 *    until an operator acts — fail closed, never skipped.
 *  - SIZE RE-CHECK (brief §7 W2-1): the producer stores `envelope_bytes` = UTF-8 bytes of `JSON.stringify(envelope)`
 *    (CHECK <= 262144) next to a jsonb `envelope` the database cannot measure the same way. The relay re-parses the
 *    stored envelope strictly, recomputes that exact measure and refuses the fact when it differs from
 *    `envelope_bytes` (`ENVELOPE_BYTES_MISMATCH`) or exceeds the limit (`ENVELOPE_OVERSIZE`). A jsonb round trip keeps
 *    the measure: key order changes but every key, string escape and shortest-round-trip number text is the same.
 *  - IDEMPOTENT + FAIL-CLOSED publish: the backbone `canonical_envelope` is the RFC 8785 canonical JSON (`keCanonicalJson`,
 *    the W5-C canonicalizer, sha256-identical to Spring's `KeCanonicalJson`). An existing row with the same canonical
 *    envelope is ALREADY_PRESENT (a crash between publish and the Core commit just re-publishes); a DIFFERENT one under
 *    the same `event_id` is an envelope-hash mismatch → {@link KeBackbonePublishConflictError}, never overwritten.
 *  - The envelope is bound as TEXT and cast in SQL (`$4::text::jsonb`) — the registration relay's postgres.js lesson.
 *
 * AT-LEAST-ONCE; the consumer de-duplicates by `(aggregateVersion, eventId)` (`classifyKeLegacyFactSequence`).
 * COMPOSITION-ABSENT: a library over two injected runners; the only caller is the one-shot operator drain
 * `scripts/ke/run-authoring-relay.ts` (LOCAL databases only). No scheduler, no deployed worker.
 */

import {
  KE_LEGACY_FACT_MAX_ENVELOPE_BYTES,
  KE_LEGACY_MUTATION_EVENT_TYPE,
  isKeCanonicalizable,
  keCanonicalJson,
  keLegacyFactAdmissionFailure,
  keParseStrictJson,
  keUtf8ByteLength,
  type KeLegacyMutationRecordedEvent,
} from "@kpss/contracts";
import { keSha256Hex } from "@/lib/knowledge-engine/content-hash";
import type { KeSqlRunner } from "@/lib/knowledge-engine/authoring-snapshot";

export type { KeSqlRunner } from "@/lib/knowledge-engine/authoring-snapshot";

const DEFAULT_BATCH = 100;
const MAX_BATCH = 500;
const MAX_LAST_ERROR = 500;
const DEFAULT_MAX_PASSES = 1000;
/** The single-flight advisory lock key (transaction scoped). */
const RELAY_LOCK_NAME = "kpss-os:ke-authoring-relay";

// ---------------------------------------------------------------------------------------------------------------------
// errors
// ---------------------------------------------------------------------------------------------------------------------

export type KeRelayRejectionCode =
  | "NON_CANONICAL_JSON"
  | "INVALID_ENVELOPE"
  | "INVALID_PAYLOAD"
  | "ENVELOPE_OVERSIZE"
  | "ENVELOPE_BYTES_MISMATCH"
  | "EVENT_ID_MISMATCH"
  | "SEQUENCE_MISMATCH";

/** A stored fact the relay refuses to publish (it halts the stream at that fact). */
export class KeRelayFactRejectedError extends Error {
  constructor(
    readonly code: KeRelayRejectionCode,
    readonly sequence: number,
  ) {
    super(`ke_authoring_fact sequence ${sequence} is not publishable: ${code}`);
    this.name = "KeRelayFactRejectedError";
  }
}

/** The backbone already holds a DIFFERENT envelope under this event id (envelope-hash mismatch). */
export class KeBackbonePublishConflictError extends Error {
  constructor(
    readonly eventId: string,
    readonly expectedHash: string,
    readonly storedHash: string | null,
  ) {
    super(`the backbone already holds a different envelope under event ${eventId} (expected sha256 ${expectedHash}, stored ${storedHash ?? "none"})`);
    this.name = "KeBackbonePublishConflictError";
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// envelope verification + publish
// ---------------------------------------------------------------------------------------------------------------------

/** One claimed `ke_authoring_fact` row (bigints / uuids as text). */
export interface KeAuthoringFactRow {
  readonly sequence: number;
  readonly eventId: string;
  readonly envelopeText: string;
  readonly envelopeBytes: number;
}

/** A verified, publishable fact: the envelope and its RFC 8785 canonical text. */
export interface KeRelayEnvelope {
  readonly envelope: KeLegacyMutationRecordedEvent;
  readonly canonical: string;
}

/**
 * Re-verifies one stored fact before it may leave Core: strict JSON, the exact producer size measure against
 * `envelope_bytes` and the 262144 limit, the strict W5-C admission predicate (type / v1 / payload), and the row ↔ envelope
 * identity (`event_id`, `sequence` = `aggregateVersion`). Throws {@link KeRelayFactRejectedError}.
 */
export function verifyKeAuthoringFact(row: KeAuthoringFactRow): KeRelayEnvelope {
  let parsed: unknown;
  try {
    parsed = keParseStrictJson(row.envelopeText);
  } catch {
    throw new KeRelayFactRejectedError("NON_CANONICAL_JSON", row.sequence);
  }
  if (!isKeCanonicalizable(parsed)) throw new KeRelayFactRejectedError("NON_CANONICAL_JSON", row.sequence);
  const bytes = keUtf8ByteLength(JSON.stringify(parsed));
  if (bytes > KE_LEGACY_FACT_MAX_ENVELOPE_BYTES) throw new KeRelayFactRejectedError("ENVELOPE_OVERSIZE", row.sequence);
  if (bytes !== row.envelopeBytes) throw new KeRelayFactRejectedError("ENVELOPE_BYTES_MISMATCH", row.sequence);
  const admission = keLegacyFactAdmissionFailure(parsed);
  if (admission !== null) throw new KeRelayFactRejectedError(admission as KeRelayRejectionCode, row.sequence);
  const envelope = parsed as KeLegacyMutationRecordedEvent;
  if (envelope.eventId !== row.eventId) throw new KeRelayFactRejectedError("EVENT_ID_MISMATCH", row.sequence);
  if (envelope.aggregateVersion !== row.sequence) throw new KeRelayFactRejectedError("SEQUENCE_MISMATCH", row.sequence);
  return { envelope, canonical: keCanonicalJson(envelope) };
}

export type KePublishOutcome = "PUBLISHED" | "ALREADY_PRESENT";

/**
 * Publishes one verified fact to `platform_event_backbone` in its own (auto-commit) backbone transaction.
 * `ON CONFLICT (event_id) DO NOTHING`; an existing row must carry the identical canonical envelope.
 */
export async function publishKeFactToPlatformBackbone(backbone: KeSqlRunner, fact: KeRelayEnvelope): Promise<KePublishOutcome> {
  const { envelope, canonical } = fact;
  const inserted = await backbone.query<{ event_id: string }>(
    `INSERT INTO platform_event_backbone (event_id, event_type, canonical_envelope, envelope)
     VALUES ($1::uuid, $2, $3, $4::text::jsonb)
     ON CONFLICT (event_id) DO NOTHING
     RETURNING event_id::text AS event_id`,
    [envelope.eventId, envelope.type, canonical, JSON.stringify(envelope)],
  );
  if (inserted.length === 1) return "PUBLISHED";
  const existing = await backbone.query<{ canonical_envelope: string }>(
    "SELECT canonical_envelope FROM platform_event_backbone WHERE event_id = $1::uuid",
    [envelope.eventId],
  );
  if (existing.length === 1 && existing[0].canonical_envelope === canonical) return "ALREADY_PRESENT";
  throw new KeBackbonePublishConflictError(
    envelope.eventId,
    keSha256Hex(canonical),
    existing.length === 1 ? keSha256Hex(String(existing[0].canonical_envelope)) : null,
  );
}

// ---------------------------------------------------------------------------------------------------------------------
// relay pass + drain
// ---------------------------------------------------------------------------------------------------------------------

export interface KeRelayHalt {
  readonly sequence: number;
  readonly error: string;
}

/**
 * Why a pass claimed nothing although work may remain:
 *  - `LOCK_HELD`: another relay pass holds the single-flight advisory lock (normal under concurrency);
 *  - `HEAD_NOT_CLAIMABLE`: this pass held the lock, but the lowest unprocessed fact could not be claimed as the head of
 *    the batch (row-locked by another session, or not an allow-listed fact) — the stream is STALLED until that clears.
 */
export type KeRelayBusyReason = "LOCK_HELD" | "HEAD_NOT_CLAIMABLE";

export interface KeRelayResult {
  /** Rows claimed by this pass (the contiguous prefix it was allowed to work on). */
  readonly claimed: number;
  readonly published: number;
  readonly alreadyPresent: number;
  /** 0 or 1: the pass stops at its first failure. */
  readonly failed: number;
  /** Another relay pass holds the single-flight lock (or the head fact) — nothing was claimed. */
  readonly busy: boolean;
  /** Set exactly when `busy` is true. */
  readonly busyReason: KeRelayBusyReason | null;
  /** The highest sequence this pass marked processed, or `null`. */
  readonly lastProcessedSequence: number | null;
  readonly halt: KeRelayHalt | null;
}

function sanitizeError(err: unknown): string {
  const raw = err instanceof Error ? `${err.name}: ${err.message}` : "relay failure";
  return raw.replace(/\s+/g, " ").trim().slice(0, MAX_LAST_ERROR);
}

function boundedBatch(batchSize: number | undefined): number {
  return Math.min(Math.max(1, Math.trunc(batchSize ?? DEFAULT_BATCH)), MAX_BATCH);
}

const IDLE: KeRelayResult = { claimed: 0, published: 0, alreadyPresent: 0, failed: 0, busy: false, busyReason: null, lastProcessedSequence: null, halt: null };
const LOCK_HELD: KeRelayResult = { ...IDLE, busy: true, busyReason: "LOCK_HELD" };
const HEAD_NOT_CLAIMABLE: KeRelayResult = { ...IDLE, busy: true, busyReason: "HEAD_NOT_CLAIMABLE" };

/**
 * One bounded relay pass (see the file header): single-flight lock, claim the contiguous unprocessed prefix in sequence
 * order (`FOR UPDATE SKIP LOCKED`), then verify → publish → mark processed fact by fact, stopping at the first failure.
 */
export async function relayKeAuthoringFactsOnce(core: KeSqlRunner, backbone: KeSqlRunner, options: { batchSize?: number } = {}): Promise<KeRelayResult> {
  const limit = boundedBatch(options.batchSize);
  return core.transaction(async (tx) => {
    const [lock] = await tx.query<{ locked: boolean }>("SELECT pg_try_advisory_xact_lock(hashtextextended($1, 0)) AS locked", [RELAY_LOCK_NAME]);
    if (!lock || lock.locked !== true) return LOCK_HELD;

    const claimedRows = await tx.query<{ sequence: string; event_id: string; envelope_text: string; envelope_bytes: number | string }>(
      `SELECT sequence::text AS sequence, event_id::text AS event_id, envelope::text AS envelope_text, envelope_bytes
       FROM public.ke_authoring_fact
       WHERE processed_at IS NULL AND event_type = $1
       ORDER BY public.ke_authoring_fact.sequence
       LIMIT $2
       FOR UPDATE SKIP LOCKED`,
      [KE_LEGACY_MUTATION_EVENT_TYPE, limit],
    );
    const [head] = await tx.query<{ lo: string | null }>("SELECT min(sequence)::text AS lo FROM public.ke_authoring_fact WHERE processed_at IS NULL");
    const lowestUnprocessed = head?.lo === null || head?.lo === undefined ? null : Number(head.lo);
    if (claimedRows.length === 0) return lowestUnprocessed === null ? IDLE : HEAD_NOT_CLAIMABLE;
    const rows: KeAuthoringFactRow[] = claimedRows.map((r) => ({
      sequence: Number(r.sequence),
      eventId: String(r.event_id),
      envelopeText: String(r.envelope_text),
      envelopeBytes: Number(r.envelope_bytes),
    }));
    // a lower unprocessed fact is locked by someone else: publishing ours first would break the order
    if (lowestUnprocessed !== rows[0].sequence) return HEAD_NOT_CLAIMABLE;
    // only the contiguous prefix (a skipped, locked row in the middle ends it)
    let contiguous = 1;
    while (contiguous < rows.length && rows[contiguous].sequence === rows[contiguous - 1].sequence + 1) contiguous++;
    const work = rows.slice(0, contiguous);

    let published = 0;
    let alreadyPresent = 0;
    let lastProcessedSequence: number | null = null;
    for (const row of work) {
      try {
        const outcome = await publishKeFactToPlatformBackbone(backbone, verifyKeAuthoringFact(row));
        if (outcome === "PUBLISHED") published++;
        else alreadyPresent++;
        await tx.query("UPDATE public.ke_authoring_fact SET processed_at = now() WHERE sequence = $1 AND processed_at IS NULL", [row.sequence]);
        lastProcessedSequence = row.sequence;
      } catch (err) {
        const error = sanitizeError(err);
        await tx.query("UPDATE public.ke_authoring_fact SET attempt_count = attempt_count + 1, last_error = $2 WHERE sequence = $1", [row.sequence, error]);
        return { claimed: work.length, published, alreadyPresent, failed: 1, busy: false, busyReason: null, lastProcessedSequence, halt: { sequence: row.sequence, error } };
      }
    }
    return { claimed: work.length, published, alreadyPresent, failed: 0, busy: false, busyReason: null, lastProcessedSequence, halt: null };
  });
}

export interface KeRelayDrainResult {
  readonly passes: number;
  readonly published: number;
  readonly alreadyPresent: number;
  readonly busy: boolean;
  readonly busyReason: KeRelayBusyReason | null;
  readonly lastProcessedSequence: number | null;
  readonly halt: KeRelayHalt | null;
}

/**
 * The one-shot drain: relay passes until nothing is left, a pass halts on a fact, another relay is active, or
 * `maxPasses` is reached (a bound, never an infinite loop).
 */
export async function drainKeAuthoringFacts(
  core: KeSqlRunner,
  backbone: KeSqlRunner,
  options: { batchSize?: number; maxPasses?: number } = {},
): Promise<KeRelayDrainResult> {
  const maxPasses = Math.max(1, Math.trunc(options.maxPasses ?? DEFAULT_MAX_PASSES));
  let passes = 0;
  let published = 0;
  let alreadyPresent = 0;
  let lastProcessedSequence: number | null = null;
  while (passes < maxPasses) {
    const pass = await relayKeAuthoringFactsOnce(core, backbone, options);
    passes++;
    published += pass.published;
    alreadyPresent += pass.alreadyPresent;
    if (pass.lastProcessedSequence !== null) lastProcessedSequence = pass.lastProcessedSequence;
    if (pass.halt !== null || pass.busy || pass.claimed === 0) {
      return { passes, published, alreadyPresent, busy: pass.busy, busyReason: pass.busyReason, lastProcessedSequence, halt: pass.halt };
    }
  }
  return { passes, published, alreadyPresent, busy: false, busyReason: null, lastProcessedSequence, halt: null };
}

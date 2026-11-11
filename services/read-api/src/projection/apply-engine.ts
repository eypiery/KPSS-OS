/**
 * @fileoverview The W4-B ORDERED-STREAM APPLY ENGINE (PLATFORM_ARCHITECTURE §R8 / §R9 /
 * §R10, §C10 / §C11). Source-agnostic; proven with a TEST-ONLY projector. It creates no
 * read-model row of any real source.
 *
 * ONE L4 TRANSACTION. For every call the whole L4 side — the user fence check, the
 * checkpoint lock, the sequence classification, the projector effect, the checkpoint /
 * watermark advance, the gap buffer and the quarantine — commits or rolls back together.
 * The projector effect receives the SAME transaction handle. Nothing here ever commits
 * the effect and the checkpoint separately.
 *
 * NATURAL IDEMPOTENCY (no inbox). An ordered stream is idempotent by itself:
 *   seq <= last_applied_sequence   DUPLICATE   — never re-applied
 *   seq == last_applied_sequence+1 EXPECTED    — applied exactly once, then the contiguous buffer drains
 *   seq >  last_applied_sequence+1 GAP         — NEVER applied across the gap: durably buffered, only
 *                                                THIS stream pauses
 * Correctness comes from the producer sequence — never from `published_at`, `event_id`,
 * arrival order or the backbone scan order. (The R9 "self-contained replacement" exception
 * is NOT used.)
 *
 * The projector runs inside a SAVEPOINT: a failing effect rolls back to it, is retried up
 * to the caller's bounded {@link RetryPolicy}, and is then QUARANTINED (consumer-owned
 * isolation: that stream blocks at the poisoned sequence, every other stream keeps
 * flowing) — without invalidating the events already applied in the same transaction.
 *
 * VERSION WRITE GUARD (W4-T). Every transaction here that writes rows of a projection version first proves, under the
 * projection's shared version lock, that the version is still writable (`assertProjectionVersionWritable`: active, or being
 * built by a rebuild) and throws `ProjectionVersionNotWritableError` otherwise — so after a switch, retire or cancel no
 * write to a version that stopped being writable can commit, whatever the timing.
 */

import postgres from "postgres";
import {
  assertProjectionIdentity,
  assertRetryPolicy,
  assertSourceName,
  assertSourceStream,
  isProducerSequence,
  isUuid,
  type ApplyHooks,
  type BootstrapMode,
  type L4Transaction,
  type OrderedProjector,
  type OrderedStreamEvent,
  type ProjectionIdentity,
  type RetryPolicy,
  type StreamAddress,
  type StreamState,
} from "./model.js";
import { InvalidProjectionInputError, PoisonEventError, SnapshotRegressionError } from "./errors.js";
import { assertProjectionVersionWritable } from "./projection-pointer.js";
import { sanitizeReason } from "./sanitize.js";
import {
  acquireUserGuard,
  bufferEvent,
  countActiveQuarantine,
  countBuffered,
  deleteBufferedUpTo,
  getQuarantine,
  isUserFenced,
  lockCheckpoint,
  resolveQuarantine,
  resolveQuarantineUpTo,
  takeBufferedEvent,
  updateCheckpoint,
  upsertQuarantine,
  type CheckpointRow,
} from "./checkpoint-store.js";

// ---------------------------------------------------------------------------------------------
// outcomes
// ---------------------------------------------------------------------------------------------

export type ApplyOutcome =
  /** The event (and any contiguous buffered successors) were applied; `blockedBy` is set when a buffered successor was quarantined. */
  | { outcome: "APPLIED"; appliedThrough: number; drained: number; streamState: StreamState; blockedBy: BlockedBy | null }
  /** seq <= last_applied_sequence — an idempotent duplicate; no effect was re-applied. */
  | { outcome: "DUPLICATE"; lastAppliedSequence: number; streamState: StreamState }
  /** seq > last_applied+1 — durably buffered; this stream is paused in GAP. */
  | { outcome: "BUFFERED_GAP"; lastAppliedSequence: number; streamState: StreamState }
  /** No baseline attached yet (SNAPSHOT_REQUIRED) — durably buffered; the stream stays WARMING. */
  | { outcome: "BUFFERED_WARMING"; streamState: StreamState }
  /** The stream is blocked behind a quarantined sequence — durably buffered, not applied. */
  | { outcome: "BLOCKED_BY_QUARANTINE"; streamState: StreamState }
  /** The event was poisoned: quarantined; the stream is blocked at its sequence. */
  | { outcome: "QUARANTINED"; errorCode: string; attempts: number; streamState: StreamState }
  /** This exact event is already quarantined (an idempotent redelivery). */
  | { outcome: "ALREADY_QUARANTINED"; streamState: StreamState }
  /** The user is locally fenced — nothing was created or applied. */
  | { outcome: "FENCED" }
  /** The event carries no producer-owned sequence: NOT supported by the ordered-stream foundation. */
  | { outcome: "UNSUPPORTED_ORDERING_MODEL" };

export interface BlockedBy {
  readonly eventId: string;
  readonly sequence: number;
  readonly errorCode: string;
}

export interface ApplyOptions {
  readonly projection: ProjectionIdentity;
  readonly bootstrapMode: BootstrapMode;
  readonly projector: OrderedProjector;
  readonly retry: RetryPolicy;
  readonly event: OrderedStreamEvent;
  readonly hooks?: ApplyHooks;
}

// ---------------------------------------------------------------------------------------------
// the projector attempt (savepoint + bounded retry)
// ---------------------------------------------------------------------------------------------

const SAVEPOINT = "w4b_projector_effect";

type Attempt = { ok: true } | { ok: false; errorCode: string; message: string; attempts: number };

/**
 * Run ONE event's effect inside a savepoint. A failure rolls the savepoint back (the effect
 * leaves no trace and the transaction stays usable); a {@link PoisonEventError} is terminal,
 * anything else is retried up to `retry.maxAttempts` and then reported as exhausted.
 */
async function attemptEffect(
  tx: L4Transaction,
  projector: OrderedProjector,
  event: OrderedStreamEvent,
  retry: RetryPolicy,
): Promise<Attempt> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= retry.maxAttempts; attempt++) {
    await tx.unsafe(`SAVEPOINT ${SAVEPOINT}`);
    try {
      await projector.applyEvent(tx, event);
      await tx.unsafe(`RELEASE SAVEPOINT ${SAVEPOINT}`);
      return { ok: true };
    } catch (err) {
      await tx.unsafe(`ROLLBACK TO SAVEPOINT ${SAVEPOINT}`);
      await tx.unsafe(`RELEASE SAVEPOINT ${SAVEPOINT}`);
      if (err instanceof PoisonEventError) {
        return { ok: false, errorCode: err.code, message: sanitizeReason(err), attempts: attempt };
      }
      lastError = err;
    }
  }
  return { ok: false, errorCode: "PROJECTOR_RETRY_EXHAUSTED", message: sanitizeReason(lastError), attempts: retry.maxAttempts };
}

// ---------------------------------------------------------------------------------------------
// shared steps
// ---------------------------------------------------------------------------------------------

interface Ctx {
  readonly tx: L4Transaction;
  readonly addr: StreamAddress;
  readonly projector: OrderedProjector;
  readonly retry: RetryPolicy;
}

function streamAddress(projection: ProjectionIdentity, event: { sourceName: string; sourceStream: string }): StreamAddress {
  return { projection, sourceName: event.sourceName, sourceStream: event.sourceStream };
}

function validateEvent(projection: ProjectionIdentity, event: OrderedStreamEvent): void {
  assertProjectionIdentity(projection);
  assertSourceName(event.sourceName);
  assertSourceStream(event.sourceStream);
  if (!isUuid(event.eventId)) throw new InvalidProjectionInputError("event id must be a UUID");
  if (event.userId !== null && !isUuid(event.userId)) throw new InvalidProjectionInputError("userId must be a UUID or null");
}

async function quarantineBlocking(ctx: Ctx, event: OrderedStreamEvent, failure: { errorCode: string; message: string; attempts: number }): Promise<void> {
  await upsertQuarantine(ctx.tx, {
    projection: ctx.addr.projection,
    sourceName: ctx.addr.sourceName,
    eventId: event.eventId,
    routable: { sourceStream: event.sourceStream, sequence: event.sequence, userId: event.userId, envelope: event.envelope },
    errorCode: failure.errorCode,
    errorMessage: failure.message,
    attempts: failure.attempts,
  });
}

interface AdvanceResult {
  readonly lastApplied: number;
  readonly drained: number;
  readonly firstApplied: boolean;
  readonly quarantine: { event: OrderedStreamEvent; errorCode: string; attempts: number; isFirst: boolean } | null;
  readonly streamState: StreamState;
}

/**
 * Apply `first` (when given; it MUST be the next expected sequence), then drain every
 * IMMEDIATELY contiguous buffered successor in order, stopping at the next gap or at a
 * poisoned event. Finalizes the checkpoint (watermark, highest-seen, freshness, state).
 * All inside the caller's transaction.
 */
async function advanceAndDrain(
  ctx: Ctx,
  cp: { lastAppliedSequence: number; highestSeenSequence: number },
  first: OrderedStreamEvent | null,
  options: { setBaselineAttached?: boolean; baselineAsOf?: string | null; applied: boolean },
): Promise<AdvanceResult> {
  const { tx, addr, projector, retry } = ctx;
  let last = cp.lastAppliedSequence;
  let drained = 0;
  let firstApplied = false;
  let asOf: string | null = options.baselineAsOf ?? null;
  let anyApplied = options.applied;
  let quarantine: AdvanceResult["quarantine"] = null;
  let highest = Math.max(cp.highestSeenSequence, last);

  if (first) {
    highest = Math.max(highest, first.sequence);
    // a stale buffered copy of the very sequence being applied would shadow nothing, but never keep it
    await takeBufferedEvent(tx, addr, first.sequence);
    const r = await attemptEffect(tx, projector, first, retry);
    if (r.ok) {
      last = first.sequence;
      firstApplied = true;
      anyApplied = true;
      if (first.occurredAt && (!asOf || first.occurredAt > asOf)) asOf = first.occurredAt;
    } else {
      await quarantineBlocking(ctx, first, r);
      quarantine = { event: first, errorCode: r.errorCode, attempts: r.attempts, isFirst: true };
    }
  }

  while (!quarantine) {
    const next = await takeBufferedEvent(tx, addr, last + 1);
    if (!next) break;
    highest = Math.max(highest, next.sequence);
    const r = await attemptEffect(tx, projector, next, retry);
    if (r.ok) {
      last = next.sequence;
      drained += 1;
      anyApplied = true;
      if (next.occurredAt && (!asOf || next.occurredAt > asOf)) asOf = next.occurredAt;
    } else {
      await quarantineBlocking(ctx, next, r);
      quarantine = { event: next, errorCode: r.errorCode, attempts: r.attempts, isFirst: false };
    }
  }

  // A stream stays QUARANTINED while ANY active quarantine of it remains (e.g. a re-attach at the same
  // watermark does not supersede a poisoned next sequence); otherwise GAP while a buffered tail waits.
  const activeQuarantine = quarantine ? 1 : await countActiveQuarantine(tx, addr);
  const stillBuffered = activeQuarantine > 0 ? 0 : await countBuffered(tx, addr);
  const streamState: StreamState = activeQuarantine > 0 ? "QUARANTINED" : stillBuffered > 0 ? "GAP" : "LIVE";
  await updateCheckpoint(tx, addr, {
    streamState,
    lastAppliedSequence: last,
    baselineAttached: options.setBaselineAttached ? true : undefined,
    highestSeenAtLeast: highest,
    applied: anyApplied,
    asOf,
  });
  return { lastApplied: last, drained, firstApplied, quarantine, streamState };
}

async function guardAndFence(tx: L4Transaction, userId: string | null): Promise<boolean> {
  if (userId === null) return false;
  await acquireUserGuard(tx, userId);
  return isUserFenced(tx, userId);
}

// ---------------------------------------------------------------------------------------------
// applyOrderedEvent
// ---------------------------------------------------------------------------------------------

async function applyInTransaction(tx: L4Transaction, o: ApplyOptions): Promise<ApplyOutcome> {
  const { projection, event } = o;
  const addr = streamAddress(projection, event);
  const ctx: Ctx = { tx, addr, projector: o.projector, retry: o.retry };

  if (!isProducerSequence(event.sequence)) return { outcome: "UNSUPPORTED_ORDERING_MODEL" };

  // 1. reject if the user is locally fenced (no state may be created for them)
  if (await guardAndFence(tx, event.userId)) return { outcome: "FENCED" };

  // 2. find / create and LOCK the checkpoint — same-stream appliers serialize here
  const cp = await lockCheckpoint(tx, addr, event.userId, o.bootstrapMode);

  // A stream is owned by exactly one user: an event claiming another owner is untrustworthy
  const claimedOwner = event.userId?.toLowerCase() ?? null;
  if (cp.userId !== claimedOwner) {
    await upsertQuarantine(tx, {
      projection,
      sourceName: event.sourceName,
      eventId: event.eventId,
      routable: null,
      errorCode: "STREAM_OWNER_MISMATCH",
      errorMessage: "the event's owner does not match the stream's recorded owner",
      attempts: 1,
    });
    return { outcome: "QUARANTINED", errorCode: "STREAM_OWNER_MISMATCH", attempts: 1, streamState: cp.streamState };
  }

  // 3. an already-quarantined event is an idempotent redelivery — never retried, never duplicated
  const existing = await getQuarantine(tx, projection, event.sourceName, event.eventId);
  if (existing?.state === "QUARANTINED") return { outcome: "ALREADY_QUARANTINED", streamState: cp.streamState };

  // 4. classify by the PRODUCER sequence
  if (!cp.baselineAttached) {
    await bufferEvent(tx, addr, event);
    await updateCheckpoint(tx, addr, { streamState: "WARMING", highestSeenAtLeast: event.sequence, applied: false });
    return { outcome: "BUFFERED_WARMING", streamState: "WARMING" };
  }
  if (event.sequence <= cp.lastAppliedSequence) {
    return { outcome: "DUPLICATE", lastAppliedSequence: cp.lastAppliedSequence, streamState: cp.streamState };
  }
  if (cp.streamState === "QUARANTINED") {
    await bufferEvent(tx, addr, event);
    await updateCheckpoint(tx, addr, { streamState: "QUARANTINED", highestSeenAtLeast: event.sequence, applied: false });
    return { outcome: "BLOCKED_BY_QUARANTINE", streamState: "QUARANTINED" };
  }
  if (event.sequence > cp.lastAppliedSequence + 1) {
    await bufferEvent(tx, addr, event);
    await updateCheckpoint(tx, addr, { streamState: "GAP", highestSeenAtLeast: event.sequence, applied: false });
    return { outcome: "BUFFERED_GAP", lastAppliedSequence: cp.lastAppliedSequence, streamState: "GAP" };
  }

  // 5. EXPECTED: apply once, advance the checkpoint, drain the contiguous buffer
  return finishAdvance(await advanceAndDrain(ctx, cp, event, { applied: false }));
}

function finishAdvance(r: AdvanceResult): ApplyOutcome {
  if (r.quarantine?.isFirst) {
    return { outcome: "QUARANTINED", errorCode: r.quarantine.errorCode, attempts: r.quarantine.attempts, streamState: r.streamState };
  }
  return {
    outcome: "APPLIED",
    appliedThrough: r.lastApplied,
    drained: r.drained,
    streamState: r.streamState,
    blockedBy: r.quarantine
      ? { eventId: r.quarantine.event.eventId, sequence: r.quarantine.event.sequence, errorCode: r.quarantine.errorCode }
      : null,
  };
}

/**
 * Apply ONE ordered event under the rules above, in ONE L4 transaction. Returns only after
 * that transaction COMMITTED (so a caller may then — and only then — acknowledge the
 * transport message). A thrown error means NOTHING was committed.
 */
export async function applyOrderedEvent(sql: postgres.Sql, o: ApplyOptions): Promise<ApplyOutcome> {
  validateEvent(o.projection, o.event);
  assertRetryPolicy(o.retry);
  return sql.begin(async (tx) => {
    await assertProjectionVersionWritable(tx, o.projection);
    const result = await applyInTransaction(tx, o);
    await o.hooks?.beforeCommit?.();
    return result;
  });
}

// ---------------------------------------------------------------------------------------------
// attachSnapshotAtWatermark
// ---------------------------------------------------------------------------------------------

export type AttachOutcome =
  | { outcome: "ATTACHED"; watermark: number; appliedThrough: number; drained: number; streamState: StreamState; blockedBy: BlockedBy | null }
  | { outcome: "FENCED" };

export interface AttachOptions {
  readonly projection: ProjectionIdentity;
  readonly sourceName: string;
  readonly sourceStream: string;
  readonly userId: string | null;
  readonly bootstrapMode: BootstrapMode;
  /** The source watermark W the snapshot is consistent with (producer sequence, integer >= 0). */
  readonly watermark: number;
  /** Applies the snapshot's effect THROUGH THE SAME L4 TRANSACTION. A throw leaves the checkpoint untouched. */
  readonly applySnapshot: (tx: L4Transaction) => Promise<void>;
  /** Used to drain the buffered tail above W. */
  readonly projector: OrderedProjector;
  readonly retry: RetryPolicy;
  /** The snapshot's own freshness timestamp (ISO); `now()` when absent. */
  readonly asOf?: string | null;
  readonly hooks?: ApplyHooks;
}

/**
 * GENERIC transactional baseline attach (R10): in ONE L4 transaction apply the snapshot
 * through the caller's callback, set `last_applied_sequence = W`, discard buffered events
 * <= W and resolve quarantines <= W (the snapshot already covers them), then drain the
 * contiguous buffered tail > W. W4-B never fetches a snapshot and has no trigger policy.
 */
export async function attachSnapshotAtWatermark(sql: postgres.Sql, o: AttachOptions): Promise<AttachOutcome> {
  assertProjectionIdentity(o.projection);
  assertSourceName(o.sourceName);
  assertSourceStream(o.sourceStream);
  assertRetryPolicy(o.retry);
  if (o.userId !== null && !isUuid(o.userId)) throw new InvalidProjectionInputError("userId must be a UUID or null");
  if (!Number.isSafeInteger(o.watermark) || o.watermark < 0) {
    throw new InvalidProjectionInputError("the snapshot watermark must be an integer >= 0");
  }

  return sql.begin(async (tx) => {
    const addr: StreamAddress = { projection: o.projection, sourceName: o.sourceName, sourceStream: o.sourceStream };
    const ctx: Ctx = { tx, addr, projector: o.projector, retry: o.retry };

    await assertProjectionVersionWritable(tx, o.projection);
    if (await guardAndFence(tx, o.userId)) return { outcome: "FENCED" } as AttachOutcome;

    const cp = await lockCheckpoint(tx, addr, o.userId, o.bootstrapMode);
    if (cp.userId !== (o.userId?.toLowerCase() ?? null)) throw new InvalidProjectionInputError("the stream belongs to a different owner");
    // never regress below what is already applied: events between W and last_applied are gone from the buffer
    if (cp.baselineAttached && o.watermark < cp.lastAppliedSequence) {
      throw new SnapshotRegressionError(o.watermark, cp.lastAppliedSequence);
    }

    // the snapshot effect — through the SAME transaction; a throw rolls everything back
    await o.applySnapshot(tx);

    await deleteBufferedUpTo(tx, addr, o.watermark);
    await resolveQuarantineUpTo(tx, addr, o.watermark);

    const base: CheckpointRow = { ...cp, lastAppliedSequence: o.watermark, baselineAttached: true };
    const r = await advanceAndDrain(ctx, base, null, {
      setBaselineAttached: true,
      baselineAsOf: o.asOf ?? null,
      applied: true,
    });
    await o.hooks?.beforeCommit?.();
    return {
      outcome: "ATTACHED",
      watermark: o.watermark,
      appliedThrough: r.lastApplied,
      drained: r.drained,
      streamState: r.streamState,
      blockedBy: r.quarantine
        ? { eventId: r.quarantine.event.eventId, sequence: r.quarantine.event.sequence, errorCode: r.quarantine.errorCode }
        : null,
    } as AttachOutcome;
  });
}

// ---------------------------------------------------------------------------------------------
// quarantine: unroutable poison + re-drive
// ---------------------------------------------------------------------------------------------

export interface UnroutableQuarantineOptions {
  readonly projection: ProjectionIdentity;
  readonly sourceName: string;
  readonly eventId: string;
  readonly errorCode: string;
  readonly reason: unknown;
}

/**
 * Quarantine an event whose stream / user cannot be trusted (an invalid envelope, a missing
 * sequence, a subscription mismatch). Sanitized metadata ONLY — no stream, no user, no payload —
 * and it blocks NO stream. Idempotent per (projection, version, source, event).
 */
export async function quarantineUnroutableEvent(sql: postgres.Sql, o: UnroutableQuarantineOptions): Promise<void> {
  assertProjectionIdentity(o.projection);
  assertSourceName(o.sourceName);
  if (!isUuid(o.eventId)) throw new InvalidProjectionInputError("event id must be a UUID");
  if (!/^[A-Z][A-Z0-9_]{0,63}$/.test(o.errorCode)) throw new InvalidProjectionInputError("error code must be upper snake case");
  await sql.begin(async (tx) => {
    await assertProjectionVersionWritable(tx, o.projection);
    await upsertQuarantine(tx, {
      projection: o.projection,
      sourceName: o.sourceName,
      eventId: o.eventId,
      routable: null,
      errorCode: o.errorCode,
      errorMessage: sanitizeReason(o.reason),
      attempts: 1,
    });
  });
}

export type RedriveOutcome =
  | { outcome: "REDRIVEN"; apply: ApplyOutcome }
  | { outcome: "NOT_FOUND" }
  | { outcome: "NOT_QUARANTINED" }
  | { outcome: "NOT_REDRIVABLE" }
  | { outcome: "FENCED" };

export interface RedriveOptions {
  readonly projection: ProjectionIdentity;
  readonly sourceName: string;
  readonly eventId: string;
  readonly bootstrapMode: BootstrapMode;
  readonly projector: OrderedProjector;
  readonly retry: RetryPolicy;
  readonly hooks?: ApplyHooks;
}

/**
 * Explicit re-drive of a ROUTABLE quarantined event (primitive only — no operator UI or
 * workflow): in ONE L4 transaction unblock the stream, re-apply the stored validated event
 * (then drain the buffered tail). If it fails again it is quarantined again (attempts
 * accumulate). Idempotent: a non-active quarantine is `NOT_QUARANTINED`.
 */
export async function redriveQuarantinedEvent(sql: postgres.Sql, o: RedriveOptions): Promise<RedriveOutcome> {
  assertProjectionIdentity(o.projection);
  assertSourceName(o.sourceName);
  assertRetryPolicy(o.retry);
  if (!isUuid(o.eventId)) throw new InvalidProjectionInputError("event id must be a UUID");

  return sql.begin(async (tx) => {
    await assertProjectionVersionWritable(tx, o.projection);
    const q = await getQuarantine(tx, o.projection, o.sourceName, o.eventId, true);
    if (!q) return { outcome: "NOT_FOUND" } as RedriveOutcome;
    if (q.state !== "QUARANTINED") return { outcome: "NOT_QUARANTINED" } as RedriveOutcome;
    if (q.sourceStream === null || q.sequence === null || q.envelope === null) return { outcome: "NOT_REDRIVABLE" } as RedriveOutcome;

    const event: OrderedStreamEvent = {
      eventId: o.eventId,
      sourceName: o.sourceName,
      sourceStream: q.sourceStream,
      userId: q.userId,
      sequence: q.sequence,
      occurredAt: null,
      envelope: q.envelope,
    };
    if (await guardAndFence(tx, event.userId)) return { outcome: "FENCED" } as RedriveOutcome;

    const addr = streamAddress(o.projection, event);
    const cp = await lockCheckpoint(tx, addr, event.userId, o.bootstrapMode);
    if (!cp.baselineAttached || q.sequence !== cp.lastAppliedSequence + 1) return { outcome: "NOT_REDRIVABLE" } as RedriveOutcome;

    await resolveQuarantine(tx, o.projection, o.sourceName, o.eventId, "RESOLVED_BY_REDRIVE");
    const ctx: Ctx = { tx, addr, projector: o.projector, retry: o.retry };
    const apply = finishAdvance(await advanceAndDrain(ctx, cp, event, { applied: false }));
    await o.hooks?.beforeCommit?.();
    return { outcome: "REDRIVEN", apply } as RedriveOutcome;
  });
}

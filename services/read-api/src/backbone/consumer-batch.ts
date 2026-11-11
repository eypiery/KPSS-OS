/**
 * @fileoverview One bounded consume pass: read → apply in L4 → ACK AFTER the L4 commit
 * (W4-B). This is a FUNCTION, not a worker: there is no loop, no process entrypoint and no
 * production subscription anywhere in this package — the substrate is exercised by tests
 * and by later, separately authorized slices.
 *
 * ACK ORDER (critical). The backbone ack is a DIFFERENT database transaction from the L4
 * one, with no 2PC between them. The order is therefore always:
 *
 *   1. the L4 transaction (effect + checkpoint + buffer + quarantine) COMMITS
 *   2. THEN the transport receipt is written
 *
 * and NEVER the reverse. The crash windows are all safe:
 *   A. crash before the L4 commit  → nothing was written, nothing acked → the event redelivers
 *   B. crash after commit, before ack → redelivery is absorbed by the checkpoint
 *      (seq <= last_applied_sequence = DUPLICATE) and then acked
 *   C. crash after a quarantine commit, before ack → redelivery finds the existing
 *      quarantine (ALREADY_QUARANTINED — no duplicate row) and then acks
 *
 * W4-T VERSION WRITE GUARD. Each target's L4 transaction first proves its version is still writable (the apply engine's
 * guard). A target whose version stopped being writable between the target resolution and its write (a switch, retire or
 * cancel committed meanwhile — e.g. a stalled pass) rolls back, is counted `VERSION_NOT_WRITABLE` (`dual.…` for a further
 * target) and the message is NOT acked: it redelivers on the next pass, which resolves its targets afresh (every version
 * idempotent by the producer sequence). A stale target set can therefore neither write a dead version nor lose a message.
 */

import type postgres from "postgres";
import {
  applyOrderedEvent,
  quarantineUnroutableEvent,
  type ApplyOutcome,
} from "../projection/apply-engine.js";
import { InvalidProjectionInputError, ProjectionVersionNotWritableError } from "../projection/errors.js";
import {
  assertProjectionIdentity,
  assertRetryPolicy,
  type OrderedProjector,
  type ProjectionIdentity,
  type RetryPolicy,
} from "../projection/model.js";
import { extractOrderedEvent, type OrderedSourceBinding } from "../projection/ordered-source.js";
import type { BackboneMessage, BackboneReader } from "./backbone-reader.js";

export interface BoundSource {
  readonly binding: OrderedSourceBinding;
  readonly projector: OrderedProjector;
}

/** Test seams for the crash windows. A thrown error simulates a process crash at that point. */
export interface ConsumerFailpoints {
  /** Inside the L4 transaction, just before it commits. */
  beforeL4Commit?: (ctx: { eventId: string }) => void | Promise<void>;
  /** After the L4 commit returned, before the transport ack. */
  afterL4CommitBeforeAck?: (ctx: { eventId: string; outcome: string }) => void | Promise<void>;
  /** W4-T: after the pass resolved its projection targets, before its first write (a stalled pass). */
  afterResolveTargets?: (ctx: { versions: readonly number[] }) => void | Promise<void>;
}

/** W4-T: one projection VERSION a pass applies to, with that version's own projectors (bound to the same subscriptions). */
export interface ConsumeTarget {
  readonly projection: ProjectionIdentity;
  readonly sources: readonly BoundSource[];
}

export interface ConsumeBatchOptions {
  readonly reader: BackboneReader;
  readonly l4: postgres.Sql;
  /** The projection applied to when no `resolveTargets` is given. */
  readonly projection: ProjectionIdentity;
  /** The bound sources: their subscriptions are the fetch filter (and, without `resolveTargets`, their projectors apply). */
  readonly sources: readonly BoundSource[];
  /**
   * W4-T dual-apply: the projection versions this pass applies every fetched message to, in order (the FIRST is the primary
   * — its outcomes are the pass's `byOutcome`; every further target's outcomes are counted under `dual.<OUTCOME>`). It is
   * resolved AFTER the fetch, deliberately: a rebuild initialized before the fetch is then always seen, and a message fetched
   * before the rebuild's init was published — hence committed by its owner — before any of the rebuild's snapshots, so the
   * snapshot already covers it. The message is acked only after EVERY target's L4 transaction committed.
   */
  readonly resolveTargets?: () => Promise<readonly ConsumeTarget[]>;
  readonly retry: RetryPolicy;
  readonly batchSize: number;
  readonly failpoints?: ConsumerFailpoints;
}

export interface ConsumeBatchResult {
  readonly fetched: number;
  readonly acked: number;
  /** Count per apply outcome (e.g. APPLIED, DUPLICATE, BUFFERED_GAP) plus QUARANTINED_UNROUTABLE and VERSION_NOT_WRITABLE. */
  readonly byOutcome: Readonly<Record<string, number>>;
}

function majorOf(version: string): number | null {
  const m = /^(\d+)\./.exec(version);
  return m ? Number(m[1]) : null;
}

function sourceFor(sources: readonly BoundSource[], message: BackboneMessage): BoundSource | undefined {
  const major = majorOf(message.contractVersion);
  return sources.find((s) => s.binding.subscription.eventType === message.eventType && s.binding.subscription.contractMajor === major);
}

/** The label of a target whose version stopped being writable (its transaction rolled back; the message is not acked). */
const VERSION_NOT_WRITABLE = "VERSION_NOT_WRITABLE";

/**
 * Applies ONE message to ONE target in that target's own L4 transaction(s); returns the outcome label, or null when unbound
 * there. A target whose version is no longer writable rolled back and is labelled {@link VERSION_NOT_WRITABLE}.
 */
async function applyToTarget(o: ConsumeBatchOptions, target: ConsumeTarget, message: BackboneMessage, primary: boolean): Promise<string | null> {
  try {
    return await writeToTarget(o, target, message, primary);
  } catch (error) {
    if (error instanceof ProjectionVersionNotWritableError) return VERSION_NOT_WRITABLE;
    throw error;
  }
}

async function writeToTarget(o: ConsumeBatchOptions, target: ConsumeTarget, message: BackboneMessage, primary: boolean): Promise<string | null> {
  const bound = sourceFor(target.sources, message);
  if (!bound) return null;
  const extracted = extractOrderedEvent(bound.binding, message);
  if (extracted.kind === "ORDERED") {
    const outcome: ApplyOutcome = await applyOrderedEvent(o.l4, {
      projection: target.projection,
      bootstrapMode: bound.binding.bootstrapMode,
      projector: bound.projector,
      retry: o.retry,
      event: extracted.event,
      hooks: primary ? { beforeCommit: () => o.failpoints?.beforeL4Commit?.({ eventId: message.eventId }) } : undefined,
    });
    return outcome.outcome;
  }
  // an event we cannot route to a stream is quarantined BY EVENT ID (no stream, no user,
  // no payload) — it blocks nothing — and only then acked, so it can never head-of-line
  // block the retrieval
  const errorCode = extracted.kind === "UNSUPPORTED_ORDERING_MODEL" ? "UNSUPPORTED_ORDERING_MODEL" : extracted.errorCode;
  await quarantineUnroutableEvent(o.l4, {
    projection: target.projection,
    sourceName: bound.binding.sourceName,
    eventId: message.eventId,
    errorCode,
    reason: extracted.reason,
  });
  return "QUARANTINED_UNROUTABLE";
}

export async function consumeBatchOnce(o: ConsumeBatchOptions): Promise<ConsumeBatchResult> {
  assertProjectionIdentity(o.projection);
  assertRetryPolicy(o.retry);
  if (!Array.isArray(o.sources) || o.sources.length === 0) {
    throw new InvalidProjectionInputError("a consume pass needs at least one explicitly bound ordered source");
  }

  // EXPLICIT subscription filter — only what is bound is ever fetched
  const messages = await o.reader.fetchBatch(
    o.sources.map((s) => s.binding.subscription),
    o.batchSize,
  );

  // W4-T: the targets are resolved only AFTER the fetch (see `resolveTargets`)
  const targets: readonly ConsumeTarget[] = o.resolveTargets ? await o.resolveTargets() : [{ projection: o.projection, sources: o.sources }];
  if (targets.length === 0) throw new InvalidProjectionInputError("a consume pass needs at least one projection target");
  for (const target of targets) assertProjectionIdentity(target.projection);
  await o.failpoints?.afterResolveTargets?.({ versions: targets.map((t) => t.projection.version) });

  const byOutcome: Record<string, number> = {};
  const count = (key: string) => {
    byOutcome[key] = (byOutcome[key] ?? 0) + 1;
  };
  let acked = 0;

  for (const message of messages) {
    if (!sourceFor(o.sources, message)) continue; // not bound here: leave it for its own consumer — never acked, never touched

    const labels: string[] = [];
    let refused = false;
    for (const [index, target] of targets.entries()) {
      const label = await applyToTarget(o, target, message, index === 0);
      if (label === VERSION_NOT_WRITABLE) refused = true;
      if (label !== null) labels.push(index === 0 ? label : `dual.${label}`);
    }
    const outcomeLabel = labels[0] ?? "UNBOUND_IN_TARGET";
    if (refused) {
      // a stale target set (a switch / retire / cancel committed since the resolution): never acked — the next pass
      // redelivers it to the targets resolved then
      for (const label of labels) count(label);
      continue;
    }

    // ---- every target's L4 transaction has COMMITTED. Only now may the transport ack happen. ----
    await o.failpoints?.afterL4CommitBeforeAck?.({ eventId: message.eventId, outcome: outcomeLabel });
    await o.reader.ack(message.eventId);
    acked += 1;
    for (const label of labels) count(label);
  }

  return { fetched: messages.length, acked, byOutcome };
}

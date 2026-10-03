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
 */

import type postgres from "postgres";
import {
  applyOrderedEvent,
  quarantineUnroutableEvent,
  type ApplyOutcome,
} from "../projection/apply-engine.js";
import { InvalidProjectionInputError } from "../projection/errors.js";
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
}

export interface ConsumeBatchOptions {
  readonly reader: BackboneReader;
  readonly l4: postgres.Sql;
  readonly projection: ProjectionIdentity;
  readonly sources: readonly BoundSource[];
  readonly retry: RetryPolicy;
  readonly batchSize: number;
  readonly failpoints?: ConsumerFailpoints;
}

export interface ConsumeBatchResult {
  readonly fetched: number;
  readonly acked: number;
  /** Count per apply outcome (e.g. APPLIED, DUPLICATE, BUFFERED_GAP) plus QUARANTINED_UNROUTABLE. */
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

  const byOutcome: Record<string, number> = {};
  const count = (key: string) => {
    byOutcome[key] = (byOutcome[key] ?? 0) + 1;
  };
  let acked = 0;

  for (const message of messages) {
    const bound = sourceFor(o.sources, message);
    if (!bound) continue; // not bound here: leave it for its own consumer — never acked, never touched

    const extracted = extractOrderedEvent(bound.binding, message);
    let outcomeLabel: string;

    if (extracted.kind === "ORDERED") {
      const outcome: ApplyOutcome = await applyOrderedEvent(o.l4, {
        projection: o.projection,
        bootstrapMode: bound.binding.bootstrapMode,
        projector: bound.projector,
        retry: o.retry,
        event: extracted.event,
        hooks: { beforeCommit: () => o.failpoints?.beforeL4Commit?.({ eventId: message.eventId }) },
      });
      outcomeLabel = outcome.outcome;
    } else {
      // an event we cannot route to a stream is quarantined BY EVENT ID (no stream, no user,
      // no payload) — it blocks nothing — and only then acked, so it can never head-of-line
      // block the retrieval
      const errorCode = extracted.kind === "UNSUPPORTED_ORDERING_MODEL" ? "UNSUPPORTED_ORDERING_MODEL" : extracted.errorCode;
      await quarantineUnroutableEvent(o.l4, {
        projection: o.projection,
        sourceName: bound.binding.sourceName,
        eventId: message.eventId,
        errorCode,
        reason: extracted.reason,
      });
      outcomeLabel = "QUARANTINED_UNROUTABLE";
    }

    // ---- the L4 transaction has COMMITTED. Only now may the transport ack happen. ----
    await o.failpoints?.afterL4CommitBeforeAck?.({ eventId: message.eventId, outcome: outcomeLabel });
    await o.reader.ack(message.eventId);
    acked += 1;
    count(outcomeLabel);
  }

  return { fetched: messages.length, acked, byOutcome };
}

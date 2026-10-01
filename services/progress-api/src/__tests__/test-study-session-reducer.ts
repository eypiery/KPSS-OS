/**
 * @fileoverview TEST-ONLY reference reducer for the W4-A source contract.
 *
 * THIS IS NOT PRODUCTION PROJECTION CODE and not a worker, consumer, checkpoint,
 * inbox, read store or lag metric. It is the test ORACLE for the decisive property
 *
 *   authoritative snapshot @ W  +  deduplicated ordered `study.session.changed`
 *   tail (aggregateVersion > W)  +  idempotent overlap  ==  authoritative state
 *
 * and for the §R9 gap discipline: it applies an event ONLY when its
 * `aggregateVersion` is exactly `lastApplied + 1`; a lower-or-equal value is a
 * duplicate; a higher value is BUFFERED and reported as a GAP — it is never applied
 * across the gap, even though a single-session state-after payload would
 * technically allow it (the contract does NOT use the R9 replacement exception).
 *
 * It never orders by `published_at` / `created_at` / `event_id` / arrival order.
 */

import {
  validateStudySessionChangedEvent,
  type StudySessionChangedEvent,
  type StudySessionProjectionState,
} from "@kpss/contracts";

export type OfferOutcome = "APPLIED" | "DUPLICATE" | "BUFFERED_GAP" | "REJECTED";

export interface SnapshotInput {
  streamSequence: number;
  items: readonly StudySessionProjectionState[];
}

function stateOfPayload(e: StudySessionChangedEvent): StudySessionProjectionState {
  const p = e.payload;
  return {
    studySessionId: p.studySessionId,
    date: p.date,
    subjectId: p.subjectId,
    topicId: p.topicId,
    questionCount: p.questionCount,
    correct: p.correct,
    wrong: p.wrong,
    blank: p.blank,
    durationMin: p.durationMin,
  };
}

/** One learner's reducer. A learner's stream is the ONLY ordered stream; there is no cross-learner order. */
export class LearnerStreamReducer {
  /** The highest contiguous `aggregateVersion` applied (starts at the snapshot watermark W). */
  lastApplied: number;
  private readonly sessions = new Map<string, StudySessionProjectionState>();
  private readonly buffered = new Map<number, StudySessionChangedEvent>();
  /** Events that failed validation / belonged to another learner — never applied. */
  readonly rejected: unknown[] = [];

  constructor(
    readonly userId: string,
    snapshot: SnapshotInput = { streamSequence: 0, items: [] },
  ) {
    this.lastApplied = snapshot.streamSequence;
    for (const item of snapshot.items) this.sessions.set(item.studySessionId.toLowerCase(), { ...item });
  }

  /** Offer one event in ANY delivery order. */
  offer(raw: unknown): OfferOutcome {
    if (
      !validateStudySessionChangedEvent(raw) ||
      raw.aggregateId !== raw.payload.userId ||
      raw.aggregateId.toLowerCase() !== this.userId.toLowerCase()
    ) {
      this.rejected.push(raw);
      return "REJECTED";
    }
    const seq = raw.aggregateVersion;
    if (seq <= this.lastApplied) return "DUPLICATE";
    if (seq > this.lastApplied + 1) {
      // R9: do NOT apply across the gap. Buffer; the stream is paused until it is filled or re-snapshotted.
      this.buffered.set(seq, raw);
      return "BUFFERED_GAP";
    }
    this.apply(raw);
    this.drain();
    return "APPLIED";
  }

  private apply(e: StudySessionChangedEvent): void {
    const key = e.payload.studySessionId.toLowerCase();
    if (e.payload.deleted) this.sessions.delete(key);
    else this.sessions.set(key, stateOfPayload(e));
    this.lastApplied = e.aggregateVersion;
  }

  private drain(): void {
    for (;;) {
      const next = this.buffered.get(this.lastApplied + 1);
      if (!next) return;
      this.buffered.delete(this.lastApplied + 1);
      this.apply(next);
    }
  }

  /** The sequences strictly between `lastApplied` and the highest buffered event that are still missing. */
  gapSequences(): number[] {
    if (this.buffered.size === 0) return [];
    const highest = Math.max(...this.buffered.keys());
    const missing: number[] = [];
    for (let s = this.lastApplied + 1; s < highest; s++) if (!this.buffered.has(s)) missing.push(s);
    return missing;
  }

  /** True while a buffered event is waiting behind a missing sequence: the stream is paused; re-snapshot. */
  needsResnapshot(): boolean {
    return this.buffered.size > 0;
  }

  /** The reduced state, sorted by session id (lower-case canonical text = uuid byte order). */
  state(): StudySessionProjectionState[] {
    return [...this.sessions.values()].sort((a, b) =>
      a.studySessionId.toLowerCase() < b.studySessionId.toLowerCase() ? -1 : a.studySessionId.toLowerCase() > b.studySessionId.toLowerCase() ? 1 : 0,
    );
  }
}

/** Fisher–Yates with a seeded PRNG so out-of-order delivery is reproducible. */
export function shuffled<T>(items: readonly T[], seed = 1): T[] {
  const out = [...items];
  let s = seed >>> 0 || 1;
  const rand = () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 0x100000000;
  };
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * A tiny multi-learner router: each learner has its own reducer; an event that fails
 * validation is QUARANTINED (never applied, never stalls any stream). Only an affected
 * learner's stream pauses, and only by its own gap.
 */
export class TestStreamRouter {
  private readonly reducers = new Map<string, LearnerStreamReducer>();
  readonly quarantine: unknown[] = [];

  reducerFor(userId: string, snapshot?: SnapshotInput): LearnerStreamReducer {
    const key = userId.toLowerCase();
    let r = this.reducers.get(key);
    if (!r) {
      r = new LearnerStreamReducer(userId, snapshot);
      this.reducers.set(key, r);
    }
    return r;
  }

  route(raw: unknown): OfferOutcome {
    const aggregateId =
      typeof raw === "object" && raw !== null ? (raw as { aggregateId?: unknown }).aggregateId : undefined;
    if (!validateStudySessionChangedEvent(raw) || typeof aggregateId !== "string") {
      this.quarantine.push(raw);
      return "REJECTED";
    }
    return this.reducerFor(aggregateId).offer(raw);
  }
}

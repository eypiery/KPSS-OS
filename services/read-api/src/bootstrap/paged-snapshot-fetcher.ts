/**
 * @fileoverview W4-L — the ONE paged-snapshot traversal core, generalised from the W4-J-T03 Progress fetcher: traverses ALL
 * pages of a learner's snapshot through a one-page-per-call owner client (behind a source adapter) and returns one assembled,
 * watermark-consistent snapshot.
 *
 * A source adapter supplies only what differs per source: how to ask for one page (and how to read its items), the stable key
 * of an item, and the contract's page-size maximum. This core owns the policy, identically for every source:
 *  - every page of one snapshot must sit at the SAME stream sequence; a differing sequence means the pagination is no longer
 *    one snapshot, so it restarts from the first page;
 *  - the sequence high-water seen across restarts (and an optional caller floor) must never be undercut: a page BEHIND it is a
 *    stale answer and restarts too;
 *  - the owner's own stale signal restarts as well;
 *  - restarts are bounded and back off exponentially; exhaustion is a typed failure, never a partial snapshot.
 * Every other page outcome is terminal (the client already spent its transport retries). Outcomes are RETURNED, not thrown;
 * only a caller bug (an invalid option or learner id) throws.
 */

import { scheduler } from "node:timers/promises";
import type { SourceTraceContext } from "../sources/http-source-client.js";
import { BootstrapInvariantError, type BootstrapFailureCode, type SnapshotWatermark } from "./types.js";

export const DEFAULT_MAX_STALE_RESTARTS = 3;
export const DEFAULT_STALE_BACKOFF_MS = 200;
export const DEFAULT_MAX_PAGES = 1000;
const MAX_STALE_RESTARTS = 10;
const MAX_TOTAL_STALE_WAIT_MS = 5 * 60 * 1000;

/** The one-page request the core issues through an adapter (the cursor is the owner's opaque continuation, verbatim). */
export interface SnapshotPageRequest {
  readonly userId: string;
  readonly cursor?: string;
  readonly limit?: number;
  readonly context?: SourceTraceContext;
}

/** What an adapter reports for one page: a page, the owner's stale signal, or any other (terminal) outcome by its label. */
export type SnapshotPageOutcome<TItem> =
  | { readonly outcome: "PAGE"; readonly streamSequence: number; readonly items: readonly TItem[]; readonly nextCursor: string | null }
  | { readonly outcome: "SNAPSHOT_STALE" }
  | { readonly outcome: "TERMINAL"; readonly label: string };

/** The per-source part of a fetcher. */
export interface SnapshotPageSource<TItem> {
  fetchPage(request: SnapshotPageRequest): Promise<SnapshotPageOutcome<TItem>>;
  /** The stable identity of an item (an item listed on two pages fails the snapshot). */
  itemKey(item: TItem): string;
  /** The contract's page-size maximum, which bounds the optional `pageLimit`. */
  readonly maxPageLimit: number;
  /** What one item is called in a failure message (e.g. "session"). Never an identifier. */
  readonly itemNoun: string;
}

/** The tuning shared by every adapter. */
export interface PagedSnapshotFetcherTuning {
  /** Forwarded to the client only when set; otherwise the owner's default page size applies. */
  readonly pageLimit?: number;
  /** Full restarts allowed after a stale / drifting / regressing answer (>= 0). */
  readonly maxStaleRestarts?: number;
  /** Backoff before restart n (1-based) is `staleBackoffMs * 2^(n-1)`. */
  readonly staleBackoffMs?: number;
  /** Safety bound on pages per attempt. */
  readonly maxPages?: number;
  /** Optional injected pacing for tests/composition; without it the fetcher performs a real bounded wait. */
  readonly delay?: (ms: number) => Promise<void>;
}

export interface PagedSnapshotFetchRequest {
  readonly userId: string;
  /** Optional floor: a snapshot whose sequence is below it is stale (e.g. the highest sequence the caller already knows). */
  readonly minimumStreamSequence?: number;
  readonly context?: SourceTraceContext;
}

export type PagedSnapshotFetchResult<TItem> =
  | {
      readonly status: "complete";
      readonly userId: string;
      readonly watermark: SnapshotWatermark;
      readonly items: readonly TItem[];
      /** Full passes over the pages, 1 when no restart was needed. */
      readonly attempts: number;
    }
  | { readonly status: "failed"; readonly userId: string; readonly code: Extract<BootstrapFailureCode, "SNAPSHOT_UNAVAILABLE" | "SNAPSHOT_WATERMARK_DRIFT">; readonly message: string };

export interface PagedSnapshotFetcher<TItem> {
  fetchSnapshot(request: PagedSnapshotFetchRequest): Promise<PagedSnapshotFetchResult<TItem>>;
}

type AttemptOutcome<TItem> =
  | { readonly kind: "complete"; readonly streamSequence: number; readonly items: TItem[] }
  | { readonly kind: "restart"; readonly observedSequence: number | null }
  | { readonly kind: "failed"; readonly message: string };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/**
 * A bounded one-shot pause that KEEPS the event loop alive: a one-shot bootstrap job with no other open handle must not
 * exit silently in the middle of a stale-restart backoff (an unref'd timer, e.g. `AbortSignal.timeout`, would allow that).
 * It settles once and owns no background worker.
 */
const realDelay = async (ms: number): Promise<void> => {
  if (ms <= 0) return;
  await scheduler.wait(ms);
};

function assertNonNegativeInteger(name: string, value: number): void {
  if (!Number.isSafeInteger(value) || value < 0) throw new BootstrapInvariantError(`${name} must be a non-negative safe integer`);
}

export function createPagedSnapshotFetcher<TItem>(source: SnapshotPageSource<TItem>, tuning: PagedSnapshotFetcherTuning = {}): PagedSnapshotFetcher<TItem> {
  const maxRestarts = tuning.maxStaleRestarts ?? DEFAULT_MAX_STALE_RESTARTS;
  const backoffMs = tuning.staleBackoffMs ?? DEFAULT_STALE_BACKOFF_MS;
  const maxPages = tuning.maxPages ?? DEFAULT_MAX_PAGES;
  const delay = tuning.delay ?? realDelay;
  assertNonNegativeInteger("maxStaleRestarts", maxRestarts);
  assertNonNegativeInteger("staleBackoffMs", backoffMs);
  if (maxRestarts > MAX_STALE_RESTARTS) throw new BootstrapInvariantError(`maxStaleRestarts must not exceed ${MAX_STALE_RESTARTS}`);
  const totalBackoffMs = backoffMs * (2 ** maxRestarts - 1);
  if (!Number.isSafeInteger(totalBackoffMs) || totalBackoffMs > MAX_TOTAL_STALE_WAIT_MS) {
    throw new BootstrapInvariantError(`the configured stale retry backoff must total at most ${MAX_TOTAL_STALE_WAIT_MS}ms`);
  }
  if (!Number.isSafeInteger(maxPages) || maxPages < 1) throw new BootstrapInvariantError("maxPages must be a positive safe integer");
  if (tuning.pageLimit !== undefined && (!Number.isSafeInteger(tuning.pageLimit) || tuning.pageLimit < 1 || tuning.pageLimit > source.maxPageLimit)) {
    throw new BootstrapInvariantError(`pageLimit must be an integer from 1 to ${source.maxPageLimit}`);
  }

  async function runAttempt(userId: string, floor: number, context: SourceTraceContext | undefined): Promise<AttemptOutcome<TItem>> {
    const items: TItem[] = [];
    const seenKeys = new Set<string>();
    const seenCursors = new Set<string>();
    let sequence: number | null = null;
    let cursor: string | undefined;

    for (let pageNo = 0; pageNo < maxPages; pageNo += 1) {
      const result = await source.fetchPage({
        userId,
        ...(cursor === undefined ? {} : { cursor }),
        ...(tuning.pageLimit === undefined ? {} : { limit: tuning.pageLimit }),
        ...(context === undefined ? {} : { context }),
      });

      if (result.outcome === "SNAPSHOT_STALE") return { kind: "restart", observedSequence: sequence };
      if (result.outcome !== "PAGE") return { kind: "failed", message: `snapshot page unavailable: ${result.label}` };

      if (sequence === null) {
        if (result.streamSequence < floor) return { kind: "restart", observedSequence: null };
        sequence = result.streamSequence;
      } else if (result.streamSequence !== sequence) {
        return { kind: "restart", observedSequence: Math.max(sequence, result.streamSequence) };
      }

      for (const item of result.items) {
        const key = source.itemKey(item).toLowerCase();
        if (seenKeys.has(key)) return { kind: "failed", message: `a ${source.itemNoun} appears on more than one page` };
        seenKeys.add(key);
        items.push(item);
      }

      if (result.nextCursor === null) return { kind: "complete", streamSequence: sequence, items };
      if (seenCursors.has(result.nextCursor)) return { kind: "failed", message: "the owner repeated a cursor" };
      seenCursors.add(result.nextCursor);
      cursor = result.nextCursor;
    }
    return { kind: "failed", message: "the snapshot exceeded the page bound" };
  }

  return {
    async fetchSnapshot(request: PagedSnapshotFetchRequest): Promise<PagedSnapshotFetchResult<TItem>> {
      if (typeof request.userId !== "string" || !UUID_RE.test(request.userId)) throw new BootstrapInvariantError("userId must be a UUID");
      if (request.minimumStreamSequence !== undefined) assertNonNegativeInteger("minimumStreamSequence", request.minimumStreamSequence);
      const userId = request.userId.toLowerCase();
      let highWater = request.minimumStreamSequence ?? 0;

      for (let attempt = 1; attempt <= maxRestarts + 1; attempt += 1) {
        if (attempt > 1) await delay(backoffMs * 2 ** (attempt - 2));
        const outcome = await runAttempt(userId, highWater, request.context);
        if (outcome.kind === "complete") {
          return { status: "complete", userId, watermark: { stream: userId, streamSequence: outcome.streamSequence }, items: outcome.items, attempts: attempt };
        }
        if (outcome.kind === "failed") return { status: "failed", userId, code: "SNAPSHOT_UNAVAILABLE", message: outcome.message };
        // a restart: remember the highest sequence a stale answer revealed so a later regression is caught
        if (outcome.observedSequence !== null) highWater = Math.max(highWater, outcome.observedSequence);
      }
      return { status: "failed", userId, code: "SNAPSHOT_WATERMARK_DRIFT", message: "the snapshot stayed stale after every bounded restart" };
    },
  };
}

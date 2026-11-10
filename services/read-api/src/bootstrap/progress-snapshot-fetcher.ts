/**
 * @fileoverview W4-J-T03 (generalised in W4-L) — the Progress ADAPTER of the paged-snapshot core: traverses ALL pages of a
 * learner's study-session snapshot through the W4-F client and returns one assembled, watermark-consistent snapshot.
 *
 * The traversal policy (same watermark on every page, high-water / floor, owner stale signal, bounded exponential restarts,
 * no partial snapshot) lives once in `paged-snapshot-fetcher.ts`; this file only says how to ask the Progress client for one
 * page, how a study session is identified and what the contract's page maximum is. Its public surface is unchanged.
 */

import { STUDY_SESSION_SNAPSHOT_MAX_LIMIT, type StudySessionSnapshotItem } from "@kpss/contracts";
import type { ProgressSnapshotClient } from "../sources/progress-snapshot-client.js";
import {
  createPagedSnapshotFetcher,
  type PagedSnapshotFetchRequest,
  type PagedSnapshotFetchResult,
  type PagedSnapshotFetcherTuning,
  type SnapshotPageOutcome,
} from "./paged-snapshot-fetcher.js";

export { DEFAULT_MAX_PAGES, DEFAULT_MAX_STALE_RESTARTS, DEFAULT_STALE_BACKOFF_MS } from "./paged-snapshot-fetcher.js";

export interface ProgressSnapshotFetcherOptions extends PagedSnapshotFetcherTuning {
  readonly client: ProgressSnapshotClient;
}

export type ProgressSnapshotFetchRequest = PagedSnapshotFetchRequest;

export type ProgressSnapshotFetchResult = PagedSnapshotFetchResult<StudySessionSnapshotItem>;

export interface ProgressSnapshotFetcher {
  fetchSnapshot(request: ProgressSnapshotFetchRequest): Promise<ProgressSnapshotFetchResult>;
}

export function createProgressSnapshotFetcher(options: ProgressSnapshotFetcherOptions): ProgressSnapshotFetcher {
  const { client, ...tuning } = options;
  return createPagedSnapshotFetcher<StudySessionSnapshotItem>(
    {
      async fetchPage(request): Promise<SnapshotPageOutcome<StudySessionSnapshotItem>> {
        const result = await client.fetchStudySessionSnapshotPage(request);
        if (result.outcome === "PAGE") return { outcome: "PAGE", streamSequence: result.streamSequence, items: result.items, nextCursor: result.nextCursor };
        if (result.outcome === "SNAPSHOT_STALE") return result;
        return { outcome: "TERMINAL", label: result.outcome };
      },
      itemKey: (item) => item.studySessionId,
      maxPageLimit: STUDY_SESSION_SNAPSHOT_MAX_LIMIT,
      itemNoun: "session",
    },
    tuning,
  );
}

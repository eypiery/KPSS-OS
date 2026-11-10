/**
 * @fileoverview W4-L — the Planner ADAPTER of the paged-snapshot core: traverses ALL pages of a learner's planner snapshot
 * through the W4-L client and returns one assembled, watermark-consistent set of program days (each with all of its tasks).
 *
 * The traversal policy lives once in `paged-snapshot-fetcher.ts`, identical to the Progress adapter's; this file only says how
 * to ask the Planner client for one page, how a program day is identified and what the contract's page maximum is.
 */

import { PLANNER_DAY_SNAPSHOT_MAX_LIMIT, type PlannerDayState } from "@kpss/contracts";
import type { PlannerSnapshotClient } from "../sources/planner-snapshot-client.js";
import {
  createPagedSnapshotFetcher,
  type PagedSnapshotFetchRequest,
  type PagedSnapshotFetchResult,
  type PagedSnapshotFetcherTuning,
  type SnapshotPageOutcome,
} from "./paged-snapshot-fetcher.js";

/**
 * W4-L D7 — the page size (program days per page) the Planner fetcher asks for unless tuned otherwise. One planner day carries
 * up to 100 tasks, so a page of 10 days keeps every contract-valid page far under the client's byte bound
 * (`PLANNER_SNAPSHOT_MAX_RESPONSE_BYTES`); a whole 82-day program is 9 pages.
 */
export const PLANNER_SNAPSHOT_PAGE_DAYS = 10;

export interface PlannerSnapshotFetcherOptions extends PagedSnapshotFetcherTuning {
  readonly client: PlannerSnapshotClient;
}

export type PlannerSnapshotFetchResult = PagedSnapshotFetchResult<PlannerDayState>;

export interface PlannerSnapshotFetcher {
  fetchSnapshot(request: PagedSnapshotFetchRequest): Promise<PlannerSnapshotFetchResult>;
}

export function createPlannerSnapshotFetcher(options: PlannerSnapshotFetcherOptions): PlannerSnapshotFetcher {
  const { client, pageLimit = PLANNER_SNAPSHOT_PAGE_DAYS, ...rest } = options;
  const tuning: PagedSnapshotFetcherTuning = { ...rest, pageLimit };
  return createPagedSnapshotFetcher<PlannerDayState>(
    {
      async fetchPage(request): Promise<SnapshotPageOutcome<PlannerDayState>> {
        const result = await client.fetchPlannerDaySnapshotPage(request);
        if (result.outcome === "PAGE") return { outcome: "PAGE", streamSequence: result.streamSequence, items: result.days, nextCursor: result.nextCursor };
        if (result.outcome === "SNAPSHOT_STALE") return result;
        return { outcome: "TERMINAL", label: result.outcome };
      },
      itemKey: (day) => day.programDayId,
      maxPageLimit: PLANNER_DAY_SNAPSHOT_MAX_LIMIT,
      itemNoun: "program day",
    },
    tuning,
  );
}

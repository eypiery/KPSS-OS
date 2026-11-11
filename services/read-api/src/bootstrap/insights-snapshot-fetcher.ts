/**
 * @fileoverview W4-N — the Analytics ADAPTER of the paged-snapshot core: traverses ALL pages of a learner's insight snapshot
 * through the W4-N client and returns one assembled, watermark-consistent set of insights (every status).
 *
 * The traversal policy lives once in `paged-snapshot-fetcher.ts`, identical to the other adapters'; this file only says how to
 * ask the Analytics client for one page, how an insight is identified and what the contract's page maximum is.
 */

import { INSIGHT_SNAPSHOT_MAX_LIMIT, type InsightLiveState } from "@kpss/contracts";
import type { InsightsSnapshotClient } from "../sources/insights-snapshot-client.js";
import {
  createPagedSnapshotFetcher,
  type PagedSnapshotFetchRequest,
  type PagedSnapshotFetchResult,
  type PagedSnapshotFetcherTuning,
  type SnapshotPageOutcome,
} from "./paged-snapshot-fetcher.js";

/**
 * W4-N — the page size (insights per page) the fetcher asks for unless tuned otherwise. One insight carries up to 2 200 code
 * points of display text, so a page of 50 keeps every contract-valid page far under the client's byte bound
 * (`INSIGHTS_SNAPSHOT_MAX_RESPONSE_BYTES`); a typical learner's insights fit in one page.
 */
export const INSIGHTS_SNAPSHOT_PAGE_INSIGHTS = 50;

export interface InsightsSnapshotFetcherOptions extends PagedSnapshotFetcherTuning {
  readonly client: InsightsSnapshotClient;
}

export type InsightsSnapshotFetchResult = PagedSnapshotFetchResult<InsightLiveState>;

export interface InsightsSnapshotFetcher {
  fetchSnapshot(request: PagedSnapshotFetchRequest): Promise<InsightsSnapshotFetchResult>;
}

export function createInsightsSnapshotFetcher(options: InsightsSnapshotFetcherOptions): InsightsSnapshotFetcher {
  const { client, pageLimit = INSIGHTS_SNAPSHOT_PAGE_INSIGHTS, ...rest } = options;
  const tuning: PagedSnapshotFetcherTuning = { ...rest, pageLimit };
  return createPagedSnapshotFetcher<InsightLiveState>(
    {
      async fetchPage(request): Promise<SnapshotPageOutcome<InsightLiveState>> {
        const result = await client.fetchInsightSnapshotPage(request);
        if (result.outcome === "PAGE") return { outcome: "PAGE", streamSequence: result.streamSequence, items: result.insights, nextCursor: result.nextCursor };
        if (result.outcome === "SNAPSHOT_STALE") return result;
        return { outcome: "TERMINAL", label: result.outcome };
      },
      itemKey: (insight) => insight.insightId,
      maxPageLimit: INSIGHT_SNAPSHOT_MAX_LIMIT,
      itemNoun: "learner insight",
    },
    tuning,
  );
}

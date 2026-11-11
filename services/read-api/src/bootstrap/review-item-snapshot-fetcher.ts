/**
 * @fileoverview W4-N — the Progress review-item ADAPTER of the paged-snapshot core: traverses ALL pages of a learner's
 * review-item snapshot through the W4-N client and returns one assembled, watermark-consistent set of live review items.
 *
 * The traversal policy lives once in `paged-snapshot-fetcher.ts`, identical to the other adapters'; this file only says how to
 * ask the review-item client for one page, how an item is identified and what the contract's page maximum is.
 */

import { REVIEW_ITEM_SNAPSHOT_MAX_LIMIT, type ReviewItemLiveState } from "@kpss/contracts";
import type { ReviewItemSnapshotClient } from "../sources/review-item-snapshot-client.js";
import {
  createPagedSnapshotFetcher,
  type PagedSnapshotFetchRequest,
  type PagedSnapshotFetchResult,
  type PagedSnapshotFetcherTuning,
  type SnapshotPageOutcome,
} from "./paged-snapshot-fetcher.js";

/**
 * W4-N — the page size (review items per page) the fetcher asks for unless tuned otherwise: the contract's maximum. A
 * contract-worst-case 200-item page stays well under the client's byte bound (`REVIEW_ITEM_SNAPSHOT_MAX_RESPONSE_BYTES`), and
 * a typical learner's review queue fits in one page.
 */
export const REVIEW_ITEM_SNAPSHOT_PAGE_ITEMS = REVIEW_ITEM_SNAPSHOT_MAX_LIMIT;

export interface ReviewItemSnapshotFetcherOptions extends PagedSnapshotFetcherTuning {
  readonly client: ReviewItemSnapshotClient;
}

export type ReviewItemSnapshotFetchResult = PagedSnapshotFetchResult<ReviewItemLiveState>;

export interface ReviewItemSnapshotFetcher {
  fetchSnapshot(request: PagedSnapshotFetchRequest): Promise<ReviewItemSnapshotFetchResult>;
}

export function createReviewItemSnapshotFetcher(options: ReviewItemSnapshotFetcherOptions): ReviewItemSnapshotFetcher {
  const { client, pageLimit = REVIEW_ITEM_SNAPSHOT_PAGE_ITEMS, ...rest } = options;
  const tuning: PagedSnapshotFetcherTuning = { ...rest, pageLimit };
  return createPagedSnapshotFetcher<ReviewItemLiveState>(
    {
      async fetchPage(request): Promise<SnapshotPageOutcome<ReviewItemLiveState>> {
        const result = await client.fetchReviewItemSnapshotPage(request);
        if (result.outcome === "PAGE") return { outcome: "PAGE", streamSequence: result.streamSequence, items: result.reviewItems, nextCursor: result.nextCursor };
        if (result.outcome === "SNAPSHOT_STALE") return result;
        return { outcome: "TERMINAL", label: result.outcome };
      },
      itemKey: (item) => item.reviewItemId,
      maxPageLimit: REVIEW_ITEM_SNAPSHOT_MAX_LIMIT,
      itemNoun: "review item",
    },
    tuning,
  );
}

/**
 * @fileoverview W4-M — the Exams ADAPTER of the paged-snapshot core: traverses ALL pages of a learner's exams snapshot through
 * the W4-M client and returns one assembled, watermark-consistent set of live exams (each with all of its subject results).
 *
 * The traversal policy lives once in `paged-snapshot-fetcher.ts`, identical to the Progress and Planner adapters'; this file only
 * says how to ask the Exams client for one page, how an exam is identified and what the contract's page maximum is.
 */

import { ASSESSMENT_EXAM_SNAPSHOT_MAX_LIMIT, type AssessmentExamLiveState } from "@kpss/contracts";
import type { ExamsSnapshotClient } from "../sources/exams-snapshot-client.js";
import {
  createPagedSnapshotFetcher,
  type PagedSnapshotFetchRequest,
  type PagedSnapshotFetchResult,
  type PagedSnapshotFetcherTuning,
  type SnapshotPageOutcome,
} from "./paged-snapshot-fetcher.js";

/**
 * W4-M spec §4.1 — the page size (exams per page) the Exams fetcher asks for unless tuned otherwise. One exam carries up to 64
 * subject results, so a page of 50 exams keeps every contract-valid page under the client's byte bound
 * (`EXAMS_SNAPSHOT_MAX_RESPONSE_BYTES`); a typical learner's exams fit in one or two pages.
 */
export const EXAMS_SNAPSHOT_PAGE_EXAMS = 50;

export interface ExamsSnapshotFetcherOptions extends PagedSnapshotFetcherTuning {
  readonly client: ExamsSnapshotClient;
}

export type ExamsSnapshotFetchResult = PagedSnapshotFetchResult<AssessmentExamLiveState>;

export interface ExamsSnapshotFetcher {
  fetchSnapshot(request: PagedSnapshotFetchRequest): Promise<ExamsSnapshotFetchResult>;
}

export function createExamsSnapshotFetcher(options: ExamsSnapshotFetcherOptions): ExamsSnapshotFetcher {
  const { client, pageLimit = EXAMS_SNAPSHOT_PAGE_EXAMS, ...rest } = options;
  const tuning: PagedSnapshotFetcherTuning = { ...rest, pageLimit };
  return createPagedSnapshotFetcher<AssessmentExamLiveState>(
    {
      async fetchPage(request): Promise<SnapshotPageOutcome<AssessmentExamLiveState>> {
        const result = await client.fetchExamSnapshotPage(request);
        if (result.outcome === "PAGE") return { outcome: "PAGE", streamSequence: result.streamSequence, items: result.exams, nextCursor: result.nextCursor };
        if (result.outcome === "SNAPSHOT_STALE") return result;
        return { outcome: "TERMINAL", label: result.outcome };
      },
      itemKey: (exam) => exam.examId,
      maxPageLimit: ASSESSMENT_EXAM_SNAPSHOT_MAX_LIMIT,
      itemNoun: "practice exam",
    },
    tuning,
  );
}

/**
 * @fileoverview W4-P — the background comparison of one dashboard load (docs/architecture/W4O_TO_W4T_READ_PATH.md "W4-P").
 *
 * The page never waits for it: `scheduleLearnerHomeComparison` starts the comparison as a promise of its own (inside the
 * request's async context, so the edge clients still see the request's lineage and cookies) and hands that promise to
 * Next's `after()` only to keep the work alive after the response; it returns without awaiting it. Every failure is
 * captured (counted and logged as a bare event), never thrown to the page. Outside a request scope (`after()` throws —
 * tests, scripts) the promise still runs to completion on its own.
 */

import "server-only";

import { after } from "next/server";
import type { LearnerHomeResponse } from "@kpss/contracts";
import {
  compareLearnerHome,
  consoleLearnerHomeCompareSink,
  learnerHomeCompareLogEvents,
  recordLearnerHomeComparison,
  recordLearnerHomeCompareRun,
  type LearnerHomeCompareLogSink,
  type LearnerHomeFanOutTiles,
} from "./compare";
import { shouldCompareThisLoad, type LearnerHomeFlags, type LearnerHomeCompareMode } from "./flags";

export interface LearnerHomeComparisonDeps {
  /**
   * The nine fan-out values, computed exactly as the dashboard computes them today, plus the tiles whose owner read failed
   * (`unavailable`: classified `fanOutUnavailable`, never a mismatch).
   */
  readonly fanOut: () => Promise<LearnerHomeFanOutTiles>;
  /** The read model of the same learner (`null` = unavailable). */
  readonly readModel: () => Promise<LearnerHomeResponse | null>;
  /** The Europe/Istanbul calendar date the fan-out computes for. */
  readonly today: () => string;
  readonly log?: LearnerHomeCompareLogSink;
}

/** Runs one comparison to completion; never throws. */
export async function runLearnerHomeComparison(deps: LearnerHomeComparisonDeps): Promise<void> {
  const log = deps.log ?? consoleLearnerHomeCompareSink;
  recordLearnerHomeCompareRun("started");
  try {
    const [fan, home] = await Promise.all([deps.fanOut(), deps.readModel().catch(() => null)]);
    if (home !== null && home.today !== deps.today()) {
      recordLearnerHomeCompareRun("skippedDayBoundary");
      log({ event: "learner_home.compare.skipped", reason: "day_boundary" });
      return;
    }
    const results = compareLearnerHome(fan, home);
    recordLearnerHomeComparison(results);
    recordLearnerHomeCompareRun("completed");
    for (const event of learnerHomeCompareLogEvents(results)) log(event);
  } catch {
    recordLearnerHomeCompareRun("failed");
    try {
      log({ event: "learner_home.compare.failed" });
    } catch {
      // a failing sink must not surface either
    }
  }
}

/** Keeps a started background task alive after the response (Next `after`); a no-op outside a request scope. */
export function keepAliveAfterResponse(task: Promise<void>): void {
  try {
    after(task);
  } catch {
    // Outside a request scope: the task is already running and captures its own failures.
  }
}

export interface ScheduleLearnerHomeComparisonOptions {
  readonly mode: LearnerHomeCompareMode;
  readonly random?: () => number;
  readonly keepAlive?: (task: Promise<void>) => void;
}

/**
 * Starts the comparison of this load when the mode samples it, WITHOUT awaiting it. Returns the started task (tests and
 * ops can await it) or `null` when this load is not compared.
 */
export function scheduleLearnerHomeComparison(deps: LearnerHomeComparisonDeps, options: ScheduleLearnerHomeComparisonOptions): Promise<void> | null {
  if (!shouldCompareThisLoad(options.mode, options.random)) return null;
  const task = runLearnerHomeComparison(deps);
  (options.keepAlive ?? keepAliveAfterResponse)(task);
  return task;
}

const reportedInvalidFlags = new Set<string>();

/** Logs an unparseable LEARNER_HOME_COMPARE or unknown LEARNER_HOME_TILES entries once per process (never the value). */
export function reportInvalidLearnerHomeFlags(flags: LearnerHomeFlags, log: LearnerHomeCompareLogSink = consoleLearnerHomeCompareSink): void {
  const report = (flag: "LEARNER_HOME_COMPARE" | "LEARNER_HOME_TILES") => {
    if (reportedInvalidFlags.has(flag)) return;
    reportedInvalidFlags.add(flag);
    log({ event: "learner_home.flags.invalid", flag });
  };
  if (!flags.compare.valid) report("LEARNER_HOME_COMPARE");
  if (flags.tiles.unknownCount > 0) report("LEARNER_HOME_TILES");
}

/** Test seam: forget which invalid flags were already reported. */
export function resetReportedLearnerHomeFlags(): void {
  reportedInvalidFlags.clear();
}

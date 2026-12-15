/**
 * @fileoverview FP-PERF (§O36 & Owner design-rule budgets, D-FP-3 / D-FP-10).
 *
 * Pure in-repo threshold registry, nearest-rank percentile maths, and §5.2
 * row-by-row disposition map. No external dependencies.
 */

export const PERF_REPORT_LABEL = "INDICATIVE_LOCAL" as const;
export const MIN_SAMPLE_COUNT = 200;

export const BUDGET_SOURCE_PATTERN = /^§O36 #\d+(-[A-Za-z]+)?$|^design-rule:(LCP|INP|CLS)$/;

export type BudgetEvaluationKind = "MEASURED" | "PROXY";
export type BudgetStatus = "PASS" | "MISS" | "INSUFFICIENT_SAMPLE" | "NOT_EXECUTED";

export type O36Disposition =
  | "MEASURED"
  | "PROXY"
  | "EXTERNAL"
  | "COVERED_BY_CORRECTNESS_TEST"
  | "NOT_EXECUTED"
  | "NOT_APPLICABLE";

export interface PerformanceBudget {
  readonly id: string;
  readonly o36RowId: string;
  readonly source: string;
  readonly kind: BudgetEvaluationKind;
  readonly name: string;
  readonly metric: string;
  readonly percentile: "p75" | "p95" | "p99" | "ratio";
  readonly comparator: "lte" | "gte";
  readonly threshold: number;
  readonly unit: "ms" | "ratio" | "score";
  readonly minSamples: number;
  readonly notes?: string;
}

export interface O36RowDispositionSpec {
  readonly rowId: string;
  readonly source: string;
  readonly title: string;
  readonly disposition: O36Disposition;
  readonly reason: string;
}

export interface SampleSummaryStats {
  readonly count: number;
  readonly min: number;
  readonly max: number;
  readonly mean: number;
  readonly p50: number;
  readonly p75: number;
  readonly p95: number;
  readonly p99: number;
}

export interface EvaluatedBudgetResult {
  readonly budgetId: string;
  readonly o36RowId: string;
  readonly source: string;
  readonly kind: BudgetEvaluationKind;
  readonly name: string;
  readonly percentile: "p75" | "p95" | "p99" | "ratio";
  readonly comparator: "lte" | "gte";
  readonly threshold: number;
  readonly unit: "ms" | "ratio" | "score";
  readonly minSamples: number;
  readonly sampleCount: number;
  readonly measuredValue: number | null;
  readonly stats: SampleSummaryStats | null;
  readonly status: BudgetStatus;
  readonly label: typeof PERF_REPORT_LABEL;
  readonly reason?: string;
}

/**
 * Canonical §O36 row IDs (`PLATFORM_ARCHITECTURE.md` §O36 L6721–6740)
 * plus the three Owner design-rule vitals (`LCP`, `INP`, `CLS`).
 */
export const CANONICAL_O36_ROW_IDS: readonly string[] = Object.freeze([
  "1",
  "2",
  "3",
  "3-inv",
  "4",
  "4-inv",
  "5",
  "5-inv",
  "6",
  "7",
  "8",
  "8-bulk",
  "9",
  "10",
  "11",
  "11-inv",
  "12-A",
  "12-B",
  "12-lat",
  "12-Q",
  "LCP",
  "INP",
  "CLS",
]);

/**
 * §5.2 row-by-row disposition map. Every threshold or disposition traces directly
 * to §O36 or the Owner global design rules.
 */
export const O36_DISPOSITIONS: readonly O36RowDispositionSpec[] = Object.freeze([
  {
    rowId: "1",
    source: "§O36 #1",
    title: "Core interactive availability (rolling 28d, 99.9%)",
    disposition: "EXTERNAL",
    reason: "Rolling 28d availability ratio is EXTERNAL; local up/down readiness is covered in E1.",
  },
  {
    rowId: "2",
    source: "§O36 #2",
    title: "Core interactive latency (p95 <= 400 ms server-side)",
    disposition: "PROXY",
    reason: "Core page TTFB under next start across 32 routes is a PROXY for server-side owner request p95.",
  },
  {
    rowId: "3",
    source: "§O36 #3",
    title: "Learning mutation latency (p95 <= 500 ms)",
    disposition: "MEASURED",
    reason: "Measured against progress-api study-session mutation latency; 28d availability is EXTERNAL.",
  },
  {
    rowId: "3-inv",
    source: "§O36 #3-inv",
    title: "Learning mutation correctness invariant (no lost committed learner state)",
    disposition: "COVERED_BY_CORRECTNESS_TEST",
    reason: "Covered by FP-X relay-stopped failure injection (no lost committed state).",
  },
  {
    rowId: "4",
    source: "§O36 #4",
    title: "Assessment submission latency (p95 <= 800 ms)",
    disposition: "MEASURED",
    reason: "Measured when W9 Spring assessment transport is enabled locally; otherwise NOT_EXECUTED.",
  },
  {
    rowId: "4-inv",
    source: "§O36 #4-inv",
    title: "Assessment correctness invariants (no lost/duplicate/wrong authoritative result)",
    disposition: "COVERED_BY_CORRECTNESS_TEST",
    reason: "Covered by FP-J duplicate submit idempotency test.",
  },
  {
    rowId: "5",
    source: "§O36 #5",
    title: "Authoritative result read latency (p95 <= 400 ms)",
    disposition: "MEASURED",
    reason: "Measured against exams-api / Spring assessment results read endpoint.",
  },
  {
    rowId: "5-inv",
    source: "§O36 #5-inv",
    title: "Authoritative result read correctness invariant",
    disposition: "NOT_EXECUTED",
    reason: "NOT_EXECUTED locally: no stale-result injection exists in the local topology.",
  },
  {
    rowId: "6",
    source: "§O36 #6",
    title: "Dashboard / Class-B freshness (95% <= 5 s, 99% <= 30 s)",
    disposition: "MEASURED",
    reason: "Measured from read-api projection watermarks (INDICATIVE_LOCAL).",
  },
  {
    rowId: "7",
    source: "§O36 #7",
    title: "Projection lag (oldest-unapplied p95 <= 10 s, p99 <= 60 s)",
    disposition: "MEASURED",
    reason: "Measured from read-api watermarks / FP-X lag samples (INDICATIVE_LOCAL).",
  },
  {
    rowId: "8",
    source: "§O36 #8",
    title: "Interactive-adjacent queue age (p95 <= 30 s)",
    disposition: "NOT_EXECUTED",
    reason: "Measured only if notifications delivery queue exposes oldest-work age; otherwise NOT_EXECUTED.",
  },
  {
    rowId: "8-bulk",
    source: "§O36 #8-bulk",
    title: "Bulk / background queue age (p95 <= 30 min)",
    disposition: "EXTERNAL",
    reason: "Bulk / background workload queue age over 7d window is EXTERNAL.",
  },
  {
    rowId: "9",
    source: "§O36 #9",
    title: "Notification delivery timeliness (95% <= 2 min, 99% <= 30 min)",
    disposition: "MEASURED",
    reason: "Measured using mock channel first-attempt delay from FP-J / local notifications worker.",
  },
  {
    rowId: "10",
    source: "§O36 #10",
    title: "General Realtime recovery (99% <= 10 s)",
    disposition: "NOT_APPLICABLE",
    reason: "NOT_APPLICABLE: General Realtime Delivery not built (W11-OWN-5).",
  },
  {
    rowId: "11",
    source: "§O36 #11",
    title: "Game finalization latency (p95 <= 5 s)",
    disposition: "MEASURED",
    reason: "Measured on Node game-api finish/finalize path (Go deferred per D-FP-11).",
  },
  {
    rowId: "11-inv",
    source: "§O36 #11-inv",
    title: "Game finalization correctness invariant (no duplicate durable effect)",
    disposition: "COVERED_BY_CORRECTNESS_TEST",
    reason: "Covered by FP-X duplicate FinalizeGameSession idempotency test.",
  },
  {
    rowId: "12-A",
    source: "§O36 #12-A",
    title: "AI API contract reliability (99.9% cleanly handled per contract)",
    disposition: "MEASURED",
    reason: "Measured with FAKE_AI_PROVIDER typed responses/degradations (INDICATIVE_LOCAL).",
  },
  {
    rowId: "12-B",
    source: "§O36 #12-B",
    title: "AI feature availability (99% usable)",
    disposition: "EXTERNAL",
    reason: "Real AI provider feature availability over rolling 7d is EXTERNAL.",
  },
  {
    rowId: "12-lat",
    source: "§O36 #12-lat",
    title: "AI interactive latency (p95 TTFT <= 3 s, p95 completion <= 20 s)",
    disposition: "MEASURED",
    reason: "Measured with FAKE_AI_PROVIDER (local harness latency only).",
  },
  {
    rowId: "12-Q",
    source: "§O36 #12-Q",
    title: "AI answer quality",
    disposition: "NOT_APPLICABLE",
    reason: "NOT_APPLICABLE: no SLO percentage; evaluated by Phase 8 (§AI34).",
  },
  {
    rowId: "LCP",
    source: "design-rule:LCP",
    title: "Largest Contentful Paint (<= 2.5 s)",
    disposition: "MEASURED",
    reason: "Measured via Playwright PerformanceObserver at w375 (4x CPU throttle) and w1440.",
  },
  {
    rowId: "INP",
    source: "design-rule:INP",
    title: "Interaction to Next Paint approximation (<= 200 ms)",
    disposition: "MEASURED",
    reason: "Measured via Playwright Event Timing PerformanceObserver at w375 and w1440.",
  },
  {
    rowId: "CLS",
    source: "design-rule:CLS",
    title: "Cumulative Layout Shift (<= 0.1)",
    disposition: "MEASURED",
    reason: "Measured via Playwright layout-shift PerformanceObserver at w375 and w1440.",
  },
]);

export const MEASURED_BUDGETS: readonly PerformanceBudget[] = Object.freeze([
  {
    id: "o36-2-core-ttfb",
    o36RowId: "2",
    source: "§O36 #2",
    kind: "PROXY",
    name: "Core page TTFB under next start (32 routes)",
    metric: "http_ttfb_ms",
    percentile: "p95",
    comparator: "lte",
    threshold: 400,
    unit: "ms",
    minSamples: MIN_SAMPLE_COUNT,
    notes: "PROXY for §O36 #2 server-side owner request p95",
  },
  {
    id: "o36-3-learning-mutation",
    o36RowId: "3",
    source: "§O36 #3",
    kind: "MEASURED",
    name: "Learning mutation durable acceptance latency",
    metric: "progress_study_session_ms",
    percentile: "p95",
    comparator: "lte",
    threshold: 500,
    unit: "ms",
    minSamples: MIN_SAMPLE_COUNT,
  },
  {
    id: "o36-4-assessment-submit",
    o36RowId: "4",
    source: "§O36 #4",
    kind: "MEASURED",
    name: "Assessment submission durable acknowledgement latency",
    metric: "assessment_submit_ms",
    percentile: "p95",
    comparator: "lte",
    threshold: 800,
    unit: "ms",
    minSamples: MIN_SAMPLE_COUNT,
  },
  {
    id: "o36-5-authoritative-read",
    o36RowId: "5",
    source: "§O36 #5",
    kind: "MEASURED",
    name: "Authoritative result read latency",
    metric: "authoritative_result_read_ms",
    percentile: "p95",
    comparator: "lte",
    threshold: 400,
    unit: "ms",
    minSamples: MIN_SAMPLE_COUNT,
  },
  {
    id: "o36-6-freshness",
    o36RowId: "6",
    source: "§O36 #6",
    kind: "MEASURED",
    name: "Dashboard / Class-B projection freshness",
    metric: "read_api_freshness_ms",
    percentile: "p95",
    comparator: "lte",
    threshold: 5000,
    unit: "ms",
    minSamples: MIN_SAMPLE_COUNT,
  },
  {
    id: "o36-7-projection-lag",
    o36RowId: "7",
    source: "§O36 #7",
    kind: "MEASURED",
    name: "Projection lag (oldest unapplied event age)",
    metric: "projection_lag_ms",
    percentile: "p95",
    comparator: "lte",
    threshold: 10000,
    unit: "ms",
    minSamples: MIN_SAMPLE_COUNT,
  },
  {
    id: "o36-8-queue-age",
    o36RowId: "8",
    source: "§O36 #8",
    kind: "MEASURED",
    name: "Notifications delivery queue oldest-work age",
    metric: "notifications_queue_age_ms",
    percentile: "p95",
    comparator: "lte",
    threshold: 30000,
    unit: "ms",
    minSamples: MIN_SAMPLE_COUNT,
  },
  {
    id: "o36-9-notification-first-attempt",
    o36RowId: "9",
    source: "§O36 #9",
    kind: "MEASURED",
    name: "Notification first delivery attempt timeliness",
    metric: "notification_first_attempt_ms",
    percentile: "p95",
    comparator: "lte",
    threshold: 120000,
    unit: "ms",
    minSamples: MIN_SAMPLE_COUNT,
  },
  {
    id: "o36-11-game-finalize",
    o36RowId: "11",
    source: "§O36 #11",
    kind: "MEASURED",
    name: "Game finalization latency (Node path)",
    metric: "game_finalize_ms",
    percentile: "p95",
    comparator: "lte",
    threshold: 5000,
    unit: "ms",
    minSamples: MIN_SAMPLE_COUNT,
  },
  {
    id: "o36-12-A-ai-contract",
    o36RowId: "12-A",
    source: "§O36 #12-A",
    kind: "MEASURED",
    name: "AI API contract reliability (FAKE_AI_PROVIDER)",
    metric: "ai_contract_clean_ratio",
    percentile: "ratio",
    comparator: "gte",
    threshold: 0.999,
    unit: "ratio",
    minSamples: MIN_SAMPLE_COUNT,
  },
  {
    id: "o36-12-lat-ai-ttft",
    o36RowId: "12-lat",
    source: "§O36 #12-lat",
    kind: "MEASURED",
    name: "AI interactive time-to-first-token (FAKE_AI_PROVIDER)",
    metric: "ai_ttft_ms",
    percentile: "p95",
    comparator: "lte",
    threshold: 3000,
    unit: "ms",
    minSamples: MIN_SAMPLE_COUNT,
  },
  {
    id: "o36-12-lat-ai-completion",
    o36RowId: "12-lat",
    source: "§O36 #12-lat",
    kind: "MEASURED",
    name: "AI interactive completion latency (FAKE_AI_PROVIDER)",
    metric: "ai_completion_ms",
    percentile: "p95",
    comparator: "lte",
    threshold: 20000,
    unit: "ms",
    minSamples: MIN_SAMPLE_COUNT,
  },
  {
    id: "design-rule-lcp",
    o36RowId: "LCP",
    source: "design-rule:LCP",
    kind: "MEASURED",
    name: "Largest Contentful Paint (LCP)",
    metric: "web_vitals_lcp_ms",
    percentile: "p75",
    comparator: "lte",
    threshold: 2500,
    unit: "ms",
    minSamples: MIN_SAMPLE_COUNT,
  },
  {
    id: "design-rule-inp",
    o36RowId: "INP",
    source: "design-rule:INP",
    kind: "MEASURED",
    name: "Interaction to Next Paint (INP approximation)",
    metric: "web_vitals_inp_ms",
    percentile: "p75",
    comparator: "lte",
    threshold: 200,
    unit: "ms",
    minSamples: MIN_SAMPLE_COUNT,
  },
  {
    id: "design-rule-cls",
    o36RowId: "CLS",
    source: "design-rule:CLS",
    kind: "MEASURED",
    name: "Cumulative Layout Shift (CLS)",
    metric: "web_vitals_cls",
    percentile: "p75",
    comparator: "lte",
    threshold: 0.1,
    unit: "score",
    minSamples: MIN_SAMPLE_COUNT,
  },
]);

/**
 * Nearest-rank percentile calculation (NIST / Hyndman-Fan type 1):
 *   rank = ceil((p / 100) * N), 1-indexed -> sorted[rank - 1].
 * Example: for [1..100] and p = 95 -> ceil(0.95 * 100) = 95 -> value 95.
 */
export function computeNearestRankPercentile(
  samples: readonly number[],
  percentile: number,
): number {
  if (samples.length === 0) {
    throw new Error("Cannot compute percentile of empty sample array.");
  }
  if (!Number.isFinite(percentile) || percentile <= 0 || percentile > 100) {
    throw new Error(`Percentile must be in (0, 100], got ${percentile}`);
  }
  const finite = samples.map((v) => {
    if (!Number.isFinite(v)) {
      throw new Error(`Non-finite sample value encountered: ${v}`);
    }
    return v;
  });
  const sorted = finite.sort((a, b) => a - b);
  const rank = Math.min(sorted.length, Math.max(1, Math.ceil((percentile / 100) * sorted.length)));
  return sorted[rank - 1];
}

export function computeSummaryStats(samples: readonly number[]): SampleSummaryStats {
  if (samples.length === 0) {
    throw new Error("Cannot compute summary stats of empty sample array.");
  }
  const sorted = [...samples].sort((a, b) => a - b);
  const sum = sorted.reduce((acc, v) => acc + v, 0);
  return {
    count: sorted.length,
    min: sorted[0],
    max: sorted[sorted.length - 1],
    mean: Number((sum / sorted.length).toFixed(4)),
    p50: computeNearestRankPercentile(sorted, 50),
    p75: computeNearestRankPercentile(sorted, 75),
    p95: computeNearestRankPercentile(sorted, 95),
    p99: computeNearestRankPercentile(sorted, 99),
  };
}

/**
 * Evaluates numeric samples against a `PerformanceBudget`.
 * Enforces minimum sample count: any sample length < `budget.minSamples`
 * returns `INSUFFICIENT_SAMPLE` and NEVER `PASS`.
 */
export function evaluateBudgetSamples(
  budget: PerformanceBudget,
  samples: readonly number[],
  options?: { notExecutedReason?: string },
): EvaluatedBudgetResult {
  if (options?.notExecutedReason) {
    return {
      budgetId: budget.id,
      o36RowId: budget.o36RowId,
      source: budget.source,
      kind: budget.kind,
      name: budget.name,
      percentile: budget.percentile,
      comparator: budget.comparator,
      threshold: budget.threshold,
      unit: budget.unit,
      minSamples: budget.minSamples,
      sampleCount: samples.length,
      measuredValue: null,
      stats: null,
      status: "NOT_EXECUTED",
      label: PERF_REPORT_LABEL,
      reason: options.notExecutedReason,
    };
  }

  if (samples.length === 0) {
    return {
      budgetId: budget.id,
      o36RowId: budget.o36RowId,
      source: budget.source,
      kind: budget.kind,
      name: budget.name,
      percentile: budget.percentile,
      comparator: budget.comparator,
      threshold: budget.threshold,
      unit: budget.unit,
      minSamples: budget.minSamples,
      sampleCount: 0,
      measuredValue: null,
      stats: null,
      status: "INSUFFICIENT_SAMPLE",
      label: PERF_REPORT_LABEL,
      reason: `Collected 0 samples; requires >= ${budget.minSamples}.`,
    };
  }

  const stats = computeSummaryStats(samples);
  let measuredValue: number;
  if (budget.percentile === "ratio") {
    measuredValue = stats.mean;
  } else if (budget.percentile === "p75") {
    measuredValue = stats.p75;
  } else if (budget.percentile === "p99") {
    measuredValue = stats.p99;
  } else {
    measuredValue = stats.p95;
  }

  if (samples.length < budget.minSamples) {
    return {
      budgetId: budget.id,
      o36RowId: budget.o36RowId,
      source: budget.source,
      kind: budget.kind,
      name: budget.name,
      percentile: budget.percentile,
      comparator: budget.comparator,
      threshold: budget.threshold,
      unit: budget.unit,
      minSamples: budget.minSamples,
      sampleCount: samples.length,
      measuredValue,
      stats,
      status: "INSUFFICIENT_SAMPLE",
      label: PERF_REPORT_LABEL,
      reason: `Collected ${samples.length} samples; requires >= ${budget.minSamples}.`,
    };
  }

  const passed =
    budget.comparator === "lte" ? measuredValue <= budget.threshold : measuredValue >= budget.threshold;

  return {
    budgetId: budget.id,
    o36RowId: budget.o36RowId,
    source: budget.source,
    kind: budget.kind,
    name: budget.name,
    percentile: budget.percentile,
    comparator: budget.comparator,
    threshold: budget.threshold,
    unit: budget.unit,
    minSamples: budget.minSamples,
    sampleCount: samples.length,
    measuredValue,
    stats,
    status: passed ? "PASS" : "MISS",
    label: PERF_REPORT_LABEL,
  };
}

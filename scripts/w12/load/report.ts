/**
 * @fileoverview W12-L load/soak report aggregation & formatting
 * (WAVE12_EXECUTION_BRIEF §4 "W12-L", PLATFORM_ARCHITECTURE §O36 row 11).
 */

import type { LoadScenarioConfig, LoadScenarioName } from "./scenarios.js";

/** Canonical §O36 row 11 finalize p95 target in milliseconds. Everything else is TBD ("measured, not judged"). */
export const O36_ROW_11_FINALIZE_P95_MAX_MS = 5000 as const;

export interface LatencySummaryMs {
  readonly count: number;
  readonly min: number;
  readonly p50: number;
  readonly p95: number;
  readonly p99: number;
  readonly max: number;
}

export interface MemorySample {
  readonly timestampMs: number;
  readonly rssBytes: number;
  readonly heapUsedBytes: number;
  readonly heapTotalBytes: number;
  readonly externalBytes: number;
}

export interface MemorySummary {
  readonly samples: readonly MemorySample[];
  readonly peakRssBytes: number;
  readonly peakHeapUsedBytes: number;
  readonly deltaHeapUsedBytes: number;
}

export interface LoadReportCounts {
  readonly totalAttempts: number;
  readonly admitted: number;
  readonly completed: number;
  readonly rejectedOverloaded: number;
  readonly rejectedDraining: number;
  readonly inFlightLost: number;
  readonly errors: number;
}

export interface LoadReportThresholds {
  readonly finalizeP95MaxMs: typeof O36_ROW_11_FINALIZE_P95_MAX_MS;
  readonly handshakeP95MaxMs: null;
  readonly answerResultP95MaxMs: null;
  readonly note: string;
}

export interface RealtimeLoadReport {
  readonly schemaVersion: "w12-load-report.v1";
  readonly scenario: LoadScenarioName;
  readonly transportKind: "websocket" | "in-memory";
  readonly generatedAt: string;
  readonly durationMs: number;
  readonly config: LoadScenarioConfig;
  readonly counts: LoadReportCounts;
  readonly latenciesMs: {
    readonly handshake: LatencySummaryMs;
    readonly answerResult: LatencySummaryMs;
    readonly finalize: LatencySummaryMs;
  };
  readonly memory: MemorySummary;
  readonly thresholds: LoadReportThresholds;
  readonly finalizeSloObservedWithinO36Row11: boolean;
}

function percentile(sorted: readonly number[], p: number): number {
  if (sorted.length === 0) return 0;
  const rank = Math.ceil((p / 100) * sorted.length) - 1;
  const idx = Math.max(0, Math.min(sorted.length - 1, rank));
  return Number(sorted[idx]!.toFixed(3));
}

export function summarizeLatencies(samples: readonly number[]): LatencySummaryMs {
  if (samples.length === 0) {
    return { count: 0, min: 0, p50: 0, p95: 0, p99: 0, max: 0 };
  }
  const sorted = [...samples].sort((a, b) => a - b);
  return {
    count: sorted.length,
    min: Number(sorted[0]!.toFixed(3)),
    p50: percentile(sorted, 50),
    p95: percentile(sorted, 95),
    p99: percentile(sorted, 99),
    max: Number(sorted[sorted.length - 1]!.toFixed(3)),
  };
}

export function captureMemorySample(nowMs = Date.now()): MemorySample {
  const m = process.memoryUsage();
  return {
    timestampMs: nowMs,
    rssBytes: m.rss,
    heapUsedBytes: m.heapUsed,
    heapTotalBytes: m.heapTotal,
    externalBytes: m.external,
  };
}

export function summarizeMemory(samples: readonly MemorySample[]): MemorySummary {
  if (samples.length === 0) {
    return { samples: [], peakRssBytes: 0, peakHeapUsedBytes: 0, deltaHeapUsedBytes: 0 };
  }
  const peakRssBytes = samples.reduce((acc, s) => Math.max(acc, s.rssBytes), 0);
  const peakHeapUsedBytes = samples.reduce((acc, s) => Math.max(acc, s.heapUsedBytes), 0);
  const deltaHeapUsedBytes = samples[samples.length - 1]!.heapUsedBytes - samples[0]!.heapUsedBytes;
  return {
    samples,
    peakRssBytes,
    peakHeapUsedBytes,
    deltaHeapUsedBytes,
  };
}

export function buildLoadReport(input: {
  scenario: LoadScenarioName;
  transportKind: "websocket" | "in-memory";
  durationMs: number;
  config: LoadScenarioConfig;
  counts: LoadReportCounts;
  handshakeMs: readonly number[];
  answerResultMs: readonly number[];
  finalizeMs: readonly number[];
  memorySamples: readonly MemorySample[];
}): RealtimeLoadReport {
  const handshake = summarizeLatencies(input.handshakeMs);
  const answerResult = summarizeLatencies(input.answerResultMs);
  const finalize = summarizeLatencies(input.finalizeMs);
  const memory = summarizeMemory(input.memorySamples);

  return {
    schemaVersion: "w12-load-report.v1",
    scenario: input.scenario,
    transportKind: input.transportKind,
    generatedAt: new Date().toISOString(),
    durationMs: Number(input.durationMs.toFixed(3)),
    config: input.config,
    counts: input.counts,
    latenciesMs: {
      handshake,
      answerResult,
      finalize,
    },
    memory,
    thresholds: {
      finalizeP95MaxMs: O36_ROW_11_FINALIZE_P95_MAX_MS,
      handshakeP95MaxMs: null,
      answerResultP95MaxMs: null,
      note: "§O36 row 11 finalize p95 <= 5000 ms; all other thresholds TBD (measured, not judged).",
    },
    finalizeSloObservedWithinO36Row11:
      finalize.count === 0 || finalize.p95 <= O36_ROW_11_FINALIZE_P95_MAX_MS,
  };
}

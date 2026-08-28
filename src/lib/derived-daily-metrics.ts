import "server-only";
import { cache } from "react";
import { computeDailyMetricsSnapshot, type ComputedDailyMetrics } from "@/application/daily-metrics";
import { userResnapshotInputProvider } from "@/lib/resnapshot-inputs";
import { trtToday } from "@/lib/trt-date";

/**
 * @fileoverview DAILY-METRICS-NONCRON-CUTOVER-A — live, on-the-fly replacement
 * for reading today's Core `daily_metrics` row. Uses the SAME canonical
 * formula + the SAME Planner API + Progress API `inputProvider` that the
 * (temporary) `daily_metrics` resnapshot compat path uses (see
 * `resnapshot-inputs.ts` / `application/daily-metrics.ts`) — just never
 * persists it. Zero Core `daily_metrics` reads, zero Core `daily_metrics`
 * writes. `cache()` dedupes repeat calls (Dashboard/Layout/Koç) within one
 * request (same pattern as `dashboard-data.ts`'s `getActiveInsight`).
 */
export const getTodayComputedMetrics = cache(
  async (userId: string, authToken: string): Promise<ComputedDailyMetrics> => {
    const provider = userResnapshotInputProvider(authToken);
    return computeDailyMetricsSnapshot(userId, trtToday(), provider);
  },
);

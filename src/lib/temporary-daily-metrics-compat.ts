import "server-only";
import { withRlsDb } from "@/db/rls-client";
import { resnapshotDay } from "@/application/daily-metrics";
import { userResnapshotInputProvider } from "@/lib/resnapshot-inputs";

/**
 * @fileoverview TEMPORARY (PLANNER-CUTOVER-A) — legacy `daily_metrics` resnapshot
 * orchestration ONLY. `daily_metrics` is a Core-persisted derived-snapshot
 * compatibility table; its raw inputs come from the Planner API + Progress API
 * (see resnapshot-inputs.ts), never from Core program_days / tasks / study_sessions.
 *
 * Split from the former mixed `temporary-progress-planner-compat.ts`. This module
 * NEVER writes Planner state. Removed when `daily_metrics` is retired.
 */
export async function resnapshotDailyMetrics(
  userId: string,
  authToken: string,
  dates: string[],
): Promise<void> {
  const unique = Array.from(new Set(dates.filter(Boolean)));
  if (unique.length === 0) return;
  const provider = userResnapshotInputProvider(authToken);
  await withRlsDb(userId, async (tx) => {
    for (const date of unique) {
      await resnapshotDay(tx, userId, date, provider);
    }
  });
}

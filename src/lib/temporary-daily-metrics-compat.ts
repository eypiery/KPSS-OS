import "server-only";

/**
 * @fileoverview TEMPORARY (PLANNER-CUTOVER-A) — legacy `daily_metrics` resnapshot
 * orchestration compatibility stub.
 * CORE-STATIC-RUNTIME-DECOUPLE-A: No-op; zero Core daily_metrics writes.
 */
export async function resnapshotDailyMetrics(
  _userId: string,
  _authToken: string,
  _dates: string[],
): Promise<void> {
  // Zero Core daily_metrics writes.
}


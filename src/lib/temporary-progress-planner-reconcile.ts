import "server-only";
import { plannerServiceClient } from "@/lib/api-edge/planner-client";

/**
 * @fileoverview TEMPORARY (PLANNER-CUTOVER-A) — Progress -> Planner task
 * reconciliation seam. After a Progress study-session mutation, the affected
 * `soru_cozumu` tasks are re-derived by the Planner service (its authority) from
 * authoritative question totals. This module NEVER touches Core tasks.
 *
 * Split from the former mixed `temporary-progress-planner-compat.ts` so that a
 * metrics-snapshot change can never accidentally write Planner state and vice
 * versa. Removed when Progress emits reconciliation events directly.
 */
export async function reconcilePlannerTasks(
  authToken: string,
  affectedTaskIds: string[],
): Promise<{ affectedDates: string[] }> {
  const ids = Array.from(new Set(affectedTaskIds.filter(Boolean)));
  if (ids.length === 0) return { affectedDates: [] };
  const res = await plannerServiceClient.reconcileTasks(authToken, ids).catch(() => null);
  return { affectedDates: res?.affectedDates ?? [] };
}

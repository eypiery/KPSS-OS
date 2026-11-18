/**
 * @fileoverview W10-A1 — planner-api "today" owner read client.
 *
 * Mirrors Core `plannerServiceClient.systemGetToday(userId)` as the context builder uses it (`.catch(() => null)`,
 * `src/application/ai/context.ts`): one GET, a 5 s deadline, and ANY failure answers `null`.
 */

import type { PlannerTodayDto } from "@kpss/contracts";
import type { OwnerHttpClient } from "./owner-http.js";

export const PLANNER_TODAY_PATH = "/v1/planner/today" as const;
/** Core's planner client deadline. */
export const PLANNER_TODAY_TIMEOUT_MS = 5_000;

export interface PlannerTodayClient {
  getToday(userId: string): Promise<PlannerTodayDto | null>;
}

export function createPlannerTodayClient(http: OwnerHttpClient): PlannerTodayClient {
  return {
    async getToday(userId) {
      const result = await http.get({ path: PLANNER_TODAY_PATH, query: { userId } });
      if (result.kind !== "response" || result.status < 200 || result.status >= 300) return null;
      if (result.body.state !== "json" || typeof result.body.value !== "object" || result.body.value === null) {
        return null;
      }
      return result.body.value as PlannerTodayDto;
    },
  };
}

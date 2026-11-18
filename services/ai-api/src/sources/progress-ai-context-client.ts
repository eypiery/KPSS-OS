/**
 * @fileoverview W10-A1 — progress-api `ai-context` owner Query client (D-W10-3: the Learning fields stay on this owner
 * Query, W10-OWN-1).
 *
 * Mirrors Core `progressServiceClient.systemGetAiContext` (`src/lib/api-edge/progress-client.ts`): one GET, a 3 s
 * deadline, and ANY failure (transport, non-2xx, unusable body) answers `null` so the context builder degrades the
 * fields exactly as Core does. Unlike Core it always sends `today` — the Europe/Istanbul date computed by ai-api
 * (D-W10-7, fixes C8 in this path).
 */

import type { ProgressAiContextDto } from "@kpss/contracts";
import type { OwnerHttpClient } from "./owner-http.js";

export const PROGRESS_AI_CONTEXT_PATH = "/v1/internal/progress/ai-context" as const;
/** Core's progress client deadline. */
export const PROGRESS_AI_CONTEXT_TIMEOUT_MS = 3_000;

export interface ProgressAiContextClient {
  getAiContext(userId: string, today: string): Promise<ProgressAiContextDto | null>;
}

export function createProgressAiContextClient(http: OwnerHttpClient): ProgressAiContextClient {
  return {
    async getAiContext(userId, today) {
      const result = await http.get({ path: PROGRESS_AI_CONTEXT_PATH, query: { userId, today } });
      if (result.kind !== "response" || result.status < 200 || result.status >= 300) return null;
      if (result.body.state !== "json" || typeof result.body.value !== "object" || result.body.value === null) {
        return null;
      }
      return result.body.value as ProgressAiContextDto;
    },
  };
}

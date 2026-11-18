/**
 * @fileoverview W10-A1 — exams-api `ai-context` owner Query client.
 *
 * Mirrors Core `examsServiceClient.systemGetAiContext(userId, limit)` (`src/lib/api-edge/exams-client.ts`): one GET, a
 * 4 s deadline, and ANY failure answers `{ recentExams: [] }` (Core's degrade value).
 */

import type { ExamsAiContextDto } from "@kpss/contracts";
import type { OwnerHttpClient } from "./owner-http.js";

export const EXAMS_AI_CONTEXT_PATH = "/v1/internal/exams/ai-context" as const;
/** Core's exams client deadline. */
export const EXAMS_AI_CONTEXT_TIMEOUT_MS = 4_000;

export interface ExamsAiContextClient {
  getAiContext(userId: string, limit: number): Promise<ExamsAiContextDto>;
}

export function createExamsAiContextClient(http: OwnerHttpClient): ExamsAiContextClient {
  return {
    async getAiContext(userId, limit) {
      const result = await http.get({ path: EXAMS_AI_CONTEXT_PATH, query: { userId, limit: String(limit) } });
      if (result.kind !== "response" || result.status < 200 || result.status >= 300) return { recentExams: [] };
      if (result.body.state !== "json" || typeof result.body.value !== "object" || result.body.value === null) {
        return { recentExams: [] };
      }
      return result.body.value as ExamsAiContextDto;
    },
  };
}

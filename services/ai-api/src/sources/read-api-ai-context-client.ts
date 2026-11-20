/**
 * @fileoverview W10-A2 — the read-api AI learner-context client (WAVE10 D-W10-2, §4 W10-A2 item 3), plus the client set
 * of the `projection` context source.
 *
 * One GET of `readApi.getAiLearnerContext` v1 (`AI_LEARNER_CONTEXT_ROUTE_PATH`, caller `ai-api`, read-api's pair
 * credential) through the one outbound helper (`owner-http.ts`). The answer is used ONLY when it passes the contract
 * predicate `isGetAiLearnerContextResponse` (closed objects, the ready / warming coupling, the source order); ANY other
 * outcome — transport failure, deadline, non-2xx (incl. read-api's 404 for a fenced learner), an unusable or invalid
 * body — answers `null`, and the projection source then falls back to its owner Queries (never a guess).
 *
 * This module is read-only consumption: it never derives, selects or attributes any scope of its own; it only hands the
 * validated read-model answer to the projection source, which uses the data fields and the status.
 */

import { AI_LEARNER_CONTEXT_ROUTE_PATH, isGetAiLearnerContextResponse, type generated } from "@kpss/contracts";
import type { AiOrchestrationConfig } from "../config.js";
import { createOwnerHttpClient, type OwnerHttpClient } from "./owner-http.js";
import {
  createProgressAiContextClient,
  PROGRESS_AI_CONTEXT_TIMEOUT_MS,
  type ProgressAiContextClient,
} from "./progress-ai-context-client.js";
import { createSettingsUserClient, SETTINGS_USER_TIMEOUT_MS, type SettingsUserClient } from "./settings-user-client.js";

/** The read-model answer, on C's generated contract type. */
export type AiLearnerContextReadModel = generated.GetAiLearnerContextResponse;

/** Deadline of the read-api call (the progress owner Query's, the strictest of the fan-out it replaces). */
export const READ_API_AI_CONTEXT_TIMEOUT_MS = 3_000;

export interface ReadApiAiContextClient {
  getAiLearnerContext(userId: string): Promise<AiLearnerContextReadModel | null>;
}

export function createReadApiAiContextClient(http: OwnerHttpClient): ReadApiAiContextClient {
  return {
    async getAiLearnerContext(userId) {
      const result = await http.get({ path: AI_LEARNER_CONTEXT_ROUTE_PATH, query: { userId } });
      if (result.kind !== "response" || result.status < 200 || result.status >= 300) return null;
      if (result.body.state !== "json") return null;
      const value: unknown = result.body.value;
      if (!isGetAiLearnerContextResponse(value)) return null;
      const readModel: AiLearnerContextReadModel = value;
      return readModel;
    },
  };
}

/** The three clients the `projection` source reads (D-W10-3: read-api + the progress and settings owner Queries). */
export interface ProjectionContextClients {
  readonly readApi: ReadApiAiContextClient;
  readonly progress: ProgressAiContextClient;
  readonly settings: SettingsUserClient;
}

/** A required endpoint is missing: `config.ts` refuses to start in this state, so this is a wiring error. */
export class ProjectionContextConfigurationError extends Error {
  constructor(owner: string) {
    super(`The ${owner} endpoint is not configured for the projection context source.`);
    this.name = "ProjectionContextConfigurationError";
  }
}

function requireEndpoint(
  config: AiOrchestrationConfig,
  owner: "readApi" | "progress" | "settings",
): { baseUrl: string; serviceSecret: string } {
  const endpoint = config[owner];
  if (!endpoint.baseUrl || !endpoint.serviceSecret) throw new ProjectionContextConfigurationError(owner);
  return { baseUrl: endpoint.baseUrl, serviceSecret: endpoint.serviceSecret };
}

/** Builds the projection source's clients from the validated configuration (one pair credential per destination). */
export function createProjectionContextClients(config: AiOrchestrationConfig): ProjectionContextClients {
  const readApi = requireEndpoint(config, "readApi");
  const progress = requireEndpoint(config, "progress");
  const settings = requireEndpoint(config, "settings");
  return {
    readApi: createReadApiAiContextClient(
      createOwnerHttpClient({ baseUrl: readApi.baseUrl, credential: readApi.serviceSecret, timeoutMs: READ_API_AI_CONTEXT_TIMEOUT_MS }),
    ),
    progress: createProgressAiContextClient(
      createOwnerHttpClient({ baseUrl: progress.baseUrl, credential: progress.serviceSecret, timeoutMs: PROGRESS_AI_CONTEXT_TIMEOUT_MS }),
    ),
    settings: createSettingsUserClient(
      createOwnerHttpClient({ baseUrl: settings.baseUrl, credential: settings.serviceSecret, timeoutMs: SETTINGS_USER_TIMEOUT_MS }),
    ),
  };
}

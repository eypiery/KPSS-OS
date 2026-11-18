/**
 * @fileoverview W10-D — the retrieval factory `createRetrievalPort(config)` (WAVE10 §3.3, §4 W10-D). W10-A2 wires it
 * (R2) and owns its lifecycle (`start()` / `stop()`); until then the coach service keeps A1's null port.
 *
 *  - `AI_RETRIEVAL_VECTOR_ENABLED` on → refused (`RetrievalConfigRefusedError`): no vector engine exists (TBD, §AI38).
 *    `config.ts` already refuses it at startup; the factory refuses again so no caller can bypass the rule.
 *  - `AI_RETRIEVAL_ENABLED` off (the default) → a disabled port: every search answers `NO_INDEX`, `start()` /
 *    `refresh()` make no request at all.
 *  - on → the published-plane engine over `AI_API_CONTENT_BASE_URL` (public delivery routes only), polled every
 *    `AI_RETRIEVAL_POLL_MS` once started. An enabled port without a content base URL is refused.
 *
 * D adds no configuration key: every key is A1's (`config.ts`, D-W10-6).
 */

import type { AiOrchestrationConfig } from "../config.js";
import type { RetrievalSearchResult } from "../orchestration/ports.js";
import { createContentDeliveryClient, type ContentDeliveryClient } from "./content-delivery-client.js";
import {
  createPublishedPlaneRetrieval,
  type ManagedRetrievalPort,
  type RefreshOutcome,
  type RetrievalIncident,
  type RetrievalIndexStatus,
} from "./published-plane-retrieval.js";

export type {
  ManagedRetrievalPort,
  RefreshOutcome,
  RetrievalIncident,
  RetrievalIndexState,
  RetrievalIndexStatus,
} from "./published-plane-retrieval.js";
export type { RetrievalIncidentCode } from "./generation-build.js";
export type { ContentDeliveryClient } from "./content-delivery-client.js";

export type RetrievalConfig = Pick<AiOrchestrationConfig, "retrievalEnabled" | "retrievalVectorEnabled" | "retrievalPollMs" | "content">;

export interface RetrievalPortDeps {
  /** Overrides the HTTP client (tests); production builds one from `config.content.baseUrl`. */
  readonly client?: ContentDeliveryClient;
  /** Incident sink (a refused generation). Receives codes and identifiers only. */
  readonly onIncident?: (incident: RetrievalIncident) => void;
}

/** The retrieval configuration cannot be honoured. Names keys, never values. */
export class RetrievalConfigRefusedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RetrievalConfigRefusedError";
  }
}

const DISABLED_OUTCOME: RefreshOutcome = Object.freeze({ kind: "disabled" } as const);
const DISABLED_STATUS: RetrievalIndexStatus = Object.freeze({
  state: "DISABLED",
  generationId: null,
  documentCount: 0,
  lastOutcome: null,
  lastIncident: null,
} as const);

function disabledPort(): ManagedRetrievalPort {
  return Object.freeze({
    async search(): Promise<RetrievalSearchResult> {
      return { degraded: "NO_INDEX" } as const;
    },
    start(): void {},
    stop(): void {},
    async refresh(): Promise<RefreshOutcome> {
      return DISABLED_OUTCOME;
    },
    status(): RetrievalIndexStatus {
      return DISABLED_STATUS;
    },
  });
}

export function createRetrievalPort(config: RetrievalConfig, deps: RetrievalPortDeps = {}): ManagedRetrievalPort {
  if (config.retrievalVectorEnabled) {
    throw new RetrievalConfigRefusedError("AI_RETRIEVAL_VECTOR_ENABLED is on but no vector engine exists; vector retrieval is refused.");
  }
  if (!config.retrievalEnabled) return disabledPort();
  let client = deps.client;
  if (client === undefined) {
    if (config.content.baseUrl === undefined) {
      throw new RetrievalConfigRefusedError("AI_RETRIEVAL_ENABLED requires AI_API_CONTENT_BASE_URL.");
    }
    client = createContentDeliveryClient({ baseUrl: config.content.baseUrl });
  }
  return createPublishedPlaneRetrieval({ client, pollMs: config.retrievalPollMs, onIncident: deps.onIncident });
}

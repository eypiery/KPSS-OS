/**
 * @fileoverview Typed edge client for the Read API (W4-O) — the BFF's only way to read the LearnerHome read model.
 *
 * Server-side only: the browser never learns the physical Read API URL or the internal Core -> Read API pair
 * credential. One read, `GET /v1/internal/learner-home?userId=` (query `readApi.getLearnerHome` v1, caller `core`),
 * authenticated with the Core service identity (`createCoreServiceAuthHeaders`).
 *
 * W4-R: an optional causal highwater (the session's own committed writes) is passed as the `causal` query parameter; the
 * returned response then carries `causalCoverage` with exactly one entry per highwater source, reconciled fail-safe
 * (a missing / malformed report marks that source NOT covered, so its tiles fall back instead of hiding the write).
 *
 * Failure isolation: ANY failure — missing credential, invalid user id, unreachable service, timeout, non-2xx, a body
 * that is not JSON, a body that fails the `@kpss/contracts` predicate, or a response for a different learner — yields
 * `null`. The dashboard then keeps (or falls back to) its fan-out values; this client never throws to its caller.
 */

import "server-only";

import {
  HEADER_REQUEST_ID,
  LEARNER_HOME_CAUSAL_QUERY_PARAM,
  LEARNER_HOME_ROUTE_PATH,
  formatLearnerHomeCausalHighwater,
  isLearnerHomeRequest,
  isLearnerHomeResponse,
  normalizeCausalHighwater,
  reconcileLearnerHomeCausalCoverage,
  type LearnerHomeCausalHighwater,
  type LearnerHomeCausalResponse,
} from "@kpss/contracts";
import { correlationHeadersFor } from "@/lib/observability/request-lineage";
import { currentRequestLineage } from "@/lib/observability/next-lineage";
import { createCoreServiceAuthHeaders } from "./service-credentials";

export interface ReadApiServiceClientOptions {
  baseUrl?: string;
  timeoutMs?: number;
  serviceSecret?: string;
}

export class ReadApiServiceClient {
  private readonly explicitBaseUrl?: string;
  private readonly explicitSecret?: string;
  private readonly timeoutMs: number;

  constructor(options?: ReadApiServiceClientOptions) {
    this.explicitBaseUrl = options?.baseUrl;
    this.explicitSecret = options?.serviceSecret;
    this.timeoutMs = options?.timeoutMs ?? 3000;
  }

  /** Resolved per call: a constructor override wins, otherwise the current env. */
  private get baseUrl(): string {
    return (
      this.explicitBaseUrl ??
      process.env.READ_API_BASE_URL ??
      "http://127.0.0.1:3010"
    ).replace(/\/$/, "");
  }

  private get serviceSecret(): string | undefined {
    return this.explicitSecret ?? process.env.READ_API_SERVICE_SECRET;
  }

  private async call(endpoint: string): Promise<unknown> {
    if (!this.serviceSecret) {
      throw new Error("ReadApiServiceClient: system call requires READ_API_SERVICE_SECRET.");
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    const headers: Record<string, string> = {
      Accept: "application/json",
      [HEADER_REQUEST_ID]: `next-read-api-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    };
    // W0-C2 — correlation/causation/W3C trace headers for this BFF hop.
    Object.assign(headers, correlationHeadersFor({ lineage: await currentRequestLineage() }));
    Object.assign(headers, createCoreServiceAuthHeaders(this.serviceSecret, headers));

    try {
      const res = await fetch(`${this.baseUrl}${endpoint}`, {
        method: "GET",
        headers,
        signal: controller.signal,
        cache: "no-store",
      });
      if (!res.ok) {
        // Drain the body so the connection can be reused; its content is never surfaced.
        await res.text().catch(() => "");
        throw new Error(`Read API ${res.status} for ${LEARNER_HOME_ROUTE_PATH}`);
      }
      return (await res.json()) as unknown;
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * The LearnerHome read model of `userId` (query `readApi.getLearnerHome` v1), or `null` when it is unavailable or
   * does not satisfy the contract. A returned value is always a contract-valid response for exactly this learner;
   * individual tiles may still be `warming` (the caller then serves its fallback for those tiles).
   *
   * W4-R: with a non-empty `highwater` the response carries `causalCoverage` (one reconciled entry per highwater source);
   * without one it never does (a stray server field is dropped).
   */
  public async getLearnerHome(userId: string, highwater?: LearnerHomeCausalHighwater): Promise<LearnerHomeCausalResponse | null> {
    const request = { userId };
    if (!isLearnerHomeRequest(request)) return null;
    const causal = normalizeCausalHighwater(highwater ?? []);
    try {
      const params = new URLSearchParams(request);
      if (causal.length > 0) params.set(LEARNER_HOME_CAUSAL_QUERY_PARAM, formatLearnerHomeCausalHighwater(causal));
      const body = await this.call(`${LEARNER_HOME_ROUTE_PATH}?${params.toString()}`);
      if (!isLearnerHomeResponse(body)) return null;
      if (body.userId.toLowerCase() !== userId.toLowerCase()) return null;
      const { causalCoverage: reported, ...home } = body as LearnerHomeCausalResponse;
      if (causal.length === 0) return home;
      return { ...home, causalCoverage: reconcileLearnerHomeCausalCoverage(reported, causal) };
    } catch {
      return null;
    }
  }
}

export const readApiServiceClient = new ReadApiServiceClient();

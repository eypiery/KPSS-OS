/**
 * W6-M — the HTTP adapter of {@link PublishedVersionSource}: the two OFF-by-default Spring platform-app internal GET routes
 * (WAVE6_EXECUTION_BRIEF §2 T3, T10; §4 W6-S, W6-T), called as the Stage-1 workload `content-api`.
 *
 *   GET {base}/v1/internal/knowledge-engine/content-versions/{id}/delivery          (W6-S)
 *   GET {base}/v1/internal/question-bank/question-versions/{id}/learner-artifact     (W6-T)
 *
 * The credential travels only through `createServiceAuthHeaders` (M9.5: no direct header literal). Every call is bounded
 * (timeout, response size). Status mapping (the neutral contracts fix the codes; the Spring adapter maps NOT_FOUND → 404,
 * NOT_DELIVERABLE → 422, FORBIDDEN → 403, INTEGRITY_FAILURE → a fail-closed 5xx; the body is the canonical `ApiError`
 * `{code, …}`):
 *   200                               → OK (body parsed; an unparseable body is passed on as `undefined` → verify refuses)
 *   404 with code NOT_FOUND AND the route's own unknown-version message → NOT_FOUND (see below)
 *   422 (KE) with code NOT_DELIVERABLE or none → NOT_DELIVERABLE
 *   5xx with code INTEGRITY_FAILURE   → INTEGRITY_FAILURE
 *   anything else (401/403, any other 404, other 4xx/5xx, network error, timeout, oversized body) → UNAVAILABLE
 *
 * Why the 404 needs the message: the platform answers an UNREGISTERED route (the W6-S / W6-T flag is off by default,
 * `matchIfMissing = false`) with the same `404 {code: "NOT_FOUND"}` as an unknown version id — `PlatformExceptionHandler`
 * maps NoHandlerFound / NoResourceFound to `NotFoundException("Route not found.")`, deliberately indistinguishable by
 * code. Only the controller's own message tells the two apart, so NOT_FOUND (→ an OWNER_NOT_FOUND incident, exit 3)
 * requires that exact message; "Route not found." or any other 404 is UNAVAILABLE (exit 5, nothing written). If a
 * controller message ever changes, the run degrades to exit 5 (fail closed), never to a false incident.
 */

import { PUBLICATION_READ_CALLER, keContentVersionDeliveryPath, questionBankLearnerArtifactPath } from "@kpss/contracts";
import { createServiceAuthHeaders } from "@kpss/service-core";
import type { PublishedVersionFetchOutcome, PublishedVersionSource } from "./published-version-source.js";

export const PUBLISHED_VERSION_FETCH_TIMEOUT_MS = 10_000;
/** A delivery response larger than this is refused as UNAVAILABLE (bounded memory). */
export const PUBLISHED_VERSION_MAX_RESPONSE_BYTES = 4 * 1024 * 1024;

/** The W6-S controller's unknown-ContentVersion message (ContentVersionDeliveryController, 404 NOT_FOUND). */
export const KE_UNKNOWN_VERSION_MESSAGE = "No content version with that id.";
/** The W6-T controller's unknown-QuestionVersion message (LearnerQuestionArtifactController, 404 NOT_FOUND). */
export const QB_UNKNOWN_VERSION_MESSAGE = "No published question version with that id.";
/** The platform's unmapped-route message (PlatformExceptionHandler) — the route flag is off / not registered. */
export const PLATFORM_ROUTE_NOT_FOUND_MESSAGE = "Route not found.";

export interface PublishedVersionHttpClientOptions {
  /** Spring platform-app base URL (no trailing slash needed). */
  readonly baseUrl: string;
  /** The `content-api` workload credential. */
  readonly serviceSecret: string;
  readonly timeoutMs?: number;
  /** Test seam; defaults to the global `fetch`. */
  readonly fetchImpl?: typeof fetch;
}

function errorCodeOf(body: unknown): string | null {
  if (typeof body !== "object" || body === null) return null;
  const record = body as Record<string, unknown>;
  if (typeof record.code === "string") return record.code;
  const nested = record.error;
  if (typeof nested === "object" && nested !== null && typeof (nested as Record<string, unknown>).code === "string") {
    return (nested as Record<string, unknown>).code as string;
  }
  return null;
}

function safeMessageOf(body: unknown): string {
  if (typeof body !== "object" || body === null) return "";
  const record = body as Record<string, unknown>;
  // W6-S answers NOT_DELIVERABLE with the stable projection reason in `details.reason`; prefer it over the message
  const details = record.details;
  const reason =
    typeof details === "object" && details !== null && typeof (details as Record<string, unknown>).reason === "string"
      ? ((details as Record<string, unknown>).reason as string)
      : null;
  const raw = reason ?? (typeof record.message === "string" ? record.message : "");
  // printable ASCII only, bounded: an owner message never reaches a manifest unbounded
  return raw.replace(/[^\x20-\x7e]/g, "?").slice(0, 200);
}

function rawMessageOf(body: unknown): string | null {
  if (typeof body !== "object" || body === null) return null;
  const message = (body as Record<string, unknown>).message;
  return typeof message === "string" ? message : null;
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

/** The HTTP {@link PublishedVersionSource} for the W6-S / W6-T routes. */
export function createPublishedVersionHttpClient(options: PublishedVersionHttpClientOptions): PublishedVersionSource {
  const base = options.baseUrl.replace(/\/+$/, "");
  const timeoutMs = options.timeoutMs ?? PUBLISHED_VERSION_FETCH_TIMEOUT_MS;
  const fetchImpl = options.fetchImpl ?? fetch;
  const headers = createServiceAuthHeaders(
    { callerId: PUBLICATION_READ_CALLER, credential: options.serviceSecret },
    { accept: "application/json" },
  );

  async function get(path: string, allowNotDeliverable: boolean, unknownVersionMessage: string): Promise<PublishedVersionFetchOutcome> {
    let response: Response;
    try {
      response = await fetchImpl(`${base}${path}`, {
        method: "GET",
        headers,
        redirect: "error",
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (err) {
      const name = err instanceof Error ? err.name : "Error";
      return { kind: "UNAVAILABLE", reason: name === "TimeoutError" ? "owner route timed out" : `owner route unreachable (${name})` };
    }
    let text: string;
    try {
      text = await response.text();
    } catch {
      return { kind: "UNAVAILABLE", reason: `owner response body unreadable (HTTP ${response.status})` };
    }
    if (Buffer.byteLength(text, "utf8") > PUBLISHED_VERSION_MAX_RESPONSE_BYTES) {
      return { kind: "UNAVAILABLE", reason: `owner response exceeds ${PUBLISHED_VERSION_MAX_RESPONSE_BYTES} bytes` };
    }
    const body = parseJson(text);
    const status = response.status;
    if (status === 200) return { kind: "OK", body };
    const code = errorCodeOf(body);
    if (status === 404 && code === "NOT_FOUND") {
      const message = rawMessageOf(body);
      if (message === unknownVersionMessage) return { kind: "NOT_FOUND" };
      return {
        kind: "UNAVAILABLE",
        reason:
          message === PLATFORM_ROUTE_NOT_FOUND_MESSAGE
            ? "owner route not registered (HTTP 404 Route not found; is the route flag on?)"
            : "owner route answered HTTP 404 (NOT_FOUND) without the route's unknown-version message",
      };
    }
    if (status === 422 && allowNotDeliverable && (code === null || code === "NOT_DELIVERABLE")) {
      return { kind: "NOT_DELIVERABLE", reason: safeMessageOf(body) || "NOT_DELIVERABLE" };
    }
    if (status >= 500 && code === "INTEGRITY_FAILURE") {
      return { kind: "INTEGRITY_FAILURE", reason: safeMessageOf(body) || "INTEGRITY_FAILURE" };
    }
    return { kind: "UNAVAILABLE", reason: `owner route answered HTTP ${status}${code ? ` (${code})` : ""}` };
  }

  return Object.freeze({
    fetchKeContentVersionDelivery: async (contentVersionId: string) =>
      get(keContentVersionDeliveryPath(contentVersionId), true, KE_UNKNOWN_VERSION_MESSAGE),
    fetchLearnerQuestionArtifact: async (questionVersionId: string) =>
      get(questionBankLearnerArtifactPath(questionVersionId), false, QB_UNKNOWN_VERSION_MESSAGE),
  });
}

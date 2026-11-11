/**
 * @fileoverview W4-D — the ONE outbound HTTP helper of the Read API (PLATFORM_ARCHITECTURE §R8–§R10, §M9.4/§M9.5).
 *
 * Every owner-facing call of the Read API flows through here and nowhere else: this is the only file in the package
 * allowed to call `fetch` (a structural fence enforces it). It owns TRANSPORT concerns only:
 *
 *  - the Stage-1 workload identity — the fixed caller `read-api` plus ONE destination-specific pair credential, produced
 *    by the accepted `createServiceAuthHeaders` (the header protocol is never re-implemented here). No end-user token,
 *    cookie, `x-user-id` style identity or generic shared secret is ever sent;
 *  - the per-attempt deadline (`AbortSignal.timeout`, no timer of our own) and a BOUNDED retry of transient failures
 *    only — a network error, a timeout or a transient 5xx; every definitive answer (2xx / 3xx / 4xx / other 5xx) is
 *    returned to the caller untouched on the first attempt;
 *  - request / correlation / causation / W3C trace propagation of values the caller SUPPLIES (never synthesised here);
 *  - a byte-capped JSON body read, and sanitised transport failures (a raw body, URL or credential never leaves).
 *
 * It owns NO business meaning: it does not know what a 404 or a response shape means for any owner. It never follows a
 * redirect (the workload headers must not travel to a host the configuration did not name), keeps no state between
 * calls and touches no database.
 *
 * Retry pacing: `delay` is injected. The default waits for nothing — a deliberate choice, because a retry policy
 * (backoff shape and numbers) belongs to whoever composes a runner, not to a stateless transport library, and this
 * package ships no timer. Attempts stay bounded by `maxAttempts` either way.
 */

import {
  HEADER_CAUSATION_ID,
  HEADER_CORRELATION_ID,
  HEADER_REQUEST_ID,
  HEADER_TRACEPARENT,
  HEADER_TRACESTATE,
  isValidTraceparent,
  sanitizeCausationId,
  sanitizeCorrelationId,
  sanitizeRequestId,
  sanitizeTracestate,
} from "@kpss/contracts";
import { createServiceAuthHeaders } from "@kpss/service-core";

import { SourceClientUsageError, isRetryableStatus, type SourceTransportFailureReason } from "./source-errors.js";

/** The fixed Stage-1 workload identity of this capability. It is a constant on purpose: no option can change it. */
export const SOURCE_CALLER_ID = "read-api" as const;

/**
 * The DEFAULT upper bound on the response bytes read from an owner. It bounds memory, not behaviour: the answers read
 * through this helper are small JSON documents, and anything larger is treated as an unusable body rather than buffered.
 * A client whose contract-valid answer can legitimately be larger (a full snapshot page) raises ITS OWN bound through
 * {@link SourceHttpClientOptions.maxResponseBytes}; this default never changes, so every other client keeps its tight cap.
 */
export const MAX_SOURCE_RESPONSE_BYTES = 64 * 1024;

/**
 * The hard technical ceiling any per-client bound must stay under. It exists so that "raise the cap" can never turn into
 * "no cap": a larger value is a construction error, and there is deliberately no environment-driven way to set one.
 */
export const MAX_SOURCE_RESPONSE_BYTES_CEILING = 1024 * 1024;

/**
 * The ONE wider ceiling (W4-L D7, docs/architecture/W4L_PLANNER_SOURCE.md §6.1): only the three whole-aggregate snapshot
 * clients may select it — through {@link SourceHttpClientOptions.responseBoundCeiling} `"extended"`, in code — the Planner
 * day-snapshot client (one page carries whole program days, each with up to 100 tasks), since W4-M the Exams snapshot client
 * (one page carries whole exams, each with up to 64 subject results) and, since W4-N, the Analytics insight snapshot client
 * (one page carries every insight's display text: up to 200 + 2 000 code points each). Every other client stays under
 * {@link MAX_SOURCE_RESPONSE_BYTES_CEILING}. Still a hard ceiling: it can never become "no cap".
 */
export const MAX_SOURCE_RESPONSE_BYTES_EXTENDED_CEILING = 8 * 1024 * 1024;

/** Which hard ceiling bounds a client's `maxResponseBytes`. */
export type SourceResponseBoundCeiling = "default" | "extended";

const RESPONSE_BOUND_CEILINGS: Readonly<Record<SourceResponseBoundCeiling, number>> = {
  default: MAX_SOURCE_RESPONSE_BYTES_CEILING,
  extended: MAX_SOURCE_RESPONSE_BYTES_EXTENDED_CEILING,
};

/** The accepted lineage context a caller may hand over. Every field is optional and is validated before use. */
export interface SourceTraceContext {
  readonly requestId?: string | null;
  readonly correlationId?: string | null;
  readonly causationId?: string | null;
  readonly traceparent?: string | null;
  readonly tracestate?: string | null;
}

export interface SourceHttpClientOptions {
  /** The owner's base URL (already validated by configuration: http(s), no credentials, no query, no fragment). */
  readonly baseUrl: string;
  /** The destination-specific Stage-1 pair credential for THIS owner. */
  readonly credential: string;
  /** The per-attempt deadline in milliseconds (a positive integer). */
  readonly timeoutMs: number;
  /** The total number of attempts INCLUDING the first (a positive integer; 1 means no retry). */
  readonly maxAttempts: number;
  /** Resolves before retry number `retry` (1-based). Defaults to no wait. */
  readonly delay?: (retry: number) => Promise<void>;
  /**
   * This client's response-body bound in bytes (a positive integer up to {@link MAX_SOURCE_RESPONSE_BYTES_CEILING}).
   * Defaults to {@link MAX_SOURCE_RESPONSE_BYTES}. Chosen in code by the owner-specific client from its contract's
   * maximum — never from the environment.
   */
  readonly maxResponseBytes?: number;
  /**
   * The hard ceiling `maxResponseBytes` is checked against. Defaults to `"default"`
   * ({@link MAX_SOURCE_RESPONSE_BYTES_CEILING}); `"extended"` ({@link MAX_SOURCE_RESPONSE_BYTES_EXTENDED_CEILING})
   * is reserved for the Planner day-snapshot, the Exams snapshot and the Analytics insight snapshot clients (a test pins
   * that no other source module selects it).
   */
  readonly responseBoundCeiling?: SourceResponseBoundCeiling;
}

export interface SourceGetRequest {
  /** An absolute path (starting with `/`), appended to the base URL's own path. */
  readonly path: string;
  /** Query parameters, encoded with `URLSearchParams` (never hand-concatenated). */
  readonly query?: Readonly<Record<string, string>>;
  readonly trace?: SourceTraceContext;
}

/** What the byte-capped body read found. Only `json` carries a value; the other states carry nothing of the raw body. */
export type SourceBody =
  | { readonly state: "json"; readonly value: unknown }
  | { readonly state: "empty" }
  | { readonly state: "malformed" }
  | { readonly state: "too_large" };

export type SourceHttpResult =
  /** A definitive HTTP answer (the owner decides what it means). `attempts` counts every attempt made. */
  | { readonly kind: "response"; readonly status: number; readonly body: SourceBody; readonly attempts: number }
  /** No usable answer after every configured attempt. */
  | { readonly kind: "failed"; readonly reason: SourceTransportFailureReason; readonly attempts: number };

export interface SourceHttpClient {
  getJson(request: SourceGetRequest): Promise<SourceHttpResult>;
}

type Attempt =
  | { readonly kind: "response"; readonly status: number; readonly body: SourceBody }
  | { readonly kind: "failed"; readonly reason: SourceTransportFailureReason };

const noDelay = (): Promise<void> => Promise.resolve();

function isPositiveInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value > 0;
}

/** Builds the request URL with `URL` / `URLSearchParams`: the base URL's own path is kept, the request path appended. */
export function buildSourceUrl(baseUrl: string, path: string, query: Readonly<Record<string, string>> = {}): URL {
  if (!path.startsWith("/")) throw new SourceClientUsageError("A source request path must start with '/'.");
  const url = new URL(baseUrl);
  url.pathname = `${url.pathname.replace(/\/+$/, "")}${path}`;
  url.search = "";
  for (const [name, value] of Object.entries(query)) url.searchParams.set(name, value);
  return url;
}

function traceHeaders(trace: SourceTraceContext | undefined): Record<string, string> {
  const headers: Record<string, string> = {};
  if (!trace) return headers;
  const requestId = sanitizeRequestId(trace.requestId);
  if (requestId) headers[HEADER_REQUEST_ID] = requestId;
  const correlationId = sanitizeCorrelationId(trace.correlationId);
  if (correlationId) headers[HEADER_CORRELATION_ID] = correlationId;
  const causationId = sanitizeCausationId(trace.causationId);
  if (causationId) headers[HEADER_CAUSATION_ID] = causationId;
  if (isValidTraceparent(trace.traceparent)) {
    headers[HEADER_TRACEPARENT] = trace.traceparent;
    // tracestate is only meaningful next to a valid traceparent
    const tracestate = sanitizeTracestate(trace.tracestate);
    if (tracestate) headers[HEADER_TRACESTATE] = tracestate;
  }
  return headers;
}

/** Reads at most `maxBytes` of the body and classifies it; never returns raw text. The stream is cancelled once the bound is exceeded. */
async function readBoundedBody(response: Response, maxBytes: number): Promise<SourceBody> {
  const reader = response.body?.getReader();
  if (!reader) return { state: "empty" };
  const chunks: Uint8Array[] = [];
  let total = 0;
  // bounded by the end of the stream AND by the byte cap
  let step = await reader.read();
  while (!step.done) {
    total += step.value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => undefined);
      return { state: "too_large" };
    }
    chunks.push(step.value);
    step = await reader.read();
  }
  if (total === 0) return { state: "empty" };
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    return { state: "json", value: JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)) as unknown };
  } catch {
    return { state: "malformed" };
  }
}

async function discardBody(response: Response): Promise<void> {
  try {
    await response.body?.cancel();
  } catch {
    // nothing to release
  }
}

export function createSourceHttpClient(options: SourceHttpClientOptions): SourceHttpClient {
  if (!isPositiveInteger(options.timeoutMs)) throw new SourceClientUsageError("A source client needs a positive integer timeout.");
  if (!isPositiveInteger(options.maxAttempts)) throw new SourceClientUsageError("A source client needs a positive integer attempt bound.");
  const maxResponseBytes = options.maxResponseBytes ?? MAX_SOURCE_RESPONSE_BYTES;
  const ceiling = RESPONSE_BOUND_CEILINGS[options.responseBoundCeiling ?? "default"];
  if (ceiling === undefined) throw new SourceClientUsageError("A source client's response-bound ceiling must be a known one.");
  if (!isPositiveInteger(maxResponseBytes) || maxResponseBytes > ceiling) {
    throw new SourceClientUsageError("A source client's response bound must be a positive integer within the hard ceiling.");
  }
  buildSourceUrl(options.baseUrl, "/"); // fails closed on an unparsable base URL
  createServiceAuthHeaders({ callerId: SOURCE_CALLER_ID, credential: options.credential }); // fails closed on an empty credential

  const { baseUrl, credential, timeoutMs, maxAttempts } = options;
  const delay = options.delay ?? noDelay;

  async function attemptOnce(url: URL, headers: Record<string, string>): Promise<Attempt> {
    const signal = AbortSignal.timeout(timeoutMs);
    let response: Response;
    try {
      response = await fetch(url, { method: "GET", headers, redirect: "manual", signal });
    } catch {
      return { kind: "failed", reason: signal.aborted ? "timeout" : "network" };
    }
    if (isRetryableStatus(response.status)) {
      await discardBody(response);
      return { kind: "failed", reason: "server_error" };
    }
    try {
      return { kind: "response", status: response.status, body: await readBoundedBody(response, maxResponseBytes) };
    } catch {
      return { kind: "failed", reason: signal.aborted ? "timeout" : "network" };
    }
  }

  return {
    async getJson(request: SourceGetRequest): Promise<SourceHttpResult> {
      const url = buildSourceUrl(baseUrl, request.path, request.query);
      const headers = createServiceAuthHeaders(
        { callerId: SOURCE_CALLER_ID, credential },
        { accept: "application/json", ...traceHeaders(request.trace) },
      );
      let last: SourceTransportFailureReason = "network";
      for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
        if (attempt > 1) await delay(attempt - 1);
        const result = await attemptOnce(url, headers);
        if (result.kind === "response") return { ...result, attempts: attempt };
        last = result.reason;
      }
      return { kind: "failed", reason: last, attempts: maxAttempts };
    },
  };
}

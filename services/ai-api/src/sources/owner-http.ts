/**
 * @fileoverview W10-A1 — the ONE outbound owner/content HTTP helper of ai-api (WAVE10 §4 W10-A1 item 4, §3.5).
 *
 * Every owner-facing call of ai-api — the owner reads of the context builder (`sources/**`), W10-D's published-plane
 * retrieval client and W10-T's owner Command port — flows through here (W10-A2's `ai-scope-fence.test.ts` pins that no
 * other module calls an owner). It owns TRANSPORT concerns only:
 *
 *  - the Stage-1 workload identity: the fixed caller `ai-api` plus ONE destination-specific pair credential, produced by
 *    the accepted `createServiceAuthHeaders` (the header protocol is never re-implemented). No end-user token, cookie
 *    or `userId` header is ever sent; a caller-supplied header can never override the workload headers;
 *  - the public published plane (content-api delivery routes, W6-F) is read through {@link createPublicHttpClient},
 *    which sends NO credential at all — those routes are unauthenticated;
 *  - one attempt per call with a per-attempt deadline (`AbortSignal.timeout`). Core's owner clients do not retry, so
 *    neither does this helper (behaviour parity); a bounded retry, where a slice needs one, belongs to that slice;
 *  - a byte-capped JSON body read and sanitised failures (a raw body, URL or credential never leaves this module).
 *
 * GET is the owner-read verb. POST is reserved for W10-T's `tools/owner-command-port.ts` (enforced by W10-A2's fence).
 * Redirects are never followed (the workload headers must not travel to a host the configuration did not name).
 *
 * The model-provider transport (`providers/nvidia-chat-client.ts`, `providers/nvidia-embedding-provider.ts`) is not an
 * owner call and keeps its own transport.
 */

import { createServiceAuthHeaders } from "@kpss/service-core";

/** Default upper bound on the response bytes read from an owner (the owner reads are small JSON documents). */
export const DEFAULT_OWNER_RESPONSE_BYTES = 256 * 1024;
/** Hard ceiling for any per-client bound (published-plane artifacts may be larger than an owner DTO). */
export const MAX_OWNER_RESPONSE_BYTES_CEILING = 8 * 1024 * 1024;

/** Headers a caller can never set: the workload identity and any end-user credential. */
const PROTECTED_REQUEST_HEADERS: ReadonlySet<string> = new Set([
  "x-service-auth",
  "x-service-caller",
  "authorization",
  "cookie",
  "x-user-id",
]);

export type OwnerHttpFailureReason = "network" | "timeout";

/** What the byte-capped body read found. Only `json` carries a value; the others carry nothing of the raw body. */
export type OwnerHttpBody =
  | { readonly state: "json"; readonly value: unknown }
  | { readonly state: "empty" }
  | { readonly state: "malformed" }
  | { readonly state: "too_large" };

export type OwnerHttpResult =
  /** A definitive HTTP answer; the owner-specific client decides what it means. Header names are lower-case. */
  | {
      readonly kind: "response";
      readonly status: number;
      readonly headers: Readonly<Record<string, string>>;
      readonly body: OwnerHttpBody;
    }
  /** No usable answer (connection failure or deadline). */
  | { readonly kind: "failed"; readonly reason: OwnerHttpFailureReason };

export interface OwnerHttpGetRequest {
  /** An absolute path (starting with `/`), appended to the base URL's own path. */
  readonly path: string;
  /** Query parameters, encoded with `URLSearchParams` (never hand-concatenated). */
  readonly query?: Readonly<Record<string, string>>;
  /** Extra request headers (e.g. `if-none-match`, trace headers). Protected headers are dropped. */
  readonly headers?: Readonly<Record<string, string>>;
}

export interface OwnerHttpPostRequest extends OwnerHttpGetRequest {
  /** A JSON-serialisable body. */
  readonly body: unknown;
}

export interface OwnerHttpClient {
  get(request: OwnerHttpGetRequest): Promise<OwnerHttpResult>;
  /** Reserved for W10-T's owner Command port. */
  post(request: OwnerHttpPostRequest): Promise<OwnerHttpResult>;
}

export interface PublicHttpClient {
  get(request: OwnerHttpGetRequest): Promise<OwnerHttpResult>;
}

export interface OwnerHttpClientOptions {
  /** The owner's base URL (validated by `config.ts`: http(s), no credentials, query or fragment). */
  readonly baseUrl: string;
  /** The destination-specific Stage-1 pair credential ai-api presents to THIS owner. */
  readonly credential: string;
  /** The per-attempt deadline in milliseconds (a positive integer). */
  readonly timeoutMs: number;
  /** Response-body bound in bytes (≤ {@link MAX_OWNER_RESPONSE_BYTES_CEILING}); defaults to {@link DEFAULT_OWNER_RESPONSE_BYTES}. */
  readonly maxResponseBytes?: number;
}

export type PublicHttpClientOptions = Omit<OwnerHttpClientOptions, "credential">;

/** A programming / configuration error of the caller (never an owner outcome). Never carries a credential or URL. */
export class OwnerHttpUsageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "OwnerHttpUsageError";
  }
}

function isPositiveInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value > 0;
}

/** Builds the request URL with `URL` / `URLSearchParams`: the base URL's own path is kept, the request path appended. */
export function buildOwnerUrl(baseUrl: string, path: string, query: Readonly<Record<string, string>> = {}): URL {
  if (!path.startsWith("/")) throw new OwnerHttpUsageError("An owner request path must start with '/'.");
  let url: URL;
  try {
    url = new URL(baseUrl);
  } catch {
    throw new OwnerHttpUsageError("An owner base URL must be an absolute URL.");
  }
  url.pathname = `${url.pathname.replace(/\/+$/, "")}${path}`;
  url.search = "";
  url.hash = "";
  for (const [name, value] of Object.entries(query)) url.searchParams.set(name, value);
  return url;
}

function callerHeaders(headers: Readonly<Record<string, string>> | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!headers) return result;
  for (const [name, value] of Object.entries(headers)) {
    const normalized = name.toLowerCase();
    if (PROTECTED_REQUEST_HEADERS.has(normalized)) continue;
    result[normalized] = value;
  }
  return result;
}

function responseHeaders(response: Response): Record<string, string> {
  const result: Record<string, string> = {};
  response.headers.forEach((value, name) => {
    result[name.toLowerCase()] = value;
  });
  return result;
}

async function readBoundedBody(response: Response, maxBytes: number): Promise<OwnerHttpBody> {
  const reader = response.body?.getReader();
  if (!reader) return { state: "empty" };
  const chunks: Uint8Array[] = [];
  let total = 0;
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

function resolveMaxBytes(maxResponseBytes: number | undefined): number {
  const value = maxResponseBytes ?? DEFAULT_OWNER_RESPONSE_BYTES;
  if (!isPositiveInteger(value) || value > MAX_OWNER_RESPONSE_BYTES_CEILING) {
    throw new OwnerHttpUsageError("An owner client's response bound must be a positive integer within the hard ceiling.");
  }
  return value;
}

interface SendInput {
  readonly method: "GET" | "POST";
  readonly url: URL;
  readonly headers: Record<string, string>;
  readonly body?: string;
  readonly timeoutMs: number;
  readonly maxBytes: number;
}

/** The single `fetch` of ai-api's owner/content plane. */
async function send(input: SendInput): Promise<OwnerHttpResult> {
  const signal = AbortSignal.timeout(input.timeoutMs);
  let response: Response;
  try {
    response = await fetch(input.url, {
      method: input.method,
      headers: input.headers,
      body: input.body,
      redirect: "manual",
      signal,
      cache: "no-store",
    });
  } catch {
    return { kind: "failed", reason: signal.aborted ? "timeout" : "network" };
  }
  try {
    const headers = responseHeaders(response);
    const body = await readBoundedBody(response, input.maxBytes);
    return { kind: "response", status: response.status, headers, body };
  } catch {
    return { kind: "failed", reason: signal.aborted ? "timeout" : "network" };
  }
}

/** A service-authenticated owner client: every request carries caller `ai-api` and this owner's pair credential. */
export function createOwnerHttpClient(options: OwnerHttpClientOptions): OwnerHttpClient {
  if (!isPositiveInteger(options.timeoutMs)) throw new OwnerHttpUsageError("An owner client needs a positive integer timeout.");
  const maxBytes = resolveMaxBytes(options.maxResponseBytes);
  buildOwnerUrl(options.baseUrl, "/"); // fails closed on an unparsable base URL
  const { baseUrl, credential, timeoutMs } = options;
  // Fails closed on an empty credential (the accepted header factory refuses it).
  createServiceAuthHeaders({ callerId: "ai-api", credential });

  function workloadHeaders(extra: Record<string, string>): Record<string, string> {
    return createServiceAuthHeaders({ callerId: "ai-api", credential }, extra);
  }

  return {
    async get(request: OwnerHttpGetRequest): Promise<OwnerHttpResult> {
      const url = buildOwnerUrl(baseUrl, request.path, request.query);
      const headers = workloadHeaders({ ...callerHeaders(request.headers), accept: "application/json" });
      return send({ method: "GET", url, headers, timeoutMs, maxBytes });
    },
    async post(request: OwnerHttpPostRequest): Promise<OwnerHttpResult> {
      const url = buildOwnerUrl(baseUrl, request.path, request.query);
      const headers = workloadHeaders({
        ...callerHeaders(request.headers),
        accept: "application/json",
        "content-type": "application/json",
      });
      return send({ method: "POST", url, headers, body: JSON.stringify(request.body), timeoutMs, maxBytes });
    },
  };
}

/** An UNAUTHENTICATED client for the public published plane (content-api delivery routes): GET only, no credential. */
export function createPublicHttpClient(options: PublicHttpClientOptions): PublicHttpClient {
  if (!isPositiveInteger(options.timeoutMs)) throw new OwnerHttpUsageError("A public client needs a positive integer timeout.");
  const maxBytes = resolveMaxBytes(options.maxResponseBytes);
  buildOwnerUrl(options.baseUrl, "/");
  const { baseUrl, timeoutMs } = options;

  return {
    async get(request: OwnerHttpGetRequest): Promise<OwnerHttpResult> {
      const url = buildOwnerUrl(baseUrl, request.path, request.query);
      const headers = { ...callerHeaders(request.headers), accept: "application/json" };
      return send({ method: "GET", url, headers, timeoutMs, maxBytes });
    },
  };
}

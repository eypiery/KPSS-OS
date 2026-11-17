/**
 * W6-F — the ONE cache policy of content-api (WAVE6_EXECUTION_BRIEF §2 T6, §4 W6-F; §1 C8, C15). Pure: header strings,
 * ETag helpers and Web `Response` builders. No I/O, no store, no study-content import.
 *
 *   artifact 200 (Class D)                → `public, max-age=31536000, immutable`, ETag `"sha256-<artifactKey>"`;
 *   manifest (Class B)                    → `public, max-age=60, stale-while-revalidate=30`, ETag `"<generationId>"`;
 *   content-version lookup (Class B)      → `public, max-age=60, stale-while-revalidate=30`, ETag `"sha256-<artifactKey>"`;
 *   `If-None-Match` matching the ETag     → `304` with the same `Cache-Control` + `ETag` and no body;
 *   every HANDLER-produced miss / 404 / 503 → `no-store` (never `public`, never `immutable`, never an ETag);
 *   legacy slug routes (applied by W6-D's routes through {@link legacyJsonResponse}) → `public, max-age=60` +
 *                                           `x-content-generation: <generationId>`.
 *
 * Router-level 404s for unmatched paths come from service-core's dispatcher and carry NO `Cache-Control` header (T6;
 * no service-core owner in Wave 6 — recorded, not fixed here).
 *
 * Every response is a Web `Response` returned by the route handler; service-core copies its status, headers and body
 * (`packages/service-core/src/http-server.ts`), so no service-core change is needed. Error bodies are exactly the
 * `ServiceError` JSON that service-core's `sendError` writes for a thrown error (`JSON.stringify(err.toJSON())`), so a
 * handler-returned 404 is byte-identical to the HEAD thrown one after `LEGACY_NORMALIZATION` (C11 rule 3).
 */

import { ServiceError } from "@kpss/contracts";

/** Class D: a content-addressed artifact (its bytes can never change under its key). */
export const CACHE_CONTROL_IMMUTABLE = "public, max-age=31536000, immutable" as const;
/** Class B: the manifest and version-id lookups (they move with the served generation). */
export const CACHE_CONTROL_REVALIDATE = "public, max-age=60, stale-while-revalidate=30" as const;
/** Every handler-produced miss, 404 or 503. */
export const CACHE_CONTROL_NO_STORE = "no-store" as const;
/** The legacy slug routes (`/v1/content/catalog`, `/v1/subjects`, `/v1/topics/:slug`, …). */
export const CACHE_CONTROL_LEGACY = "public, max-age=60" as const;

/** The header naming the generation a legacy response was served from. */
export const HEADER_CONTENT_GENERATION = "x-content-generation" as const;

const JSON_CONTENT_TYPE = "application/json";
const SHA256_HEX = /^[0-9a-f]{64}$/;
/** An ETag opaque-tag may not contain `"` and must be visible ASCII (RFC 9110 §8.8.3). */
const ETAG_SAFE = /^[\x21\x23-\x7e]+$/;

/** `"sha256-<artifactKey>"` — the strong validator of an artifact (and of a version-id lookup's target). */
export function artifactEtag(artifactKey: string): string {
  if (!SHA256_HEX.test(artifactKey)) throw new RangeError("artifactKey must be 64 lowercase hex characters");
  return `"sha256-${artifactKey}"`;
}

/** `"<generationId>"` — the strong validator of the manifest projection. */
export function generationEtag(generationId: string): string {
  if (!ETAG_SAFE.test(generationId)) throw new RangeError("generationId is not a valid ETag opaque-tag");
  return `"${generationId}"`;
}

/**
 * RFC 9110 §13.1.2 `If-None-Match` evaluation for a GET: `*` matches any current representation; otherwise the header is
 * a comma-separated list of entity-tags compared with the WEAK comparison function (a `W/` prefix on either side is
 * ignored). A malformed member never matches (the full response is sent — never a wrong 304).
 */
export function ifNoneMatchMatches(header: string | string[] | undefined | null, etag: string): boolean {
  if (header === undefined || header === null) return false;
  const raw = Array.isArray(header) ? header.join(",") : header;
  const trimmed = raw.trim();
  if (trimmed === "*") return true;
  const opaque = (tag: string): string | null => {
    const t = tag.trim().replace(/^W\//, "");
    return /^"[\x21\x23-\x7e]*"$/.test(t) ? t : null;
  };
  const target = opaque(etag);
  if (target === null) return false;
  return trimmed.split(",").some((member) => opaque(member) === target);
}

function headersOf(cacheControl: string, extra: Record<string, string> = {}): Headers {
  const headers = new Headers({ "Cache-Control": cacheControl });
  for (const [k, v] of Object.entries(extra)) headers.set(k, v);
  return headers;
}

/** A `200` whose body is exactly `text` (e.g. an artifact's canonical bytes) with the given validator and policy. */
export function cacheableTextResponse(text: string, cacheControl: string, etag: string): Response {
  const headers = headersOf(cacheControl, { ETag: etag });
  headers.set("Content-Type", JSON_CONTENT_TYPE);
  return new Response(text, { status: 200, headers });
}

/** A `304 Not Modified`: same `Cache-Control` and `ETag` as the `200`, no body. */
export function notModifiedResponse(cacheControl: string, etag: string): Response {
  return new Response(null, { status: 304, headers: headersOf(cacheControl, { ETag: etag }) });
}

/**
 * The conditional GET of one cacheable representation: `304` when `If-None-Match` matches `etag`, else the `200` with
 * `text` as its exact body.
 */
export function conditionalTextResponse(
  ifNoneMatch: string | string[] | undefined | null,
  text: string,
  cacheControl: string,
  etag: string,
): Response {
  return ifNoneMatchMatches(ifNoneMatch, etag) ? notModifiedResponse(cacheControl, etag) : cacheableTextResponse(text, cacheControl, etag);
}

/**
 * A handler-produced error as a `no-store` Web `Response` whose body is exactly what service-core's `sendError` writes for
 * the same thrown `ServiceError` (`JSON.stringify(err.toJSON())`, `Content-Type: application/json`).
 */
export function noStoreErrorResponse(error: ServiceError): Response {
  const headers = headersOf(CACHE_CONTROL_NO_STORE);
  headers.set("Content-Type", JSON_CONTENT_TYPE);
  return new Response(JSON.stringify(error.toJSON()), { status: error.statusCode, headers });
}

/** `404 NOT_FOUND`, `no-store`. */
export function noStoreNotFoundResponse(message: string): Response {
  return noStoreErrorResponse(new ServiceError({ code: "NOT_FOUND", message, statusCode: 404 }));
}

/** `503 SERVICE_UNAVAILABLE`, `no-store` — no content generation is servable (never an empty catalog). */
export function noStoreUnavailableResponse(message = "Servis edilebilir içerik nesli yok."): Response {
  return noStoreErrorResponse(new ServiceError({ code: "SERVICE_UNAVAILABLE", message, statusCode: 503 }));
}

/**
 * The legacy slug-route success response (applied by W6-D's routes): exactly the JSON service-core would write for the
 * same returned value (`JSON.stringify(body)`, `Content-Type: application/json`), plus `Cache-Control: public, max-age=60`
 * and `x-content-generation: <generationId>`. No validator (the legacy routes carry no ETag).
 */
export function legacyJsonResponse(body: unknown, generationId: string): Response {
  if (!ETAG_SAFE.test(generationId)) throw new RangeError("generationId is not a valid header token");
  const text = JSON.stringify(body);
  if (text === undefined) throw new TypeError("legacy response body is not JSON-serializable");
  const headers = headersOf(CACHE_CONTROL_LEGACY, { [HEADER_CONTENT_GENERATION]: generationId });
  headers.set("Content-Type", JSON_CONTENT_TYPE);
  return new Response(text, { status: 200, headers });
}

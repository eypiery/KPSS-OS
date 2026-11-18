/**
 * @fileoverview W10-D — the published-plane client of ai-api (WAVE10 §4 W10-D, D-W10-9; W6-F's routes).
 *
 * It reads EXACTLY two content-api delivery routes and nothing else:
 *   GET /v1/content/manifest                  with `If-None-Match` (ETag `"<generationId>"`; 304 → no work)
 *   GET /v1/content/artifacts/:artifactKey    one READY public artifact (its canonical JSON bytes)
 *
 * Both routes are public and unauthenticated (G0-R1 check (c)), so every request goes through A1's
 * `createPublicHttpClient` (`sources/owner-http.ts`, the one outbound helper of ai-api): no credential, no end-user
 * token, no user id, redirects never followed, byte-capped bodies. This module never opens a connection itself.
 *
 * Outcomes are typed; a raw body, URL or header value never leaves this module except the parsed JSON of a 200.
 */

import { createPublicHttpClient, type OwnerHttpResult, type PublicHttpClient } from "../sources/owner-http.js";

export const CONTENT_DELIVERY_MANIFEST_PATH = "/v1/content/manifest";
export const CONTENT_DELIVERY_ARTIFACT_PATH_PREFIX = "/v1/content/artifacts/";

/** Per-request deadline (ms). */
export const CONTENT_DELIVERY_TIMEOUT_MS = 5_000;
/** Body bounds: the public manifest and one artifact (both well under A1's hard ceiling). */
export const CONTENT_DELIVERY_MAX_MANIFEST_BYTES = 4 * 1024 * 1024;
export const CONTENT_DELIVERY_MAX_ARTIFACT_BYTES = 2 * 1024 * 1024;

const SHA256_HEX = /^[0-9a-f]{64}$/;

export type ContentDeliveryUnavailableReason = "network" | "timeout" | "status";

export type ManifestFetchResult =
  | { readonly kind: "not_modified" }
  | { readonly kind: "manifest"; readonly etag: string | null; readonly body: unknown }
  /** A 200 whose body is not JSON or is over the bound. */
  | { readonly kind: "invalid"; readonly etag: string | null }
  | { readonly kind: "unavailable"; readonly reason: ContentDeliveryUnavailableReason };

export type ArtifactFetchResult =
  | { readonly kind: "artifact"; readonly body: unknown }
  /** A 200 whose body is not JSON or is over the bound. */
  | { readonly kind: "invalid" }
  /** Connection failure, deadline, or a non-200 answer (incl. 404: the served generation moved on mid-build). */
  | { readonly kind: "unavailable"; readonly reason: ContentDeliveryUnavailableReason };

export interface ContentDeliveryClient {
  getManifest(ifNoneMatch: string | null): Promise<ManifestFetchResult>;
  getArtifact(artifactKey: string): Promise<ArtifactFetchResult>;
}

export interface ContentDeliveryClientOptions {
  /** `AI_API_CONTENT_BASE_URL` (validated by `config.ts`). */
  readonly baseUrl: string;
  readonly timeoutMs?: number;
}

/** A programming error of the caller (an artifact key that is not a sha256 hex string). */
export class ContentDeliveryUsageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ContentDeliveryUsageError";
  }
}

function failedReason(result: Extract<OwnerHttpResult, { kind: "failed" }>): ContentDeliveryUnavailableReason {
  return result.reason === "timeout" ? "timeout" : "network";
}

/** Builds the client over two public HTTP clients (one per body bound); exported for tests that inject recorders. */
export function createContentDeliveryClientFrom(http: { manifest: PublicHttpClient; artifact: PublicHttpClient }): ContentDeliveryClient {
  return {
    async getManifest(ifNoneMatch: string | null): Promise<ManifestFetchResult> {
      const result = await http.manifest.get({
        path: CONTENT_DELIVERY_MANIFEST_PATH,
        headers: ifNoneMatch ? { "if-none-match": ifNoneMatch } : undefined,
      });
      if (result.kind === "failed") return { kind: "unavailable", reason: failedReason(result) };
      if (result.status === 304) return { kind: "not_modified" };
      if (result.status !== 200) return { kind: "unavailable", reason: "status" };
      const etag = result.headers.etag ?? null;
      if (result.body.state !== "json") return { kind: "invalid", etag };
      return { kind: "manifest", etag, body: result.body.value };
    },

    async getArtifact(artifactKey: string): Promise<ArtifactFetchResult> {
      if (!SHA256_HEX.test(artifactKey)) throw new ContentDeliveryUsageError("An artifact key must be 64 lowercase hex characters.");
      const result = await http.artifact.get({ path: `${CONTENT_DELIVERY_ARTIFACT_PATH_PREFIX}${artifactKey}` });
      if (result.kind === "failed") return { kind: "unavailable", reason: failedReason(result) };
      if (result.status !== 200) return { kind: "unavailable", reason: "status" };
      if (result.body.state !== "json") return { kind: "invalid" };
      return { kind: "artifact", body: result.body.value };
    },
  };
}

/** The production client: two unauthenticated public clients of A1's `owner-http.ts` at `baseUrl`. */
export function createContentDeliveryClient(options: ContentDeliveryClientOptions): ContentDeliveryClient {
  const timeoutMs = options.timeoutMs ?? CONTENT_DELIVERY_TIMEOUT_MS;
  return createContentDeliveryClientFrom({
    manifest: createPublicHttpClient({ baseUrl: options.baseUrl, timeoutMs, maxResponseBytes: CONTENT_DELIVERY_MAX_MANIFEST_BYTES }),
    artifact: createPublicHttpClient({ baseUrl: options.baseUrl, timeoutMs, maxResponseBytes: CONTENT_DELIVERY_MAX_ARTIFACT_BYTES }),
  });
}

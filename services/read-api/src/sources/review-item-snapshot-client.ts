/**
 * @fileoverview W4-N — the Read API's client of the Progress owner's review-item SNAPSHOT (`progress.getReviewItemSnapshot` v1,
 * docs/architecture/W4N_REMAINING_TILE_SOURCES.md §1 / §3; PLATFORM_ARCHITECTURE §R9 / §R10 / §J15).
 *
 *   userId (+ opaque cursor?, + limit?)  →  ONE page of the learner's authoritative LIVE spaced-repetition review items, with the
 *                                           source watermark W of the learner's review-item stream
 *
 * Review items are a SECOND aggregate of the Progress service, so this is a second route of the SAME Progress destination: it is
 * configured with the Progress base URL and the Progress pair credential (`ProgressSourceConfig`). It is nevertheless its own
 * client, never composed with the study-session one: a different contract, route, stream and watermark.
 *
 * The same discipline as the W4-F / W4-L / W4-M snapshot clients:
 *
 *  - ONE PAGE PER CALL, STATELESS: one owner request (plus bounded TRANSPORT retries of transient failures through the shared
 *    helper). No page loop, no stale restart, no watermark comparison across pages, no L4 access, no composition with any other
 *    client. Looping and restarting belong to the bootstrap fetcher that composes this client.
 *  - The cursor is OPAQUE: validated for the contract's string/length rule and forwarded byte-for-byte, never decoded, built or
 *    compared.
 *  - `limit` is the contract's optional 1–200 (review items per page): forwarded only when supplied, otherwise omitted so the
 *    owner applies its default. There is no local page size.
 *  - The two typed failures are distinct outcomes, NEVER transport-retried, and recognised ONLY from the exact combination the
 *    owner emits (HTTP status, `ServiceError` code and the detail code) — an arbitrary 409 / 400 is never mistaken for one, and a
 *    404 (route absent) is never "no snapshot": a learner without review items is a normal 200 page with no items.
 *  - A 200 is a PAGE only if it is the contract's response (the accepted strict guard: closed live review items, never a
 *    tombstone), echoes the requested learner — on the page AND on every item — holds no more items than the page limit and lists
 *    them in the contract's snapshot order (`nextReviewDate` ascending, then `reviewItemId` ascending; strictly, so no item is
 *    listed twice). Nothing is repaired.
 *
 * Outcomes are RETURNED, not thrown. Only a caller bug (a request that can never be valid) throws.
 */

import {
  REVIEW_ITEM_SNAPSHOT_FAILURE_CODES,
  REVIEW_ITEM_SNAPSHOT_MAX_LIMIT,
  isReviewItemSnapshotRequest,
  isReviewItemSnapshotResponse,
  type ReviewItemLiveState,
  type ReviewItemSnapshotFailureCode,
} from "@kpss/contracts";

import { MAX_SOURCE_RESPONSE_BYTES_CEILING, createSourceHttpClient, type SourceBody, type SourceTraceContext } from "./http-source-client.js";
import { SourceClientUsageError, type SourceTransportFailureReason } from "./source-errors.js";

/** The ONE place the owner's review-item snapshot route is spelled. */
export const REVIEW_ITEM_SNAPSHOT_PATH = "/v1/internal/progress/review-items/snapshot" as const;

/**
 * This client's response bound: 1 MiB — the helper's DEFAULT hard ceiling ({@link MAX_SOURCE_RESPONSE_BYTES_CEILING}); this client
 * never selects the wider one. Derived from the contract's maximum: a full 200-item page whose every item carries the longest
 * contract-valid strings (24-code-point `refType` / `status`, 128-code-point `topicId`, every astral character JSON-escaped as a
 * surrogate pair), the widest numbers, the longest cursor and the largest watermark serialises to about 0.5 MB — pinned by a
 * test under this bound. A realistic page is a few kilobytes. A page over the bound is an unusable body (`malformed_body`),
 * never truncated. A local defensive bound, not an architecture-wide limit.
 */
export const REVIEW_ITEM_SNAPSHOT_MAX_RESPONSE_BYTES = MAX_SOURCE_RESPONSE_BYTES_CEILING;

/**
 * The transport mapping the owner applies to the two typed failures (the same as its study-session snapshot: 409 CONFLICT and
 * 400 BAD_REQUEST, the failure code in `details`; the neutral contract fixes no HTTP status).
 */
const TYPED_FAILURE_TRANSPORT = {
  SNAPSHOT_STALE: { status: 409, errorCode: "CONFLICT" },
  INVALID_CURSOR: { status: 400, errorCode: "BAD_REQUEST" },
} as const satisfies Record<ReviewItemSnapshotFailureCode, { readonly status: number; readonly errorCode: string }>;

export interface ReviewItemSnapshotPageRequest {
  /** The learner whose review items are snapshotted (a UUID). */
  readonly userId: string;
  /** The OPAQUE continuation cursor a previous page returned as `nextCursor`; omit for the first page. */
  readonly cursor?: string;
  /** The contract's optional page size, 1–200 review items; omit to let the owner apply its default. */
  readonly limit?: number;
  /** Request lineage to forward (each value validated before use; nothing is generated). */
  readonly context?: SourceTraceContext;
}

/** Why an owner answer was unusable. None of these ever carries the raw body, URL, cursor or credential. */
export type ReviewItemSnapshotInvalidReason =
  | "malformed_body" // empty, not JSON, not UTF-8 or over this client's byte bound
  | "invalid_payload" // JSON, but not the contract's page (shape, closed live items, ranges, a tombstone, nextCursor)
  | "user_echo_mismatch" // a valid page (or an item on it) about a DIFFERENT learner
  | "page_size_exceeded" // more items than the page limit that applies
  | "order_violation" // items not strictly in the contract's snapshot order (which also forbids an item listed twice)
  | "untyped_bad_request" // a 400 without the typed cursor-failure combination
  | "untyped_conflict" // a 409 without the typed staleness combination
  | "untyped_not_found" // a 404 (route absent) — NOT "no snapshot"
  | "unexpected_status"; // any other status (3xx, other 4xx, non-transient 5xx)

export type ReviewItemSnapshotPageResult =
  /** One validated page. `streamSequence` is the watermark W of THIS page, returned unchanged. */
  | {
      readonly outcome: "PAGE";
      readonly userId: string;
      readonly streamSequence: number;
      readonly reviewItems: readonly ReviewItemLiveState[];
      readonly nextCursor: string | null;
    }
  /** The learner's review-item stream moved since the cursor was issued. The caller decides whether to restart. Not retried. */
  | { readonly outcome: "SNAPSHOT_STALE" }
  /** The cursor is malformed, of an unsupported version, or was issued for another learner / watermark. Not retried. */
  | { readonly outcome: "INVALID_CURSOR" }
  /** The owner refused this workload (401 / 403): a credential / allowlist configuration problem. Not retried. */
  | { readonly outcome: "AUTH_CONFIG_FAILURE"; readonly status: 401 | 403 }
  /** The answer cannot be trusted or does not mean what the contract says. Not retried, not repaired. */
  | { readonly outcome: "INVALID_RESPONSE"; readonly reason: ReviewItemSnapshotInvalidReason }
  /** No usable answer after every configured attempt (transient). */
  | { readonly outcome: "UNAVAILABLE"; readonly reason: SourceTransportFailureReason; readonly attempts: number };

/** The bounded, low-cardinality label of an outcome — the ONLY dimension an observer receives. */
export type ReviewItemSnapshotOutcomeLabel = "page" | "snapshot_stale" | "invalid_cursor" | "auth_config_failure" | "invalid_response" | "unavailable";

/** What an observer hears about a finished call: bounded dimensions only (no learner, cursor, watermark or credential). */
export interface ReviewItemSnapshotObservation {
  readonly owner: "progress";
  readonly operation: "review_item_snapshot_page";
  readonly outcome: ReviewItemSnapshotOutcomeLabel;
  readonly attempts: number;
}

export interface ReviewItemSnapshotClientOptions {
  readonly baseUrl: string;
  /** The Progress destination's own pair credential — never another owner's, never the owner's Stage-0 secret. */
  readonly credential: string;
  readonly timeoutMs: number;
  readonly maxAttempts: number;
  readonly delay?: (retry: number) => Promise<void>;
  /** Optional, fire-and-forget; an observer that throws never changes the outcome. */
  readonly observer?: (observation: ReviewItemSnapshotObservation) => void;
}

export interface ReviewItemSnapshotClient {
  fetchReviewItemSnapshotPage(request: ReviewItemSnapshotPageRequest): Promise<ReviewItemSnapshotPageResult>;
}

const LABELS: Record<ReviewItemSnapshotPageResult["outcome"], ReviewItemSnapshotOutcomeLabel> = {
  PAGE: "page",
  SNAPSHOT_STALE: "snapshot_stale",
  INVALID_CURSOR: "invalid_cursor",
  AUTH_CONFIG_FAILURE: "auth_config_failure",
  INVALID_RESPONSE: "invalid_response",
  UNAVAILABLE: "unavailable",
};

function invalid(reason: ReviewItemSnapshotInvalidReason): ReviewItemSnapshotPageResult {
  return { outcome: "INVALID_RESPONSE", reason };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasDetailCode(details: unknown, code: string): boolean {
  return Array.isArray(details) && details.some((entry) => isRecord(entry) && entry.code === code);
}

/** The typed failure, or `null`: it counts ONLY for the exact status + `error.code` + detail-code combination. */
function typedFailureOf(status: number, body: SourceBody): ReviewItemSnapshotFailureCode | null {
  if (body.state !== "json" || !isRecord(body.value) || !isRecord(body.value.error)) return null;
  const error = body.value.error;
  for (const failure of REVIEW_ITEM_SNAPSHOT_FAILURE_CODES) {
    const transport = TYPED_FAILURE_TRANSPORT[failure];
    if (status === transport.status && error.code === transport.errorCode && hasDetailCode(error.details, failure)) return failure;
  }
  return null;
}

/**
 * Negative iff `a` comes strictly before `b` in the snapshot order: `nextReviewDate` ASC (fixed-width `YYYY-MM-DD` text sorts
 * like the date), then `reviewItemId` ASC (canonical lower-case UUID text sorts like the UUID).
 */
function compareSnapshotOrder(a: ReviewItemLiveState, b: ReviewItemLiveState): number {
  if (a.nextReviewDate !== b.nextReviewDate) return a.nextReviewDate < b.nextReviewDate ? -1 : 1;
  const ia = a.reviewItemId.toLowerCase();
  const ib = b.reviewItemId.toLowerCase();
  if (ia !== ib) return ia < ib ? -1 : 1;
  return 0;
}

function strictlyInSnapshotOrder(items: readonly ReviewItemLiveState[]): boolean {
  for (let i = 1; i < items.length; i += 1) {
    if (compareSnapshotOrder(items[i - 1], items[i]) >= 0) return false;
  }
  return true;
}

function classifyPage(body: SourceBody, requestedUserId: string, pageLimit: number): ReviewItemSnapshotPageResult {
  if (body.state !== "json") return invalid("malformed_body");
  const page = body.value;
  if (!isReviewItemSnapshotResponse(page)) return invalid("invalid_payload");
  if (page.userId.toLowerCase() !== requestedUserId) return invalid("user_echo_mismatch");
  if (page.reviewItems.some((item) => item.userId.toLowerCase() !== requestedUserId)) return invalid("user_echo_mismatch");
  if (page.reviewItems.length > pageLimit) return invalid("page_size_exceeded");
  if (!strictlyInSnapshotOrder(page.reviewItems)) return invalid("order_violation");
  return { outcome: "PAGE", userId: requestedUserId, streamSequence: page.streamSequence, reviewItems: page.reviewItems, nextCursor: page.nextCursor };
}

function classifyAnswer(status: number, body: SourceBody, requestedUserId: string, pageLimit: number): ReviewItemSnapshotPageResult {
  if (status === 200) return classifyPage(body, requestedUserId, pageLimit);
  if (status === 401 || status === 403) return { outcome: "AUTH_CONFIG_FAILURE", status };

  const failure = typedFailureOf(status, body);
  if (failure !== null) return { outcome: failure };
  if (status === 409) return invalid("untyped_conflict");
  if (status === 400) return invalid("untyped_bad_request");
  if (status === 404) return invalid("untyped_not_found");
  return invalid("unexpected_status");
}

export function createReviewItemSnapshotClient(options: ReviewItemSnapshotClientOptions): ReviewItemSnapshotClient {
  const http = createSourceHttpClient({
    baseUrl: options.baseUrl,
    credential: options.credential,
    timeoutMs: options.timeoutMs,
    maxAttempts: options.maxAttempts,
    delay: options.delay,
    maxResponseBytes: REVIEW_ITEM_SNAPSHOT_MAX_RESPONSE_BYTES,
  });

  function observe(outcome: ReviewItemSnapshotPageResult["outcome"], attempts: number): void {
    if (!options.observer) return;
    try {
      options.observer({ owner: "progress", operation: "review_item_snapshot_page", outcome: LABELS[outcome], attempts });
    } catch {
      // an observer must never change what the caller learns
    }
  }

  return {
    async fetchReviewItemSnapshotPage(request: ReviewItemSnapshotPageRequest): Promise<ReviewItemSnapshotPageResult> {
      if (!isReviewItemSnapshotRequest({ userId: request.userId, cursor: request.cursor, limit: request.limit })) {
        throw new SourceClientUsageError(
          "A review-item snapshot page request needs the learner id as a UUID, an optional cursor of 1-512 characters and an optional limit of 1-200.",
        );
      }
      const requestedUserId = request.userId.toLowerCase();
      const query: Record<string, string> = { userId: requestedUserId };
      if (request.cursor !== undefined) query.cursor = request.cursor;
      if (request.limit !== undefined) query.limit = String(request.limit);

      const result = await http.getJson({ path: REVIEW_ITEM_SNAPSHOT_PATH, query, trace: request.context });
      const outcome: ReviewItemSnapshotPageResult =
        result.kind === "failed"
          ? { outcome: "UNAVAILABLE", reason: result.reason, attempts: result.attempts }
          : classifyAnswer(result.status, result.body, requestedUserId, request.limit ?? REVIEW_ITEM_SNAPSHOT_MAX_LIMIT);
      observe(outcome.outcome, result.attempts);
      return outcome;
    },
  };
}

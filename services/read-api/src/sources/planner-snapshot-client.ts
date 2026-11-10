/**
 * @fileoverview W4-L — the Read API's client of the Planner owner's day SNAPSHOT (`planner.getDaySnapshot` v1,
 * docs/architecture/W4L_PLANNER_SOURCE.md §2.2 / §4; PLATFORM_ARCHITECTURE §R9 / §R10 / §J15).
 *
 *   userId (+ opaque cursor?, + limit?)  →  ONE page of the learner's authoritative planner days (each with all its tasks),
 *                                           with the source watermark W
 *
 * The same discipline as the W4-F snapshot client, applied to the Planner owner:
 *
 *  - ONE PAGE PER CALL, STATELESS: one owner request (plus bounded TRANSPORT retries of transient failures through the shared
 *    helper). No page loop, no stale restart, no watermark comparison across pages, no L4 access, no composition with any other
 *    owner. Looping and restarting belong to the bootstrap fetcher that composes this client.
 *  - The cursor is OPAQUE: validated for the contract's string/length rule and forwarded byte-for-byte, never decoded, built or
 *    compared.
 *  - `limit` is the contract's optional 1–100 (program days per page): forwarded only when supplied, otherwise omitted so the
 *    owner applies its default. There is no local page size.
 *  - SNAPSHOT_STALE and INVALID_CURSOR are distinct typed outcomes, NEVER transport-retried, and recognised ONLY from the exact
 *    combination the owner emits (HTTP status, `ServiceError` code and the detail code) — an arbitrary 409 / 400 is never mistaken
 *    for one, and a 404 (route absent) is never "no snapshot": a learner without a program is a normal 200 page with no days.
 *  - A 200 is a PAGE only if it is the contract's response (the accepted strict guard: closed day / task objects), echoes the
 *    requested learner — on the page AND on every day — holds no more days than the page limit and lists them in the contract's
 *    ascending date order. Nothing is repaired.
 *
 * Outcomes are RETURNED, not thrown. Only a caller bug (a request that can never be valid) throws.
 */

import {
  PLANNER_DAY_SNAPSHOT_FAILURE_CODES,
  PLANNER_DAY_SNAPSHOT_MAX_LIMIT,
  isPlannerDaySnapshotRequest,
  isPlannerDaySnapshotResponse,
  type PlannerDaySnapshotFailureCode,
  type PlannerDayState,
} from "@kpss/contracts";

import {
  MAX_SOURCE_RESPONSE_BYTES_EXTENDED_CEILING,
  createSourceHttpClient,
  type SourceBody,
  type SourceTraceContext,
} from "./http-source-client.js";
import { SourceClientUsageError, type SourceTransportFailureReason } from "./source-errors.js";

/** The ONE place the Planner owner route is spelled. */
export const PLANNER_SNAPSHOT_PATH = "/v1/internal/planner/days/snapshot" as const;

/**
 * This client's response bound: 8 MiB (W4-L D7, docs/architecture/W4L_PLANNER_SOURCE.md §6.1) — the wider hard ceiling the
 * shared helper reserves for this client only ({@link MAX_SOURCE_RESPONSE_BYTES_EXTENDED_CEILING}). A planner page carries whole
 * program days, each with up to 100 tasks whose titles are up to 200 code points (up to 800 UTF-8 bytes) and whose keys are up
 * to 128 characters. The bootstrap fetcher asks for 10 days per page, and the contract-worst-case 10-day page (every field at
 * its maximum, 4-byte titles, JSON-escaped) is pinned by a test well under this bound; a 100-day page of real, dense programs
 * fits too. A page over the bound is an unusable body (`malformed_body`), never truncated. A local defensive bound, not an
 * architecture-wide limit.
 */
export const PLANNER_SNAPSHOT_MAX_RESPONSE_BYTES = MAX_SOURCE_RESPONSE_BYTES_EXTENDED_CEILING;

/**
 * The transport mapping the Planner owner applies to the two typed failures (spec §2.2: SNAPSHOT_STALE 409, INVALID_CURSOR 400;
 * the neutral contract fixes no HTTP status): the status and the `ServiceError` code each travels under, the failure code itself
 * in `details`.
 */
const TYPED_FAILURE_TRANSPORT = {
  SNAPSHOT_STALE: { status: 409, errorCode: "CONFLICT" },
  INVALID_CURSOR: { status: 400, errorCode: "BAD_REQUEST" },
} as const satisfies Record<PlannerDaySnapshotFailureCode, { readonly status: number; readonly errorCode: string }>;

export interface PlannerDaySnapshotPageRequest {
  /** The learner whose planner days are snapshotted (a UUID). */
  readonly userId: string;
  /** The OPAQUE continuation cursor a previous page returned as `nextCursor`; omit for the first page. */
  readonly cursor?: string;
  /** The contract's optional page size, 1–100 days; omit to let the owner apply its default. */
  readonly limit?: number;
  /** Request lineage to forward (each value validated before use; nothing is generated). */
  readonly context?: SourceTraceContext;
}

/** Why an owner answer was unusable. None of these ever carries the raw body, URL, cursor or credential. */
export type PlannerSnapshotInvalidReason =
  | "malformed_body" // empty, not JSON, not UTF-8 or over this client's byte bound
  | "invalid_payload" // JSON, but not the contract's page (shape, closed day / task objects, ranges, nextCursor)
  | "user_echo_mismatch" // a valid page (or a day on it) about a DIFFERENT learner
  | "page_size_exceeded" // more days than the page limit that applies
  | "order_violation" // days not strictly ascending by date, as the contract states
  | "untyped_bad_request" // a 400 without the typed INVALID_CURSOR combination
  | "untyped_conflict" // a 409 without the typed SNAPSHOT_STALE combination
  | "untyped_not_found" // a 404 (route absent) — NOT "no snapshot"
  | "unexpected_status"; // any other status (3xx, other 4xx, non-transient 5xx)

export type PlannerDaySnapshotPageResult =
  /** One validated page. `streamSequence` is the watermark W of THIS page, returned unchanged. */
  | {
      readonly outcome: "PAGE";
      readonly userId: string;
      readonly streamSequence: number;
      readonly days: readonly PlannerDayState[];
      readonly nextCursor: string | null;
    }
  /** The learner's planner stream moved since the cursor was issued. The caller decides whether to restart. Not retried. */
  | { readonly outcome: "SNAPSHOT_STALE" }
  /** The cursor is malformed, of an unsupported version, or was issued for another learner / watermark. Not retried. */
  | { readonly outcome: "INVALID_CURSOR" }
  /** The owner refused this workload (401 / 403): a credential / allowlist configuration problem. Not retried. */
  | { readonly outcome: "AUTH_CONFIG_FAILURE"; readonly status: 401 | 403 }
  /** The answer cannot be trusted or does not mean what the contract says. Not retried, not repaired. */
  | { readonly outcome: "INVALID_RESPONSE"; readonly reason: PlannerSnapshotInvalidReason }
  /** No usable answer after every configured attempt (transient). */
  | { readonly outcome: "UNAVAILABLE"; readonly reason: SourceTransportFailureReason; readonly attempts: number };

/** The bounded, low-cardinality label of an outcome — the ONLY dimension an observer receives. */
export type PlannerSnapshotOutcomeLabel = "page" | "snapshot_stale" | "invalid_cursor" | "auth_config_failure" | "invalid_response" | "unavailable";

/** What an observer hears about a finished call: bounded dimensions only (no learner, cursor, watermark or credential). */
export interface PlannerSnapshotObservation {
  readonly owner: "planner";
  readonly operation: "planner_day_snapshot_page";
  readonly outcome: PlannerSnapshotOutcomeLabel;
  readonly attempts: number;
}

export interface PlannerSnapshotClientOptions {
  readonly baseUrl: string;
  /** The Planner destination's own pair credential — never another owner's, never Planner's Stage-0 secret. */
  readonly credential: string;
  readonly timeoutMs: number;
  readonly maxAttempts: number;
  readonly delay?: (retry: number) => Promise<void>;
  /** Optional, fire-and-forget; an observer that throws never changes the outcome. */
  readonly observer?: (observation: PlannerSnapshotObservation) => void;
}

export interface PlannerSnapshotClient {
  fetchPlannerDaySnapshotPage(request: PlannerDaySnapshotPageRequest): Promise<PlannerDaySnapshotPageResult>;
}

const LABELS: Record<PlannerDaySnapshotPageResult["outcome"], PlannerSnapshotOutcomeLabel> = {
  PAGE: "page",
  SNAPSHOT_STALE: "snapshot_stale",
  INVALID_CURSOR: "invalid_cursor",
  AUTH_CONFIG_FAILURE: "auth_config_failure",
  INVALID_RESPONSE: "invalid_response",
  UNAVAILABLE: "unavailable",
};

function invalid(reason: PlannerSnapshotInvalidReason): PlannerDaySnapshotPageResult {
  return { outcome: "INVALID_RESPONSE", reason };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasDetailCode(details: unknown, code: string): boolean {
  return Array.isArray(details) && details.some((entry) => isRecord(entry) && entry.code === code);
}

/** The typed failure, or `null`: it counts ONLY for the exact status + `error.code` + detail-code combination. */
function typedFailureOf(status: number, body: SourceBody): PlannerDaySnapshotFailureCode | null {
  if (body.state !== "json" || !isRecord(body.value) || !isRecord(body.value.error)) return null;
  const error = body.value.error;
  for (const failure of PLANNER_DAY_SNAPSHOT_FAILURE_CODES) {
    const transport = TYPED_FAILURE_TRANSPORT[failure];
    if (status === transport.status && error.code === transport.errorCode && hasDetailCode(error.details, failure)) return failure;
  }
  return null;
}

/** The contract lists days by ascending `date`; dates are unique per learner, and `YYYY-MM-DD` text sorts like the date. */
function strictlyAscending(days: readonly PlannerDayState[]): boolean {
  for (let i = 1; i < days.length; i += 1) {
    if (days[i - 1].date >= days[i].date) return false;
  }
  return true;
}

function classifyPage(body: SourceBody, requestedUserId: string, pageLimit: number): PlannerDaySnapshotPageResult {
  if (body.state !== "json") return invalid("malformed_body");
  const page = body.value;
  if (!isPlannerDaySnapshotResponse(page)) return invalid("invalid_payload");
  if (page.userId.toLowerCase() !== requestedUserId) return invalid("user_echo_mismatch");
  if (page.days.some((day) => day.userId.toLowerCase() !== requestedUserId)) return invalid("user_echo_mismatch");
  if (page.days.length > pageLimit) return invalid("page_size_exceeded");
  if (!strictlyAscending(page.days)) return invalid("order_violation");
  return { outcome: "PAGE", userId: requestedUserId, streamSequence: page.streamSequence, days: page.days, nextCursor: page.nextCursor };
}

function classifyAnswer(status: number, body: SourceBody, requestedUserId: string, pageLimit: number): PlannerDaySnapshotPageResult {
  if (status === 200) return classifyPage(body, requestedUserId, pageLimit);
  if (status === 401 || status === 403) return { outcome: "AUTH_CONFIG_FAILURE", status };

  const failure = typedFailureOf(status, body);
  if (failure !== null) return { outcome: failure };
  if (status === 409) return invalid("untyped_conflict");
  if (status === 400) return invalid("untyped_bad_request");
  if (status === 404) return invalid("untyped_not_found");
  return invalid("unexpected_status");
}

export function createPlannerSnapshotClient(options: PlannerSnapshotClientOptions): PlannerSnapshotClient {
  const http = createSourceHttpClient({
    baseUrl: options.baseUrl,
    credential: options.credential,
    timeoutMs: options.timeoutMs,
    maxAttempts: options.maxAttempts,
    delay: options.delay,
    maxResponseBytes: PLANNER_SNAPSHOT_MAX_RESPONSE_BYTES,
    responseBoundCeiling: "extended",
  });

  function observe(outcome: PlannerDaySnapshotPageResult["outcome"], attempts: number): void {
    if (!options.observer) return;
    try {
      options.observer({ owner: "planner", operation: "planner_day_snapshot_page", outcome: LABELS[outcome], attempts });
    } catch {
      // an observer must never change what the caller learns
    }
  }

  return {
    async fetchPlannerDaySnapshotPage(request: PlannerDaySnapshotPageRequest): Promise<PlannerDaySnapshotPageResult> {
      if (!isPlannerDaySnapshotRequest({ userId: request.userId, cursor: request.cursor, limit: request.limit })) {
        throw new SourceClientUsageError(
          "A planner snapshot page request needs the learner id as a UUID, an optional cursor of 1-512 characters and an optional limit of 1-100.",
        );
      }
      const requestedUserId = request.userId.toLowerCase();
      const query: Record<string, string> = { userId: requestedUserId };
      if (request.cursor !== undefined) query.cursor = request.cursor;
      if (request.limit !== undefined) query.limit = String(request.limit);

      const result = await http.getJson({ path: PLANNER_SNAPSHOT_PATH, query, trace: request.context });
      const outcome: PlannerDaySnapshotPageResult =
        result.kind === "failed"
          ? { outcome: "UNAVAILABLE", reason: result.reason, attempts: result.attempts }
          : classifyAnswer(result.status, result.body, requestedUserId, request.limit ?? PLANNER_DAY_SNAPSHOT_MAX_LIMIT);
      observe(outcome.outcome, result.attempts);
      return outcome;
    },
  };
}

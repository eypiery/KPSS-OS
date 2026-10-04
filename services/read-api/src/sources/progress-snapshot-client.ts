/**
 * @fileoverview W4-F — the Read API's client of the Progress owner's study-session SNAPSHOT
 * (`progress.getStudySessionSnapshot` v1, MIGRATION_ROADMAP §M14 Step 1; PLATFORM_ARCHITECTURE §R9 / §R10 / §J15).
 *
 *   userId (+ opaque cursor?, + limit?)  →  ONE page of the learner's authoritative study sessions, with the source watermark W
 *
 * ONE PAGE PER CALL, STATELESS. A call is one owner request (plus bounded TRANSPORT retries of transient failures — never a
 * logical retry). It does NOT loop over pages, restart a stale snapshot, compare watermarks across pages, compose with any
 * other owner, touch the L4 store, bind an event or start a worker. Those belong to the orchestrator that will compose this
 * client (J15: the `RebuildProjection` orchestrator owns looping, checkpointing and per-source restart). Progress owns the
 * cursor, the watermark and the snapshot consistency; this client only asks, validates what it is told and classifies it.
 *
 *  - The cursor is OPAQUE: validated for the contract's string/length rule and forwarded byte-for-byte. It is never decoded,
 *    reconstructed, modified or compared — "callers must not parse or construct it".
 *  - `limit` is the contract's own optional 1–200: forwarded only when supplied, otherwise omitted so Progress applies its
 *    accepted default. There is no local page size.
 *  - SNAPSHOT_STALE and INVALID_CURSOR are returned as distinct typed outcomes and are NEVER transport-retried: the caller
 *    "MUST restart from the first page" on stale, and that decision is the orchestrator's, not a hidden one here.
 *  - A typed failure is recognised ONLY from the exact combination Progress emits — HTTP status, `ServiceError` code and the
 *    detail code — so an arbitrary 409 or 400 (Progress's own request-validation 400s carry no detail code) is never mistaken
 *    for one, and a 404 (route absent where the durable source is not wired) is never "no snapshot": an empty learner is a
 *    normal 200 page with no items.
 *  - A 200 is a PAGE only if it is the contract's response (the accepted runtime guard), echoes the requested learner, holds no
 *    more items than the page limit and lists them in the contract's ascending order. Nothing is repaired.
 *
 * Outcomes are RETURNED, not thrown. Only a caller bug (a request that can never be valid) throws.
 */

import {
  STUDY_SESSION_SNAPSHOT_FAILURE_CODES,
  STUDY_SESSION_SNAPSHOT_MAX_LIMIT,
  isGetStudySessionSnapshotRequest,
  isGetStudySessionSnapshotResponse,
  type GetStudySessionSnapshotResponse,
  type StudySessionSnapshotFailureCode,
} from "@kpss/contracts";

import { createSourceHttpClient, type SourceBody, type SourceTraceContext } from "./http-source-client.js";
import { SourceClientUsageError, type SourceTransportFailureReason } from "./source-errors.js";

/** The ONE place the Progress owner route is spelled. */
export const PROGRESS_SNAPSHOT_PATH = "/v1/internal/progress/study-sessions/snapshot" as const;

/**
 * This client's response bound. It is derived from the contract's MAXIMUM, not guessed: a default page (200 items) whose
 * every item carries the longest contract-valid curriculum keys and widest numbers, plus the longest cursor and the largest
 * watermark, serialises to about 88 KiB — more than the shared 64 KiB default, which therefore cannot be used here. 128 KiB is
 * the smallest simple ceiling above that maximum with headroom for the tolerant-reader policy's additive fields. A test
 * recomputes the worst case from the guard's own maxima and pins both the "fits" and the "not unbounded" sides. It is a local
 * defensive bound, not an architecture-wide limit, and it stays under the helper's hard ceiling.
 */
export const PROGRESS_SNAPSHOT_MAX_RESPONSE_BYTES = 128 * 1024;

/**
 * The transport mapping Progress's `routes/internal.ts` applies to the two typed failures (the neutral contract fixes no HTTP
 * status): the HTTP status and the `ServiceError` code each one travels under, with the failure code itself in `details`.
 */
const TYPED_FAILURE_TRANSPORT = {
  SNAPSHOT_STALE: { status: 409, errorCode: "CONFLICT" },
  INVALID_CURSOR: { status: 400, errorCode: "BAD_REQUEST" },
} as const satisfies Record<StudySessionSnapshotFailureCode, { readonly status: number; readonly errorCode: string }>;

export interface StudySessionSnapshotPageRequest {
  /** The learner whose study sessions are snapshotted (a UUID). Never a Preparation, never an end-user identity. */
  readonly userId: string;
  /** The OPAQUE continuation cursor a previous page returned as `nextCursor`; omit for the first page. */
  readonly cursor?: string;
  /** The contract's optional page size, 1–200; omit to let Progress apply its default. */
  readonly limit?: number;
  /** Request lineage to forward (each value validated before use; nothing is generated). */
  readonly context?: SourceTraceContext;
}

/** Why an owner answer was unusable. None of these ever carries the raw body, URL, cursor or credential. */
export type ProgressSnapshotInvalidReason =
  | "malformed_body" // empty, not JSON, not UTF-8 or over this client's byte bound
  | "invalid_payload" // JSON, but not the contract's page (shape, UUIDs, ranges, nextCursor)
  | "user_echo_mismatch" // a valid page about a DIFFERENT learner
  | "page_size_exceeded" // more items than the page limit that applies
  | "order_violation" // items not strictly ascending by studySessionId, as the contract states
  | "untyped_bad_request" // a 400 without the typed INVALID_CURSOR combination (e.g. Progress's own validation 400s)
  | "untyped_conflict" // a 409 without the typed SNAPSHOT_STALE combination
  | "untyped_not_found" // a 404 (route absent) — NOT "no snapshot": an empty learner is a normal 200
  | "unexpected_status"; // any other status (3xx, other 4xx, non-transient 5xx)

export type StudySessionSnapshotPageResult =
  /** One validated page. `streamSequence` is the watermark W of THIS page, returned unchanged. */
  | {
      readonly outcome: "PAGE";
      readonly userId: string;
      readonly streamSequence: number;
      readonly items: GetStudySessionSnapshotResponse["items"];
      readonly nextCursor: string | null;
    }
  /** The learner's stream moved since the cursor was issued. The caller decides whether and how to restart. Not retried. */
  | { readonly outcome: "SNAPSHOT_STALE" }
  /** The cursor is malformed, of an unsupported version, or was issued for another learner. Not retried, never discarded. */
  | { readonly outcome: "INVALID_CURSOR" }
  /** The owner refused this workload (401 / 403): a credential / allowlist configuration problem. Not retried. */
  | { readonly outcome: "AUTH_CONFIG_FAILURE"; readonly status: 401 | 403 }
  /** The answer cannot be trusted or does not mean what the contract says. Not retried, not repaired. */
  | { readonly outcome: "INVALID_RESPONSE"; readonly reason: ProgressSnapshotInvalidReason }
  /** No usable answer after every configured attempt (transient). */
  | { readonly outcome: "UNAVAILABLE"; readonly reason: SourceTransportFailureReason; readonly attempts: number };

/** The bounded, low-cardinality label of an outcome — the ONLY dimension an observer receives. */
export type ProgressSnapshotOutcomeLabel = "page" | "snapshot_stale" | "invalid_cursor" | "auth_config_failure" | "invalid_response" | "unavailable";

/**
 * What an observer hears about a finished call. Every dimension is bounded; the learner id, the cursor, the watermark and the
 * credential are deliberately NOT part of it.
 */
export interface ProgressSnapshotObservation {
  readonly owner: "progress";
  readonly operation: "study_session_snapshot_page";
  readonly outcome: ProgressSnapshotOutcomeLabel;
  readonly attempts: number;
}

export interface ProgressSnapshotClientOptions {
  readonly baseUrl: string;
  /** The Progress destination's own pair credential — never another owner's, never Progress's Stage-0 secret, never a generic one. */
  readonly credential: string;
  readonly timeoutMs: number;
  readonly maxAttempts: number;
  readonly delay?: (retry: number) => Promise<void>;
  /** Optional, fire-and-forget; an observer that throws never changes the outcome. */
  readonly observer?: (observation: ProgressSnapshotObservation) => void;
}

export interface ProgressSnapshotClient {
  fetchStudySessionSnapshotPage(request: StudySessionSnapshotPageRequest): Promise<StudySessionSnapshotPageResult>;
}

const LABELS: Record<StudySessionSnapshotPageResult["outcome"], ProgressSnapshotOutcomeLabel> = {
  PAGE: "page",
  SNAPSHOT_STALE: "snapshot_stale",
  INVALID_CURSOR: "invalid_cursor",
  AUTH_CONFIG_FAILURE: "auth_config_failure",
  INVALID_RESPONSE: "invalid_response",
  UNAVAILABLE: "unavailable",
};

function invalid(reason: ProgressSnapshotInvalidReason): StudySessionSnapshotPageResult {
  return { outcome: "INVALID_RESPONSE", reason };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** True iff the envelope's `details` carries an entry with exactly this detail code. */
function hasDetailCode(details: unknown, code: string): boolean {
  return Array.isArray(details) && details.some((entry) => isRecord(entry) && entry.code === code);
}

/**
 * The typed failure Progress's own `ServiceError` envelope carries, or `null`. It counts ONLY when the HTTP status, the
 * envelope's `error.code` and the detail code are the exact combination Progress emits for that failure.
 */
function typedFailureOf(status: number, body: SourceBody): StudySessionSnapshotFailureCode | null {
  if (body.state !== "json" || !isRecord(body.value) || !isRecord(body.value.error)) return null;
  const error = body.value.error;
  for (const failure of STUDY_SESSION_SNAPSHOT_FAILURE_CODES) {
    const transport = TYPED_FAILURE_TRANSPORT[failure];
    if (status === transport.status && error.code === transport.errorCode && hasDetailCode(error.details, failure)) return failure;
  }
  return null;
}

/** The contract states items are in ascending `studySessionId` order (keyset); canonical lower-case UUID text sorts like the UUID. */
function strictlyAscending(items: GetStudySessionSnapshotResponse["items"]): boolean {
  for (let i = 1; i < items.length; i += 1) {
    if (items[i - 1].studySessionId.toLowerCase() >= items[i].studySessionId.toLowerCase()) return false;
  }
  return true;
}

function classifyPage(body: SourceBody, requestedUserId: string, pageLimit: number): StudySessionSnapshotPageResult {
  if (body.state !== "json") return invalid("malformed_body");
  const page = body.value;
  if (!isGetStudySessionSnapshotResponse(page)) return invalid("invalid_payload");
  if (page.userId.toLowerCase() !== requestedUserId) return invalid("user_echo_mismatch");
  if (page.items.length > pageLimit) return invalid("page_size_exceeded");
  if (!strictlyAscending(page.items)) return invalid("order_violation");
  return { outcome: "PAGE", userId: requestedUserId, streamSequence: page.streamSequence, items: page.items, nextCursor: page.nextCursor };
}

function classifyAnswer(status: number, body: SourceBody, requestedUserId: string, pageLimit: number): StudySessionSnapshotPageResult {
  if (status === 200) return classifyPage(body, requestedUserId, pageLimit);
  if (status === 401 || status === 403) return { outcome: "AUTH_CONFIG_FAILURE", status };

  const failure = typedFailureOf(status, body);
  if (failure !== null) return { outcome: failure };
  if (status === 409) return invalid("untyped_conflict");
  if (status === 400) return invalid("untyped_bad_request");
  if (status === 404) return invalid("untyped_not_found");
  return invalid("unexpected_status");
}

export function createProgressSnapshotClient(options: ProgressSnapshotClientOptions): ProgressSnapshotClient {
  const http = createSourceHttpClient({
    baseUrl: options.baseUrl,
    credential: options.credential,
    timeoutMs: options.timeoutMs,
    maxAttempts: options.maxAttempts,
    delay: options.delay,
    maxResponseBytes: PROGRESS_SNAPSHOT_MAX_RESPONSE_BYTES,
  });

  function observe(outcome: StudySessionSnapshotPageResult["outcome"], attempts: number): void {
    if (!options.observer) return;
    try {
      options.observer({ owner: "progress", operation: "study_session_snapshot_page", outcome: LABELS[outcome], attempts });
    } catch {
      // an observer must never change what the caller learns
    }
  }

  return {
    async fetchStudySessionSnapshotPage(request: StudySessionSnapshotPageRequest): Promise<StudySessionSnapshotPageResult> {
      if (!isGetStudySessionSnapshotRequest({ userId: request.userId, cursor: request.cursor, limit: request.limit })) {
        throw new SourceClientUsageError(
          "A snapshot page request needs the learner id as a UUID, an optional cursor of 1-512 characters and an optional limit of 1-200.",
        );
      }
      const requestedUserId = request.userId.toLowerCase();
      const query: Record<string, string> = { userId: requestedUserId };
      if (request.cursor !== undefined) query.cursor = request.cursor;
      if (request.limit !== undefined) query.limit = String(request.limit);

      const result = await http.getJson({ path: PROGRESS_SNAPSHOT_PATH, query, trace: request.context });
      const outcome: StudySessionSnapshotPageResult =
        result.kind === "failed"
          ? { outcome: "UNAVAILABLE", reason: result.reason, attempts: result.attempts }
          : classifyAnswer(result.status, result.body, requestedUserId, request.limit ?? STUDY_SESSION_SNAPSHOT_MAX_LIMIT);
      observe(outcome.outcome, result.attempts);
      return outcome;
    },
  };
}

/**
 * @fileoverview W4-M — the Read API's client of the Exams (Assessment) owner's exam SNAPSHOT (`assessment.getExamSnapshot` v1,
 * docs/architecture/W4M_ASSESSMENT_SOURCE.md §2.2 / §4; PLATFORM_ARCHITECTURE §R9 / §R10 / §J15).
 *
 *   userId (+ opaque cursor?, + limit?)  →  ONE page of the learner's authoritative LIVE practice exams (each with all of its
 *                                           subject results), with the source watermark W
 *
 * The same discipline as the W4-F / W4-L snapshot clients, applied to the Exams owner:
 *
 *  - ONE PAGE PER CALL, STATELESS: one owner request (plus bounded TRANSPORT retries of transient failures through the shared
 *    helper). No page loop, no stale restart, no watermark comparison across pages, no L4 access, no composition with any other
 *    owner. Looping and restarting belong to the bootstrap fetcher that composes this client.
 *  - The cursor is OPAQUE: validated for the contract's string/length rule and forwarded byte-for-byte, never decoded, built or
 *    compared.
 *  - `limit` is the contract's optional 1–100 (exams per page): forwarded only when supplied, otherwise omitted so the owner
 *    applies its default. There is no local page size.
 *  - SNAPSHOT_STALE and INVALID_CURSOR are distinct typed outcomes, NEVER transport-retried, and recognised ONLY from the exact
 *    combination the owner emits (HTTP status, `ServiceError` code and the detail code) — an arbitrary 409 / 400 is never mistaken
 *    for one, and a 404 (route absent) is never "no snapshot": a learner without exams is a normal 200 page with no exams.
 *  - A 200 is a PAGE only if it is the contract's response (the accepted strict guard: closed live exam / subject-result
 *    objects, never a tombstone), echoes the requested learner — on the page AND on every exam — holds no more exams than the
 *    page limit and lists them in the contract's snapshot order (`date` descending, `createdAt` descending, `examId`
 *    ascending; strictly, so no exam is listed twice). Nothing is repaired.
 *
 * Outcomes are RETURNED, not thrown. Only a caller bug (a request that can never be valid) throws.
 */

import {
  ASSESSMENT_EXAM_SNAPSHOT_FAILURE_CODES,
  ASSESSMENT_EXAM_SNAPSHOT_MAX_LIMIT,
  isAssessmentExamSnapshotRequest,
  isAssessmentExamSnapshotResponse,
  type AssessmentExamLiveState,
  type AssessmentExamSnapshotFailureCode,
} from "@kpss/contracts";

import {
  MAX_SOURCE_RESPONSE_BYTES_EXTENDED_CEILING,
  createSourceHttpClient,
  type SourceBody,
  type SourceTraceContext,
} from "./http-source-client.js";
import { SourceClientUsageError, type SourceTransportFailureReason } from "./source-errors.js";

/** The ONE place the Exams owner route is spelled. */
export const EXAMS_SNAPSHOT_PATH = "/v1/internal/exams/snapshot" as const;

/**
 * This client's response bound: 8 MiB — the wider hard ceiling the shared helper reserves for the whole-aggregate snapshot
 * clients ({@link MAX_SOURCE_RESPONSE_BYTES_EXTENDED_CEILING}). An exams page carries whole exams, each with up to 64 subject
 * results whose subject ids are up to 128 code points (up to 512 UTF-8 bytes, up to 1 536 bytes when the owner JSON-escapes
 * astral characters). The bootstrap fetcher asks for 50 exams per page (W4-M spec §4.1); the contract-worst-case 50-exam page
 * (every field at its maximum, 4-byte subject ids, JSON-escaped, ≈ 5.2 MB) is pinned by a test under this bound, and a
 * realistic page is a few kilobytes. A page over the bound is an unusable body (`malformed_body`), never truncated. A local
 * defensive bound, not an architecture-wide limit.
 */
export const EXAMS_SNAPSHOT_MAX_RESPONSE_BYTES = MAX_SOURCE_RESPONSE_BYTES_EXTENDED_CEILING;

/**
 * The transport mapping the Exams owner applies to the two typed failures (spec §2.2: SNAPSHOT_STALE 409, INVALID_CURSOR 400;
 * the neutral contract fixes no HTTP status): the status and the `ServiceError` code each travels under, the failure code itself
 * in `details`.
 */
const TYPED_FAILURE_TRANSPORT = {
  SNAPSHOT_STALE: { status: 409, errorCode: "CONFLICT" },
  INVALID_CURSOR: { status: 400, errorCode: "BAD_REQUEST" },
} as const satisfies Record<AssessmentExamSnapshotFailureCode, { readonly status: number; readonly errorCode: string }>;

export interface ExamSnapshotPageRequest {
  /** The learner whose exams are snapshotted (a UUID). */
  readonly userId: string;
  /** The OPAQUE continuation cursor a previous page returned as `nextCursor`; omit for the first page. */
  readonly cursor?: string;
  /** The contract's optional page size, 1–100 exams; omit to let the owner apply its default. */
  readonly limit?: number;
  /** Request lineage to forward (each value validated before use; nothing is generated). */
  readonly context?: SourceTraceContext;
}

/** Why an owner answer was unusable. None of these ever carries the raw body, URL, cursor or credential. */
export type ExamsSnapshotInvalidReason =
  | "malformed_body" // empty, not JSON, not UTF-8 or over this client's byte bound
  | "invalid_payload" // JSON, but not the contract's page (shape, closed exam / subject-result objects, ranges, a tombstone, nextCursor)
  | "user_echo_mismatch" // a valid page (or an exam on it) about a DIFFERENT learner
  | "page_size_exceeded" // more exams than the page limit that applies
  | "order_violation" // exams not strictly in the contract's snapshot order (which also forbids an exam listed twice)
  | "untyped_bad_request" // a 400 without the typed INVALID_CURSOR combination
  | "untyped_conflict" // a 409 without the typed SNAPSHOT_STALE combination
  | "untyped_not_found" // a 404 (route absent) — NOT "no snapshot"
  | "unexpected_status"; // any other status (3xx, other 4xx, non-transient 5xx)

export type ExamSnapshotPageResult =
  /** One validated page. `streamSequence` is the watermark W of THIS page, returned unchanged. */
  | {
      readonly outcome: "PAGE";
      readonly userId: string;
      readonly streamSequence: number;
      readonly exams: readonly AssessmentExamLiveState[];
      readonly nextCursor: string | null;
    }
  /** The learner's exams stream moved since the cursor was issued. The caller decides whether to restart. Not retried. */
  | { readonly outcome: "SNAPSHOT_STALE" }
  /** The cursor is malformed, of an unsupported version, or was issued for another learner / watermark. Not retried. */
  | { readonly outcome: "INVALID_CURSOR" }
  /** The owner refused this workload (401 / 403): a credential / allowlist configuration problem. Not retried. */
  | { readonly outcome: "AUTH_CONFIG_FAILURE"; readonly status: 401 | 403 }
  /** The answer cannot be trusted or does not mean what the contract says. Not retried, not repaired. */
  | { readonly outcome: "INVALID_RESPONSE"; readonly reason: ExamsSnapshotInvalidReason }
  /** No usable answer after every configured attempt (transient). */
  | { readonly outcome: "UNAVAILABLE"; readonly reason: SourceTransportFailureReason; readonly attempts: number };

/** The bounded, low-cardinality label of an outcome — the ONLY dimension an observer receives. */
export type ExamsSnapshotOutcomeLabel = "page" | "snapshot_stale" | "invalid_cursor" | "auth_config_failure" | "invalid_response" | "unavailable";

/** What an observer hears about a finished call: bounded dimensions only (no learner, cursor, watermark or credential). */
export interface ExamsSnapshotObservation {
  readonly owner: "exams";
  readonly operation: "exam_snapshot_page";
  readonly outcome: ExamsSnapshotOutcomeLabel;
  readonly attempts: number;
}

export interface ExamsSnapshotClientOptions {
  readonly baseUrl: string;
  /** The Exams destination's own pair credential — never another owner's, never the Exams owner's Stage-0 secret. */
  readonly credential: string;
  readonly timeoutMs: number;
  readonly maxAttempts: number;
  readonly delay?: (retry: number) => Promise<void>;
  /** Optional, fire-and-forget; an observer that throws never changes the outcome. */
  readonly observer?: (observation: ExamsSnapshotObservation) => void;
}

export interface ExamsSnapshotClient {
  fetchExamSnapshotPage(request: ExamSnapshotPageRequest): Promise<ExamSnapshotPageResult>;
}

const LABELS: Record<ExamSnapshotPageResult["outcome"], ExamsSnapshotOutcomeLabel> = {
  PAGE: "page",
  SNAPSHOT_STALE: "snapshot_stale",
  INVALID_CURSOR: "invalid_cursor",
  AUTH_CONFIG_FAILURE: "auth_config_failure",
  INVALID_RESPONSE: "invalid_response",
  UNAVAILABLE: "unavailable",
};

function invalid(reason: ExamsSnapshotInvalidReason): ExamSnapshotPageResult {
  return { outcome: "INVALID_RESPONSE", reason };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasDetailCode(details: unknown, code: string): boolean {
  return Array.isArray(details) && details.some((entry) => isRecord(entry) && entry.code === code);
}

/** The typed failure, or `null`: it counts ONLY for the exact status + `error.code` + detail-code combination. */
function typedFailureOf(status: number, body: SourceBody): AssessmentExamSnapshotFailureCode | null {
  if (body.state !== "json" || !isRecord(body.value) || !isRecord(body.value.error)) return null;
  const error = body.value.error;
  for (const failure of ASSESSMENT_EXAM_SNAPSHOT_FAILURE_CODES) {
    const transport = TYPED_FAILURE_TRANSPORT[failure];
    if (status === transport.status && error.code === transport.errorCode && hasDetailCode(error.details, failure)) return failure;
  }
  return null;
}

/**
 * `createdAt` as fixed-width text (`YYYY-MM-DDTHH:MM:SS.ffffff`) so it sorts like the instant: the contract allows 0–6 fraction
 * digits, and `…:00Z` vs `…:00.5Z` do not compare correctly as raw text. The guard already accepted the value, so the pattern
 * always matches; an unmatched value maps to itself (it can never be reached).
 */
function sortableCreatedAt(createdAt: string): string {
  const m = /^(.{19})(?:\.(\d{1,6}))?Z$/.exec(createdAt);
  return m ? `${m[1]}.${(m[2] ?? "").padEnd(6, "0")}` : createdAt;
}

/** Negative iff `a` comes strictly before `b` in the snapshot order: `date` DESC, `createdAt` DESC, `examId` ASC. */
function compareSnapshotOrder(a: AssessmentExamLiveState, b: AssessmentExamLiveState): number {
  if (a.date !== b.date) return a.date > b.date ? -1 : 1;
  const ca = sortableCreatedAt(a.createdAt);
  const cb = sortableCreatedAt(b.createdAt);
  if (ca !== cb) return ca > cb ? -1 : 1;
  const ia = a.examId.toLowerCase();
  const ib = b.examId.toLowerCase();
  if (ia !== ib) return ia < ib ? -1 : 1;
  return 0;
}

function strictlyInSnapshotOrder(exams: readonly AssessmentExamLiveState[]): boolean {
  for (let i = 1; i < exams.length; i += 1) {
    if (compareSnapshotOrder(exams[i - 1], exams[i]) >= 0) return false;
  }
  return true;
}

function classifyPage(body: SourceBody, requestedUserId: string, pageLimit: number): ExamSnapshotPageResult {
  if (body.state !== "json") return invalid("malformed_body");
  const page = body.value;
  if (!isAssessmentExamSnapshotResponse(page)) return invalid("invalid_payload");
  if (page.userId.toLowerCase() !== requestedUserId) return invalid("user_echo_mismatch");
  if (page.exams.some((exam) => exam.userId.toLowerCase() !== requestedUserId)) return invalid("user_echo_mismatch");
  if (page.exams.length > pageLimit) return invalid("page_size_exceeded");
  if (!strictlyInSnapshotOrder(page.exams)) return invalid("order_violation");
  return { outcome: "PAGE", userId: requestedUserId, streamSequence: page.streamSequence, exams: page.exams, nextCursor: page.nextCursor };
}

function classifyAnswer(status: number, body: SourceBody, requestedUserId: string, pageLimit: number): ExamSnapshotPageResult {
  if (status === 200) return classifyPage(body, requestedUserId, pageLimit);
  if (status === 401 || status === 403) return { outcome: "AUTH_CONFIG_FAILURE", status };

  const failure = typedFailureOf(status, body);
  if (failure !== null) return { outcome: failure };
  if (status === 409) return invalid("untyped_conflict");
  if (status === 400) return invalid("untyped_bad_request");
  if (status === 404) return invalid("untyped_not_found");
  return invalid("unexpected_status");
}

export function createExamsSnapshotClient(options: ExamsSnapshotClientOptions): ExamsSnapshotClient {
  const http = createSourceHttpClient({
    baseUrl: options.baseUrl,
    credential: options.credential,
    timeoutMs: options.timeoutMs,
    maxAttempts: options.maxAttempts,
    delay: options.delay,
    maxResponseBytes: EXAMS_SNAPSHOT_MAX_RESPONSE_BYTES,
    responseBoundCeiling: "extended",
  });

  function observe(outcome: ExamSnapshotPageResult["outcome"], attempts: number): void {
    if (!options.observer) return;
    try {
      options.observer({ owner: "exams", operation: "exam_snapshot_page", outcome: LABELS[outcome], attempts });
    } catch {
      // an observer must never change what the caller learns
    }
  }

  return {
    async fetchExamSnapshotPage(request: ExamSnapshotPageRequest): Promise<ExamSnapshotPageResult> {
      if (!isAssessmentExamSnapshotRequest({ userId: request.userId, cursor: request.cursor, limit: request.limit })) {
        throw new SourceClientUsageError(
          "An exams snapshot page request needs the learner id as a UUID, an optional cursor of 1-512 characters and an optional limit of 1-100.",
        );
      }
      const requestedUserId = request.userId.toLowerCase();
      const query: Record<string, string> = { userId: requestedUserId };
      if (request.cursor !== undefined) query.cursor = request.cursor;
      if (request.limit !== undefined) query.limit = String(request.limit);

      const result = await http.getJson({ path: EXAMS_SNAPSHOT_PATH, query, trace: request.context });
      const outcome: ExamSnapshotPageResult =
        result.kind === "failed"
          ? { outcome: "UNAVAILABLE", reason: result.reason, attempts: result.attempts }
          : classifyAnswer(result.status, result.body, requestedUserId, request.limit ?? ASSESSMENT_EXAM_SNAPSHOT_MAX_LIMIT);
      observe(outcome.outcome, result.attempts);
      return outcome;
    },
  };
}

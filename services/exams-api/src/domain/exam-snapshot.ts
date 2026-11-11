/**
 * @fileoverview Domain surface of the `assessment.getExamSnapshot` v1 query (W4-M; contract
 * `contracts/schema/queries/assessment.get-exam-snapshot.v1.json`): the typed domain outcomes and the opaque,
 * versioned, USER-BOUND keyset cursor. Mirrors the Planner `domain/planner-day-snapshot.ts` (W4-L).
 *
 * The neutral contract defines SNAPSHOT_STALE / INVALID_CURSOR as typed query outcomes WITHOUT an HTTP status. The
 * domain throws these errors; the internal HTTP transport adapter (`routes/exam-snapshot.ts`) maps them.
 *
 * Cursor = base64url(JSON `{ v, u, d, c, e, w }`):
 *   v  cursor version (1)
 *   u  the learner the cursor was issued for  (binds it to ONE userId)
 *   d  the `date` (YYYY-MM-DD) of the last exam of the previous page
 *   c  the `createdAt` (UTC, microseconds) of that exam
 *   e  the `examId` of that exam — `(d, c, e)` is the keyset position in the snapshot order
 *      (`date` DESC, `createdAt` DESC, `examId` ASC); `examId` is unique, so the position is total
 *   w  the learner exams stream sequence W the snapshot is consistent with
 *
 * The cursor is NOT an authority: `userId` is always taken from the request and the cursor must match it. A forged
 * position can only move the caller's own read position inside the learner it names; a forged `w` is caught by the
 * continuation staleness check (it must equal the learner's CURRENT sequence).
 */

import { ASSESSMENT_EXAM_SNAPSHOT_FAILURE_CODES, isAssessmentIsoDate, isAssessmentUtcTimestamp } from "@kpss/contracts";

/** The cursor wire version. */
export const EXAM_SNAPSHOT_CURSOR_VERSION = 1 as const;

const CURSOR_MAX_LENGTH = 512;
const UUID_RE = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
const BASE64URL_RE = /^[A-Za-z0-9_-]+$/;
const CURSOR_KEYS = ["c", "d", "e", "u", "v", "w"] as const;

const [SNAPSHOT_STALE, INVALID_CURSOR] = ASSESSMENT_EXAM_SNAPSHOT_FAILURE_CODES;

/** SNAPSHOT_STALE — a continuation page after the learner exams stream moved on; restart from page 1. */
export class ExamSnapshotStaleError extends Error {
  readonly code = SNAPSHOT_STALE;
  constructor(message = "The learner's exams stream moved since the snapshot started; restart from the first page.") {
    super(message);
    this.name = "ExamSnapshotStaleError";
  }
}

/** INVALID_CURSOR — malformed, unsupported version, or issued for a different learner. */
export class ExamSnapshotInvalidCursorError extends Error {
  readonly code = INVALID_CURSOR;
  constructor(message = "The snapshot cursor is not valid for this learner.") {
    super(message);
    this.name = "ExamSnapshotInvalidCursorError";
  }
}

export interface ExamSnapshotCursorPosition {
  /** The last exam already returned (exclusive bound of the next page in snapshot order). */
  readonly afterDate: string;
  readonly afterCreatedAt: string;
  readonly afterExamId: string;
  /** The stream sequence W the snapshot started at. */
  readonly w: number;
}

/** Encode the continuation cursor for `userId`. */
export function encodeExamSnapshotCursor(input: {
  userId: string;
  afterDate: string;
  afterCreatedAt: string;
  afterExamId: string;
  w: number;
}): string {
  if (!UUID_RE.test(input.userId)) throw new Error("encodeExamSnapshotCursor: userId must be a UUID");
  if (!isAssessmentIsoDate(input.afterDate)) {
    throw new Error("encodeExamSnapshotCursor: afterDate must be a YYYY-MM-DD calendar date");
  }
  if (!isAssessmentUtcTimestamp(input.afterCreatedAt)) {
    throw new Error("encodeExamSnapshotCursor: afterCreatedAt must be an RFC 3339 UTC timestamp");
  }
  if (!UUID_RE.test(input.afterExamId)) throw new Error("encodeExamSnapshotCursor: afterExamId must be a UUID");
  if (!Number.isSafeInteger(input.w) || input.w < 0) {
    throw new Error("encodeExamSnapshotCursor: w must be a safe non-negative integer");
  }
  const json = JSON.stringify({
    v: EXAM_SNAPSHOT_CURSOR_VERSION,
    u: input.userId.toLowerCase(),
    d: input.afterDate,
    c: input.afterCreatedAt,
    e: input.afterExamId.toLowerCase(),
    w: input.w,
  });
  return Buffer.from(json, "utf8").toString("base64url");
}

/**
 * Strictly parse a cursor and verify it was issued for `userId`. Anything other than the exact canonical encoding of a
 * well-formed `{ v:1, u, d, c, e, w }` for the SAME learner throws {@link ExamSnapshotInvalidCursorError}.
 */
export function decodeExamSnapshotCursor(raw: string, userId: string): ExamSnapshotCursorPosition {
  const invalid = (): never => {
    throw new ExamSnapshotInvalidCursorError();
  };
  if (typeof raw !== "string" || raw.length < 1 || raw.length > CURSOR_MAX_LENGTH || !BASE64URL_RE.test(raw)) {
    return invalid();
  }
  const bytes = Buffer.from(raw, "base64url");
  // Node's base64url decoder is lenient; require the exact canonical re-encoding.
  if (bytes.toString("base64url") !== raw) return invalid();

  let parsed: unknown;
  try {
    parsed = JSON.parse(bytes.toString("utf8"));
  } catch {
    return invalid();
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return invalid();
  const obj = parsed as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  if (keys.length !== CURSOR_KEYS.length || keys.some((k, i) => k !== CURSOR_KEYS[i])) return invalid();
  if (obj.v !== EXAM_SNAPSHOT_CURSOR_VERSION) return invalid();
  if (typeof obj.u !== "string" || !UUID_RE.test(obj.u)) return invalid();
  // Year 0000 matches the wire patterns but is not a PostgreSQL date: refuse it here, not as a database error.
  if (!isAssessmentIsoDate(obj.d) || obj.d.startsWith("0000")) return invalid();
  if (!isAssessmentUtcTimestamp(obj.c) || obj.c.startsWith("0000")) return invalid();
  if (typeof obj.e !== "string" || !UUID_RE.test(obj.e)) return invalid();
  if (typeof obj.w !== "number" || !Number.isSafeInteger(obj.w) || obj.w < 0) return invalid();
  // USER BINDING: a cursor issued for learner A must never continue for learner B.
  if (obj.u.toLowerCase() !== userId.toLowerCase()) return invalid();
  return { afterDate: obj.d, afterCreatedAt: obj.c, afterExamId: obj.e.toLowerCase(), w: obj.w };
}

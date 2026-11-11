/**
 * @fileoverview Domain surface of the `analytics.getInsightSnapshot` v1 query (W4-N; contract
 * `contracts/schema/queries/analytics.get-insight-snapshot.v1.json`): the typed domain outcomes and the opaque,
 * versioned, USER-BOUND keyset cursor. Mirrors the Exams `domain/exam-snapshot.ts` (W4-M).
 *
 * The neutral contract defines SNAPSHOT_STALE / INVALID_CURSOR as typed query outcomes WITHOUT an HTTP status. The
 * domain throws these errors; the internal HTTP transport adapter (`routes/insight-snapshot.ts`) maps them.
 *
 * Cursor = base64url(JSON `{ v, u, c, i, w }`):
 *   v  cursor version (1)
 *   u  the learner the cursor was issued for  (binds it to ONE userId)
 *   c  the wire `createdAt` (UTC, microseconds, clamped to 0001–9999) of the last insight of the previous page
 *   i  the `insightId` of that insight — `(c, i)` is the keyset position in the snapshot order
 *      (`createdAt` DESC, `insightId` ASC); `insightId` is unique, so the position is total
 *   w  the learner insight stream sequence W the snapshot is consistent with
 *
 * The cursor is NOT an authority: `userId` is always taken from the request and the cursor must match it. A forged
 * position can only move the caller's own read position inside the learner it names; a forged `w` is caught by the
 * continuation staleness check (it must equal the learner's CURRENT sequence).
 */

import { INSIGHT_SNAPSHOT_FAILURE_CODES, isInsightUtcTimestamp } from "@kpss/contracts";

/** The cursor wire version. */
export const INSIGHT_SNAPSHOT_CURSOR_VERSION = 1 as const;

const CURSOR_MAX_LENGTH = 512;
const UUID_RE = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
const BASE64URL_RE = /^[A-Za-z0-9_-]+$/;
const CURSOR_KEYS = ["c", "i", "u", "v", "w"] as const;

const [SNAPSHOT_STALE, INVALID_CURSOR] = INSIGHT_SNAPSHOT_FAILURE_CODES;

/** SNAPSHOT_STALE — a continuation page after the learner insight stream moved on; restart from page 1. */
export class InsightSnapshotStaleError extends Error {
  readonly code = SNAPSHOT_STALE;
  constructor(message = "The learner's insight stream moved since the snapshot started; restart from the first page.") {
    super(message);
    this.name = "InsightSnapshotStaleError";
  }
}

/** INVALID_CURSOR — malformed, unsupported version, or issued for a different learner. */
export class InsightSnapshotInvalidCursorError extends Error {
  readonly code = INVALID_CURSOR;
  constructor(message = "The snapshot cursor is not valid for this learner.") {
    super(message);
    this.name = "InsightSnapshotInvalidCursorError";
  }
}

export interface InsightSnapshotCursorPosition {
  /** The last insight already returned (exclusive bound of the next page in snapshot order). */
  readonly afterCreatedAt: string;
  readonly afterInsightId: string;
  /** The stream sequence W the snapshot started at. */
  readonly w: number;
}

/** Encode the continuation cursor for `userId`. */
export function encodeInsightSnapshotCursor(input: {
  userId: string;
  afterCreatedAt: string;
  afterInsightId: string;
  w: number;
}): string {
  if (!UUID_RE.test(input.userId)) throw new Error("encodeInsightSnapshotCursor: userId must be a UUID");
  if (!isInsightUtcTimestamp(input.afterCreatedAt)) {
    throw new Error("encodeInsightSnapshotCursor: afterCreatedAt must be an RFC 3339 UTC timestamp");
  }
  if (!UUID_RE.test(input.afterInsightId)) throw new Error("encodeInsightSnapshotCursor: afterInsightId must be a UUID");
  if (!Number.isSafeInteger(input.w) || input.w < 0) {
    throw new Error("encodeInsightSnapshotCursor: w must be a safe non-negative integer");
  }
  const json = JSON.stringify({
    v: INSIGHT_SNAPSHOT_CURSOR_VERSION,
    u: input.userId.toLowerCase(),
    c: input.afterCreatedAt,
    i: input.afterInsightId.toLowerCase(),
    w: input.w,
  });
  return Buffer.from(json, "utf8").toString("base64url");
}

/**
 * Strictly parse a cursor and verify it was issued for `userId`. Anything other than the exact canonical encoding of a
 * well-formed `{ v:1, u, c, i, w }` for the SAME learner throws {@link InsightSnapshotInvalidCursorError}.
 */
export function decodeInsightSnapshotCursor(raw: string, userId: string): InsightSnapshotCursorPosition {
  const invalid = (): never => {
    throw new InsightSnapshotInvalidCursorError();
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
  if (obj.v !== INSIGHT_SNAPSHOT_CURSOR_VERSION) return invalid();
  if (typeof obj.u !== "string" || !UUID_RE.test(obj.u)) return invalid();
  // Year 0000 matches the wire pattern but lies outside the clamped wire range: refuse it here, not as a database error.
  if (!isInsightUtcTimestamp(obj.c) || obj.c.startsWith("0000")) return invalid();
  if (typeof obj.i !== "string" || !UUID_RE.test(obj.i)) return invalid();
  if (typeof obj.w !== "number" || !Number.isSafeInteger(obj.w) || obj.w < 0) return invalid();
  // USER BINDING: a cursor issued for learner A must never continue for learner B.
  if (obj.u.toLowerCase() !== userId.toLowerCase()) return invalid();
  return { afterCreatedAt: obj.c, afterInsightId: obj.i.toLowerCase(), w: obj.w };
}

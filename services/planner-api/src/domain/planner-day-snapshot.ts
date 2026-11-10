/**
 * @fileoverview Domain surface of the `planner.getDaySnapshot` v1 query (W4-L;
 * contract `contracts/schema/queries/planner.get-day-snapshot.v1.json`): the typed
 * domain outcomes and the opaque, versioned, USER-BOUND keyset cursor. Mirrors the
 * Progress `domain/study-session-snapshot.ts`.
 *
 * The neutral contract defines SNAPSHOT_STALE / INVALID_CURSOR as typed query
 * outcomes WITHOUT an HTTP status. The domain throws these errors; the internal
 * HTTP transport adapter (`routes/day-snapshot.ts`) maps them. No status code here.
 *
 * Cursor = base64url(JSON `{ v, u, a, w }`):
 *   v  cursor version (1)
 *   u  the learner the cursor was issued for  (binds it to ONE userId)
 *   a  the last program-day `date` (YYYY-MM-DD) of the previous page (keyset position;
 *      `(user_id, date)` is unique)
 *   w  the learner planner stream sequence W the snapshot is consistent with
 *
 * The cursor is NOT an authority: `userId` is always taken from the request and the
 * cursor must match it. A forged `a` can only move the caller's own read position
 * inside the learner it names; a forged `w` is caught by the continuation staleness
 * check (it must equal the learner's CURRENT sequence).
 */

import { PLANNER_DAY_SNAPSHOT_FAILURE_CODES, isPlannerIsoDate } from "@kpss/contracts";

/** The cursor wire version. */
export const PLANNER_DAY_SNAPSHOT_CURSOR_VERSION = 1 as const;

const CURSOR_MAX_LENGTH = 512;
const UUID_RE = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
const BASE64URL_RE = /^[A-Za-z0-9_-]+$/;

const [SNAPSHOT_STALE, INVALID_CURSOR] = PLANNER_DAY_SNAPSHOT_FAILURE_CODES;

/** SNAPSHOT_STALE — a continuation page after the learner planner stream moved on; restart from page 1. */
export class PlannerDaySnapshotStaleError extends Error {
  readonly code = SNAPSHOT_STALE;
  constructor(message = "The learner's planner stream moved since the snapshot started; restart from the first page.") {
    super(message);
    this.name = "PlannerDaySnapshotStaleError";
  }
}

/** INVALID_CURSOR — malformed, unsupported version, or issued for a different learner. */
export class PlannerDaySnapshotInvalidCursorError extends Error {
  readonly code = INVALID_CURSOR;
  constructor(message = "The snapshot cursor is not valid for this learner.") {
    super(message);
    this.name = "PlannerDaySnapshotInvalidCursorError";
  }
}

export interface PlannerDaySnapshotCursorPosition {
  /** The last program-day `date` already returned (exclusive lower bound of the next page). */
  readonly afterDate: string;
  /** The stream sequence W the snapshot started at. */
  readonly w: number;
}

/** Encode the continuation cursor for `userId`. */
export function encodePlannerDaySnapshotCursor(input: { userId: string; afterDate: string; w: number }): string {
  if (!UUID_RE.test(input.userId)) {
    throw new Error("encodePlannerDaySnapshotCursor: userId must be a UUID");
  }
  if (!isPlannerIsoDate(input.afterDate)) {
    throw new Error("encodePlannerDaySnapshotCursor: afterDate must be a YYYY-MM-DD calendar date");
  }
  if (!Number.isSafeInteger(input.w) || input.w < 0) {
    throw new Error("encodePlannerDaySnapshotCursor: w must be a safe non-negative integer");
  }
  const json = JSON.stringify({
    v: PLANNER_DAY_SNAPSHOT_CURSOR_VERSION,
    u: input.userId.toLowerCase(),
    a: input.afterDate,
    w: input.w,
  });
  return Buffer.from(json, "utf8").toString("base64url");
}

/**
 * Strictly parse a cursor and verify it was issued for `userId`. Anything other
 * than the exact canonical encoding of a well-formed `{ v:1, u, a, w }` for the
 * SAME learner throws {@link PlannerDaySnapshotInvalidCursorError}.
 */
export function decodePlannerDaySnapshotCursor(raw: string, userId: string): PlannerDaySnapshotCursorPosition {
  const invalid = (): never => {
    throw new PlannerDaySnapshotInvalidCursorError();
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
  if (keys.length !== 4 || keys[0] !== "a" || keys[1] !== "u" || keys[2] !== "v" || keys[3] !== "w") {
    return invalid();
  }
  if (obj.v !== PLANNER_DAY_SNAPSHOT_CURSOR_VERSION) return invalid();
  if (typeof obj.u !== "string" || !UUID_RE.test(obj.u)) return invalid();
  if (!isPlannerIsoDate(obj.a)) return invalid();
  if (typeof obj.w !== "number" || !Number.isSafeInteger(obj.w) || obj.w < 0) return invalid();
  // USER BINDING: a cursor issued for learner A must never continue for learner B.
  if (obj.u.toLowerCase() !== userId.toLowerCase()) return invalid();
  return { afterDate: obj.a, w: obj.w };
}

/**
 * @fileoverview Domain surface of the `progress.getReviewItemSnapshot` v1 query (W4-N; contract
 * `contracts/schema/queries/progress.get-review-item-snapshot.v1.json`): the typed domain outcomes and the opaque,
 * versioned, USER-BOUND keyset cursor. Same shape as the study-session snapshot (`study-session-snapshot.ts`).
 *
 * The neutral contract defines SNAPSHOT_STALE / INVALID_CURSOR as typed outcomes WITHOUT an HTTP status; the internal
 * transport (`routes/internal.ts`) maps them (409 CONFLICT / 400 BAD_REQUEST, the code as the detail code).
 *
 * Cursor = base64url(JSON `{ v, u, d, a, w }`):
 *   v  cursor version (1)
 *   u  the learner the cursor was issued for (binds it to ONE userId)
 *   d  the `nextReviewDate` of the last item of the previous page   } keyset position:
 *   a  the `reviewItemId` of the last item of the previous page      } (nextReviewDate, reviewItemId) ascending
 *   w  the learner review-item stream sequence W the snapshot is consistent with
 *
 * The cursor is NOT an authority: `userId` always comes from the request and must match it; a forged `w` is caught
 * by the staleness check (it must equal the learner's CURRENT sequence).
 */

import { isReviewItemIsoDate } from "@kpss/contracts";

/** The cursor wire version. */
export const REVIEW_ITEM_SNAPSHOT_CURSOR_VERSION = 1 as const;

const CURSOR_MAX_LENGTH = 512;
const UUID_RE = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
const BASE64URL_RE = /^[A-Za-z0-9_-]+$/;

/** SNAPSHOT_STALE — a continuation page after the learner's review-item stream moved on; restart from page 1. */
export class ReviewItemSnapshotStaleError extends Error {
  readonly code = "SNAPSHOT_STALE" as const;
  constructor(message = "The learner's review-item stream moved since the snapshot started; restart from the first page.") {
    super(message);
    this.name = "ReviewItemSnapshotStaleError";
  }
}

/** INVALID_CURSOR — malformed, unsupported version, or issued for a different learner. */
export class ReviewItemSnapshotInvalidCursorError extends Error {
  readonly code = "INVALID_CURSOR" as const;
  constructor(message = "The snapshot cursor is not valid for this learner.") {
    super(message);
    this.name = "ReviewItemSnapshotInvalidCursorError";
  }
}

export interface ReviewItemSnapshotCursorPosition {
  /** `nextReviewDate` of the last item already returned. */
  readonly date: string;
  /** `reviewItemId` of the last item already returned. */
  readonly after: string;
  /** The stream sequence W the snapshot started at. */
  readonly w: number;
}

/** Encode the continuation cursor for `userId`. */
export function encodeReviewItemSnapshotCursor(input: { userId: string; date: string; after: string; w: number }): string {
  if (!UUID_RE.test(input.userId) || !UUID_RE.test(input.after)) {
    throw new Error("encodeReviewItemSnapshotCursor: userId / after must be UUIDs");
  }
  if (!isReviewItemIsoDate(input.date)) {
    throw new Error("encodeReviewItemSnapshotCursor: date must be YYYY-MM-DD");
  }
  if (!Number.isSafeInteger(input.w) || input.w < 0) {
    throw new Error("encodeReviewItemSnapshotCursor: w must be a safe non-negative integer");
  }
  const json = JSON.stringify({
    v: REVIEW_ITEM_SNAPSHOT_CURSOR_VERSION,
    u: input.userId.toLowerCase(),
    d: input.date,
    a: input.after.toLowerCase(),
    w: input.w,
  });
  return Buffer.from(json, "utf8").toString("base64url");
}

/**
 * Strictly parse a cursor and verify it was issued for `userId`. Anything other than the exact canonical encoding of
 * a well-formed `{ v:1, u, d, a, w }` for the SAME learner throws {@link ReviewItemSnapshotInvalidCursorError}.
 */
export function decodeReviewItemSnapshotCursor(raw: string, userId: string): ReviewItemSnapshotCursorPosition {
  const invalid = (): never => {
    throw new ReviewItemSnapshotInvalidCursorError();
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
  if (keys.join(",") !== "a,d,u,v,w") return invalid();
  if (obj.v !== REVIEW_ITEM_SNAPSHOT_CURSOR_VERSION) return invalid();
  if (typeof obj.u !== "string" || !UUID_RE.test(obj.u)) return invalid();
  if (typeof obj.a !== "string" || !UUID_RE.test(obj.a)) return invalid();
  // Year 0000 matches the date pattern but is not a storable PostgreSQL date (it would fail in SQL, not as a cursor).
  if (!isReviewItemIsoDate(obj.d) || obj.d < "0001-01-01") return invalid();
  if (typeof obj.w !== "number" || !Number.isSafeInteger(obj.w) || obj.w < 0) return invalid();
  // USER BINDING: a cursor issued for learner A must never continue for learner B.
  if (obj.u.toLowerCase() !== userId.toLowerCase()) return invalid();
  return { date: obj.d, after: obj.a.toLowerCase(), w: obj.w };
}

/**
 * W4-N — the Read API's Progress review-item snapshot source client: ONE page per call, over REAL `fetch` networking against a
 * loopback `node:http` owner (no real Progress API, no mocked fetch). Typed-failure bodies come from the real `ServiceError`
 * class so the envelopes cannot drift; pages are validated by the accepted strict W4-N guards. The shared transport (retry,
 * deadline, redirects, lineage) is covered in depth by the W4-D / W4-F suites; this suite covers every outcome and the
 * review-item page invariants (live items only, snapshot order), proportionately. Synthetic learners and credentials only.
 */

import { afterEach, describe, expect, it } from "vitest";
import {
  REVIEW_ITEM_SNAPSHOT_MAX_LIMIT,
  REVIEW_ITEM_TEXT_MAX_LENGTH,
  REVIEW_ITEM_TOPIC_ID_MAX_LENGTH,
  ServiceError,
  createBadRequestError,
  createForbiddenError,
  createNotFoundError,
  isReviewItemSnapshotResponse,
  type ReviewItemLiveState,
} from "@kpss/contracts";

import {
  MAX_SOURCE_RESPONSE_BYTES_CEILING,
  PROGRESS_SNAPSHOT_PATH,
  REVIEW_ITEM_SNAPSHOT_MAX_RESPONSE_BYTES,
  REVIEW_ITEM_SNAPSHOT_PATH,
  SourceClientUsageError,
  createReviewItemSnapshotClient,
  resolveProgressSourceConfig,
  type ReviewItemSnapshotClientOptions,
  type ReviewItemSnapshotObservation,
  type ReviewItemSnapshotPageResult,
} from "../index.js";
import { json, raw, startTestOwner, type Handler, type TestOwner } from "./source-test-server.js";

const USER = "00000000-0000-4000-8000-0000000f0001";
const OTHER_USER = "00000000-0000-4000-8000-0000000f0777";
/** An arbitrary SYNTHETIC test credential — never a real secret. */
const SECRET = "synthetic-w4n-progress-pair-credential-0001";
const noDelay = () => Promise.resolve();

const hex = (n: number) => `00000000-0000-4000-8000-${n.toString(16).padStart(12, "0")}`;

/** Item n of a page: due dates strictly ASCENDING with n (the contract's snapshot order). */
function item(n: number, over: Partial<ReviewItemLiveState> = {}): ReviewItemLiveState {
  const date = new Date(Date.UTC(2026, 8, 1) + n * 86_400_000).toISOString().slice(0, 10);
  return {
    userId: USER,
    reviewItemId: hex(0x3000 + n),
    deleted: false,
    refType: "konu",
    topicId: "mat-sayilar",
    wrongAnswerId: null,
    currentStep: 3,
    nextReviewDate: date,
    status: "aktif",
    lapseCount: 1,
    ...over,
  };
}

function page(over: Record<string, unknown> = {}, count = 3) {
  return { userId: USER, streamSequence: 9, reviewItems: Array.from({ length: count }, (_, i) => item(i)), nextCursor: "opaque-next-cursor", ...over };
}

const staleBody = () => new ServiceError({ code: "CONFLICT", statusCode: 409, message: "stale", details: [{ code: "SNAPSHOT_STALE", message: "stale" }] }).toJSON();
const invalidCursorBody = () => createBadRequestError("bad cursor", [{ field: "cursor", code: "INVALID_CURSOR", message: "bad cursor" }]).toJSON();

let owner: TestOwner | undefined;
afterEach(async () => {
  await owner?.close();
  owner = undefined;
});

async function setup(handler: Handler, overrides: Partial<ReviewItemSnapshotClientOptions> = {}) {
  owner = await startTestOwner(handler);
  const client = createReviewItemSnapshotClient({ baseUrl: owner.baseUrl, credential: SECRET, timeoutMs: 2000, maxAttempts: 3, delay: noDelay, ...overrides });
  return { client, owner };
}

/** Each case gets a fresh owner (no socket or request-log leakage between cases). */
async function eachCase(cases: Array<[string, Handler]>, expectOutcome: (r: ReviewItemSnapshotPageResult, name: string, o: TestOwner) => void): Promise<void> {
  for (const [name, handler] of cases) {
    const { client, owner: o } = await setup(handler);
    expectOutcome(await client.fetchReviewItemSnapshotPage({ userId: USER, cursor: "c1" }), name, o);
    await o.close();
    owner = undefined;
  }
}

describe("W4-N review-item snapshot client — a page", () => {
  it("a valid first page is a PAGE carrying W unchanged, the items and the next cursor; one GET names only the learner", async () => {
    const { client, owner: o } = await setup((_r, res) => json(res, 200, page()));
    const r = await client.fetchReviewItemSnapshotPage({ userId: USER });
    expect(r).toEqual({ outcome: "PAGE", userId: USER, streamSequence: 9, reviewItems: page().reviewItems, nextCursor: "opaque-next-cursor" });
    expect(o.requests).toHaveLength(1);
    expect(o.requests[0]).toMatchObject({ method: "GET", path: REVIEW_ITEM_SNAPSHOT_PATH, body: "" });
    expect(REVIEW_ITEM_SNAPSHOT_PATH).toBe("/v1/internal/progress/review-items/snapshot");
    expect([...o.requests[0].query.keys()]).toEqual(["userId"]);
    expect(o.requests[0].headers["x-service-caller"]).toBe("read-api");
    expect(o.requests[0].headers["x-service-auth"]).toBe(SECRET);
    expect(o.requests[0].headers.authorization).toBeUndefined();
  });

  it("is a second route of the SAME Progress destination: built from the Progress settings, it calls the review-item route (never the study-session one)", async () => {
    owner = await startTestOwner((_r, res) => json(res, 200, page({ nextCursor: null }, 0)));
    const progress = resolveProgressSourceConfig({
      PROGRESS_API_BASE_URL: owner.baseUrl,
      READ_API_PROGRESS_SERVICE_SECRET: SECRET,
      READ_API_SOURCE_TIMEOUT_MS: "2000",
      READ_API_SOURCE_MAX_ATTEMPTS: "1",
    });
    const client = createReviewItemSnapshotClient({ ...progress });
    expect(await client.fetchReviewItemSnapshotPage({ userId: USER })).toMatchObject({ outcome: "PAGE" });
    expect(owner.requests.map((r) => r.path)).toEqual(["/v1/internal/progress/review-items/snapshot"]);
    expect(REVIEW_ITEM_SNAPSHOT_PATH).not.toBe(PROGRESS_SNAPSHOT_PATH);
    expect(owner.requests[0].headers["x-service-auth"]).toBe(SECRET);
  });

  it("a learner with no review items is a normal 200 PAGE (no items, W = 0, no cursor)", async () => {
    const { client } = await setup((_r, res) => json(res, 200, { userId: USER, streamSequence: 0, reviewItems: [], nextCursor: null }));
    expect(await client.fetchReviewItemSnapshotPage({ userId: USER })).toEqual({ outcome: "PAGE", userId: USER, streamSequence: 0, reviewItems: [], nextCursor: null });
  });

  it("the cursor is forwarded byte-for-byte, the limit only when supplied, and an upper-case learner is sent canonical", async () => {
    const cursor = "not~base64+/=and a space &amp; ünïcode %41 ?#";
    const { client, owner: o } = await setup((_r, res) => json(res, 200, page({ nextCursor: null }, 1)));
    await client.fetchReviewItemSnapshotPage({ userId: USER.toUpperCase(), cursor, limit: 1 });
    await client.fetchReviewItemSnapshotPage({ userId: USER });
    expect(o.requests[0].query.get("cursor")).toBe(cursor);
    expect(o.requests[0].query.get("limit")).toBe("1");
    expect(o.requests[0].query.get("userId")).toBe(USER);
    expect(o.requests[1].query.has("limit")).toBe(false);
    expect(o.requests[1].query.has("cursor")).toBe(false);
  });

  it("a request that can never be valid is a caller bug: it throws and sends NOTHING (limit 1–200, cursor 1–512, UUID learner)", async () => {
    const { client, owner: o } = await setup((_r, res) => json(res, 200, page()));
    for (const bad of [{ userId: "nope" }, { userId: USER, limit: 0 }, { userId: USER, limit: 201 }, { userId: USER, limit: 1.5 }, { userId: USER, cursor: "" }, { userId: USER, cursor: "c".repeat(513) }]) {
      await expect(client.fetchReviewItemSnapshotPage(bad), JSON.stringify(bad).slice(0, 60)).rejects.toBeInstanceOf(SourceClientUsageError);
    }
    expect(o.requests).toHaveLength(0);
  });
});

describe("W4-N review-item snapshot client — typed and untyped failures", () => {
  it("a typed SNAPSHOT_STALE (409 + CONFLICT + detail) and a typed INVALID_CURSOR (400 + BAD_REQUEST + detail) are returned, each after ONE request", async () => {
    await eachCase(
      [
        ["stale", (_r, res) => json(res, 409, staleBody())],
        ["invalid cursor", (_r, res) => json(res, 400, invalidCursorBody())],
      ],
      (r, name, o) => {
        expect(r, name).toEqual({ outcome: name === "stale" ? "SNAPSHOT_STALE" : "INVALID_CURSOR" });
        expect(o.requests, name).toHaveLength(1);
      },
    );
  });

  it("a generic 409 / 400, a typed envelope under the wrong status, and a 404 are never typed", async () => {
    const reasons: Record<string, string> = {
      "plain 409": "untyped_conflict",
      "plain 400": "untyped_bad_request",
      "stale under 400": "untyped_bad_request",
      "cursor under 409": "untyped_conflict",
      "404": "untyped_not_found",
    };
    await eachCase(
      [
        ["plain 409", (_r, res) => json(res, 409, new ServiceError({ code: "CONFLICT", statusCode: 409, message: "c" }).toJSON())],
        ["plain 400", (_r, res) => json(res, 400, createBadRequestError("limit 1-200 arasında olmalıdır.").toJSON())],
        ["stale under 400", (_r, res) => json(res, 400, staleBody())],
        ["cursor under 409", (_r, res) => json(res, 409, invalidCursorBody())],
        ["404", (_r, res) => json(res, 404, createNotFoundError("Route not found").toJSON())],
      ],
      (r, name) => expect(r, name).toEqual({ outcome: "INVALID_RESPONSE", reason: reasons[name] }),
    );
  });

  it("401 / 403 are AUTH_CONFIG_FAILURE and any other status is unexpected_status — none is retried", async () => {
    await eachCase(
      [
        ["401", (_r, res) => json(res, 401, createForbiddenError("no").toJSON())],
        ["403", (_r, res) => json(res, 403, createForbiddenError("no").toJSON())],
        ["302", (_r, res) => json(res, 302, {}, { location: "http://elsewhere.invalid/" })],
        ["429", (_r, res) => json(res, 429, {})],
        ["501", (_r, res) => json(res, 501, {})],
      ],
      (r, name, o) => {
        if (name === "401" || name === "403") expect(r, name).toEqual({ outcome: "AUTH_CONFIG_FAILURE", status: Number(name) });
        else expect(r, name).toEqual({ outcome: "INVALID_RESPONSE", reason: "unexpected_status" });
        expect(o.requests, name).toHaveLength(1);
      },
    );
  });

  it("a transient 500 is retried within the bound and then a page is returned; exhausted retries are UNAVAILABLE", async () => {
    const ok = await setup((_r, res, nth) => (nth === 1 ? json(res, 500, {}) : json(res, 200, page())));
    expect(await ok.client.fetchReviewItemSnapshotPage({ userId: USER })).toMatchObject({ outcome: "PAGE" });
    expect(ok.owner.requests).toHaveLength(2);
    await ok.owner.close();
    owner = undefined;
    const down = await setup((_r, res) => json(res, 503, {}));
    expect(await down.client.fetchReviewItemSnapshotPage({ userId: USER })).toEqual({ outcome: "UNAVAILABLE", reason: "server_error", attempts: 3 });
  });
});

describe("W4-N review-item snapshot client — what a 200 must be", () => {
  it("malformed / empty bodies and non-contract pages are refused (live items only, closed objects, ranges, cursor)", async () => {
    const first = item(0);
    await eachCase(
      [
        ["not json", (_r, res) => raw(res, 200, "{oops")],
        ["empty", (_r, res) => raw(res, 200, "")],
        ["missing items", (_r, res) => json(res, 200, { userId: USER, streamSequence: 1, nextCursor: null })],
        ["a tombstone", (_r, res) => json(res, 200, page({ reviewItems: [{ userId: USER, reviewItemId: hex(1), deleted: true }] }))],
        ["undeclared field", (_r, res) => json(res, 200, page({ reviewItems: [{ ...first, easeFactor: 2.5 }] }))],
        ["step off the ladder", (_r, res) => json(res, 200, page({ reviewItems: [{ ...first, currentStep: 2 }] }))],
        ["empty refType", (_r, res) => json(res, 200, page({ reviewItems: [{ ...first, refType: "" }] }))],
        ["status over 24", (_r, res) => json(res, 200, page({ reviewItems: [{ ...first, status: "s".repeat(25) }] }))],
        ["negative lapses", (_r, res) => json(res, 200, page({ reviewItems: [{ ...first, lapseCount: -1 }] }))],
        ["not a date", (_r, res) => json(res, 200, page({ reviewItems: [{ ...first, nextReviewDate: "2026-09-01T00:00:00Z" }] }))],
        ["negative watermark", (_r, res) => json(res, 200, page({ streamSequence: -1 }))],
        ["empty cursor", (_r, res) => json(res, 200, page({ nextCursor: "" }))],
        ["over 200 items", (_r, res) => json(res, 200, page({}, 201))],
      ],
      (r, name) => expect(r, name).toEqual({ outcome: "INVALID_RESPONSE", reason: name === "not json" || name === "empty" ? "malformed_body" : "invalid_payload" }),
    );
  });

  it("an owner string the dashboard does not know (refType / status) and an empty topic are still a valid page — nothing is refused for being new", async () => {
    const { client } = await setup((_r, res) => json(res, 200, page({ reviewItems: [item(0, { refType: "gelecek_tur", status: "yeni_durum", topicId: "" })] })));
    expect(await client.fetchReviewItemSnapshotPage({ userId: USER })).toMatchObject({ outcome: "PAGE", reviewItems: [{ refType: "gelecek_tur", status: "yeni_durum", topicId: "" }] });
  });

  it("a page (or any item on it) about ANOTHER learner is user_echo_mismatch", async () => {
    await eachCase(
      [
        ["page", (_r, res) => json(res, 200, page({ userId: OTHER_USER }))],
        ["one item", (_r, res) => json(res, 200, page({ reviewItems: [item(0), item(1, { userId: OTHER_USER })] }))],
      ],
      (r, name) => expect(r, name).toEqual({ outcome: "INVALID_RESPONSE", reason: "user_echo_mismatch" }),
    );
  });

  it("more items than the requested limit is page_size_exceeded", async () => {
    const big = await setup((_r, res) => json(res, 200, page({}, 3)));
    expect(await big.client.fetchReviewItemSnapshotPage({ userId: USER, limit: 2 })).toEqual({ outcome: "INVALID_RESPONSE", reason: "page_size_exceeded" });
  });

  it("the snapshot order is nextReviewDate ASC, then reviewItemId ASC (case-insensitive) — strictly", async () => {
    const day = "2026-09-10";
    const ordered = [
      item(0, { nextReviewDate: "2026-09-09", reviewItemId: hex(9) }),
      item(0, { nextReviewDate: day, reviewItemId: hex(1) }),
      item(0, { nextReviewDate: day, reviewItemId: hex(0xa).toUpperCase() }),
      item(0, { nextReviewDate: day, reviewItemId: hex(0xb) }),
      item(0, { nextReviewDate: "2026-09-11", reviewItemId: hex(2) }),
    ];
    const good = await setup((_r, res) => json(res, 200, page({ reviewItems: ordered })));
    expect(await good.client.fetchReviewItemSnapshotPage({ userId: USER })).toMatchObject({ outcome: "PAGE" });
    await good.owner.close();
    owner = undefined;
    await eachCase(
      [
        ["dates descending", (_r, res) => json(res, 200, page({ reviewItems: [item(1), item(0)] }))],
        ["ids descending on one date", (_r, res) => json(res, 200, page({ reviewItems: [item(0, { nextReviewDate: day, reviewItemId: hex(2) }), item(0, { nextReviewDate: day, reviewItemId: hex(1) })] }))],
        ["same item twice", (_r, res) => json(res, 200, page({ reviewItems: [item(0), item(0)] }))],
        ["same id in another case", (_r, res) => json(res, 200, page({ reviewItems: [item(0), item(0, { reviewItemId: hex(0x3000).toUpperCase() })] }))],
      ],
      (r, name) => expect(r, name).toEqual({ outcome: "INVALID_RESPONSE", reason: "order_violation" }),
    );
  });

  it("the bound is the helper's DEFAULT 1 MiB ceiling, and a contract-worst-case 200-item page (escaped astral strings) fits well under it", async () => {
    expect(REVIEW_ITEM_SNAPSHOT_MAX_RESPONSE_BYTES).toBe(1024 * 1024);
    expect(REVIEW_ITEM_SNAPSHOT_MAX_RESPONSE_BYTES).toBe(MAX_SOURCE_RESPONSE_BYTES_CEILING);
    const astral = (n: number) => "\u{1F4DA}".repeat(n);
    const worst = (n: number): ReviewItemLiveState =>
      item(n, {
        refType: astral(REVIEW_ITEM_TEXT_MAX_LENGTH),
        status: astral(REVIEW_ITEM_TEXT_MAX_LENGTH),
        topicId: astral(REVIEW_ITEM_TOPIC_ID_MAX_LENGTH),
        wrongAnswerId: hex(0xffff),
        currentStep: 30,
        lapseCount: 32767,
        nextReviewDate: `2${String(n).padStart(3, "0")}-12-31`,
      });
    const full = { userId: USER, streamSequence: Number.MAX_SAFE_INTEGER, reviewItems: Array.from({ length: REVIEW_ITEM_SNAPSHOT_MAX_LIMIT }, (_, i) => worst(i)), nextCursor: "c".repeat(512) };
    expect(isReviewItemSnapshotResponse(full)).toBe(true);
    // the owner may escape every astral character as two \uXXXX escapes (12 bytes instead of 4): bound that, too
    const escaped = JSON.stringify(full).replace(/[\u{10000}-\u{10FFFF}]/gu, (c) =>
      Array.from({ length: c.length }, (_, i) => `\\u${c.charCodeAt(i).toString(16).padStart(4, "0")}`).join(""),
    );
    expect(Buffer.byteLength(escaped)).toBeLessThan(REVIEW_ITEM_SNAPSHOT_MAX_RESPONSE_BYTES * 0.6);
    const fits = await setup((_r, res) => raw(res, 200, escaped));
    const r = await fits.client.fetchReviewItemSnapshotPage({ userId: USER });
    expect(r).toMatchObject({ outcome: "PAGE", streamSequence: Number.MAX_SAFE_INTEGER });
    if (r.outcome !== "PAGE") throw new Error("unreachable");
    expect(r.reviewItems).toHaveLength(200);
    expect(r.reviewItems[199].topicId).toBe(astral(128));
    await fits.owner.close();
    owner = undefined;
    const tooBig = await setup((_r, res) => raw(res, 200, JSON.stringify({ ...page({ nextCursor: null }, 1), pad: "p".repeat(REVIEW_ITEM_SNAPSHOT_MAX_RESPONSE_BYTES) })));
    expect(await tooBig.client.fetchReviewItemSnapshotPage({ userId: USER })).toEqual({ outcome: "INVALID_RESPONSE", reason: "malformed_body" });
  });
});

describe("W4-N review-item snapshot client — observation and construction", () => {
  it("every outcome maps to one bounded label; the observation carries no learner, cursor, watermark or credential; a throwing observer changes nothing", async () => {
    const seen: ReviewItemSnapshotObservation[] = [];
    const { client } = await setup((_r, res, nth) => (nth === 1 ? json(res, 200, page()) : json(res, 409, staleBody())), { observer: (o) => seen.push(o) });
    await client.fetchReviewItemSnapshotPage({ userId: USER });
    await client.fetchReviewItemSnapshotPage({ userId: USER, cursor: "secret-cursor" });
    expect(seen).toEqual([
      { owner: "progress", operation: "review_item_snapshot_page", outcome: "page", attempts: 1 },
      { owner: "progress", operation: "review_item_snapshot_page", outcome: "snapshot_stale", attempts: 1 },
    ]);
    const text = JSON.stringify(seen);
    for (const forbidden of [USER, "secret-cursor", SECRET, "opaque-next-cursor"]) expect(text).not.toContain(forbidden);
    await owner!.close();
    owner = undefined;
    const throwing = await setup((_r, res) => json(res, 200, page()), {
      observer: () => {
        throw new Error("observer down");
      },
    });
    expect(await throwing.client.fetchReviewItemSnapshotPage({ userId: USER })).toMatchObject({ outcome: "PAGE" });
  });

  it("rejects an invalid timeout, attempt bound, credential or base URL at construction", () => {
    const base = { baseUrl: "http://127.0.0.1:1", credential: SECRET, timeoutMs: 100, maxAttempts: 1 };
    expect(() => createReviewItemSnapshotClient({ ...base, timeoutMs: 0 })).toThrow(SourceClientUsageError);
    expect(() => createReviewItemSnapshotClient({ ...base, maxAttempts: 0 })).toThrow(SourceClientUsageError);
    expect(() => createReviewItemSnapshotClient({ ...base, credential: "" })).toThrow();
    expect(() => createReviewItemSnapshotClient({ ...base, baseUrl: "not a url" })).toThrow();
  });
});

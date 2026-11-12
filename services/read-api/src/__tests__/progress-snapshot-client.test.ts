/**
 * W4-F — the Read API's Progress snapshot source client: ONE page per call, exercised over REAL `fetch` networking against a
 * loopback `node:http` owner (no real Progress, no mocked fetch). Typed-failure bodies are produced by the real
 * `ServiceError` class so the envelopes cannot drift from what Progress emits; the page shapes are validated by the accepted
 * W4-A runtime guards. Synthetic learners and credentials only.
 */

import { afterEach, describe, expect, it } from "vitest";
import {
  ServiceError,
  createBadRequestError,
  createForbiddenError,
  createNotFoundError,
  isGetStudySessionSnapshotResponse,
  isStudySessionChangedCurriculumKey,
  isStudySessionSnapshotLimit,
} from "@kpss/contracts";

import {
  MAX_SOURCE_RESPONSE_BYTES,
  MAX_SOURCE_RESPONSE_BYTES_CEILING,
  PROGRESS_SNAPSHOT_MAX_RESPONSE_BYTES,
  PROGRESS_SNAPSHOT_PATH,
  SOURCE_CALLER_ID,
  SourceClientUsageError,
  createMigratedBaselineClient,
  createProgressSnapshotClient,
  type ProgressSnapshotClientOptions,
  type ProgressSnapshotObservation,
  type StudySessionSnapshotPageResult,
} from "../index.js";
import { json, raw, startTestOwner, type Handler, type TestOwner } from "./source-test-server.js";

const USER = "00000000-0000-4000-8000-0000000e0001";
const OTHER_USER = "00000000-0000-4000-8000-0000000e0777";
/** An arbitrary SYNTHETIC test credential — never a real secret. */
const SECRET = "synthetic-w4f-progress-pair-credential-0001";

const noDelay = () => Promise.resolve();
const reset: Handler = (req) => {
  req.socket.destroy();
};

// ---------------------------------------------------------------------------------------------------------
// builders
// ---------------------------------------------------------------------------------------------------------

/** Ascending synthetic study-session ids (lower-case canonical UUID text sorts like the UUID). */
const idAt = (i: number) => `00000000-0000-4000-8000-${i.toString(16).padStart(12, "0")}`;

function item(i: number, over: Record<string, unknown> = {}) {
  return {
    studySessionId: idAt(i),
    date: "2026-09-08",
    subjectId: "matematik",
    topicId: "temel-kavramlar",
    questionCount: 10,
    correct: 7,
    wrong: 2,
    blank: 1,
    durationMin: 25,
    ...over,
  };
}

const items = (n: number, from = 1) => Array.from({ length: n }, (_, k) => item(from + k));

/** A copy of `body` without `key`. */
function omit(body: Record<string, unknown>, key: string): Record<string, unknown> {
  const copy = { ...body };
  delete copy[key];
  return copy;
}

function page(over: Record<string, unknown> = {}, itemCount = 3) {
  return { userId: USER, streamSequence: 7, items: items(itemCount), nextCursor: "opaque-next-cursor", ...over };
}

/** The largest contract-valid DEFAULT page: 200 items with the longest curriculum keys and widest numbers, the longest cursor, the largest W. */
function worstCasePage() {
  return {
    userId: USER,
    streamSequence: Number.MAX_SAFE_INTEGER,
    items: Array.from({ length: 200 }, (_, k) => item(k + 1, { subjectId: "a".repeat(128), topicId: "b".repeat(128), questionCount: 32767, correct: 32767, wrong: 32767, blank: 32767, durationMin: 32767 })),
    nextCursor: "c".repeat(512),
  };
}

/** The real Progress envelopes (a `ServiceError` serialised by its own `toJSON`). */
const staleBody = () => new ServiceError({ code: "CONFLICT", statusCode: 409, message: "stale", details: [{ code: "SNAPSHOT_STALE", message: "stale" }] }).toJSON();
const invalidCursorBody = () => createBadRequestError("bad cursor", [{ field: "cursor", code: "INVALID_CURSOR", message: "bad cursor" }]).toJSON();
const plainBadRequest = () => createBadRequestError("limit 1-200 arasında bir tam sayı olmalıdır.").toJSON();
const plainConflict = () => new ServiceError({ code: "CONFLICT", statusCode: 409, message: "conflict" }).toJSON();
const forbiddenBody = () => createForbiddenError("Invalid service authentication credential.").toJSON();
const notFoundBody = () => createNotFoundError("Route not found").toJSON();
const internalBody = () => new ServiceError({ code: "INTERNAL_ERROR", statusCode: 500, message: "boom" }).toJSON();

/** Exactly `size` bytes of valid JSON: the page plus an additive pad field (the tolerant reader ignores it). */
function pageOfExactSize(size: number): string {
  const base = JSON.stringify({ ...page({ nextCursor: null }, 1), pad: "" });
  return JSON.stringify({ ...page({ nextCursor: null }, 1), pad: "p".repeat(size - Buffer.byteLength(base)) });
}

// ---------------------------------------------------------------------------------------------------------
// harness
// ---------------------------------------------------------------------------------------------------------

let owner: TestOwner | undefined;
const extraOwners: TestOwner[] = [];

afterEach(async () => {
  await owner?.close();
  owner = undefined;
  for (const o of extraOwners.splice(0)) await o.close();
});

async function setup(handler: Handler, overrides: Partial<ProgressSnapshotClientOptions> = {}) {
  owner = await startTestOwner(handler);
  const client = createProgressSnapshotClient({ baseUrl: owner.baseUrl, credential: SECRET, timeoutMs: 2000, maxAttempts: 3, delay: noDelay, ...overrides });
  return { client, owner };
}

/** Fresh owner per case (a loop of cases must not leak sockets or request logs between them). */
async function eachCase<T>(cases: Array<[string, Handler]>, run: (client: Awaited<ReturnType<typeof setup>>["client"], name: string, o: TestOwner) => Promise<T>): Promise<void> {
  for (const [name, handler] of cases) {
    const { client, owner: o } = await setup(handler);
    await run(client, name, o);
    await o.close();
    owner = undefined;
  }
}

const outcomeOf = (r: StudySessionSnapshotPageResult) => r.outcome;

// ---------------------------------------------------------------------------------------------------------
describe("W4-F — a page", () => {
  it("T1 a valid FIRST page is a PAGE carrying W unchanged, the items and the next cursor; the request names only the learner", async () => {
    const { client, owner: o } = await setup((_r, res) => json(res, 200, page()));
    const r = await client.fetchStudySessionSnapshotPage({ userId: USER });
    expect(r).toEqual({ outcome: "PAGE", userId: USER, streamSequence: 7, items: items(3), nextCursor: "opaque-next-cursor" });
    expect(o.requests).toHaveLength(1);
    expect([...o.requests[0].query.keys()]).toEqual(["userId"]);
  });

  it("T2 a valid CONTINUATION page (cursor + limit) is a PAGE whose nextCursor is null on the last page", async () => {
    const { client, owner: o } = await setup((_r, res) => json(res, 200, page({ nextCursor: null }, 2)));
    const r = await client.fetchStudySessionSnapshotPage({ userId: USER, cursor: "cursor-from-page-one", limit: 50 });
    expect(r).toMatchObject({ outcome: "PAGE", userId: USER, streamSequence: 7, nextCursor: null });
    expect(o.requests[0].query.get("cursor")).toBe("cursor-from-page-one");
    expect(o.requests[0].query.get("limit")).toBe("50");
  });

  it("T3 an EMPTY snapshot is a normal 200 PAGE (items = [], nextCursor = null, W = 0) — there is no NO_SNAPSHOT state", async () => {
    const { client } = await setup((_r, res) => json(res, 200, { userId: USER, streamSequence: 0, items: [], nextCursor: null }));
    expect(await client.fetchStudySessionSnapshotPage({ userId: USER })).toEqual({ outcome: "PAGE", userId: USER, streamSequence: 0, items: [], nextCursor: null });
  });

  it("a positive and a zero watermark are both returned unchanged, and the largest safe watermark is accepted", async () => {
    for (const w of [0, 1, 7, 123_456_789, Number.MAX_SAFE_INTEGER]) {
      const { client } = await setup((_r, res) => json(res, 200, page({ streamSequence: w })));
      expect(await client.fetchStudySessionSnapshotPage({ userId: USER }), String(w)).toMatchObject({ outcome: "PAGE", streamSequence: w });
      await owner!.close();
      owner = undefined;
    }
  });

  it("is a tolerant reader: an unknown additive field (top level or in an item) is accepted, and a top-level one is never copied into the result", async () => {
    const withExtras = { ...page(), futureTopLevel: "x", items: items(2).map((i) => ({ ...i, futureItemField: 1 })) };
    const { client } = await setup((_r, res) => json(res, 200, withExtras));
    const r = await client.fetchStudySessionSnapshotPage({ userId: USER });
    expect(r.outcome).toBe("PAGE");
    expect(Object.keys(r).sort()).toEqual(["items", "nextCursor", "outcome", "streamSequence", "userId"]);
  });

  it("an upper-case learner id is sent in canonical lower-case and matches its echo", async () => {
    const { client, owner: o } = await setup((_r, res) => json(res, 200, page()));
    const r = await client.fetchStudySessionSnapshotPage({ userId: USER.toUpperCase() });
    expect(o.requests[0].query.get("userId")).toBe(USER);
    expect(r).toMatchObject({ outcome: "PAGE", userId: USER });
  });

  it("T20/T21 sends exactly one GET to the Progress route with the learner as a query parameter, and keeps a base path prefix", async () => {
    const { client, owner: o } = await setup((_r, res) => json(res, 200, page()));
    await client.fetchStudySessionSnapshotPage({ userId: USER });
    const prefixed = createProgressSnapshotClient({ baseUrl: `${o.baseUrl}/gateway/`, credential: SECRET, timeoutMs: 2000, maxAttempts: 1 });
    await prefixed.fetchStudySessionSnapshotPage({ userId: USER });
    expect(PROGRESS_SNAPSHOT_PATH).toBe("/v1/internal/progress/study-sessions/snapshot");
    expect(o.requests[0]).toMatchObject({ method: "GET", path: PROGRESS_SNAPSHOT_PATH, body: "" });
    expect(o.requests[0].query.get("userId")).toBe(USER);
    expect(o.requests[1].path).toBe(`/gateway${PROGRESS_SNAPSHOT_PATH}`);
  });
});

// ---------------------------------------------------------------------------------------------------------
describe("W4-F — request construction: cursor, limit, learner", () => {
  it("T22 the cursor is OPAQUE: it reaches the owner byte-for-byte, however odd (padding, non-base64, spaces, ampersands, unicode, percent signs)", async () => {
    const cursors = ["eyJ2IjoxfQ==", "not~base64+/=and a space &amp; ünïcode %41 ?#", "a".repeat(512), "AAAA", "_-_-", "x"];
    for (const cursor of cursors) {
      const { client, owner: o } = await setup((_r, res) => json(res, 200, page()));
      await client.fetchStudySessionSnapshotPage({ userId: USER, cursor });
      expect(o.requests[0].query.get("cursor"), cursor).toBe(cursor);
      expect([...o.requests[0].query.keys()].sort()).toEqual(["cursor", "userId"]);
      await o.close();
      owner = undefined;
    }
  });

  it("T23/T24 the limit is forwarded ONLY when supplied (as given), and an omitted limit stays omitted — no local default", async () => {
    const { client, owner: o } = await setup((_r, res) => json(res, 200, page()));
    await client.fetchStudySessionSnapshotPage({ userId: USER });
    await client.fetchStudySessionSnapshotPage({ userId: USER, limit: 1 });
    await client.fetchStudySessionSnapshotPage({ userId: USER, limit: 200 });
    expect(o.requests.map((r) => r.query.get("limit"))).toEqual([null, "1", "200"]);
    expect(o.requests[0].query.has("limit")).toBe(false);
  });

  it("T32 no preparationId (or any Preparation key) ever appears in the request: the query holds only userId / cursor / limit", async () => {
    const { client, owner: o } = await setup((_r, res) => json(res, 200, page()));
    await client.fetchStudySessionSnapshotPage({ userId: USER, cursor: "c", limit: 5 });
    await client.fetchStudySessionSnapshotPage({ userId: USER });
    for (const req of o.requests) {
      for (const key of req.query.keys()) expect(["userId", "cursor", "limit"]).toContain(key);
      expect(req.url).not.toMatch(/prepar/i);
      expect(JSON.stringify(req.headers)).not.toMatch(/prepar/i);
    }
  });

  it("a request that can never be valid is a caller bug: it throws and sends NOTHING", async () => {
    const { client, owner: o } = await setup((_r, res) => json(res, 200, page()));
    const bad: Array<Record<string, unknown>> = [
      { userId: "" },
      { userId: "not-a-uuid" },
      { userId: `${USER}${USER}` },
      { userId: USER, cursor: "" },
      { userId: USER, cursor: "c".repeat(513) },
      { userId: USER, limit: 0 },
      { userId: USER, limit: 201 },
      { userId: USER, limit: 1.5 },
      { userId: USER, limit: -1 },
      { userId: USER, limit: Number.NaN },
    ];
    for (const request of bad) {
      await expect(client.fetchStudySessionSnapshotPage(request as never), JSON.stringify(request)).rejects.toBeInstanceOf(SourceClientUsageError);
    }
    expect(o.requests).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------------------------------------
describe("W4-F — the typed owner failures", () => {
  it("T4 a typed SNAPSHOT_STALE (409 + CONFLICT + SNAPSHOT_STALE) is returned to the caller — one request, the cursor never discarded, no restart", async () => {
    const { client, owner: o } = await setup((req, res) => {
      const url = new URL(req.url ?? "/", "http://x.invalid");
      // a stale continuation; a first page WOULD be served — so a hidden restart would be visible as a second request
      if (url.searchParams.has("cursor")) json(res, 409, staleBody());
      else json(res, 200, page());
    });
    expect(await client.fetchStudySessionSnapshotPage({ userId: USER, cursor: "page-two-cursor" })).toEqual({ outcome: "SNAPSHOT_STALE" });
    expect(o.requests).toHaveLength(1);
    expect(o.requests[0].query.get("cursor")).toBe("page-two-cursor");
  });

  it("T5 a typed INVALID_CURSOR (400 + BAD_REQUEST + INVALID_CURSOR) is returned — one request, never discarded, never regenerated", async () => {
    const { client, owner: o } = await setup((_r, res) => json(res, 400, invalidCursorBody()));
    expect(await client.fetchStudySessionSnapshotPage({ userId: USER, cursor: "forged" })).toEqual({ outcome: "INVALID_CURSOR" });
    expect(o.requests).toHaveLength(1);
    expect(o.requests[0].query.get("cursor")).toBe("forged");
  });

  it("T6 a GENERIC 409 is never SNAPSHOT_STALE (plain conflict, wrong detail, wrong envelope code, empty, html)", async () => {
    const cases: Array<[string, Handler]> = [
      ["a plain CONFLICT with no details", (_r, res) => json(res, 409, plainConflict())],
      ["a 409 carrying the INVALID_CURSOR detail", (_r, res) => json(res, 409, new ServiceError({ code: "CONFLICT", statusCode: 409, message: "x", details: [{ code: "INVALID_CURSOR", message: "x" }] }).toJSON())],
      ["the stale detail under the wrong envelope code", (_r, res) => json(res, 409, new ServiceError({ code: "FORBIDDEN", statusCode: 409, message: "x", details: [{ code: "SNAPSHOT_STALE", message: "x" }] }).toJSON())],
      ["the stale detail only in the message", (_r, res) => json(res, 409, { error: { code: "CONFLICT", message: "SNAPSHOT_STALE" } })],
      ["a bare envelope with no error object", (_r, res) => json(res, 409, { code: "CONFLICT", details: [{ code: "SNAPSHOT_STALE" }] })],
      ["an empty body", (_r, res) => raw(res, 409, "")],
      ["an html body", (_r, res) => raw(res, 409, "<html>conflict</html>", "text/html")],
    ];
    await eachCase(cases, async (client, name, o) => {
      expect(await client.fetchStudySessionSnapshotPage({ userId: USER, cursor: "c" }), name).toEqual({ outcome: "INVALID_RESPONSE", reason: "untyped_conflict" });
      expect(o.requests, name).toHaveLength(1);
    });
  });

  it("T7 a GENERIC 400 is never INVALID_CURSOR (Progress's own validation 400s, wrong detail, wrong envelope code, empty, html)", async () => {
    const cases: Array<[string, Handler]> = [
      ["a Progress request-validation 400 (no detail code)", (_r, res) => json(res, 400, plainBadRequest())],
      ["a 400 carrying the SNAPSHOT_STALE detail", (_r, res) => json(res, 400, createBadRequestError("x", [{ field: "cursor", code: "SNAPSHOT_STALE", message: "x" }]).toJSON())],
      ["the invalid-cursor detail under the wrong envelope code", (_r, res) => json(res, 400, new ServiceError({ code: "CONFLICT", statusCode: 400, message: "x", details: [{ code: "INVALID_CURSOR", message: "x" }] }).toJSON())],
      ["the invalid-cursor detail only in the message", (_r, res) => json(res, 400, { error: { code: "BAD_REQUEST", message: "INVALID_CURSOR" } })],
      ["an empty body", (_r, res) => raw(res, 400, "")],
      ["an html body", (_r, res) => raw(res, 400, "<html>bad</html>", "text/html")],
    ];
    await eachCase(cases, async (client, name, o) => {
      expect(await client.fetchStudySessionSnapshotPage({ userId: USER, cursor: "c" }), name).toEqual({ outcome: "INVALID_RESPONSE", reason: "untyped_bad_request" });
      expect(o.requests, name).toHaveLength(1);
    });
  });

  it("a typed envelope under the WRONG HTTP status is not typed: the status is part of the exact combination", async () => {
    const wrongStatus: Array<[string, number, unknown, string]> = [
      ["the stale envelope on a 400", 400, staleBody(), "untyped_bad_request"],
      ["the stale envelope on a 404", 404, staleBody(), "untyped_not_found"],
      ["the stale envelope on a 422", 422, staleBody(), "unexpected_status"],
      ["the invalid-cursor envelope on a 409", 409, invalidCursorBody(), "untyped_conflict"],
      ["the invalid-cursor envelope on a 404", 404, invalidCursorBody(), "untyped_not_found"],
      ["the invalid-cursor envelope on a 422", 422, invalidCursorBody(), "unexpected_status"],
    ];
    await eachCase(
      wrongStatus.map(([name, status, body]): [string, Handler] => [name, (_r, res) => json(res, status, body)]),
      async (client, name) => {
        const expected = wrongStatus.find(([n]) => n === name)![3];
        expect(await client.fetchStudySessionSnapshotPage({ userId: USER, cursor: "c" }), name).toEqual({ outcome: "INVALID_RESPONSE", reason: expected });
      },
    );
  });

  it("a 404 (route absent) is never an empty snapshot and never typed: INVALID_RESPONSE untyped_not_found", async () => {
    await eachCase(
      [
        ["Progress's own not-found envelope", (_r, res) => json(res, 404, notFoundBody())],
        ["an empty body", (_r, res) => raw(res, 404, "")],
      ],
      async (client, name) => {
        expect(await client.fetchStudySessionSnapshotPage({ userId: USER }), name).toEqual({ outcome: "INVALID_RESPONSE", reason: "untyped_not_found" });
      },
    );
  });

  it("T14/T15 401 and 403 are AUTH_CONFIG_FAILURE, are not retried, and never expose the owner's body", async () => {
    for (const [status, body] of [[401, { error: { code: "UNAUTHORIZED", message: "do-not-leak-0xBEEF" } }], [403, forbiddenBody()]] as const) {
      const { client, owner: o } = await setup((_r, res) => json(res, status, body), { maxAttempts: 5 });
      const r = await client.fetchStudySessionSnapshotPage({ userId: USER });
      expect(r).toEqual({ outcome: "AUTH_CONFIG_FAILURE", status });
      expect(JSON.stringify(r)).not.toContain("0xBEEF");
      expect(o.requests, String(status)).toHaveLength(1);
      await o.close();
      owner = undefined;
    }
  });

  it("any other status is INVALID_RESPONSE (unexpected_status): redirects, 422, 429, 501 — and is not retried", async () => {
    for (const status of [301, 302, 405, 415, 422, 429, 501]) {
      const { client, owner: o } = await setup((_r, res) => json(res, status, plainBadRequest()), { maxAttempts: 4 });
      expect(await client.fetchStudySessionSnapshotPage({ userId: USER }), String(status)).toEqual({ outcome: "INVALID_RESPONSE", reason: "unexpected_status" });
      expect(o.requests, String(status)).toHaveLength(1);
      await o.close();
      owner = undefined;
    }
  });
});

// ---------------------------------------------------------------------------------------------------------
describe("W4-F — an untrustworthy 200 is never repaired", () => {
  it("T8 a valid page about a DIFFERENT learner is INVALID_RESPONSE (user_echo_mismatch)", async () => {
    const { client } = await setup((_r, res) => json(res, 200, page({ userId: OTHER_USER })));
    expect(await client.fetchStudySessionSnapshotPage({ userId: USER })).toEqual({ outcome: "INVALID_RESPONSE", reason: "user_echo_mismatch" });
  });

  it("T9 malformed JSON, an empty body and invalid UTF-8 are INVALID_RESPONSE (malformed_body)", async () => {
    await eachCase(
      [
        ["malformed json", (_r, res) => raw(res, 200, "{not json")],
        ["empty", (_r, res) => raw(res, 200, "")],
        ["invalid utf-8", (_r, res) => raw(res, 200, Buffer.from([0x7b, 0xff, 0xfe, 0x7d]))],
      ],
      async (client, name) => {
        expect(await client.fetchStudySessionSnapshotPage({ userId: USER }), name).toEqual({ outcome: "INVALID_RESPONSE", reason: "malformed_body" });
      },
    );
  });

  it("T10 a body that is not the contract's page is INVALID_RESPONSE (invalid_payload): shape, UUIDs, ranges, items, nextCursor, watermark", async () => {
    const bad: Array<[string, unknown]> = [
      ["not an object", [page()]],
      ["null", null],
      ["missing userId", omit(page(), "userId")],
      ["missing streamSequence", omit(page(), "streamSequence")],
      ["missing items", omit(page(), "items")],
      ["missing nextCursor (it must be an explicit string or null)", omit(page(), "nextCursor")],
      ["nextCursor empty", page({ nextCursor: "" })],
      ["nextCursor over 512", page({ nextCursor: "n".repeat(513) })],
      ["nextCursor a number", page({ nextCursor: 5 })],
      ["streamSequence negative", page({ streamSequence: -1 })],
      ["streamSequence fractional", page({ streamSequence: 1.5 })],
      ["streamSequence a string", page({ streamSequence: "7" })],
      ["streamSequence beyond the safe range", page({ streamSequence: Number.MAX_SAFE_INTEGER + 2 })],
      ["items not an array", page({ items: {} })],
      ["an item with a malformed id", page({ items: [item(1, { studySessionId: "not-a-uuid" })] })],
      ["an item with an impossible date", page({ items: [item(1, { date: "2026-02-30" })] })],
      ["an item with an invalid curriculum key", page({ items: [item(1, { subjectId: "Not A Key" })] })],
      ["an item counter out of range", page({ items: [item(1, { questionCount: 32768 })] })],
      ["an item missing durationMin (it must be present, nullable)", page({ items: [omit(item(1), "durationMin")] })],
      ["userId not a UUID", page({ userId: "not-a-uuid" })],
    ];
    await eachCase(bad.map(([name, body]): [string, Handler] => [name, (_r, res) => json(res, 200, body)]), async (client, name) => {
      expect(await client.fetchStudySessionSnapshotPage({ userId: USER }), name).toEqual({ outcome: "INVALID_RESPONSE", reason: "invalid_payload" });
    });
  });

  it("a null durationMin is valid (the contract makes it nullable), and a 2xx other than 200 is not a page", async () => {
    const { client } = await setup((_r, res) => json(res, 200, page({ items: [item(1, { durationMin: null })] })));
    expect((await client.fetchStudySessionSnapshotPage({ userId: USER })).outcome).toBe("PAGE");
    for (const status of [201, 202, 204, 206]) {
      const other = await setup((_r, res) => json(res, status, page()));
      expect(outcomeOf(await other.client.fetchStudySessionSnapshotPage({ userId: USER })), String(status)).toBe("INVALID_RESPONSE");
      await other.owner.close();
    }
  });

  it("in-page invariants the schema cannot express: more items than the limit, and items not strictly ascending, are INVALID_RESPONSE", async () => {
    const overLimit = await setup((_r, res) => json(res, 200, page({ nextCursor: null }, 3)));
    expect(await overLimit.client.fetchStudySessionSnapshotPage({ userId: USER, limit: 2 })).toEqual({ outcome: "INVALID_RESPONSE", reason: "page_size_exceeded" });
    await overLimit.owner.close();
    owner = undefined;

    // an omitted limit means the contract default of 200: 201 items exceed it
    const overDefault = await setup((_r, res) => json(res, 200, page({ nextCursor: null }, 201)));
    expect(await overDefault.client.fetchStudySessionSnapshotPage({ userId: USER })).toEqual({ outcome: "INVALID_RESPONSE", reason: "page_size_exceeded" });
    await overDefault.owner.close();
    owner = undefined;

    for (const [name, list] of [
      ["descending", [item(2), item(1)]],
      ["a duplicate", [item(1), item(1)]],
      ["out of order in the middle", [item(1), item(3), item(2)]],
    ] as const) {
      const c = await setup((_r, res) => json(res, 200, page({ items: list, nextCursor: null })));
      expect(await c.client.fetchStudySessionSnapshotPage({ userId: USER }), name).toEqual({ outcome: "INVALID_RESPONSE", reason: "order_violation" });
      await c.owner.close();
      owner = undefined;
    }
    // exactly the limit, ascending: fine
    const ok = await setup((_r, res) => json(res, 200, page({ nextCursor: null }, 2)));
    expect((await ok.client.fetchStudySessionSnapshotPage({ userId: USER, limit: 2 })).outcome).toBe("PAGE");
  });
});

// ---------------------------------------------------------------------------------------------------------
describe("W4-F — the response bound (a Progress page can exceed the shared 64 KiB default)", () => {
  it("the Progress bound is DERIVED from the contract's maximum: the worst-case valid page exceeds 64 KiB, fits the bound, and the bound is not unbounded", () => {
    // the maxima themselves, proven by the accepted W4-A guards
    expect(isStudySessionChangedCurriculumKey("a".repeat(128))).toBe(true);
    expect(isStudySessionChangedCurriculumKey("a".repeat(129))).toBe(false);
    expect(isStudySessionSnapshotLimit(200)).toBe(true);
    expect(isStudySessionSnapshotLimit(201)).toBe(false);
    const worst = worstCasePage();
    expect(isGetStudySessionSnapshotResponse(worst)).toBe(true);
    expect(isGetStudySessionSnapshotResponse({ ...worst, nextCursor: "c".repeat(513) })).toBe(false);
    expect(isGetStudySessionSnapshotResponse({ ...worst, streamSequence: Number.MAX_SAFE_INTEGER + 1 })).toBe(false);
    expect(isGetStudySessionSnapshotResponse({ ...worst, items: [item(1, { questionCount: 32768 })] })).toBe(false);

    const bytes = Buffer.byteLength(JSON.stringify(worst));
    expect(bytes, "the worst-case valid page must be larger than the shared default").toBeGreaterThan(MAX_SOURCE_RESPONSE_BYTES);
    expect(bytes, "…and must fit the Progress client's own bound").toBeLessThan(PROGRESS_SNAPSHOT_MAX_RESPONSE_BYTES);
    expect(PROGRESS_SNAPSHOT_MAX_RESPONSE_BYTES, "…which is the smallest simple ceiling, not an open-ended one").toBeLessThanOrEqual(2 * bytes);
    expect(PROGRESS_SNAPSHOT_MAX_RESPONSE_BYTES).toBeLessThanOrEqual(MAX_SOURCE_RESPONSE_BYTES_CEILING);
  });

  it("T11 a contract-valid worst-case 200-item page (well over 64 KiB) is a PAGE", async () => {
    const body = JSON.stringify(worstCasePage());
    expect(Buffer.byteLength(body)).toBeGreaterThan(MAX_SOURCE_RESPONSE_BYTES);
    const { client } = await setup((_r, res) => raw(res, 200, body));
    const r = await client.fetchStudySessionSnapshotPage({ userId: USER });
    expect(r.outcome).toBe("PAGE");
    if (r.outcome === "PAGE") {
      expect(r.items).toHaveLength(200);
      expect(r.streamSequence).toBe(Number.MAX_SAFE_INTEGER);
      expect(r.nextCursor).toBe("c".repeat(512));
    }
  });

  it("T12 a body above the Progress bound fails closed (malformed_body); a body of EXACTLY the bound is accepted", async () => {
    const exact = pageOfExactSize(PROGRESS_SNAPSHOT_MAX_RESPONSE_BYTES);
    const over = pageOfExactSize(PROGRESS_SNAPSHOT_MAX_RESPONSE_BYTES + 1);
    expect(Buffer.byteLength(exact)).toBe(PROGRESS_SNAPSHOT_MAX_RESPONSE_BYTES);
    expect(Buffer.byteLength(over)).toBe(PROGRESS_SNAPSHOT_MAX_RESPONSE_BYTES + 1);
    const a = await setup((_r, res) => raw(res, 200, exact));
    expect((await a.client.fetchStudySessionSnapshotPage({ userId: USER })).outcome).toBe("PAGE");
    await a.owner.close();
    owner = undefined;
    const b = await setup((_r, res) => raw(res, 200, over));
    expect(await b.client.fetchStudySessionSnapshotPage({ userId: USER })).toEqual({ outcome: "INVALID_RESPONSE", reason: "malformed_body" });
  });

  it("T13 the Preparation client KEEPS the original 64 KiB default: exactly 64 KiB is accepted, one byte more fails closed", async () => {
    expect(MAX_SOURCE_RESPONSE_BYTES).toBe(64 * 1024);
    const success = { userId: USER, preparationId: "00000000-0000-4000-8000-0000000f0001", origin: "migration_baseline" };
    const sized = (size: number) => {
      const base = JSON.stringify({ ...success, pad: "" });
      return JSON.stringify({ ...success, pad: "p".repeat(size - Buffer.byteLength(base)) });
    };
    for (const [size, expected] of [[MAX_SOURCE_RESPONSE_BYTES, "SUCCESS"], [MAX_SOURCE_RESPONSE_BYTES + 1, "INVALID_RESPONSE"]] as const) {
      const o = await startTestOwner((_r, res) => raw(res, 200, sized(size)));
      extraOwners.push(o);
      const client = createMigratedBaselineClient({ baseUrl: o.baseUrl, credential: SECRET, timeoutMs: 2000, maxAttempts: 1 });
      expect((await client.resolveMigratedBaseline(USER)).outcome, String(size)).toBe(expected);
    }
  });
});

// ---------------------------------------------------------------------------------------------------------
describe("W4-F — timeout and bounded retry (transport only, never logical)", () => {
  it("T16 a transient 500 followed by a valid page succeeds after the bounded retry", async () => {
    const seen: ProgressSnapshotObservation[] = [];
    const { client, owner: o } = await setup((_r, res, nth) => (nth === 1 ? json(res, 500, internalBody()) : json(res, 200, page())), { observer: (e) => seen.push(e) });
    expect(outcomeOf(await client.fetchStudySessionSnapshotPage({ userId: USER }))).toBe("PAGE");
    expect(o.requests).toHaveLength(2);
    expect(seen).toEqual([{ owner: "progress", operation: "study_session_snapshot_page", outcome: "page", attempts: 2 }]);
  });

  it.each([500, 502, 503, 504])("T17 a persistent %i is UNAVAILABLE after EXACTLY the configured attempts", async (status) => {
    for (const maxAttempts of [1, 2, 4]) {
      const { client, owner: o } = await setup((_r, res) => json(res, status, internalBody()), { maxAttempts });
      expect(await client.fetchStudySessionSnapshotPage({ userId: USER })).toEqual({ outcome: "UNAVAILABLE", reason: "server_error", attempts: maxAttempts });
      expect(o.requests, `maxAttempts=${maxAttempts}`).toHaveLength(maxAttempts);
      await o.close();
      owner = undefined;
    }
  });

  it("a network failure is retried within the bound, then UNAVAILABLE (network); one that recovers is a PAGE", async () => {
    const dead = await setup(reset, { maxAttempts: 3 });
    expect(await dead.client.fetchStudySessionSnapshotPage({ userId: USER })).toEqual({ outcome: "UNAVAILABLE", reason: "network", attempts: 3 });
    expect(dead.owner.requests).toHaveLength(3);
    await dead.owner.close();
    owner = undefined;
    const flaky = await setup((req, res, nth) => {
      if (nth === 1) req.socket.destroy();
      else json(res, 200, page());
    });
    expect(outcomeOf(await flaky.client.fetchStudySessionSnapshotPage({ userId: USER }))).toBe("PAGE");
    expect(flaky.owner.requests).toHaveLength(2);
  });

  it("T18 an owner that never answers hits the deadline each attempt, then UNAVAILABLE (timeout)", async () => {
    // 300 ms, not 40: under a loaded full-suite run a 40 ms deadline can fire before the test owner has even
    // accepted the second request, so the client reports 2 attempts while the owner logged only 1.
    const { client, owner: o } = await setup(() => undefined, { timeoutMs: 300, maxAttempts: 2 });
    expect(await client.fetchStudySessionSnapshotPage({ userId: USER })).toEqual({ outcome: "UNAVAILABLE", reason: "timeout", attempts: 2 });
    expect(o.requests).toHaveLength(2);
  });

  it("T19 no definitive owner answer is repeated: 400 / 401 / 403 / 404 / 409 — typed or generic — each cost exactly ONE request", async () => {
    const answers: Array<[number, unknown]> = [
      [400, plainBadRequest()],
      [400, invalidCursorBody()],
      [401, { error: { code: "UNAUTHORIZED" } }],
      [403, forbiddenBody()],
      [404, notFoundBody()],
      [409, plainConflict()],
      [409, staleBody()],
    ];
    for (const [status, body] of answers) {
      const { client, owner: o } = await setup((_r, res) => json(res, status, body), { maxAttempts: 4 });
      await client.fetchStudySessionSnapshotPage({ userId: USER, cursor: "c" });
      expect(o.requests, `status ${status}`).toHaveLength(1);
      await o.close();
      owner = undefined;
    }
  });

  it("the retry delay is injected, called once before each RETRY and never before the first attempt", async () => {
    const retries: number[] = [];
    const { client } = await setup((_r, res) => json(res, 503, internalBody()), {
      maxAttempts: 4,
      delay: (retry) => {
        retries.push(retry);
        return Promise.resolve();
      },
    });
    await client.fetchStudySessionSnapshotPage({ userId: USER });
    expect(retries).toEqual([1, 2, 3]);
  });

  it("T30 never follows a redirect: the workload credential must not travel to another host", async () => {
    const elsewhere = await startTestOwner((_r, res) => json(res, 200, page()));
    extraOwners.push(elsewhere);
    const { client, owner: o } = await setup((_r, res) => {
      res.writeHead(302, { location: `${elsewhere.baseUrl}${PROGRESS_SNAPSHOT_PATH}?userId=${USER}` });
      res.end();
    });
    expect(await client.fetchStudySessionSnapshotPage({ userId: USER })).toEqual({ outcome: "INVALID_RESPONSE", reason: "unexpected_status" });
    expect(o.requests).toHaveLength(1);
    expect(elsewhere.requests).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------------------------------------
describe("W4-F — workload identity, headers, lineage", () => {
  it("T25/T26 sends the fixed caller read-api and exactly the destination credential it was built with", async () => {
    const { client, owner: o } = await setup((_r, res) => json(res, 200, page()));
    await client.fetchStudySessionSnapshotPage({ userId: USER });
    expect(SOURCE_CALLER_ID).toBe("read-api");
    expect(o.requests[0].headers["x-service-caller"]).toBe("read-api");
    expect(o.requests[0].headers["x-service-auth"]).toBe(SECRET);
  });

  it("T27 sends NO end-user identity: no Authorization, cookie, x-user-id or forwarding header — and no other custom header", async () => {
    const { client, owner: o } = await setup((_r, res) => json(res, 200, page()));
    await client.fetchStudySessionSnapshotPage({ userId: USER, context: { requestId: "req-1", correlationId: "corr-1" } });
    const names = Object.keys(o.requests[0].headers);
    for (const forbidden of ["authorization", "cookie", "x-user-id", "x-userid", "x-supabase-auth", "apikey", "x-forwarded-for", "x-forwarded-user", "proxy-authorization"]) {
      expect(names, forbidden).not.toContain(forbidden);
    }
    expect(names.filter((n) => n.startsWith("x-")).sort()).toEqual(["x-correlation-id", "x-request-id", "x-service-auth", "x-service-caller"]);
  });

  it("T31 forwards the supplied lineage context and ONLY valid values; nothing is synthesised", async () => {
    const traceparent = "00-0af7651916cd43dd8448eb211c80319c-b7ad6b7169203331-01";
    const { client, owner: o } = await setup((_r, res) => json(res, 200, page()));
    await client.fetchStudySessionSnapshotPage({ userId: USER, context: { requestId: "req-1", correlationId: "corr-1", causationId: "cause-1", traceparent, tracestate: "vendor=opaque" } });
    await client.fetchStudySessionSnapshotPage({ userId: USER, context: { requestId: "bad id with spaces!", correlationId: "x".repeat(65), traceparent: "garbage", tracestate: "vendor=opaque" } });
    await client.fetchStudySessionSnapshotPage({ userId: USER });
    const h = o.requests[0].headers;
    expect([h["x-request-id"], h["x-correlation-id"], h["x-causation-id"], h.traceparent, h.tracestate]).toEqual(["req-1", "corr-1", "cause-1", traceparent, "vendor=opaque"]);
    for (const req of o.requests.slice(1)) {
      for (const name of ["x-request-id", "x-correlation-id", "x-causation-id", "traceparent", "tracestate"]) expect(req.headers[name], name).toBeUndefined();
    }
  });

  it("the credential never appears in any outcome, observation or thrown error — even when the owner reflects it", async () => {
    const seen: ProgressSnapshotObservation[] = [];
    const reflect = (status: number): Handler => (req, res) => json(res, status, { reflected: req.headers["x-service-auth"], ...internalBody() });
    const cases: Handler[] = [reflect(500), reflect(403), reflect(400), reflect(409), reflect(404), reset];
    const outputs: string[] = [];
    for (const handler of cases) {
      const { client } = await setup(handler, { maxAttempts: 2, observer: (e) => seen.push(e) });
      outputs.push(JSON.stringify(await client.fetchStudySessionSnapshotPage({ userId: USER, cursor: "c" })));
      await owner!.close();
      owner = undefined;
    }
    outputs.push(JSON.stringify(seen));
    for (const text of outputs) expect(text).not.toContain(SECRET);

    let thrown = "";
    try {
      createProgressSnapshotClient({ baseUrl: "http://127.0.0.1:1", credential: "", timeoutMs: 10, maxAttempts: 1 });
    } catch (e) {
      thrown = `${(e as Error).name}: ${(e as Error).message}`;
    }
    expect(thrown).not.toBe("");
    expect(thrown).not.toContain(SECRET);
  });
});

// ---------------------------------------------------------------------------------------------------------
describe("W4-F — observation is bounded", () => {
  it("every outcome maps to one bounded label; the observation carries no learner id, cursor, watermark or credential", async () => {
    const plan: Array<[Handler, string]> = [
      [(_r, res) => json(res, 200, page()), "page"],
      [(_r, res) => json(res, 409, staleBody()), "snapshot_stale"],
      [(_r, res) => json(res, 400, invalidCursorBody()), "invalid_cursor"],
      [(_r, res) => json(res, 403, forbiddenBody()), "auth_config_failure"],
      [(_r, res) => json(res, 404, notFoundBody()), "invalid_response"],
      [(_r, res) => json(res, 500, internalBody()), "unavailable"],
    ];
    const seen: ProgressSnapshotObservation[] = [];
    for (const [handler, label] of plan) {
      const { client } = await setup(handler, { maxAttempts: 1, observer: (e) => seen.push(e) });
      await client.fetchStudySessionSnapshotPage({ userId: USER, cursor: "a-cursor-value", limit: 9 });
      expect(seen.at(-1)?.outcome, label).toBe(label);
      await owner!.close();
      owner = undefined;
    }
    for (const e of seen) {
      expect(Object.keys(e).sort()).toEqual(["attempts", "operation", "outcome", "owner"]);
      expect(e).toMatchObject({ owner: "progress", operation: "study_session_snapshot_page" });
    }
    const text = JSON.stringify(seen);
    // the cursor VALUE, the learner and the credential never appear (the bounded label `invalid_cursor` is the only place the word occurs)
    for (const secret of [USER, SECRET, "a-cursor-value", "userId", "streamSequence"]) expect(text).not.toContain(secret);
  });

  it("an observer that throws never changes the outcome", async () => {
    const { client } = await setup((_r, res) => json(res, 200, page()), {
      observer: () => {
        throw new Error("observer exploded");
      },
    });
    expect(outcomeOf(await client.fetchStudySessionSnapshotPage({ userId: USER }))).toBe("PAGE");
  });
});

describe("W4-F — construction fails closed", () => {
  const base = { baseUrl: "http://127.0.0.1:1", credential: SECRET, timeoutMs: 100, maxAttempts: 2 };

  it("rejects an invalid timeout, attempt bound, credential or base URL", () => {
    for (const timeoutMs of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => createProgressSnapshotClient({ ...base, timeoutMs }), `timeout ${timeoutMs}`).toThrow(SourceClientUsageError);
    }
    for (const maxAttempts of [0, -2, 1.5, Number.NaN]) {
      expect(() => createProgressSnapshotClient({ ...base, maxAttempts }), `attempts ${maxAttempts}`).toThrow(SourceClientUsageError);
    }
    expect(() => createProgressSnapshotClient({ ...base, credential: "" })).toThrow();
    expect(() => createProgressSnapshotClient({ ...base, baseUrl: "not a url" })).toThrow();
  });
});

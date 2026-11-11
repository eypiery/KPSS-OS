/**
 * W4-N — the Read API's Analytics insight snapshot source client: ONE page per call, over REAL `fetch` networking against a
 * loopback `node:http` owner (no real Analytics API, no mocked fetch). Typed-failure bodies come from the real `ServiceError`
 * class so the envelopes cannot drift; pages are validated by the accepted strict W4-N guards. The shared transport (retry,
 * deadline, redirects, lineage) is covered in depth by the W4-D / W4-F suites; this suite covers every outcome and the
 * insight page invariants (closed states, snapshot order, the display-text bound), proportionately. Synthetic learners and
 * credentials only.
 */

import { afterEach, describe, expect, it } from "vitest";
import {
  INSIGHT_BODY_MAX_LENGTH,
  INSIGHT_KEY_MAX_LENGTH,
  INSIGHT_SNAPSHOT_MAX_LIMIT,
  INSIGHT_TITLE_MAX_LENGTH,
  ServiceError,
  createBadRequestError,
  createForbiddenError,
  createNotFoundError,
  isInsightSnapshotResponse,
  type InsightLiveState,
} from "@kpss/contracts";

import {
  INSIGHTS_SNAPSHOT_MAX_RESPONSE_BYTES,
  INSIGHTS_SNAPSHOT_PATH,
  MAX_SOURCE_RESPONSE_BYTES_CEILING,
  MAX_SOURCE_RESPONSE_BYTES_EXTENDED_CEILING,
  SourceClientUsageError,
  createInsightsSnapshotClient,
  type InsightsSnapshotClientOptions,
  type InsightsSnapshotObservation,
  type InsightsSnapshotPageResult,
} from "../index.js";
import { json, raw, startTestOwner, type Handler, type TestOwner } from "./source-test-server.js";

const USER = "00000000-0000-4000-8000-0000000a0001";
const OTHER_USER = "00000000-0000-4000-8000-0000000a0777";
/** An arbitrary SYNTHETIC test credential — never a real secret. */
const SECRET = "synthetic-w4n-analytics-pair-credential-0001";
const noDelay = () => Promise.resolve();

const hex = (n: number) => `00000000-0000-4000-8000-${n.toString(16).padStart(12, "0")}`;

/** Insight n of a page: createdAt strictly DESCENDING with n (the contract's snapshot order). */
function insight(n: number, over: Partial<InsightLiveState> = {}): InsightLiveState {
  const createdAt = new Date(Date.UTC(2026, 8, 30, 10) - n * 3_600_000).toISOString().replace(".000Z", ".123456Z");
  return {
    userId: USER,
    insightId: hex(0x4000 + n),
    deleted: false,
    type: "tekrar_birikimi",
    severity: "uyari",
    status: "aktif",
    title: "Tekrar birikiyor",
    body: "Bugün 14 tekrar bekliyor.",
    subjectId: null,
    topicId: null,
    createdAt,
    ...over,
  };
}

function page(over: Record<string, unknown> = {}, count = 3) {
  return { userId: USER, streamSequence: 9, insights: Array.from({ length: count }, (_, i) => insight(i)), nextCursor: "opaque-next-cursor", ...over };
}

const staleBody = () => new ServiceError({ code: "CONFLICT", statusCode: 409, message: "stale", details: [{ code: "SNAPSHOT_STALE", message: "stale" }] }).toJSON();
const invalidCursorBody = () => createBadRequestError("bad cursor", [{ field: "cursor", code: "INVALID_CURSOR", message: "bad cursor" }]).toJSON();

let owner: TestOwner | undefined;
afterEach(async () => {
  await owner?.close();
  owner = undefined;
});

async function setup(handler: Handler, overrides: Partial<InsightsSnapshotClientOptions> = {}) {
  owner = await startTestOwner(handler);
  const client = createInsightsSnapshotClient({ baseUrl: owner.baseUrl, credential: SECRET, timeoutMs: 2000, maxAttempts: 3, delay: noDelay, ...overrides });
  return { client, owner };
}

/** Each case gets a fresh owner (no socket or request-log leakage between cases). */
async function eachCase(cases: Array<[string, Handler]>, expectOutcome: (r: InsightsSnapshotPageResult, name: string, o: TestOwner) => void): Promise<void> {
  for (const [name, handler] of cases) {
    const { client, owner: o } = await setup(handler);
    expectOutcome(await client.fetchInsightSnapshotPage({ userId: USER, cursor: "c1" }), name, o);
    await o.close();
    owner = undefined;
  }
}

describe("W4-N insight snapshot client — a page", () => {
  it("a valid first page is a PAGE carrying W unchanged, the insights and the next cursor; one GET names only the learner", async () => {
    const { client, owner: o } = await setup((_r, res) => json(res, 200, page()));
    const r = await client.fetchInsightSnapshotPage({ userId: USER });
    expect(r).toEqual({ outcome: "PAGE", userId: USER, streamSequence: 9, insights: page().insights, nextCursor: "opaque-next-cursor" });
    expect(o.requests).toHaveLength(1);
    expect(o.requests[0]).toMatchObject({ method: "GET", path: INSIGHTS_SNAPSHOT_PATH, body: "" });
    expect(INSIGHTS_SNAPSHOT_PATH).toBe("/v1/internal/insights/snapshot");
    expect([...o.requests[0].query.keys()]).toEqual(["userId"]);
    expect(o.requests[0].headers["x-service-caller"]).toBe("read-api");
    expect(o.requests[0].headers["x-service-auth"]).toBe(SECRET);
    expect(o.requests[0].headers.authorization).toBeUndefined();
  });

  it("a learner with no insights is a normal 200 PAGE (no insights, W = 0, no cursor); every status is a valid page", async () => {
    const empty = await setup((_r, res) => json(res, 200, { userId: USER, streamSequence: 0, insights: [], nextCursor: null }));
    expect(await empty.client.fetchInsightSnapshotPage({ userId: USER })).toEqual({ outcome: "PAGE", userId: USER, streamSequence: 0, insights: [], nextCursor: null });
    await empty.owner.close();
    owner = undefined;
    const statuses = ["aktif", "okundu", "cozuldu", "arsiv"] as const;
    const all = await setup((_r, res) => json(res, 200, page({ insights: statuses.map((status, i) => insight(i, { status })) })));
    expect(await all.client.fetchInsightSnapshotPage({ userId: USER })).toMatchObject({ outcome: "PAGE", insights: statuses.map((status) => ({ status })) });
  });

  it("the cursor is forwarded byte-for-byte, the limit only when supplied, and an upper-case learner is sent canonical", async () => {
    const cursor = "not~base64+/=and a space &amp; ünïcode %41 ?#";
    const { client, owner: o } = await setup((_r, res) => json(res, 200, page({ nextCursor: null }, 1)));
    await client.fetchInsightSnapshotPage({ userId: USER.toUpperCase(), cursor, limit: 1 });
    await client.fetchInsightSnapshotPage({ userId: USER });
    expect(o.requests[0].query.get("cursor")).toBe(cursor);
    expect(o.requests[0].query.get("limit")).toBe("1");
    expect(o.requests[0].query.get("userId")).toBe(USER);
    expect(o.requests[1].query.has("limit")).toBe(false);
    expect(o.requests[1].query.has("cursor")).toBe(false);
  });

  it("a request that can never be valid is a caller bug: it throws and sends NOTHING (limit 1–100, cursor 1–512, UUID learner)", async () => {
    const { client, owner: o } = await setup((_r, res) => json(res, 200, page()));
    for (const bad of [{ userId: "nope" }, { userId: USER, limit: 0 }, { userId: USER, limit: 101 }, { userId: USER, limit: 1.5 }, { userId: USER, cursor: "" }, { userId: USER, cursor: "c".repeat(513) }]) {
      await expect(client.fetchInsightSnapshotPage(bad), JSON.stringify(bad).slice(0, 60)).rejects.toBeInstanceOf(SourceClientUsageError);
    }
    expect(o.requests).toHaveLength(0);
  });
});

describe("W4-N insight snapshot client — typed and untyped failures", () => {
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
        ["plain 400", (_r, res) => json(res, 400, createBadRequestError("limit 1-100 arasında olmalıdır.").toJSON())],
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
    expect(await ok.client.fetchInsightSnapshotPage({ userId: USER })).toMatchObject({ outcome: "PAGE" });
    expect(ok.owner.requests).toHaveLength(2);
    await ok.owner.close();
    owner = undefined;
    const down = await setup((_r, res) => json(res, 503, {}));
    expect(await down.client.fetchInsightSnapshotPage({ userId: USER })).toEqual({ outcome: "UNAVAILABLE", reason: "server_error", attempts: 3 });
  });
});

describe("W4-N insight snapshot client — what a 200 must be", () => {
  it("malformed / empty bodies and non-contract pages are refused (closed states, enums, text bounds, keys, timestamps, cursor)", async () => {
    const first = insight(0);
    await eachCase(
      [
        ["not json", (_r, res) => raw(res, 200, "{oops")],
        ["empty", (_r, res) => raw(res, 200, "")],
        ["missing insights", (_r, res) => json(res, 200, { userId: USER, streamSequence: 1, nextCursor: null })],
        ["a tombstone shape", (_r, res) => json(res, 200, page({ insights: [{ userId: USER, insightId: hex(1), deleted: true }] }))],
        ["undeclared field", (_r, res) => json(res, 200, page({ insights: [{ ...first, ruleKey: "r" }] }))],
        ["unknown type", (_r, res) => json(res, 200, page({ insights: [{ ...first, type: "baska" }] }))],
        ["unknown severity", (_r, res) => json(res, 200, page({ insights: [{ ...first, severity: "orta" }] }))],
        ["unknown status", (_r, res) => json(res, 200, page({ insights: [{ ...first, status: "silindi" }] }))],
        ["empty title", (_r, res) => json(res, 200, page({ insights: [{ ...first, title: "" }] }))],
        ["body over 2000", (_r, res) => json(res, 200, page({ insights: [{ ...first, body: "b".repeat(2001) }] }))],
        ["key over 128", (_r, res) => json(res, 200, page({ insights: [{ ...first, subjectId: "s".repeat(129) }] }))],
        ["offset createdAt", (_r, res) => json(res, 200, page({ insights: [{ ...first, createdAt: "2026-09-30T10:00:00+03:00" }] }))],
        ["negative watermark", (_r, res) => json(res, 200, page({ streamSequence: -1 }))],
        ["empty cursor", (_r, res) => json(res, 200, page({ nextCursor: "" }))],
        ["over 100 insights", (_r, res) => json(res, 200, page({}, 101))],
      ],
      (r, name) => expect(r, name).toEqual({ outcome: "INVALID_RESPONSE", reason: name === "not json" || name === "empty" ? "malformed_body" : "invalid_payload" }),
    );
  });

  it("a page (or any insight on it) about ANOTHER learner is user_echo_mismatch", async () => {
    await eachCase(
      [
        ["page", (_r, res) => json(res, 200, page({ userId: OTHER_USER }))],
        ["one insight", (_r, res) => json(res, 200, page({ insights: [insight(0), insight(1, { userId: OTHER_USER })] }))],
      ],
      (r, name) => expect(r, name).toEqual({ outcome: "INVALID_RESPONSE", reason: "user_echo_mismatch" }),
    );
  });

  it("more insights than the requested limit is page_size_exceeded", async () => {
    const big = await setup((_r, res) => json(res, 200, page({}, 3)));
    expect(await big.client.fetchInsightSnapshotPage({ userId: USER, limit: 2 })).toEqual({ outcome: "INVALID_RESPONSE", reason: "page_size_exceeded" });
  });

  it("the snapshot order is createdAt DESC (as an instant, whatever the fraction digits), then insightId ASC — strictly", async () => {
    const at = (createdAt: string, insightId: string) => insight(0, { createdAt, insightId });
    // `…:00.5Z` is LATER than `…:00Z` (raw text order says otherwise); the same instant spelled differently → insightId ascending
    const ordered = [
      at("2026-09-11T00:00:00Z", hex(7)),
      at("2026-09-10T10:00:00.5Z", hex(9)),
      at("2026-09-10T10:00:00Z", hex(1)),
      at("2026-09-10T10:00:00.000000Z", hex(2)),
      at("2026-09-09T23:59:59.999999Z", hex(3)),
    ];
    const good = await setup((_r, res) => json(res, 200, page({ insights: ordered })));
    expect(await good.client.fetchInsightSnapshotPage({ userId: USER })).toMatchObject({ outcome: "PAGE" });
    await good.owner.close();
    owner = undefined;
    await eachCase(
      [
        ["createdAt ascending", (_r, res) => json(res, 200, page({ insights: [insight(1), insight(0)] }))],
        ["earlier fraction first", (_r, res) => json(res, 200, page({ insights: [at("2026-09-10T10:00:00Z", hex(1)), at("2026-09-10T10:00:00.5Z", hex(2))] }))],
        ["insightId descending", (_r, res) => json(res, 200, page({ insights: [at("2026-09-10T10:00:00Z", hex(2)), at("2026-09-10T10:00:00.0Z", hex(1))] }))],
        ["same insight twice", (_r, res) => json(res, 200, page({ insights: [insight(0), insight(0)] }))],
      ],
      (r, name) => expect(r, name).toEqual({ outcome: "INVALID_RESPONSE", reason: "order_violation" }),
    );
  });

  it("the bound is the helper's 8 MiB wider ceiling: a contract-worst-case 100-insight page (escaped astral display text) exceeds 1 MiB and fits under it", async () => {
    expect(INSIGHTS_SNAPSHOT_MAX_RESPONSE_BYTES).toBe(8 * 1024 * 1024);
    expect(INSIGHTS_SNAPSHOT_MAX_RESPONSE_BYTES).toBe(MAX_SOURCE_RESPONSE_BYTES_EXTENDED_CEILING);
    const astral = (n: number) => "\u{1F4DA}".repeat(n);
    const worst = (n: number): InsightLiveState =>
      insight(n, {
        type: "devir_tikanmasi",
        severity: "kritik",
        status: "cozuldu",
        title: astral(INSIGHT_TITLE_MAX_LENGTH),
        body: astral(INSIGHT_BODY_MAX_LENGTH),
        subjectId: astral(INSIGHT_KEY_MAX_LENGTH),
        topicId: astral(INSIGHT_KEY_MAX_LENGTH),
      });
    const full = { userId: USER, streamSequence: Number.MAX_SAFE_INTEGER, insights: Array.from({ length: INSIGHT_SNAPSHOT_MAX_LIMIT }, (_, i) => worst(i)), nextCursor: "c".repeat(512) };
    expect(isInsightSnapshotResponse(full)).toBe(true);
    // the owner may escape every astral character as two \uXXXX escapes (12 bytes instead of 4): bound that, too
    const escaped = JSON.stringify(full).replace(/[\u{10000}-\u{10FFFF}]/gu, (c) =>
      Array.from({ length: c.length }, (_, i) => `\\u${c.charCodeAt(i).toString(16).padStart(4, "0")}`).join(""),
    );
    expect(Buffer.byteLength(escaped)).toBeGreaterThan(MAX_SOURCE_RESPONSE_BYTES_CEILING); // the default 1 MiB bound would refuse it
    expect(Buffer.byteLength(escaped)).toBeLessThan(INSIGHTS_SNAPSHOT_MAX_RESPONSE_BYTES * 0.5);
    const fits = await setup((_r, res) => raw(res, 200, escaped));
    const r = await fits.client.fetchInsightSnapshotPage({ userId: USER });
    expect(r).toMatchObject({ outcome: "PAGE", streamSequence: Number.MAX_SAFE_INTEGER });
    if (r.outcome !== "PAGE") throw new Error("unreachable");
    expect(r.insights).toHaveLength(100);
    expect(r.insights[99].body).toBe(astral(2000));
    await fits.owner.close();
    owner = undefined;
    const tooBig = await setup((_r, res) => raw(res, 200, JSON.stringify({ ...page({ nextCursor: null }, 1), pad: "p".repeat(INSIGHTS_SNAPSHOT_MAX_RESPONSE_BYTES) })));
    expect(await tooBig.client.fetchInsightSnapshotPage({ userId: USER })).toEqual({ outcome: "INVALID_RESPONSE", reason: "malformed_body" });
  });
});

describe("W4-N insight snapshot client — observation and construction", () => {
  it("every outcome maps to one bounded label; the observation carries no learner, cursor, watermark or credential; a throwing observer changes nothing", async () => {
    const seen: InsightsSnapshotObservation[] = [];
    const { client } = await setup((_r, res, nth) => (nth === 1 ? json(res, 200, page()) : json(res, 409, staleBody())), { observer: (o) => seen.push(o) });
    await client.fetchInsightSnapshotPage({ userId: USER });
    await client.fetchInsightSnapshotPage({ userId: USER, cursor: "secret-cursor" });
    expect(seen).toEqual([
      { owner: "analytics", operation: "insight_snapshot_page", outcome: "page", attempts: 1 },
      { owner: "analytics", operation: "insight_snapshot_page", outcome: "snapshot_stale", attempts: 1 },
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
    expect(await throwing.client.fetchInsightSnapshotPage({ userId: USER })).toMatchObject({ outcome: "PAGE" });
  });

  it("rejects an invalid timeout, attempt bound, credential or base URL at construction", () => {
    const base = { baseUrl: "http://127.0.0.1:1", credential: SECRET, timeoutMs: 100, maxAttempts: 1 };
    expect(() => createInsightsSnapshotClient({ ...base, timeoutMs: 0 })).toThrow(SourceClientUsageError);
    expect(() => createInsightsSnapshotClient({ ...base, maxAttempts: 0 })).toThrow(SourceClientUsageError);
    expect(() => createInsightsSnapshotClient({ ...base, credential: "" })).toThrow();
    expect(() => createInsightsSnapshotClient({ ...base, baseUrl: "not a url" })).toThrow();
  });
});

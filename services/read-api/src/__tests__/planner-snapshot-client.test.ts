/**
 * W4-L — the Read API's Planner snapshot source client: ONE page per call, over REAL `fetch` networking against a loopback
 * `node:http` owner (no real Planner, no mocked fetch). Typed-failure bodies come from the real `ServiceError` class so the
 * envelopes cannot drift; pages are validated by the accepted strict W4-L guards. The shared transport (retry, deadline,
 * redirects, lineage) is covered in depth by the W4-D / W4-F suites; this suite covers every Planner outcome and the
 * Planner-specific page invariants, proportionately. Synthetic learners and credentials only.
 */

import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import {
  PLANNER_DAY_MAX_TASKS,
  PLANNER_TASK_CATALOG_KEY_MAX_LENGTH,
  PLANNER_TASK_TITLE_MAX_LENGTH,
  ServiceError,
  createBadRequestError,
  createForbiddenError,
  createNotFoundError,
  isPlannerDaySnapshotResponse,
  type PlannerDayState,
} from "@kpss/contracts";

import {
  MAX_SOURCE_RESPONSE_BYTES_EXTENDED_CEILING,
  MAX_SOURCE_RESPONSE_BYTES_CEILING,
  PLANNER_SNAPSHOT_MAX_RESPONSE_BYTES,
  PLANNER_SNAPSHOT_PATH,
  SourceClientUsageError,
  createPlannerSnapshotClient,
  type PlannerDaySnapshotPageResult,
  type PlannerSnapshotClientOptions,
  type PlannerSnapshotObservation,
} from "../index.js";
import { json, raw, startTestOwner, type Handler, type TestOwner } from "./source-test-server.js";

const USER = "00000000-0000-4000-8000-0000000f0001";
const OTHER_USER = "00000000-0000-4000-8000-0000000f0777";
/** An arbitrary SYNTHETIC test credential — never a real secret. */
const SECRET = "synthetic-w4l-planner-pair-credential-0001";
const noDelay = () => Promise.resolve();

const hex = (n: number) => `00000000-0000-4000-8000-${n.toString(16).padStart(12, "0")}`;

function day(n: number, over: Partial<PlannerDayState> = {}, taskCount = 2, title = "Paragraf soruları"): PlannerDayState {
  const date = new Date(Date.UTC(2026, 8, 1) + n * 86_400_000).toISOString().slice(0, 10);
  return {
    userId: USER,
    programDayId: hex(0x1000 + n),
    date,
    dayNumber: Math.min(82, n + 1),
    phase: "temel",
    isBuffer: false,
    isRestDay: false,
    isExamDay: false,
    closed: false,
    tasks: Array.from({ length: taskCount }, (_, k) => ({
      taskId: hex(0x100000 + n * 1000 + k),
      type: "konu_calisma" as const,
      status: "bekliyor" as const,
      title,
      subjectKey: "turkce",
      topicKey: "paragraf",
      targetQuestions: 40,
      carried: false,
      sortOrder: k,
    })),
    ...over,
  };
}

function page(over: Record<string, unknown> = {}, count = 3) {
  return { userId: USER, streamSequence: 9, days: Array.from({ length: count }, (_, i) => day(i)), nextCursor: "opaque-next-cursor", ...over };
}

const staleBody = () => new ServiceError({ code: "CONFLICT", statusCode: 409, message: "stale", details: [{ code: "SNAPSHOT_STALE", message: "stale" }] }).toJSON();
const invalidCursorBody = () => createBadRequestError("bad cursor", [{ field: "cursor", code: "INVALID_CURSOR", message: "bad cursor" }]).toJSON();

let owner: TestOwner | undefined;
afterEach(async () => {
  await owner?.close();
  owner = undefined;
});

async function setup(handler: Handler, overrides: Partial<PlannerSnapshotClientOptions> = {}) {
  owner = await startTestOwner(handler);
  const client = createPlannerSnapshotClient({ baseUrl: owner.baseUrl, credential: SECRET, timeoutMs: 2000, maxAttempts: 3, delay: noDelay, ...overrides });
  return { client, owner };
}

/** Each case gets a fresh owner (no socket or request-log leakage between cases). */
async function eachCase(cases: Array<[string, Handler]>, expectOutcome: (r: PlannerDaySnapshotPageResult, name: string, o: TestOwner) => void): Promise<void> {
  for (const [name, handler] of cases) {
    const { client, owner: o } = await setup(handler);
    expectOutcome(await client.fetchPlannerDaySnapshotPage({ userId: USER, cursor: "c1" }), name, o);
    await o.close();
    owner = undefined;
  }
}

describe("W4-L planner snapshot client — a page", () => {
  it("a valid first page is a PAGE carrying W unchanged, the days (with their tasks) and the next cursor; one GET names only the learner", async () => {
    const { client, owner: o } = await setup((_r, res) => json(res, 200, page()));
    const r = await client.fetchPlannerDaySnapshotPage({ userId: USER });
    expect(r).toEqual({ outcome: "PAGE", userId: USER, streamSequence: 9, days: page().days, nextCursor: "opaque-next-cursor" });
    expect(o.requests).toHaveLength(1);
    expect(o.requests[0]).toMatchObject({ method: "GET", path: PLANNER_SNAPSHOT_PATH, body: "" });
    expect(PLANNER_SNAPSHOT_PATH).toBe("/v1/internal/planner/days/snapshot");
    expect([...o.requests[0].query.keys()]).toEqual(["userId"]);
    expect(o.requests[0].headers["x-service-caller"]).toBe("read-api");
    expect(o.requests[0].headers["x-service-auth"]).toBe(SECRET);
    expect(o.requests[0].headers.authorization).toBeUndefined();
  });

  it("a learner with no program is a normal 200 PAGE (no days, W = 0, no cursor)", async () => {
    const { client } = await setup((_r, res) => json(res, 200, { userId: USER, streamSequence: 0, days: [], nextCursor: null }));
    expect(await client.fetchPlannerDaySnapshotPage({ userId: USER })).toEqual({ outcome: "PAGE", userId: USER, streamSequence: 0, days: [], nextCursor: null });
  });

  it("the cursor is forwarded byte-for-byte, the limit only when supplied, and an upper-case learner is sent canonical", async () => {
    const cursor = "not~base64+/=and a space &amp; ünïcode %41 ?#";
    const { client, owner: o } = await setup((_r, res) => json(res, 200, page({ nextCursor: null }, 1)));
    await client.fetchPlannerDaySnapshotPage({ userId: USER.toUpperCase(), cursor, limit: 1 });
    await client.fetchPlannerDaySnapshotPage({ userId: USER });
    expect(o.requests[0].query.get("cursor")).toBe(cursor);
    expect(o.requests[0].query.get("limit")).toBe("1");
    expect(o.requests[0].query.get("userId")).toBe(USER);
    expect(o.requests[1].query.has("limit")).toBe(false);
    expect(o.requests[1].query.has("cursor")).toBe(false);
  });

  it("a request that can never be valid is a caller bug: it throws and sends NOTHING (limit 1–100, cursor 1–512, UUID learner)", async () => {
    const { client, owner: o } = await setup((_r, res) => json(res, 200, page()));
    for (const bad of [{ userId: "nope" }, { userId: USER, limit: 0 }, { userId: USER, limit: 101 }, { userId: USER, limit: 1.5 }, { userId: USER, cursor: "" }, { userId: USER, cursor: "c".repeat(513) }]) {
      await expect(client.fetchPlannerDaySnapshotPage(bad), JSON.stringify(bad).slice(0, 60)).rejects.toBeInstanceOf(SourceClientUsageError);
    }
    expect(o.requests).toHaveLength(0);
  });
});

describe("W4-L planner snapshot client — typed and untyped failures", () => {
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
    await eachCase(
      [
        ["plain 409", (_r, res) => json(res, 409, new ServiceError({ code: "CONFLICT", statusCode: 409, message: "c" }).toJSON())],
        ["plain 400", (_r, res) => json(res, 400, createBadRequestError("limit 1-100 arasında olmalıdır.").toJSON())],
        ["stale under 400", (_r, res) => json(res, 400, staleBody())],
        ["404", (_r, res) => json(res, 404, createNotFoundError("Route not found").toJSON())],
      ],
      (r, name) => {
        const reason = { "plain 409": "untyped_conflict", "plain 400": "untyped_bad_request", "stale under 400": "untyped_bad_request", "404": "untyped_not_found" }[name];
        expect(r, name).toEqual({ outcome: "INVALID_RESPONSE", reason });
      },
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
    expect(await ok.client.fetchPlannerDaySnapshotPage({ userId: USER })).toMatchObject({ outcome: "PAGE" });
    expect(ok.owner.requests).toHaveLength(2);
    await ok.owner.close();
    owner = undefined;
    const down = await setup((_r, res) => json(res, 503, {}));
    expect(await down.client.fetchPlannerDaySnapshotPage({ userId: USER })).toEqual({ outcome: "UNAVAILABLE", reason: "server_error", attempts: 3 });
  });
});

describe("W4-L planner snapshot client — what a 200 must be", () => {
  it("malformed / empty bodies and non-contract pages are refused (closed day and task objects, ranges, enums, cursor)", async () => {
    const first = day(0);
    await eachCase(
      [
        ["not json", (_r, res) => raw(res, 200, "{oops")],
        ["empty", (_r, res) => raw(res, 200, "")],
        ["missing days", (_r, res) => json(res, 200, { userId: USER, streamSequence: 1, nextCursor: null })],
        ["undeclared day field", (_r, res) => json(res, 200, page({ days: [{ ...first, note: "x" }] }))],
        ["undeclared task field", (_r, res) => json(res, 200, page({ days: [{ ...first, tasks: [{ ...first.tasks[0], cancelNote: "x" }] }] }))],
        ["day number 83", (_r, res) => json(res, 200, page({ days: [{ ...first, dayNumber: 83 }] }))],
        ["unknown phase", (_r, res) => json(res, 200, page({ days: [{ ...first, phase: "sprint" }] }))],
        ["empty title", (_r, res) => json(res, 200, page({ days: [{ ...first, tasks: [{ ...first.tasks[0], title: "" }] }] }))],
        ["negative watermark", (_r, res) => json(res, 200, page({ streamSequence: -1 }))],
        ["empty cursor", (_r, res) => json(res, 200, page({ nextCursor: "" }))],
        ["over 100 days", (_r, res) => json(res, 200, page({}, 101))],
      ],
      (r, name) => expect(r, name).toEqual({ outcome: "INVALID_RESPONSE", reason: name === "not json" || name === "empty" ? "malformed_body" : "invalid_payload" }),
    );
  });

  it("a page (or any day on it) about ANOTHER learner is user_echo_mismatch", async () => {
    await eachCase(
      [
        ["page", (_r, res) => json(res, 200, page({ userId: OTHER_USER }))],
        ["one day", (_r, res) => json(res, 200, page({ days: [day(0), day(1, { userId: OTHER_USER })] }))],
      ],
      (r, name) => expect(r, name).toEqual({ outcome: "INVALID_RESPONSE", reason: "user_echo_mismatch" }),
    );
  });

  it("more days than the requested limit is page_size_exceeded; days not strictly ascending by date is order_violation", async () => {
    const big = await setup((_r, res) => json(res, 200, page({}, 3)));
    expect(await big.client.fetchPlannerDaySnapshotPage({ userId: USER, limit: 2 })).toEqual({ outcome: "INVALID_RESPONSE", reason: "page_size_exceeded" });
    await big.owner.close();
    owner = undefined;
    await eachCase(
      [
        ["descending", (_r, res) => json(res, 200, page({ days: [day(1), day(0)] }))],
        ["same date twice", (_r, res) => json(res, 200, page({ days: [day(0), { ...day(0), programDayId: hex(0x9999) }] }))],
      ],
      (r, name) => expect(r, name).toEqual({ outcome: "INVALID_RESPONSE", reason: "order_violation" }),
    );
  });

  it("W4-L D7: the bound is 8 MiB — the helper's wider ceiling reserved for this client (and, since W4-M / W4-N, the Exams and the Analytics insight snapshot clients); every other client keeps the 1 MiB ceiling", () => {
    expect(PLANNER_SNAPSHOT_MAX_RESPONSE_BYTES).toBe(8 * 1024 * 1024);
    expect(PLANNER_SNAPSHOT_MAX_RESPONSE_BYTES).toBe(MAX_SOURCE_RESPONSE_BYTES_EXTENDED_CEILING);
    expect(MAX_SOURCE_RESPONSE_BYTES_CEILING).toBe(1024 * 1024);
    // only this client, the W4-M Exams and the W4-N Analytics insight snapshot clients (exact files) select the wider ceiling
    // (source modules, not tests)
    const sourcesDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "sources");
    const selecting = readdirSync(sourcesDir)
      .filter((f) => f.endsWith(".ts"))
      .filter((f) => /responseBoundCeiling:\s*"extended"/.test(readFileSync(path.join(sourcesDir, f), "utf8")))
      .sort();
    expect(selecting).toEqual(["exams-snapshot-client.ts", "insights-snapshot-client.ts", "planner-snapshot-client.ts"]);
  });

  it("W4-L D7: a contract-worst-case 10-day page (100 tasks a day, 4-byte titles escaped, 128-character keys) fits well under the bound", async () => {
    const worstTitle = "\u{1F4DA}".repeat(PLANNER_TASK_TITLE_MAX_LENGTH);
    const worst = (n: number): PlannerDayState => {
      const d = day(n, {}, PLANNER_DAY_MAX_TASKS, worstTitle);
      return {
        ...d,
        tasks: d.tasks.map((t) => ({
          ...t,
          type: "deneme_analizi" as const,
          status: "tamamlandi" as const,
          subjectKey: "s".repeat(PLANNER_TASK_CATALOG_KEY_MAX_LENGTH),
          topicKey: "t".repeat(PLANNER_TASK_CATALOG_KEY_MAX_LENGTH),
          targetQuestions: 32767,
          carried: true,
          sortOrder: -32768 + t.sortOrder,
        })),
      };
    };
    const tenDays = { userId: USER, streamSequence: 900, days: Array.from({ length: 10 }, (_, i) => worst(i)), nextCursor: "c".repeat(512) };
    expect(isPlannerDaySnapshotResponse(tenDays)).toBe(true);
    // the owner may escape every astral character as two \\uXXXX escapes (12 bytes instead of 4): bound that, too
    const escaped = JSON.stringify(tenDays).replace(/[\u{10000}-\u{10FFFF}]/gu, (c) =>
      Array.from({ length: c.length }, (_, i) => `\\u${c.charCodeAt(i).toString(16).padStart(4, "0")}`).join(""),
    );
    expect(Buffer.byteLength(escaped)).toBeGreaterThan(MAX_SOURCE_RESPONSE_BYTES_CEILING); // the former 1 MiB bound would refuse it
    expect(Buffer.byteLength(escaped)).toBeLessThan(PLANNER_SNAPSHOT_MAX_RESPONSE_BYTES / 2);
    const fits = await setup((_r, res) => raw(res, 200, escaped));
    const r = await fits.client.fetchPlannerDaySnapshotPage({ userId: USER, limit: 10 });
    expect(r).toMatchObject({ outcome: "PAGE", streamSequence: 900 });
    if (r.outcome !== "PAGE") throw new Error("unreachable");
    expect(r.days[9].tasks[99].title).toBe(worstTitle);
  });

  it("a realistic dense whole program fits in one page, a larger body fails closed", async () => {
    // 82 days x 10 tasks with 120-character Turkish titles: one learner's dense program
    const program = { userId: USER, streamSequence: 500, days: Array.from({ length: 82 }, (_, i) => day(i, {}, 10, "Ünite tekrarı — paragrafta anlam, yapı ve anlatım biçimleri; çıkmış sorular ve yanlış analizi (çalışma notu ile)".padEnd(120, "."))), nextCursor: null };
    expect(Buffer.byteLength(JSON.stringify(program))).toBeLessThan(PLANNER_SNAPSHOT_MAX_RESPONSE_BYTES / 2);
    const fits = await setup((_r, res) => json(res, 200, program));
    expect(await fits.client.fetchPlannerDaySnapshotPage({ userId: USER })).toMatchObject({ outcome: "PAGE", streamSequence: 500 });
    await fits.owner.close();
    owner = undefined;
    const tooBig = await setup((_r, res) => raw(res, 200, JSON.stringify({ ...page({ nextCursor: null }, 1), pad: "p".repeat(PLANNER_SNAPSHOT_MAX_RESPONSE_BYTES) })));
    expect(await tooBig.client.fetchPlannerDaySnapshotPage({ userId: USER })).toEqual({ outcome: "INVALID_RESPONSE", reason: "malformed_body" });
  });
});

describe("W4-L planner snapshot client — observation and construction", () => {
  it("every outcome maps to one bounded label; the observation carries no learner, cursor, watermark or credential; a throwing observer changes nothing", async () => {
    const seen: PlannerSnapshotObservation[] = [];
    const { client } = await setup((_r, res, nth) => (nth === 1 ? json(res, 200, page()) : json(res, 409, staleBody())), { observer: (o) => seen.push(o) });
    await client.fetchPlannerDaySnapshotPage({ userId: USER });
    await client.fetchPlannerDaySnapshotPage({ userId: USER, cursor: "secret-cursor" });
    expect(seen).toEqual([
      { owner: "planner", operation: "planner_day_snapshot_page", outcome: "page", attempts: 1 },
      { owner: "planner", operation: "planner_day_snapshot_page", outcome: "snapshot_stale", attempts: 1 },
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
    expect(await throwing.client.fetchPlannerDaySnapshotPage({ userId: USER })).toMatchObject({ outcome: "PAGE" });
  });

  it("rejects an invalid timeout, attempt bound, credential or base URL at construction", () => {
    const base = { baseUrl: "http://127.0.0.1:1", credential: SECRET, timeoutMs: 100, maxAttempts: 1 };
    expect(() => createPlannerSnapshotClient({ ...base, timeoutMs: 0 })).toThrow(SourceClientUsageError);
    expect(() => createPlannerSnapshotClient({ ...base, maxAttempts: 0 })).toThrow(SourceClientUsageError);
    expect(() => createPlannerSnapshotClient({ ...base, credential: "" })).toThrow();
    expect(() => createPlannerSnapshotClient({ ...base, baseUrl: "not a url" })).toThrow();
  });
});

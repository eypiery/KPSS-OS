/**
 * W4-M — the Read API's Exams snapshot source client: ONE page per call, over REAL `fetch` networking against a loopback
 * `node:http` owner (no real Exams API, no mocked fetch). Typed-failure bodies come from the real `ServiceError` class so the
 * envelopes cannot drift; pages are validated by the accepted strict W4-M guards. The shared transport (retry, deadline,
 * redirects, lineage) is covered in depth by the W4-D / W4-F suites; this suite covers every Exams outcome and the
 * Exams-specific page invariants (live exams only, snapshot order), proportionately. Synthetic learners and credentials only.
 */

import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import {
  ASSESSMENT_EXAM_MAX_SUBJECT_RESULTS,
  ASSESSMENT_SUBJECT_ID_MAX_LENGTH,
  ServiceError,
  compareAssessmentSubjectIds,
  createBadRequestError,
  createForbiddenError,
  createNotFoundError,
  isAssessmentExamSnapshotResponse,
  type AssessmentExamLiveState,
} from "@kpss/contracts";

import {
  EXAMS_SNAPSHOT_MAX_RESPONSE_BYTES,
  EXAMS_SNAPSHOT_PATH,
  MAX_SOURCE_RESPONSE_BYTES_CEILING,
  MAX_SOURCE_RESPONSE_BYTES_EXTENDED_CEILING,
  SourceClientUsageError,
  createExamsSnapshotClient,
  type ExamSnapshotPageResult,
  type ExamsSnapshotClientOptions,
  type ExamsSnapshotObservation,
} from "../index.js";
import { json, raw, startTestOwner, type Handler, type TestOwner } from "./source-test-server.js";

const USER = "00000000-0000-4000-8000-0000000e0001";
const OTHER_USER = "00000000-0000-4000-8000-0000000e0777";
/** An arbitrary SYNTHETIC test credential — never a real secret. */
const SECRET = "synthetic-w4m-exams-pair-credential-0001";
const noDelay = () => Promise.resolve();

const hex = (n: number) => `00000000-0000-4000-8000-${n.toString(16).padStart(12, "0")}`;

/** Exam n of a page: dates strictly DESCENDING with n (the contract's snapshot order). */
function exam(n: number, over: Partial<AssessmentExamLiveState> = {}): AssessmentExamLiveState {
  const date = new Date(Date.UTC(2026, 8, 30) - n * 86_400_000).toISOString().slice(0, 10);
  return {
    userId: USER,
    examId: hex(0x2000 + n),
    deleted: false,
    date,
    createdAt: `${date}T10:00:00.123456Z`,
    type: "genel_deneme",
    totalQuestions: 120,
    subjectResults: [
      { subjectId: "matematik", correct: 20, wrong: 5, blank: 5, net: 18.75 },
      { subjectId: "turkce", correct: 25, wrong: 3, blank: 2, net: 24.25 },
    ],
    ...over,
  };
}

function page(over: Record<string, unknown> = {}, count = 3) {
  return { userId: USER, streamSequence: 9, exams: Array.from({ length: count }, (_, i) => exam(i)), nextCursor: "opaque-next-cursor", ...over };
}

const staleBody = () => new ServiceError({ code: "CONFLICT", statusCode: 409, message: "stale", details: [{ code: "SNAPSHOT_STALE", message: "stale" }] }).toJSON();
const invalidCursorBody = () => createBadRequestError("bad cursor", [{ field: "cursor", code: "INVALID_CURSOR", message: "bad cursor" }]).toJSON();

let owner: TestOwner | undefined;
afterEach(async () => {
  await owner?.close();
  owner = undefined;
});

async function setup(handler: Handler, overrides: Partial<ExamsSnapshotClientOptions> = {}) {
  owner = await startTestOwner(handler);
  const client = createExamsSnapshotClient({ baseUrl: owner.baseUrl, credential: SECRET, timeoutMs: 2000, maxAttempts: 3, delay: noDelay, ...overrides });
  return { client, owner };
}

/** Each case gets a fresh owner (no socket or request-log leakage between cases). */
async function eachCase(cases: Array<[string, Handler]>, expectOutcome: (r: ExamSnapshotPageResult, name: string, o: TestOwner) => void): Promise<void> {
  for (const [name, handler] of cases) {
    const { client, owner: o } = await setup(handler);
    expectOutcome(await client.fetchExamSnapshotPage({ userId: USER, cursor: "c1" }), name, o);
    await o.close();
    owner = undefined;
  }
}

describe("W4-M exams snapshot client — a page", () => {
  it("a valid first page is a PAGE carrying W unchanged, the exams (with their results) and the next cursor; one GET names only the learner", async () => {
    const { client, owner: o } = await setup((_r, res) => json(res, 200, page()));
    const r = await client.fetchExamSnapshotPage({ userId: USER });
    expect(r).toEqual({ outcome: "PAGE", userId: USER, streamSequence: 9, exams: page().exams, nextCursor: "opaque-next-cursor" });
    expect(o.requests).toHaveLength(1);
    expect(o.requests[0]).toMatchObject({ method: "GET", path: EXAMS_SNAPSHOT_PATH, body: "" });
    expect(EXAMS_SNAPSHOT_PATH).toBe("/v1/internal/exams/snapshot");
    expect([...o.requests[0].query.keys()]).toEqual(["userId"]);
    expect(o.requests[0].headers["x-service-caller"]).toBe("read-api");
    expect(o.requests[0].headers["x-service-auth"]).toBe(SECRET);
    expect(o.requests[0].headers.authorization).toBeUndefined();
  });

  it("a learner with no exams is a normal 200 PAGE (no exams, W = 0, no cursor)", async () => {
    const { client } = await setup((_r, res) => json(res, 200, { userId: USER, streamSequence: 0, exams: [], nextCursor: null }));
    expect(await client.fetchExamSnapshotPage({ userId: USER })).toEqual({ outcome: "PAGE", userId: USER, streamSequence: 0, exams: [], nextCursor: null });
  });

  it("the cursor is forwarded byte-for-byte, the limit only when supplied, and an upper-case learner is sent canonical", async () => {
    const cursor = "not~base64+/=and a space &amp; ünïcode %41 ?#";
    const { client, owner: o } = await setup((_r, res) => json(res, 200, page({ nextCursor: null }, 1)));
    await client.fetchExamSnapshotPage({ userId: USER.toUpperCase(), cursor, limit: 1 });
    await client.fetchExamSnapshotPage({ userId: USER });
    expect(o.requests[0].query.get("cursor")).toBe(cursor);
    expect(o.requests[0].query.get("limit")).toBe("1");
    expect(o.requests[0].query.get("userId")).toBe(USER);
    expect(o.requests[1].query.has("limit")).toBe(false);
    expect(o.requests[1].query.has("cursor")).toBe(false);
  });

  it("a request that can never be valid is a caller bug: it throws and sends NOTHING (limit 1–100, cursor 1–512, UUID learner)", async () => {
    const { client, owner: o } = await setup((_r, res) => json(res, 200, page()));
    for (const bad of [{ userId: "nope" }, { userId: USER, limit: 0 }, { userId: USER, limit: 101 }, { userId: USER, limit: 1.5 }, { userId: USER, cursor: "" }, { userId: USER, cursor: "c".repeat(513) }]) {
      await expect(client.fetchExamSnapshotPage(bad), JSON.stringify(bad).slice(0, 60)).rejects.toBeInstanceOf(SourceClientUsageError);
    }
    expect(o.requests).toHaveLength(0);
  });
});

describe("W4-M exams snapshot client — typed and untyped failures", () => {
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
    expect(await ok.client.fetchExamSnapshotPage({ userId: USER })).toMatchObject({ outcome: "PAGE" });
    expect(ok.owner.requests).toHaveLength(2);
    await ok.owner.close();
    owner = undefined;
    const down = await setup((_r, res) => json(res, 503, {}));
    expect(await down.client.fetchExamSnapshotPage({ userId: USER })).toEqual({ outcome: "UNAVAILABLE", reason: "server_error", attempts: 3 });
  });
});

describe("W4-M exams snapshot client — what a 200 must be", () => {
  it("malformed / empty bodies and non-contract pages are refused (live exams only, closed objects, ranges, enums, result order, cursor)", async () => {
    const first = exam(0);
    const [r0, r1] = first.subjectResults;
    await eachCase(
      [
        ["not json", (_r, res) => raw(res, 200, "{oops")],
        ["empty", (_r, res) => raw(res, 200, "")],
        ["missing exams", (_r, res) => json(res, 200, { userId: USER, streamSequence: 1, nextCursor: null })],
        ["a tombstone", (_r, res) => json(res, 200, page({ exams: [{ userId: USER, examId: hex(1), deleted: true }] }))],
        ["undeclared exam field (free text)", (_r, res) => json(res, 200, page({ exams: [{ ...first, note: "x" }] }))],
        ["undeclared result field", (_r, res) => json(res, 200, page({ exams: [{ ...first, subjectResults: [{ ...r0, topicId: "x" }] }] }))],
        ["unknown exam type", (_r, res) => json(res, 200, page({ exams: [{ ...first, type: "mini_deneme" }] }))],
        ["zero questions", (_r, res) => json(res, 200, page({ exams: [{ ...first, totalQuestions: 0 }] }))],
        ["offset createdAt", (_r, res) => json(res, 200, page({ exams: [{ ...first, createdAt: "2026-09-30T10:00:00+03:00" }] }))],
        ["net with three decimals", (_r, res) => json(res, 200, page({ exams: [{ ...first, subjectResults: [{ ...r0, net: 18.755 }, r1] }] }))],
        ["results out of order", (_r, res) => json(res, 200, page({ exams: [{ ...first, subjectResults: [r1, r0] }] }))],
        ["negative watermark", (_r, res) => json(res, 200, page({ streamSequence: -1 }))],
        ["empty cursor", (_r, res) => json(res, 200, page({ nextCursor: "" }))],
        ["over 100 exams", (_r, res) => json(res, 200, page({}, 101))],
      ],
      (r, name) => expect(r, name).toEqual({ outcome: "INVALID_RESPONSE", reason: name === "not json" || name === "empty" ? "malformed_body" : "invalid_payload" }),
    );
  });

  it("a page (or any exam on it) about ANOTHER learner is user_echo_mismatch", async () => {
    await eachCase(
      [
        ["page", (_r, res) => json(res, 200, page({ userId: OTHER_USER }))],
        ["one exam", (_r, res) => json(res, 200, page({ exams: [exam(0), exam(1, { userId: OTHER_USER })] }))],
      ],
      (r, name) => expect(r, name).toEqual({ outcome: "INVALID_RESPONSE", reason: "user_echo_mismatch" }),
    );
  });

  it("more exams than the requested limit is page_size_exceeded", async () => {
    const big = await setup((_r, res) => json(res, 200, page({}, 3)));
    expect(await big.client.fetchExamSnapshotPage({ userId: USER, limit: 2 })).toEqual({ outcome: "INVALID_RESPONSE", reason: "page_size_exceeded" });
  });

  it("the snapshot order is date DESC, createdAt DESC (as an instant, whatever the fraction digits), examId ASC — strictly", async () => {
    const day = "2026-09-10";
    const at = (createdAt: string, examId: string) => exam(0, { date: day, createdAt, examId });
    // accepted: same date → later createdAt first; `…:00.5Z` is LATER than `…:00Z` (raw text order says otherwise);
    // the same instant spelled differently → examId ascending
    const ordered = [
      exam(0, { date: "2026-09-11" }),
      at("2026-09-10T10:00:00.5Z", hex(9)),
      at("2026-09-10T10:00:00Z", hex(1)),
      at("2026-09-10T10:00:00.000000Z", hex(2)),
      exam(0, { date: "2026-09-09", examId: hex(3) }),
    ];
    const good = await setup((_r, res) => json(res, 200, page({ exams: ordered })));
    expect(await good.client.fetchExamSnapshotPage({ userId: USER })).toMatchObject({ outcome: "PAGE" });
    await good.owner.close();
    owner = undefined;
    await eachCase(
      [
        ["dates ascending", (_r, res) => json(res, 200, page({ exams: [exam(1), exam(0)] }))],
        ["earlier createdAt first", (_r, res) => json(res, 200, page({ exams: [at("2026-09-10T10:00:00Z", hex(1)), at("2026-09-10T10:00:00.5Z", hex(2))] }))],
        ["examId descending", (_r, res) => json(res, 200, page({ exams: [at("2026-09-10T10:00:00Z", hex(2)), at("2026-09-10T10:00:00.0Z", hex(1))] }))],
        ["same exam twice", (_r, res) => json(res, 200, page({ exams: [exam(0), exam(0)] }))],
      ],
      (r, name) => expect(r, name).toEqual({ outcome: "INVALID_RESPONSE", reason: "order_violation" }),
    );
  });

  it("the bound is the helper's 8 MiB wider ceiling, selected ONLY by the three whole-aggregate snapshot clients (W4-N: the insight client too); every other client keeps 1 MiB", () => {
    expect(EXAMS_SNAPSHOT_MAX_RESPONSE_BYTES).toBe(8 * 1024 * 1024);
    expect(EXAMS_SNAPSHOT_MAX_RESPONSE_BYTES).toBe(MAX_SOURCE_RESPONSE_BYTES_EXTENDED_CEILING);
    expect(MAX_SOURCE_RESPONSE_BYTES_CEILING).toBe(1024 * 1024);
    const sourcesDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "sources");
    const selecting = readdirSync(sourcesDir)
      .filter((f) => f.endsWith(".ts"))
      .filter((f) => /responseBoundCeiling:\s*"extended"/.test(readFileSync(path.join(sourcesDir, f), "utf8")))
      .sort();
    expect(selecting).toEqual(["exams-snapshot-client.ts", "insights-snapshot-client.ts", "planner-snapshot-client.ts"]);
  });

  it("a contract-worst-case 50-exam page (64 results each, 128 four-byte characters per subject id, escaped) fits under the bound", async () => {
    // 64 distinct subject ids of 128 astral code points each, in code-point order
    const ids = Array.from({ length: ASSESSMENT_EXAM_MAX_SUBJECT_RESULTS }, (_, k) => String.fromCodePoint(0x1f400 + k).repeat(ASSESSMENT_SUBJECT_ID_MAX_LENGTH)).sort(
      compareAssessmentSubjectIds,
    );
    const worst = (n: number): AssessmentExamLiveState =>
      exam(n, {
        type: "konu_denemesi",
        totalQuestions: 32767,
        subjectResults: ids.map((subjectId) => ({ subjectId, correct: 32767, wrong: 32767, blank: 32767, net: -999.99 })),
      });
    const fifty = { userId: USER, streamSequence: 900, exams: Array.from({ length: 50 }, (_, i) => worst(i)), nextCursor: "c".repeat(512) };
    expect(isAssessmentExamSnapshotResponse(fifty)).toBe(true);
    // the owner may escape every astral character as two \uXXXX escapes (12 bytes instead of 4): bound that, too
    const escaped = JSON.stringify(fifty).replace(/[\u{10000}-\u{10FFFF}]/gu, (c) =>
      Array.from({ length: c.length }, (_, i) => `\\u${c.charCodeAt(i).toString(16).padStart(4, "0")}`).join(""),
    );
    expect(Buffer.byteLength(escaped)).toBeGreaterThan(MAX_SOURCE_RESPONSE_BYTES_CEILING); // the default 1 MiB bound would refuse it
    expect(Buffer.byteLength(escaped)).toBeLessThan(EXAMS_SNAPSHOT_MAX_RESPONSE_BYTES * 0.7);
    const fits = await setup((_r, res) => raw(res, 200, escaped));
    const r = await fits.client.fetchExamSnapshotPage({ userId: USER, limit: 50 });
    expect(r).toMatchObject({ outcome: "PAGE", streamSequence: 900 });
    if (r.outcome !== "PAGE") throw new Error("unreachable");
    expect(r.exams[49].subjectResults[63].subjectId).toBe(ids[63]);
    await fits.owner.close();
    owner = undefined;
    const tooBig = await setup((_r, res) => raw(res, 200, JSON.stringify({ ...page({ nextCursor: null }, 1), pad: "p".repeat(EXAMS_SNAPSHOT_MAX_RESPONSE_BYTES) })));
    expect(await tooBig.client.fetchExamSnapshotPage({ userId: USER })).toEqual({ outcome: "INVALID_RESPONSE", reason: "malformed_body" });
  });
});

describe("W4-M exams snapshot client — observation and construction", () => {
  it("every outcome maps to one bounded label; the observation carries no learner, cursor, watermark or credential; a throwing observer changes nothing", async () => {
    const seen: ExamsSnapshotObservation[] = [];
    const { client } = await setup((_r, res, nth) => (nth === 1 ? json(res, 200, page()) : json(res, 409, staleBody())), { observer: (o) => seen.push(o) });
    await client.fetchExamSnapshotPage({ userId: USER });
    await client.fetchExamSnapshotPage({ userId: USER, cursor: "secret-cursor" });
    expect(seen).toEqual([
      { owner: "exams", operation: "exam_snapshot_page", outcome: "page", attempts: 1 },
      { owner: "exams", operation: "exam_snapshot_page", outcome: "snapshot_stale", attempts: 1 },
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
    expect(await throwing.client.fetchExamSnapshotPage({ userId: USER })).toMatchObject({ outcome: "PAGE" });
  });

  it("rejects an invalid timeout, attempt bound, credential or base URL at construction", () => {
    const base = { baseUrl: "http://127.0.0.1:1", credential: SECRET, timeoutMs: 100, maxAttempts: 1 };
    expect(() => createExamsSnapshotClient({ ...base, timeoutMs: 0 })).toThrow(SourceClientUsageError);
    expect(() => createExamsSnapshotClient({ ...base, maxAttempts: 0 })).toThrow(SourceClientUsageError);
    expect(() => createExamsSnapshotClient({ ...base, credential: "" })).toThrow();
    expect(() => createExamsSnapshotClient({ ...base, baseUrl: "not a url" })).toThrow();
  });
});

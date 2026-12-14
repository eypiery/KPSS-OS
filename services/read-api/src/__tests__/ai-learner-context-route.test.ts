/**
 * @fileoverview W10-P — the AI learner-context read route over real HTTP (port 0 on loopback; WAVE10_EXECUTION_BRIEF §4
 * "W10-P" Tests → Route): OFF by default (the route does not exist), ON only through `aiLearnerContextEnabled` / the
 * `READ_API_AI_LEARNER_CONTEXT_ENABLED` flag; caller authentication + the exact `ai-api` allowlist (the BFF `core`, the
 * projection-read-only `read-api` workload and any other registered workload get the SAME 403 as an invalid credential);
 * query validation (auth first); 404 for a fenced learner; an unknown learner as a valid `warming` 200; every body passes
 * the W10-C contract predicate. The LearnerHome route is unchanged next to it.
 */

import { randomUUID } from "node:crypto";
import { AI_LEARNER_CONTEXT_ROUTE_PATH, LEARNER_HOME_ROUTE_PATH, isGetAiLearnerContextResponse, isLearnerHomeResponse } from "@kpss/contracts";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { READ_API_AI_LEARNER_CONTEXT_ENABLED_ENV, resolveReadApiAiLearnerContextEnabled } from "../config.js";
import { recordLearnerHomePreparation } from "../projection/learner-home-read-model.js";
import { LEARNER_HOME_PROJECTION } from "../projection/study-session-source.js";
import { fenceAndPurgeUser } from "../projection/subject-fence.js";
import { createReadApiServer, startReadApiServer } from "../server/read-api-server.js";
import { createTestL4Database, type TestDb } from "./test-db.js";

const CREDENTIALS = {
  "ai-api": "ai-api-pair-credential-1",
  core: "core-pair-credential-2",
  "read-api": "read-api-pair-credential-3",
  analytics: "analytics-pair-credential-4",
} as const;
const REGISTRY = JSON.stringify(CREDENTIALS);
const PREP = "00000000-0000-4000-8000-00000000a1c0";
const NOW = new Date("2026-11-11T09:00:00Z");
const TODAY = "2026-11-11";
const AI_SOURCES = ["progress.study_sessions", "planner.days", "assessment.exams", "progress.review_items"] as const;

let db: TestDb;
let on: ReturnType<typeof createReadApiServer>;
let off: ReturnType<typeof createReadApiServer>;
let onBase: string;
let offBase: string;

beforeAll(async () => {
  db = await createTestL4Database();
  on = createReadApiServer({ sql: db.sql, serviceAuthCallersJson: REGISTRY, now: () => NOW, aiLearnerContextEnabled: true });
  off = createReadApiServer({ sql: db.sql, serviceAuthCallersJson: REGISTRY, now: () => NOW });
  onBase = `http://127.0.0.1:${(await startReadApiServer(on, 0, "127.0.0.1")).port}`;
  offBase = `http://127.0.0.1:${(await startReadApiServer(off, 0, "127.0.0.1")).port}`;
});
afterAll(async () => {
  await on?.close();
  await off?.close();
  await db?.close();
});

function as(caller: keyof typeof CREDENTIALS | null, credential?: string): Record<string, string> {
  if (caller === null) return {};
  return { "x-service-caller": caller, "x-service-auth": credential ?? CREDENTIALS[caller] };
}

async function get(path: string, headers: Record<string, string> = as("ai-api"), base = onBase): Promise<{ status: number; body: unknown; text: string; headers: Headers }> {
  const res = await fetch(`${base}${path}`, { headers });
  const text = await res.text();
  let body: unknown = null;
  try {
    body = JSON.parse(text);
  } catch {
    body = null;
  }
  return { status: res.status, body, text, headers: res.headers };
}

const ctx = (userId: string): string => `${AI_LEARNER_CONTEXT_ROUTE_PATH}?userId=${userId}`;

/** A learner whose four AI sources are LIVE (plus insights, read by LearnerHome only) with a resolved scope and one row each. */
async function liveLearner(): Promise<string> {
  const userId = randomUUID();
  for (const [i, source] of [...AI_SOURCES, "analytics.insights"].entries()) {
    await db.sql`
      INSERT INTO projection_checkpoints (projection_name, projection_version, source_name, source_stream, user_id, bootstrap_mode, baseline_attached, last_applied_sequence, highest_seen_sequence, stream_state)
      VALUES (${LEARNER_HOME_PROJECTION.name}, ${LEARNER_HOME_PROJECTION.version}, ${source}, ${userId}, ${userId}::uuid, 'SNAPSHOT_REQUIRED', true, ${i + 1}, ${i + 1}, 'LIVE')
    `;
  }
  await db.sql`
    INSERT INTO learner_home_review_items (projection_version, user_id, review_item_id, ref_type, topic_id, wrong_answer_id, current_step, next_review_date, status, lapse_count)
    VALUES (${LEARNER_HOME_PROJECTION.version}, ${userId}::uuid, ${randomUUID()}::uuid, 'konu', 'mat-1', NULL, 1, '2026-11-01'::date, 'aktif', 0)
  `;
  await db.sql`
    INSERT INTO learner_home_study_sessions (projection_version, user_id, session_id, topic_id, subject_id, correct_count, wrong_count, blank_count, duration_seconds, completed_at)
    VALUES (${LEARNER_HOME_PROJECTION.version}, ${userId}::uuid, ${randomUUID()}::uuid, 'problemler', 'matematik', 8, 2, 0, 1800, ${`${TODAY}T00:00:00.000Z`}::timestamptz)
  `;
  await recordLearnerHomePreparation(db.sql, LEARNER_HOME_PROJECTION, userId, PREP);
  return userId;
}

describe("W10-P AI learner-context route — off by default", () => {
  it("without the flag the route does not exist (404 for the allowlisted caller), and the LearnerHome route still serves", async () => {
    const userId = await liveLearner();
    const res = await get(ctx(userId), as("ai-api"), offBase);
    expect(res.status).toBe(404);
    expect(res.text).not.toContain(userId);
    const home = await get(`${LEARNER_HOME_ROUTE_PATH}?userId=${userId}`, as("core"), offBase);
    expect(home.status).toBe(200);
    expect(isLearnerHomeResponse(home.body)).toBe(true);
  });

  it("the flag resolver is OFF unless exactly true / 1, and fails closed on any other value", () => {
    expect(READ_API_AI_LEARNER_CONTEXT_ENABLED_ENV).toBe("READ_API_AI_LEARNER_CONTEXT_ENABLED");
    expect(resolveReadApiAiLearnerContextEnabled({})).toBe(false);
    for (const offValue of ["", "  ", "false", "FALSE", "0", " 0 "]) expect(resolveReadApiAiLearnerContextEnabled({ READ_API_AI_LEARNER_CONTEXT_ENABLED: offValue }), offValue).toBe(false);
    for (const onValue of ["true", "TRUE", " 1 ", "1"]) expect(resolveReadApiAiLearnerContextEnabled({ READ_API_AI_LEARNER_CONTEXT_ENABLED: onValue }), onValue).toBe(true);
    for (const bad of ["yes", "on", "2", "enabled", "truee"]) {
      expect(() => resolveReadApiAiLearnerContextEnabled({ READ_API_AI_LEARNER_CONTEXT_ENABLED: bad }), bad).toThrow(/must be one of true, 1, false, 0 or unset/);
    }
    // another variable never switches it on
    expect(resolveReadApiAiLearnerContextEnabled({ AI_LEARNER_CONTEXT_ENABLED: "true", READ_API_LEARNER_HOME_ENABLED: "true" })).toBe(false);
  });

  it("with the flag on, a registry that does not register caller `ai-api` refuses to start (never a route nobody can call)", () => {
    expect(() => createReadApiServer({ sql: db.sql, serviceAuthCallersJson: JSON.stringify({ core: "c-1" }), aiLearnerContextEnabled: true })).toThrow(
      /must register the caller "ai-api" when the AI learner-context route is enabled/,
    );
    // off: the same registry still starts (the LearnerHome route needs only `core`)
    expect(() => createReadApiServer({ sql: db.sql, serviceAuthCallersJson: JSON.stringify({ core: "c-1" }) })).not.toThrow();
    expect(() => createReadApiServer({ sql: db.sql, serviceAuthCallersJson: JSON.stringify({ core: "c-1", "ai-api": "a-2" }), aiLearnerContextEnabled: true })).not.toThrow();
  });
});

describe("W10-P AI learner-context route — caller authentication and the exact `ai-api` allowlist", () => {
  it("serves caller `ai-api` with a valid pair credential: a ready, contract-valid body, no-store", async () => {
    const userId = await liveLearner();
    const res = await get(ctx(userId));
    expect(res.status).toBe(200);
    expect(isGetAiLearnerContextResponse(res.body)).toBe(true);
    expect(res.body).toMatchObject({
      status: "ready",
      preparationId: PREP,
      projectionVersion: 1,
      today: TODAY,
      sources: AI_SOURCES.map((source, i) => ({ source, watermark: i + 1, freshness: "fresh" })),
      todayActivity: { questions: 10, studyMinutes: 30 },
      studySummary: { periodDays: 14, totalQuestions: 10, correct: 8, wrong: 2, blank: 0, studyMinutes: 30 },
      dueReviewsCount: 1,
      todayProgram: { dayNumber: null, isRestDay: false, tasks: [] },
      recentExams: [],
    });
    expect(res.headers.get("cache-control")).toBe("no-store");
    // the response never carries the learner id or the insight source
    expect(res.text).not.toContain(userId);
    expect(res.text).not.toContain("analytics.insights");
  });

  it("refuses `core`, `read-api`, any other registered workload, no / wrong credential and a bearer — all with the SAME 403", async () => {
    const userId = await liveLearner();
    const denials = [
      as("core"),
      as("read-api"),
      as("analytics"),
      {},
      as("ai-api", "wrong-credential"),
      as("ai-api", CREDENTIALS.core),
      { "x-service-caller": "stranger", "x-service-auth": "whatever" },
      { "x-service-auth": CREDENTIALS["ai-api"] },
      { authorization: `Bearer ${CREDENTIALS["ai-api"]}` },
    ];
    const messages = new Set<string>();
    for (const headers of denials) {
      const res = await get(ctx(userId), headers);
      expect(res.status, JSON.stringify(headers)).toBe(403);
      expect(res.text).not.toContain(userId);
      expect(res.text).not.toContain(CREDENTIALS["ai-api"]);
      messages.add(String((res.body as { error?: { message?: unknown } }).error?.message));
    }
    expect([...messages]).toEqual(["Invalid service authentication credential."]);
  });

  it("`ai-api` is NOT a LearnerHome caller (that route stays exactly `core`)", async () => {
    const userId = await liveLearner();
    const res = await get(`${LEARNER_HOME_ROUTE_PATH}?userId=${userId}`, as("ai-api"));
    expect(res.status).toBe(403);
    expect((await get(`${LEARNER_HOME_ROUTE_PATH}?userId=${userId}`, as("core"))).status).toBe(200);
  });

  it("authenticates BEFORE it validates: an unauthenticated or unallowlisted malformed request is 403, never 400", async () => {
    expect((await get(`${AI_LEARNER_CONTEXT_ROUTE_PATH}?userId=nope`, {})).status).toBe(403);
    expect((await get(AI_LEARNER_CONTEXT_ROUTE_PATH, as("core"))).status).toBe(403);
  });
});

describe("W10-P AI learner-context route — validation, 404 and the unknown learner", () => {
  it("rejects anything but exactly one UUID userId with 400 (no scope selector is accepted)", async () => {
    const userId = randomUUID();
    for (const query of [
      "",
      "?userId=",
      "?userId=not-a-uuid",
      `?userId=${userId}&userId=${userId}`,
      `?userId=${userId}&userId=${randomUUID()}`,
      `?userId=${userId}&preparationId=${PREP}`,
      `?userId=${userId}&causal=progress.study_sessions:1`,
      `?user=${userId}`,
      `?userId=${userId}x`,
    ]) {
      const res = await get(`${AI_LEARNER_CONTEXT_ROUTE_PATH}${query}`);
      expect(res.status, query).toBe(400);
      expect(res.body, query).toMatchObject({ success: false, error: { code: "BAD_REQUEST" } });
      expect(res.text, query).not.toContain(userId);
    }
  });

  it("an unknown learner is a valid 200 `warming` with every source warming at watermark 0 and NO data field", async () => {
    const userId = randomUUID();
    const res = await get(ctx(userId));
    expect(res.status).toBe(200);
    expect(isGetAiLearnerContextResponse(res.body)).toBe(true);
    expect(res.body).toEqual({
      status: "warming",
      preparationId: null,
      projectionVersion: 1,
      today: TODAY,
      sources: AI_SOURCES.map((source) => ({ source, watermark: 0, freshness: "warming" })),
    });
  });

  it("a fenced (purged) learner is 404 without echoing the learner id", async () => {
    const userId = await liveLearner();
    await fenceAndPurgeUser(db.sql, userId);
    const res = await get(ctx(userId));
    expect(res.status).toBe(404);
    expect(res.body).toMatchObject({ success: false, error: { code: "NOT_FOUND" } });
    expect(res.text).not.toContain(userId);
  });

  it("serves nothing else: other paths and other verbs on the route are 404", async () => {
    const userId = randomUUID();
    expect((await get(`${AI_LEARNER_CONTEXT_ROUTE_PATH}/extra?userId=${userId}`)).status).toBe(404);
    expect((await get(`${AI_LEARNER_CONTEXT_ROUTE_PATH}s?userId=${userId}`)).status).toBe(404);
    const post = await fetch(`${onBase}${ctx(userId)}`, { method: "POST", headers: as("ai-api") });
    await post.text();
    expect(post.status).toBe(404);
  });
});

describe("W10-K AI learner-context route — ai-api caller ceiling", () => {
  it("serves `ai-api` on AI learner-context (opt-in) and refuses `ai-api` on LearnerHome with the SAME 403 as an invalid credential", async () => {
    const userId = await liveLearner();
    const aiAllowed = await get(ctx(userId), as("ai-api"));
    expect(aiAllowed.status).toBe(200);
    expect(isGetAiLearnerContextResponse(aiAllowed.body)).toBe(true);

    const homeAsAi = await get(`${LEARNER_HOME_ROUTE_PATH}?userId=${userId}`, as("ai-api"));
    const homeInvalid = await get(`${LEARNER_HOME_ROUTE_PATH}?userId=${userId}`, as("ai-api", "wrong-credential"));
    expect(homeAsAi.status).toBe(403);
    expect(homeInvalid.status).toBe(403);
    expect((homeAsAi.body as { error?: { code?: unknown; message?: unknown } }).error?.code).toBe("FORBIDDEN");
    expect((homeAsAi.body as { error?: { message?: unknown } }).error?.message).toBe("Invalid service authentication credential.");
    expect((homeAsAi.body as { error?: { message?: unknown } }).error?.message).toBe(
      (homeInvalid.body as { error?: { message?: unknown } }).error?.message,
    );

    // `read-api` stays refused centrally on both routes
    expect((await get(ctx(userId), as("read-api"))).status).toBe(403);
    expect((await get(`${LEARNER_HOME_ROUTE_PATH}?userId=${userId}`, as("read-api"))).status).toBe(403);
  });
});

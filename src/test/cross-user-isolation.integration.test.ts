/**
 * @fileoverview W0-C3 — CANONICAL cross-user isolation suite.
 *
 * The explicit, security-critical suite the migration roadmap (§M10) requires
 * every wave to keep green: one authenticated learner MUST NOT read, mutate,
 * delete, or export another authenticated learner's CURRENT legacy state, and a
 * client-supplied user id is NEVER authority.
 *
 * Identity: two REAL Supabase TEST `auth.users` rows (via `createTestAuthUser`),
 * each issued a cryptographically-verified service token by the shared
 * `TestTokenVerifier` inside `startCronHarness()` for the broad attack matrix,
 * PLUS a separate narrow block that obtains a REAL Supabase-issued ES256 access
 * token and runs it through the PRODUCTION JWKS verifier (`SupabaseTokenVerifier`)
 * — so the security matrix does not rely exclusively on `TestTokenVerifier`.
 *
 * Storage substrate: Planner + Analytics run against real Postgres (embedded
 * PG16); Progress / Settings / Exams run their real route handlers + repository
 * contract over an in-memory store — every one scopes by the verified `userId`.
 * Core `workbook_cards` isolation is checked directly against Postgres RLS.
 *
 * Fail-closed CI gate: when `CI=true` or `KPSS_SECURITY_GATE=1`, a missing /
 * unreachable TEST project (or a failure to create the two identities) FAILS
 * this suite. Only an ordinary local run may skip with a clear reason.
 *
 * This is CURRENT cross-user isolation only. Cross-Preparation isolation is a
 * deliberately-deferred extension point (see the final describe block) — this
 * suite fabricates NO `preparation_id`, ExamVersion, or CurriculumVersion.
 *
 * No secrets are ever logged: tokens/secrets live only in local consts and are
 * never printed, asserted by value, or attached to error messages.
 */

import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createNotFoundError } from "@kpss/contracts";
import {
  HttpServer,
  SupabaseTokenVerifier,
  createAuthMiddleware,
  createServiceAuthHeaders,
  requireAuthenticatedUser,
} from "@kpss/service-core";
import { db } from "@/db/client";
import { withRlsDb } from "@/db/rls-client";
import { workbookCards } from "@/db/schema/legacy";
import { createWorkbookCardCore } from "@/application/workbook";
import {
  createTestAuthUser,
  createTestAuthUserWithAccessToken,
  deleteTestAuthUser,
  pickCanonicalTopicFixtures,
  pickTopicFixtures,
  skipMessage,
  tryConnect,
} from "@/db/__tests__/test-db";
import { resolveTestEnvironment } from "@/db/__tests__/test-env";
import { isSecurityGateMode, securityGateOrSkip } from "@/test/security-gate";
import { startCronHarness, type CronHarness } from "@/test/cron-integration-harness";
import { syntheticLearners } from "@/test/migration/test-data";

/**
 * Fail closed in CI / security-gate mode (`CI=true` or `KPSS_SECURITY_GATE=1`);
 * record a skip reason for an ordinary local run. See `@/test/security-gate`.
 */
function failClosedOrSkip(reason: string): void {
  skipReason = securityGateOrSkip(reason); // throws under the gate; returns the reason locally
}

/**
 * The isolated TEST project runs on a small tier where a single connect can
 * time out transiently. In gate mode, retry a few times before concluding the
 * project is genuinely unreachable — a flaky blip must not fail the gate, but a
 * missing / misconfigured project must.
 */
async function testProjectReachable(): Promise<boolean> {
  // Gate mode retries (each `tryConnect` carries a ~20s connect timeout) so a
  // brief pooler blip does not fail the gate; a genuinely paused / misconfigured
  // project still fails. Kept within the beforeAll hook budget below.
  const attempts = isSecurityGateMode() ? 3 : 1;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    const sql = await tryConnect();
    if (sql) {
      await sql.end({ timeout: 1 }).catch(() => {});
      return true;
    }
    if (attempt < attempts) await new Promise((resolve) => setTimeout(resolve, 6_000));
  }
  return false;
}

let skipReason: string | null = null;
/**
 * W0-X3 MEDIUM-4 — set when the TEST project is reachable and the harness stood
 * up, but the B-owned victim fixture did not seed completely. Every cross-user
 * assertion depends on those ids, so `guard()` turns this into an explicit test
 * failure rather than letting individual subtests silently early-return.
 */
let seedIntegrityError: string | null = null;

interface HttpResult<T = unknown> {
  status: number;
  body: T;
}

/** Minimal request helper. `token` -> user Bearer; `serviceSecret` -> Core pair credential. */
async function call<T = unknown>(
  baseUrl: string,
  path: string,
  options: {
    method?: "GET" | "POST" | "PUT" | "DELETE";
    token?: string;
    serviceSecret?: string;
    body?: unknown;
  } = {},
): Promise<HttpResult<T>> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (options.token) headers.Authorization = `Bearer ${options.token}`;
  if (options.serviceSecret) {
    Object.assign(
      headers,
      createServiceAuthHeaders(
        { callerId: "core", credential: options.serviceSecret },
        headers,
      ),
    );
  }

  const res = await fetch(`${baseUrl}${path}`, {
    method: options.method ?? "GET",
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const text = await res.text();
  let body: unknown = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text;
  }
  return { status: res.status, body: body as T };
}

const TOPIC_COUNT = 4;

let dbAvailable = false;
let h: CronHarness;
let userA: string;
let userB: string;
let tokenA: string;
let tokenB: string;
let topicIds: string[];
let subjectId: string;
let coreTopicId: string;

// Seeded B-owned record ids that A will try to reach.
const bOwned: {
  studySessionId?: string;
  wrongAnswerId?: string;
  srItemId?: string;
  examId?: string;
  plannerTaskId?: string;
  insightId?: string;
  workbookCardId?: string;
} = {};

beforeAll(async () => {
  if (!(await testProjectReachable())) {
    // No isolated TEST project: fail closed under CI / security-gate, skip locally.
    failClosedOrSkip("the isolated TEST Supabase project is not configured or not reachable");
    return;
  }

  // Past the connectivity gate: any failure below is a REAL failure in both
  // modes — a reachable-but-broken security environment must never go green.
  try {
    h = await startCronHarness();
    [userA, userB] = await Promise.all([createTestAuthUser(), createTestAuthUser()]);
  } catch (err) {
    failClosedOrSkip(
      `could not stand up the isolation harness or create the two TEST identities (${err instanceof Error ? err.name : "unknown"})`,
    );
    return;
  }
  dbAvailable = true;
  tokenA = h.token(userA);
  tokenB = h.token(userB);

  const fixtures = await pickCanonicalTopicFixtures(TOPIC_COUNT);
  topicIds = fixtures.map((f) => f.id);
  subjectId = fixtures[0].subjectId;
  // `workbook_cards` is a Core table with a UUID `topic_id` — the service routes
  // above want canonical keys, but the Core RLS path needs a real Core topics.id.
  [{ id: coreTopicId }] = await pickTopicFixtures(1);

  // ---- Seed A-owned state (so A's own reads are non-empty) ----
  await h.seedProgressTopicProgress(userA, topicIds[0], { isCompleted: true, masteryScore: 55 });
  await h.seedProgressSession(userA, { date: "2026-07-10", topicId: topicIds[0], subjectId, questionCount: 10, correct: 8, wrong: 2, blank: 0 });
  await h.seedExam(userA, { name: "A denemesi", type: "genel_deneme", totalQuestions: 120, subjectResults: [{ subjectId, correct: 90, wrong: 20, blank: 10 }] });
  await h.seedSettings(userA, { examDate: "2027-06-20", targetNetTotal: 95, dailyReviewCap: 40 });
  await h.seedPlannerProgram(userA, [
    { date: "2026-07-15", dayNumber: 1, tasks: [{ type: "konu_calisma", title: "A görev", subjectKey: subjectId, topicKey: topicIds[0] }] },
  ]);

  // ---- Seed B-owned state and capture its record ids ----
  await h.seedProgressTopicProgress(userB, topicIds[1], { isCompleted: true, masteryScore: 77 });

  const bSession = await call<{ session?: { id: string }; id?: string }>(h.progressBaseUrl, "/v1/study-sessions", {
    method: "POST",
    token: tokenB,
    body: { date: "2026-07-11", topicId: topicIds[1], subjectId, questionCount: 20, correct: 15, wrong: 5, blank: 0 },
  });
  const bSessionList = await call<Array<{ id: string }>>(h.progressBaseUrl, "/v1/study-sessions", { token: tokenB });
  bOwned.studySessionId = bSession.body.session?.id ?? bSession.body.id ?? bSessionList.body[0]?.id;

  const bWa = await h.seedProgressWrongAnswer(userB, { subjectId, topicId: topicIds[1], mistakeReason: "dikkat_hatasi", correctReasoning: "B gizli" });
  bOwned.wrongAnswerId = bWa.id;

  await h.seedProgressSrItems(userB, { topicId: topicIds[1], nextReviewDate: "2026-01-01", count: 1 });
  const bDue = await call<{ items: Array<{ id: string }> }>(h.progressBaseUrl, "/v1/reviews/due?today=2030-01-01", { token: tokenB });
  bOwned.srItemId = bDue.body.items?.[0]?.id;

  const bExam = await h.seedExam(userB, { name: "B gizli denemesi", type: "genel_deneme", totalQuestions: 120, subjectResults: [{ subjectId, correct: 100, wrong: 10, blank: 10 }] });
  bOwned.examId = bExam.id;

  await h.seedSettings(userB, { examDate: "2028-01-01", targetNetTotal: 30, dailyReviewCap: 90 });

  await h.seedPlannerProgram(userB, [
    { date: "2026-07-15", dayNumber: 1, tasks: [{ type: "konu_calisma", title: "B gizli görev", subjectKey: subjectId, topicKey: topicIds[1] }] },
  ]);
  // /v1/planner/program is a summary (days[].tasksCount); the task rows live in
  // the day detail and the full export (days[].tasks[]).
  const bProgram = await call<{ days: Array<{ tasks: Array<{ id: string }> }> }>(h.plannerBaseUrl, "/v1/planner/export", { token: tokenB });
  bOwned.plannerTaskId = bProgram.body.days?.[0]?.tasks?.[0]?.id;

  bOwned.insightId = await h.seedAnalyticsInsight(userB, { title: "B gizli içgörü", body: "B özel" });

  const bCard = await withRlsDb(userB, (tx) =>
    createWorkbookCardCore(tx, userB, { topicId: coreTopicId, questionFace: "B soru", answerFace: "B cevap" }),
  );
  bOwned.workbookCardId = bCard.id;

  // W0-X3 MEDIUM-4 — past the connectivity gate, an incompletely-seeded victim
  // fixture is a REAL failure: every cross-user assertion below depends on these
  // B-owned ids existing. A missing id used to let SR / Planner subtests quietly
  // `return` (a vanished security assertion) — now it fails loudly via guard().
  const requiredBSeeds: Array<readonly [string, string | undefined]> = [
    ["study session", bOwned.studySessionId],
    ["wrong answer", bOwned.wrongAnswerId],
    ["SR item", bOwned.srItemId],
    ["exam", bOwned.examId],
    ["planner task", bOwned.plannerTaskId],
    ["insight", bOwned.insightId],
    ["workbook card", bOwned.workbookCardId],
  ];
  const unseeded = requiredBSeeds.filter(([, id]) => !id).map(([name]) => name);
  if (unseeded.length > 0) {
    seedIntegrityError = `B-owned victim fixture incomplete — did not seed: ${unseeded.join(", ")}`;
  }
  // Budget: gate-mode reachability retries (<=3 x ~20s + backoff) + harness boot,
  // comfortably under this cap; a genuinely unreachable project throws well before.
}, 180_000);

afterAll(async () => {
  if (!dbAvailable) return;
  await db.delete(workbookCards).where(eq(workbookCards.userId, userA)).catch(() => {});
  await db.delete(workbookCards).where(eq(workbookCards.userId, userB)).catch(() => {});
  await h?.close();
  await Promise.all([
    deleteTestAuthUser(userA).catch(() => {}),
    deleteTestAuthUser(userB).catch(() => {}),
  ]);
});

function guard(name: string): boolean {
  if (!dbAvailable) {
    // Only reached in a non-gate local run (gate mode already threw in beforeAll).
    skipMessage(`${name}${skipReason ? ` — ${skipReason}` : ""}`);
    return false;
  }
  if (seedIntegrityError) {
    // W0-X3 MEDIUM-4 — TEST infra is up but the victim fixture is broken. A
    // security assertion must FAIL here, never silently pass or skip.
    throw new Error(`W0-C3 "${name}" cannot run: ${seedIntegrityError}`);
  }
  return true;
}

describe("W0-C3 · authenticated identity foundation", () => {
  it("A and B are two distinct real TEST auth users with distinct verified tokens", () => {
    if (!guard("identity foundation")) return;
    expect(userA).not.toBe(userB);
    expect(tokenA).not.toBe(tokenB);
    expect(userA).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("an unauthenticated request is rejected (fail-closed)", async () => {
    if (!guard("unauthenticated rejected")) return;
    const res = await call(h.progressBaseUrl, "/v1/wrong-answers");
    expect(res.status).toBe(401);
  });

  it("a garbage bearer token is rejected", async () => {
    if (!guard("garbage token rejected")) return;
    const res = await call(h.progressBaseUrl, "/v1/wrong-answers", { token: "not-a-real-token" });
    expect(res.status).toBe(401);
  });
});

describe("W0-C3 · cross-user READ isolation", () => {
  it("Progress: A's topic-progress list never contains B's topic", async () => {
    if (!guard("progress read isolation")) return;
    const a = await call<Array<{ topicId: string }>>(h.progressBaseUrl, "/v1/progress/topics", { token: tokenA });
    expect(a.status).toBe(200);
    expect(a.body.some((row) => row.topicId === topicIds[1])).toBe(false);
    expect(a.body.some((row) => row.topicId === topicIds[0])).toBe(true);
  });

  it("Progress: A cannot read a topic only B has progress on", async () => {
    if (!guard("progress foreign topic")) return;
    const res = await call(h.progressBaseUrl, `/v1/progress/topics/${encodeURIComponent(topicIds[1])}`, { token: tokenA });
    // Either 404, or an empty/default record — never B's mastery of 77.
    if (res.status === 200) {
      expect((res.body as { masteryScore?: number }).masteryScore ?? 0).not.toBe(77);
    } else {
      expect(res.status).toBe(404);
    }
  });

  it("Study sessions: A's list excludes B's sessions", async () => {
    if (!guard("study session read isolation")) return;
    const a = await call<Array<{ id: string }>>(h.progressBaseUrl, "/v1/study-sessions", { token: tokenA });
    expect(a.body.some((s) => s.id === bOwned.studySessionId)).toBe(false);
  });

  it("Wrong answers: A cannot read B's record by id and A's list excludes it", async () => {
    if (!guard("wrong answer read isolation")) return;
    const byId = await call(h.progressBaseUrl, `/v1/wrong-answers/${bOwned.wrongAnswerId}`, { token: tokenA });
    expect(byId.status).toBe(404);

    const list = await call<{ items: Array<{ id: string }> }>(h.progressBaseUrl, "/v1/wrong-answers", { token: tokenA });
    expect(list.body.items.some((w) => w.id === bOwned.wrongAnswerId)).toBe(false);
  });

  it("SR reviews: A's due/active views reflect only A", async () => {
    if (!guard("sr read isolation")) return;
    const active = await call<{ topicIds?: string[]; activeTopicIds?: string[] }>(
      h.progressBaseUrl,
      "/v1/reviews/active-topic-ids",
      { token: tokenA },
    );
    const ids = active.body.topicIds ?? active.body.activeTopicIds ?? [];
    expect(ids).not.toContain(topicIds[1]);
  });

  it("Practice exams: A cannot read B's exam by id and A's list excludes it", async () => {
    if (!guard("exam read isolation")) return;
    const byId = await call(h.examsBaseUrl, `/v1/exams/${bOwned.examId}`, { token: tokenA });
    expect(byId.status).toBe(404);

    const list = await call<{ items: Array<{ id: string }> }>(h.examsBaseUrl, "/v1/exams", { token: tokenA });
    expect(list.body.items.some((e) => e.id === bOwned.examId)).toBe(false);
  });

  it("Settings: A reads A's settings, never B's values", async () => {
    if (!guard("settings read isolation")) return;
    const a = await call<{ targetNetTotal: number; dailyReviewCap: number }>(h.settingsBaseUrl, "/v1/settings", { token: tokenA });
    expect(a.body.targetNetTotal).toBe(95); // A's seeded value
    expect(a.body.targetNetTotal).not.toBe(30); // B's seeded value
  });

  it("Planner: A's program shows only A's days/tasks", async () => {
    if (!guard("planner read isolation")) return;
    const a = await call<{ days: Array<{ tasks: Array<{ id: string; title: string }> }> }>(
      h.plannerBaseUrl,
      "/v1/planner/export",
      { token: tokenA },
    );
    const allTaskTitles = a.body.days.flatMap((d) => d.tasks.map((t) => t.title));
    expect(allTaskTitles).not.toContain("B gizli görev");
    expect(allTaskTitles).toContain("A görev");
  });

  it("Insights: A's active list excludes B's insight", async () => {
    if (!guard("insight read isolation")) return;
    const a = await call<{ insights: Array<{ id: string }> }>(h.analyticsBaseUrl, "/v1/insights", { token: tokenA });
    expect(a.body.insights.some((i) => i.id === bOwned.insightId)).toBe(false);
  });
});

describe("W0-C3 · cross-user MUTATE / DELETE isolation", () => {
  it("Study sessions: A cannot update or delete B's session; B's session survives", async () => {
    if (!guard("study session mutate isolation")) return;
    const put = await call(h.progressBaseUrl, `/v1/study-sessions/${bOwned.studySessionId}`, {
      method: "PUT",
      token: tokenA,
      body: { subjectId, topicId: topicIds[0], questionCount: 1, correct: 1, wrong: 0, blank: 0 },
    });
    expect(put.status).toBe(404);

    const del = await call(h.progressBaseUrl, `/v1/study-sessions/${bOwned.studySessionId}`, { method: "DELETE", token: tokenA });
    expect(del.status).toBe(404);

    const bList = await call<Array<{ id: string }>>(h.progressBaseUrl, "/v1/study-sessions", { token: tokenB });
    expect(bList.body.some((s) => s.id === bOwned.studySessionId)).toBe(true);
  });

  it("Wrong answers: A cannot update or delete B's record; B's record survives unchanged", async () => {
    if (!guard("wrong answer mutate isolation")) return;
    const put = await call(h.progressBaseUrl, `/v1/wrong-answers/${bOwned.wrongAnswerId}`, {
      method: "PUT",
      token: tokenA,
      body: { subjectId, topicId: topicIds[0], mistakeReason: "kavram_eksigi", correctReasoning: "A ele geçirdi" },
    });
    // An owner-scoped miss is an authorization/not-found outcome, NOT an internal
    // error. 500 is explicitly NOT an accepted result here.
    expect([403, 404]).toContain(put.status);

    const del = await call(h.progressBaseUrl, `/v1/wrong-answers/${bOwned.wrongAnswerId}`, { method: "DELETE", token: tokenA });
    expect([403, 404]).toContain(del.status);

    const bView = await call<{ correctReasoning: string }>(h.progressBaseUrl, `/v1/wrong-answers/${bOwned.wrongAnswerId}`, { token: tokenB });
    expect(bView.status).toBe(200);
    expect(bView.body.correctReasoning).toBe("B gizli");
  });

  it("SR reviews: A cannot submit a review against B's SR item; B's item is untouched", async () => {
    if (!guard("sr submit isolation")) return;
    // W0-X3 MEDIUM-4 — with TEST infra up, a missing seeded SR item is a REAL
    // fixture failure, not a reason to silently drop this security assertion.
    expect(
      bOwned.srItemId,
      "B's SR item was not seeded in beforeAll — the SR seed / due-read contract drifted",
    ).toBeTruthy();

    // Capture B's SR ladder state BEFORE A's cross-user attempt.
    const bDueBefore = await call<{ items: Array<{ id: string; currentStep?: number }> }>(
      h.progressBaseUrl,
      "/v1/reviews/due?today=2030-01-01",
      { token: tokenB },
    );
    const bItemBefore = bDueBefore.body.items.find((i) => i.id === bOwned.srItemId);
    expect(bItemBefore, "B's SR item must be in B's own due list before the test").toBeDefined();

    const res = await call(h.progressBaseUrl, "/v1/reviews/submit", {
      method: "POST",
      token: tokenA,
      body: { srItemId: bOwned.srItemId, result: "hatirladim" },
    });
    expect(res.status).toBeGreaterThanOrEqual(400);

    // B's SR item is untouched: still due for B, same ladder step (A's review
    // neither consumed it nor advanced its schedule).
    const bDueAfter = await call<{ items: Array<{ id: string; currentStep?: number }> }>(
      h.progressBaseUrl,
      "/v1/reviews/due?today=2030-01-01",
      { token: tokenB },
    );
    const bItemAfter = bDueAfter.body.items.find((i) => i.id === bOwned.srItemId);
    expect(
      bItemAfter,
      "B's SR item must still be in B's due list — A's cross-user review must not consume it",
    ).toBeDefined();
    expect(bItemAfter?.currentStep).toBe(bItemBefore?.currentStep);
  });

  it("Practice exams: A cannot update or delete B's exam; B's exam survives", async () => {
    if (!guard("exam mutate isolation")) return;
    const put = await call(h.examsBaseUrl, `/v1/exams/${bOwned.examId}`, {
      method: "PUT",
      token: tokenA,
      body: { name: "A ele geçirdi", type: "genel_deneme", totalQuestions: 120, subjectResults: [{ subjectId, correct: 0, wrong: 120, blank: 0 }] },
    });
    expect(put.status).toBe(404);

    const del = await call(h.examsBaseUrl, `/v1/exams/${bOwned.examId}`, { method: "DELETE", token: tokenA });
    expect(del.status).toBe(404);

    const bView = await call<{ name: string }>(h.examsBaseUrl, `/v1/exams/${bOwned.examId}`, { token: tokenB });
    expect(bView.body.name).toBe("B gizli denemesi");
  });

  it("Settings: A's PUT updates only A; B's settings are unchanged", async () => {
    if (!guard("settings mutate isolation")) return;
    await call(h.settingsBaseUrl, "/v1/settings", {
      method: "PUT",
      token: tokenA,
      body: { examDate: "2027-07-07", targetNetTotal: 100, dailyReviewCap: 50 },
    });
    const b = await call<{ targetNetTotal: number }>(h.settingsBaseUrl, "/v1/settings", { token: tokenB });
    expect(b.body.targetNetTotal).toBe(30); // still B's value
  });

  it("Planner: A cannot change the status of B's task", async () => {
    if (!guard("planner mutate isolation")) return;
    // W0-X3 MEDIUM-4 — a missing seeded Planner task with TEST infra up is a REAL
    // fixture failure, not a silent skip of this cross-user mutation check.
    expect(
      bOwned.plannerTaskId,
      "B's Planner task was not seeded in beforeAll — the Planner export day/task shape drifted",
    ).toBeTruthy();
    const res = await call(h.plannerBaseUrl, `/v1/planner/tasks/${bOwned.plannerTaskId}/status`, {
      method: "POST",
      token: tokenA,
      body: { status: "tamamlandi" },
    });
    expect(res.status).toBeGreaterThanOrEqual(400);

    const bProgram = await call<{ days: Array<{ tasks: Array<{ id: string; status: string }> }> }>(
      h.plannerBaseUrl,
      "/v1/planner/export",
      { token: tokenB },
    );
    const bTask = bProgram.body.days.flatMap((d) => d.tasks).find((t) => t.id === bOwned.plannerTaskId);
    expect(bTask?.status).toBe("bekliyor");
  });

  it("Insights: A cannot mark B's insight as read/archived", async () => {
    if (!guard("insight mutate isolation")) return;
    const read = await call(h.analyticsBaseUrl, `/v1/insights/${bOwned.insightId}/read`, { method: "POST", token: tokenA });
    expect(read.status).toBeGreaterThanOrEqual(400);
    const archive = await call(h.analyticsBaseUrl, `/v1/insights/${bOwned.insightId}/archive`, { method: "POST", token: tokenA });
    expect(archive.status).toBeGreaterThanOrEqual(400);
  });
});

describe("W0-C3 · client-supplied identity is never authority", () => {
  it("query ?userId=B on a user route is ignored — A's token governs", async () => {
    if (!guard("query userId substitution")) return;
    const res = await call<{ days: Array<{ tasks: Array<{ title: string }> }> }>(
      h.plannerBaseUrl,
      `/v1/planner/export?userId=${encodeURIComponent(userB)}`,
      { token: tokenA },
    );
    const titles = res.body.days.flatMap((d) => d.tasks.map((t) => t.title));
    expect(titles).not.toContain("B gizli görev");
    expect(titles).toContain("A görev");
  });

  it("body { userId: B } on a create is ignored — the row is A's", async () => {
    if (!guard("body userId substitution")) return;
    await call(h.progressBaseUrl, "/v1/study-sessions", {
      method: "POST",
      token: tokenA,
      body: { userId: userB, date: "2026-07-20", topicId: topicIds[2], subjectId, questionCount: 5, correct: 5, wrong: 0, blank: 0 },
    });
    const bList = await call<Array<{ topicId: string }>>(h.progressBaseUrl, "/v1/study-sessions", { token: tokenB });
    expect(bList.body.some((s) => s.topicId === topicIds[2])).toBe(false);
    const aList = await call<Array<{ topicId: string }>>(h.progressBaseUrl, "/v1/study-sessions", { token: tokenA });
    expect(aList.body.some((s) => s.topicId === topicIds[2])).toBe(true);
  });

  it("internal endpoint does not trust a forwarded userId from a plain user bearer", async () => {
    if (!guard("internal forwarded identity")) return;
    // A authenticates as a normal user (no service secret) and asks for B's data.
    const spoof = await call(
      h.progressBaseUrl,
      `/v1/internal/progress/study-daily-activity?userId=${encodeURIComponent(userB)}&through=2030-01-01`,
      { token: tokenA },
    );
    // resolveActor falls back to requireAuthenticatedUser(ctx).userId === A.
    // It must NOT 200 with B's data; A's own activity (possibly empty) is fine.
    if (spoof.status === 200) {
      const json = JSON.stringify(spoof.body);
      expect(json).not.toContain(topicIds[1]); // B's topic must not appear
    } else {
      expect(spoof.status).toBeGreaterThanOrEqual(400);
    }
  });

  it("internal endpoint rejects a wrong service secret (fail-closed)", async () => {
    if (!guard("internal wrong secret")) return;
    const res = await call(
      h.progressBaseUrl,
      `/v1/internal/progress/study-daily-activity?userId=${encodeURIComponent(userB)}&through=2030-01-01`,
      { serviceSecret: "definitely-not-the-secret" },
    );
    expect(res.status).toBeGreaterThanOrEqual(400);
  });
});

describe("W0-C3 · export ownership", () => {
  it("each per-domain export contains only the caller's rows", async () => {
    if (!guard("export ownership")) return;

    const progressExport = await call<{ userTopicProgress?: Array<{ topicId: string }> }>(
      h.progressBaseUrl,
      "/v1/progress/export",
      { token: tokenA },
    );
    const exportedTopics = progressExport.body.userTopicProgress?.map((r) => r.topicId) ?? [];
    expect(exportedTopics).not.toContain(topicIds[1]); // B's topic

    const examsExport = await call<{ exams?: Array<{ name: string }> }>(h.examsBaseUrl, "/v1/exams/export", { token: tokenA });
    const exportedExamNames = examsExport.body.exams?.map((e) => e.name) ?? [];
    expect(exportedExamNames).not.toContain("B gizli denemesi");

    const plannerExport = await call<{ days?: Array<{ tasks: Array<{ title: string }> }> }>(
      h.plannerBaseUrl,
      "/v1/planner/export",
      { token: tokenA },
    );
    const exportedTaskTitles = (plannerExport.body.days ?? []).flatMap((d) => d.tasks.map((t) => t.title));
    expect(exportedTaskTitles).not.toContain("B gizli görev");
  });
});

describe("W0-C3 · Core workbook_cards — Postgres RLS + application predicate", () => {
  it("A's RLS context cannot SELECT B's workbook card", async () => {
    if (!guard("workbook rls select")) return;
    const rows = await withRlsDb(userA, (tx) =>
      tx.select().from(workbookCards).where(eq(workbookCards.id, bOwned.workbookCardId!)),
    );
    expect(rows).toHaveLength(0);
  });

  it("A's RLS context cannot UPDATE or DELETE B's workbook card", async () => {
    if (!guard("workbook rls mutate")) return;
    await withRlsDb(userA, (tx) =>
      tx.update(workbookCards).set({ questionFace: "A ele geçirdi" }).where(eq(workbookCards.id, bOwned.workbookCardId!)),
    );
    await withRlsDb(userA, (tx) => tx.delete(workbookCards).where(eq(workbookCards.id, bOwned.workbookCardId!)));

    const [still] = await db
      .select()
      .from(workbookCards)
      .where(and(eq(workbookCards.id, bOwned.workbookCardId!), eq(workbookCards.userId, userB)));
    expect(still?.questionFace).toBe("B soru");
  });
});

/**
 * REPRESENTATIVE REAL-JWT / JWKS PROOF.
 *
 * The broad matrix above uses `TestTokenVerifier` (offline, deterministic). This
 * block adds a narrow proof that the security-critical isolation is NOT relying
 * exclusively on that: a REAL Supabase-issued ES256 access token, verified by
 * the PRODUCTION `SupabaseTokenVerifier` (remote JWKS, issuer + audience
 * checks), still cannot cross the user boundary through `?userId=` substitution
 * or a foreign record id. The route uses the exact production auth primitives
 * every service uses (`createAuthMiddleware` + `requireAuthenticatedUser`),
 * wired into a throwaway `HttpServer` so no domain-service file is touched.
 *
 * This block depends only on Supabase Auth (HTTPS Admin API + JWKS + password
 * sign-in), NOT on the Postgres pooler — so it runs even when the DB path is
 * flaky, as long as the security-critical identity plane is up.
 */
describe("W0-C3 · real Supabase JWT / JWKS representative proof", () => {
  let jwtAvailable = false;
  let jwtSkipReason: string | null = null;
  let realA: { id: string; email: string; accessToken: string } | undefined;
  let realB: { id: string; email: string; accessToken: string } | undefined;
  let miniServer: HttpServer | undefined;
  let miniBaseUrl = "";
  let aRecordId = "";
  let bRecordId = "";
  const records = new Map<string, string>(); // recordId -> owner userId

  beforeAll(async () => {
    // TEST env must at least be *configured* (format/identity check — no connection).
    try {
      resolveTestEnvironment();
    } catch {
      failClosedOrSkip("the isolated TEST Supabase project is not configured");
      jwtSkipReason = skipReason ?? "TEST project not configured";
      return;
    }
    try {
      [realA, realB] = await Promise.all([
        createTestAuthUserWithAccessToken(),
        createTestAuthUserWithAccessToken(),
      ]);
    } catch (err) {
      failClosedOrSkip(
        `could not obtain a real Supabase TEST access token (${err instanceof Error ? err.name : "unknown"})`,
      );
      jwtSkipReason = "real Supabase access-token issuance failed";
      return;
    }

    const { url, anonKey } = resolveTestEnvironment();
    const verifier = new SupabaseTokenVerifier({ supabaseUrl: url, supabaseAnonKey: anonKey });

    const preflight = await verifier.verifyToken(realA.accessToken);
    if (!preflight.valid) {
      failClosedOrSkip(`the production JWKS verifier rejected a freshly-issued TEST token: ${preflight.error}`);
      jwtSkipReason = `JWKS verification unavailable (${preflight.error ?? "unknown"})`;
      return;
    }

    aRecordId = `rec-a-${realA.id.slice(0, 8)}`;
    bRecordId = `rec-b-${realB.id.slice(0, 8)}`;
    records.set(aRecordId, realA.id);
    records.set(bRecordId, realB.id);

    const server = new HttpServer({ serviceName: "kpss-c3-jwt-proof" });
    server.use(createAuthMiddleware(verifier));
    server.get("/v1/me", (ctx) => {
      const { userId } = requireAuthenticatedUser(ctx);
      return {
        userId, // derived from the verified `sub` only — a `?userId=` query is a decoy
        recordIds: [...records.entries()].filter(([, owner]) => owner === userId).map(([id]) => id),
      };
    });
    server.get("/v1/records/:id", (ctx) => {
      const { userId } = requireAuthenticatedUser(ctx);
      const owner = records.get(ctx.params?.id ?? "");
      if (!owner || owner !== userId) throw createNotFoundError("Kayıt bulunamadı.", ctx.requestId);
      return { id: ctx.params?.id, owner };
    });
    const { port } = await server.listen(0, "127.0.0.1");
    miniServer = server;
    miniBaseUrl = `http://127.0.0.1:${port}`;
    jwtAvailable = true;
  }, 60_000);

  afterAll(async () => {
    await miniServer?.close().catch(() => {});
    await Promise.all([
      realA ? deleteTestAuthUser(realA.id).catch(() => {}) : Promise.resolve(),
      realB ? deleteTestAuthUser(realB.id).catch(() => {}) : Promise.resolve(),
    ]);
  });

  function jwtGuard(name: string): boolean {
    if (!jwtAvailable) {
      skipMessage(`${name} — ${jwtSkipReason ?? "real-JWT proof unavailable"}`);
      return false;
    }
    return true;
  }

  it("two real Supabase TEST auth users exist, each with a real ES256 access token", () => {
    if (!jwtGuard("real users + tokens")) return;
    expect(realA!.id).not.toBe(realB!.id);
    expect(realA!.accessToken.split(".")).toHaveLength(3); // compact JWT
    expect(realB!.accessToken).not.toBe(realA!.accessToken);
  });

  it("the production JWKS verifier accepts A's real token and yields sub === A; rejects a non-token", async () => {
    if (!jwtGuard("production verifier accepts A")) return;
    const { url, anonKey } = resolveTestEnvironment();
    const verifier = new SupabaseTokenVerifier({ supabaseUrl: url, supabaseAnonKey: anonKey });
    const result = await verifier.verifyToken(realA!.accessToken);
    expect(result.valid).toBe(true);
    expect(result.claims?.sub).toBe(realA!.id);
    expect((await verifier.verifyToken("clearly-not-a-jwt")).valid).toBe(false);
  });

  it("A's real token + ?userId=B is ignored — /v1/me returns only A's own records", async () => {
    if (!jwtGuard("real token query substitution")) return;
    const res = await call<{ userId: string; recordIds: string[] }>(
      miniBaseUrl,
      `/v1/me?userId=${encodeURIComponent(realB!.id)}`,
      { token: realA!.accessToken },
    );
    expect(res.status).toBe(200);
    expect(res.body.userId).toBe(realA!.id);
    expect(res.body.recordIds).toEqual([aRecordId]);
    expect(res.body.recordIds).not.toContain(bRecordId);
  });

  it("A's real token cannot fetch B's record by foreign id", async () => {
    if (!jwtGuard("real token foreign record id")) return;
    const own = await call(miniBaseUrl, `/v1/records/${aRecordId}`, { token: realA!.accessToken });
    expect(own.status).toBe(200);
    const foreign = await call(miniBaseUrl, `/v1/records/${bRecordId}`, { token: realA!.accessToken });
    expect(foreign.status).toBe(404);
  });

  it("a tampered token is rejected on the production verifier path", async () => {
    if (!jwtGuard("tampered token rejected")) return;
    const tampered = `${realA!.accessToken.slice(0, -6)}AAAAAA`;
    const res = await call(miniBaseUrl, "/v1/me", { token: tampered });
    expect(res.status).toBe(401);
  });
});

/**
 * FUTURE EXTENSION POINT — cross-Preparation isolation.
 *
 * When Preparation ships (roadmap W3), a learner's state becomes scoped by
 * `preparation_id` in addition to `user_id`, and this suite MUST grow a parallel
 * axis: learner L, authorized for preparation P1, must not read/mutate their own
 * (or anyone's) P2-scoped state through a P1 context, and a selected Preparation
 * conveys zero rights over historical/other Preparations (§SEC13/§SEC18).
 *
 * Nothing here fabricates that world: there is no `preparation_id`, ExamVersion,
 * or CurriculumVersion in the current model, and these guards prove it so the
 * extension is added deliberately, not accidentally inherited.
 */
describe("W0-C3 · cross-Preparation isolation (deferred extension point)", () => {
  it("the current learner model carries no preparation_id / ExamVersion / CurriculumVersion", () => {
    const forbidden = /(preparation_id|preparationId|exam_version|examVersion|curriculum_version|curriculumVersion)/;
    const dump = JSON.stringify(syntheticLearners);
    expect(forbidden.test(dump)).toBe(false);
  });

  it.todo("cross-Preparation read isolation — add when Preparation (W3) exists");
  it.todo("cross-Preparation mutate isolation — add when Preparation (W3) exists");
  it.todo("a selected Preparation conveys zero rights over other Preparations — add with W3");
});

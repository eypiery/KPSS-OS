/**
 * W8-B — the `platform-planner` caller ceiling, proven on the Planner owner over real HTTP (WAVE8_EXECUTION_BRIEF T6).
 *
 * `platform-planner` is registered in `PLANNER_SERVICE_AUTH_CALLERS_JSON` ONLY for `planner.get-planner-baseline`. The
 * same credential must not unlock any other Planner path (SEC10 / SEC12): every other route treats it EXACTLY like an
 * invalid credential (403 on the service-only routes; the mixed user-JWT-or-service routes fall through to end-user
 * authentication with the invalid-credential status), and no row, outbox row or stream position of the learner it
 * names changes. The existing ceilings are unchanged: `read-api` is still served on the day snapshot route and
 * `platform-preparation` on the learner-state evidence route, `core` keeps its workload paths, and none of them — nor
 * `platform-learning` — is served on the planner-baseline route. The composed app runs over the real PostgreSQL
 * adapter (embedded engine under `npm test`) so every internal route is registered. Synthetic callers and learners only.
 */

import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { TestTokenVerifier, createServiceAuthHeaders } from "@kpss/service-core";
import { createPlannerApp, type PlannerAppInstance } from "../app.js";
import { PostgresPlannerRepository } from "../adapters/postgres-planner-repository.js";
import { CanonicalPlannerCurriculumProvider } from "../adapters/providers.js";
import { MockPlannerClock } from "../domain/clock.js";
import { PLANNER_BASELINE_PATH } from "../routes/planner-baseline.js";
import { createTestPlannerDatabase, type TestPostgresInstance } from "./test-pg-helper.js";

const CRED = {
  "platform-planner": "synthetic-w8b-ceiling-platform-planner-credential",
  "read-api": "synthetic-w8b-ceiling-read-api-credential",
  "platform-preparation": "synthetic-w8b-ceiling-platform-preparation-credential",
  "platform-learning": "synthetic-w8b-ceiling-platform-learning-credential",
  core: "synthetic-w8b-ceiling-core-credential",
} as const;
const LEGACY = "synthetic-w8b-ceiling-legacy-secret";
const USER = randomUUID();

const own = (callerId: keyof typeof CRED) => createServiceAuthHeaders({ callerId, credential: CRED[callerId] });
const invalidCredential = () => createServiceAuthHeaders({ callerId: "core", credential: "synthetic-w8b-ceiling-wrong" });

async function errorBody(res: Response): Promise<{ status: number; code: string; message: string }> {
  const body = (await res.json()) as { error: { code: string; message: string } };
  return { status: res.status, code: body.error.code, message: body.error.message };
}

let db: TestPostgresInstance;
let app: PlannerAppInstance;
let base: string;
let dayId: string;
let taskId: string;

beforeAll(async () => {
  db = await createTestPlannerDatabase();
  app = createPlannerApp({
    config: { port: 0, environment: "test", serviceName: "kpss-planner-w8b-ceiling", serviceAuthCallersJson: JSON.stringify(CRED), serviceSecret: LEGACY },
    verifier: new TestTokenVerifier(),
    dbClient: db.sql,
    clock: new MockPlannerClock("2026-07-15"),
  });
  base = `http://127.0.0.1:${(await app.server.listen(0)).port}`;
  await new PostgresPlannerRepository(db.sql).ensureProvisioned(USER, "2026-07-15", new CanonicalPlannerCurriculumProvider());
  const [row] = await db.sql<{ day_id: string; task_id: string }[]>`
    SELECT d.id::text AS day_id, t.id::text AS task_id FROM program_days d JOIN tasks t ON t.program_day_id = d.id
    WHERE d.user_id = ${USER}::uuid AND d.date = DATE '2026-07-15' ORDER BY t.sort_order LIMIT 1
  `;
  dayId = row!.day_id;
  taskId = row!.task_id;
});

afterAll(async () => {
  await app?.close();
  await db?.close();
});

/** Every row, outbox row and stream position of the learner (what a write would change). */
async function footprint(): Promise<string> {
  const [r] = await db.sql<{ f: string }[]>`
    SELECT concat_ws('|',
      (SELECT count(*) FROM program_days WHERE user_id = ${USER}::uuid),
      (SELECT string_agg(id::text || is_rest_day::text || coalesce(closed_at::text, '-'), ',' ORDER BY id) FROM program_days WHERE user_id = ${USER}::uuid),
      (SELECT string_agg(id::text || status || carry_count::text, ',' ORDER BY id) FROM tasks WHERE user_id = ${USER}::uuid),
      (SELECT count(*) FROM domain_outbox WHERE aggregate_id = ${USER}),
      (SELECT coalesce(max(last_sequence), 0) FROM planner_stream WHERE user_id = ${USER}::uuid),
      (SELECT coalesce(max(last_sequence), 0) FROM planner_fact_stream WHERE user_id = ${USER}::uuid)
    ) AS f
  `;
  return r!.f;
}

interface Route {
  readonly label: string;
  readonly method: "GET" | "POST";
  readonly path: () => string;
  readonly body?: () => unknown;
  /** The status an invalid credential gets here (service-only routes 403; mixed routes fall through to user auth). */
  readonly invalidStatus: number;
}

const OTHER_ROUTES: readonly Route[] = [
  { label: "internal pending-closures", method: "GET", path: () => "/v1/internal/planner/pending-closures?perUserLimit=2&totalLimit=50", invalidStatus: 403 },
  { label: "internal day snapshot", method: "GET", path: () => `/v1/internal/planner/days/snapshot?userId=${USER}`, invalidStatus: 403 },
  { label: "internal learner-state evidence", method: "GET", path: () => "/v1/internal/planner/learner-state-evidence?limit=5", invalidStatus: 403 },
  { label: "internal rest day", method: "POST", path: () => `/v1/internal/planner/program-days/${dayId}/rest`, body: () => ({ userId: USER }), invalidStatus: 403 },
  { label: "internal carryover", method: "POST", path: () => "/v1/internal/planner/closing/2026-07-15/carryover", body: () => ({ userId: USER }), invalidStatus: 401 },
  { label: "internal seal", method: "POST", path: () => "/v1/internal/planner/closing/2026-07-15/seal", body: () => ({ userId: USER }), invalidStatus: 401 },
  { label: "program (resolveActor)", method: "GET", path: () => `/v1/planner/program?userId=${USER}`, invalidStatus: 401 },
  { label: "today (resolveActor)", method: "GET", path: () => `/v1/planner/today?userId=${USER}`, invalidStatus: 401 },
  { label: "export (resolveActor)", method: "GET", path: () => `/v1/planner/export?userId=${USER}`, invalidStatus: 401 },
  { label: "task status (resolveActor)", method: "POST", path: () => `/v1/planner/tasks/${taskId}/status`, body: () => ({ userId: USER, status: "tamamlandi" }), invalidStatus: 401 },
  {
    label: "append (resolveActor)",
    method: "POST",
    path: () => "/v1/planner/tasks/append",
    body: () => ({ userId: USER, date: "2026-07-15", subjectKey: "matematik", topicKey: null, type: "tekrar", title: "x" }),
    invalidStatus: 401,
  },
];

function send(route: Route, headers: Record<string, string>): Promise<Response> {
  const body = route.body?.();
  return fetch(`${base}${route.path()}`, {
    method: route.method,
    headers: body === undefined ? headers : { ...headers, "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

describe("W8-B — platform-planner is refused on every other Planner route", () => {
  it.each(OTHER_ROUTES.map((r) => [r.label, r] as const))("%s treats platform-planner exactly like an invalid credential and changes nothing", async (_label, route) => {
    const before = await footprint();
    const planner = await errorBody(await send(route, own("platform-planner")));
    const invalid = await errorBody(await send(route, invalidCredential()));
    expect(planner.status).toBe(route.invalidStatus);
    expect(planner).toEqual(invalid);
    expect(await footprint()).toBe(before);
  });

  it("the service-only routes answer platform-planner with a generic 403 that names neither the caller nor the ceiling", async () => {
    const GENERIC = ["Invalid service authentication credential.", "Internal endpoint requires service authentication."];
    for (const route of OTHER_ROUTES.filter((r) => r.invalidStatus === 403)) {
      const body = await errorBody(await send(route, own("platform-planner")));
      expect([body.status, body.code], route.label).toEqual([403, "FORBIDDEN"]);
      expect(GENERIC, route.label).toContain(body.message);
    }
  });
});

describe("W8-B — the existing ceilings are unchanged and the baseline route serves only platform-planner", () => {
  it("read-api is still served on the day snapshot, platform-preparation on the evidence route, core on its workload paths", async () => {
    expect((await fetch(`${base}/v1/internal/planner/days/snapshot?userId=${USER}`, { headers: own("read-api") })).status).toBe(200);
    expect((await fetch(`${base}/v1/internal/planner/learner-state-evidence?limit=5`, { headers: own("platform-preparation") })).status).toBe(200);
    expect((await fetch(`${base}/v1/internal/planner/pending-closures?perUserLimit=2&totalLimit=50`, { headers: own("core") })).status).toBe(200);
    expect((await fetch(`${base}/v1/planner/program?userId=${USER}`, { headers: own("core") })).status).toBe(200);
  });

  it("the planner-baseline route serves platform-planner and refuses read-api, platform-preparation, platform-learning and core alike", async () => {
    // the uuid right before USER, so the one-learner page is USER's even on a persistent live database
    const hex = (BigInt(`0x${USER.replace(/-/g, "")}`) - BigInt(1)).toString(16).padStart(32, "0");
    const before = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
    const path = `${base}${PLANNER_BASELINE_PATH}?afterUserId=${before}&limit=1`;
    const ok = await fetch(path, { headers: own("platform-planner") });
    expect(ok.status).toBe(200);
    const page = (await ok.json()) as { learners: Array<{ userId: string; days: unknown[] }> };
    expect(page.learners.map((l) => [l.userId, l.days.length])).toEqual([[USER.toLowerCase(), 82]]);
    const invalid = await errorBody(await fetch(path, { headers: invalidCredential() }));
    expect(invalid.status).toBe(403);
    for (const callerId of ["read-api", "platform-preparation", "platform-learning", "core"] as const) {
      expect(await errorBody(await fetch(path, { headers: own(callerId) })), callerId).toEqual(invalid);
    }
  });
});

/**
 * @fileoverview W10-H — the `ai-api` caller ceiling on the Planner owner over real HTTP (WAVE10_EXECUTION_BRIEF §4 "W10-H").
 *
 * `ai-api` holds a Planner pair credential SOLELY for `GET /v1/planner/today` (the owner opt-in).
 * The same credential must not unlock any other Planner route — mutating or non-allowlisted read (SEC10 / SEC12):
 *  - service-only routes refuse `ai-api` with the generic 403 `"Invalid service authentication credential."` (or
 *    existing service-auth refusal) identical to an invalid credential, changing no row, outbox row or stream position;
 *  - mixed user-JWT-or-service routes and user-JWT routes treat `ai-api` identically to an invalid credential (401)
 *    and leave the database footprint unchanged;
 *  - existing ceilings (`read-api`, `platform-preparation`, `platform-planner`) remain unchanged and cannot call `today`.
 * The composed app runs over the real PostgreSQL adapter (embedded engine under `npm test`) so every internal route
 * is registered. Synthetic callers, credentials and learners only.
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
  "ai-api": "synthetic-w10h-ceiling-ai-api-credential",
  "read-api": "synthetic-w10h-ceiling-read-api-credential",
  "platform-preparation": "synthetic-w10h-ceiling-platform-preparation-credential",
  "platform-planner": "synthetic-w10h-ceiling-platform-planner-credential",
  core: "synthetic-w10h-ceiling-core-credential",
} as const;
const LEGACY = "synthetic-w10h-ceiling-legacy-secret";
const USER = randomUUID();
const USER_TOKEN = "synthetic-w10h-planner-user-jwt";

const own = (callerId: keyof typeof CRED) => createServiceAuthHeaders({ callerId, credential: CRED[callerId] });
const invalidCredential = () => createServiceAuthHeaders({ callerId: "core", credential: "synthetic-w10h-ceiling-wrong" });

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
  const verifier = new TestTokenVerifier();
  verifier.registerMockToken(USER_TOKEN, { sub: USER, email: "w10h-planner@kpss.test", role: "authenticated" });

  app = createPlannerApp({
    config: {
      port: 0,
      environment: "test",
      serviceName: "kpss-planner-w10h-ceiling",
      serviceAuthCallersJson: JSON.stringify(CRED),
      serviceSecret: LEGACY,
    },
    verifier,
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
  readonly invalidStatus: number;
}

const REFUSED_ROUTES: readonly Route[] = [
  { label: "internal pending-closures", method: "GET", path: () => "/v1/internal/planner/pending-closures?perUserLimit=2&totalLimit=50", invalidStatus: 403 },
  { label: "internal day snapshot", method: "GET", path: () => `/v1/internal/planner/days/snapshot?userId=${USER}`, invalidStatus: 403 },
  { label: "internal learner-state evidence", method: "GET", path: () => "/v1/internal/planner/learner-state-evidence?limit=5", invalidStatus: 403 },
  { label: "internal planner-baseline", method: "GET", path: () => `${PLANNER_BASELINE_PATH}?limit=1`, invalidStatus: 403 },
  { label: "internal rest day (mutating)", method: "POST", path: () => `/v1/internal/planner/program-days/${dayId}/rest`, body: () => ({ userId: USER }), invalidStatus: 403 },
  { label: "internal carryover (mutating)", method: "POST", path: () => "/v1/internal/planner/closing/2026-07-15/carryover", body: () => ({ userId: USER }), invalidStatus: 401 },
  { label: "internal seal (mutating)", method: "POST", path: () => "/v1/internal/planner/closing/2026-07-15/seal", body: () => ({ userId: USER }), invalidStatus: 401 },
  { label: "program (non-allowlisted read)", method: "GET", path: () => `/v1/planner/program?userId=${USER}`, invalidStatus: 401 },
  { label: "export (user read)", method: "GET", path: () => `/v1/planner/export?userId=${USER}`, invalidStatus: 401 },
  { label: "task status (mutating)", method: "POST", path: () => `/v1/planner/tasks/${taskId}/status`, body: () => ({ userId: USER, status: "tamamlandi" }), invalidStatus: 401 },
  {
    label: "append (mutating)",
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

describe("W10-H — ai-api is refused on every non-allowlisted Planner route", () => {
  it.each(REFUSED_ROUTES.map((r) => [r.label, r] as const))(
    "%s treats ai-api identically to an invalid credential and changes nothing",
    async (_label, route) => {
      const before = await footprint();
      const ai = await errorBody(await send(route, own("ai-api")));
      const invalid = await errorBody(await send(route, invalidCredential()));
      expect(ai.status).toBe(route.invalidStatus);
      expect(ai).toEqual(invalid);
      expect(await footprint()).toBe(before);
    },
  );

  it("service-only routes answer ai-api with a generic 403 that names neither the caller nor the ceiling", async () => {
    const GENERIC = ["Invalid service authentication credential.", "Internal endpoint requires service authentication."];
    for (const route of REFUSED_ROUTES.filter((r) => r.invalidStatus === 403)) {
      const body = await errorBody(await send(route, own("ai-api")));
      expect([body.status, body.code], route.label).toEqual([403, "FORBIDDEN"]);
      expect(GENERIC, route.label).toContain(body.message);
    }
  });
});

describe("W10-H — ai-api is served on GET /v1/planner/today and existing ceilings stay unchanged", () => {
  it("GET /v1/planner/today serves ai-api, core, and end-user JWT, and refuses other ceiling callers", async () => {
    const todayUrl = `${base}/v1/planner/today?userId=${USER}`;
    const aiRes = await fetch(todayUrl, { headers: own("ai-api") });
    expect(aiRes.status).toBe(200);
    expect(await aiRes.json()).toMatchObject({ programDay: { dayNumber: 1, date: "2026-07-15" } });

    expect((await fetch(todayUrl, { headers: own("core") })).status).toBe(200);
    expect((await fetch(`${base}/v1/planner/today`, { headers: { Authorization: `Bearer ${USER_TOKEN}` } })).status).toBe(200);

    const invalid = await errorBody(await fetch(todayUrl, { headers: invalidCredential() }));
    for (const caller of ["read-api", "platform-preparation", "platform-planner"] as const) {
      expect(await errorBody(await fetch(todayUrl, { headers: own(caller) })), caller).toEqual(invalid);
    }
  });

  it("existing ceilings remain served on their own routes", async () => {
    expect((await fetch(`${base}/v1/internal/planner/days/snapshot?userId=${USER}`, { headers: own("read-api") })).status).toBe(200);
    expect((await fetch(`${base}/v1/internal/planner/learner-state-evidence?limit=5`, { headers: own("platform-preparation") })).status).toBe(200);
    expect((await fetch(`${base}${PLANNER_BASELINE_PATH}?limit=1`, { headers: own("platform-planner") })).status).toBe(200);
    expect((await fetch(`${base}/v1/internal/planner/pending-closures?perUserLimit=2&totalLimit=50`, { headers: own("core") })).status).toBe(200);
    expect((await fetch(`${base}/v1/planner/program?userId=${USER}`, { headers: own("core") })).status).toBe(200);
  });
});

/**
 * @fileoverview W10-H — the `ai-api` caller ceiling on the Settings owner over real HTTP (WAVE10_EXECUTION_BRIEF §4 "W10-H").
 *
 * `ai-api` holds a Settings pair credential SOLELY for `GET /v1/internal/settings/user` (the owner opt-in).
 * The same credential must not unlock any other Settings route — mutating or non-allowlisted read (SEC10 / SEC12):
 *  - `/v1/internal/settings/refresh-candidates`, `/refresh-attempt`, `/refresh-success`, and `/refresh-markers`
 *    refuse `ai-api` with the exact same 403 `"Invalid service authentication credential."` as an invalid credential,
 *    leaving refresh markers unchanged;
 *  - user-JWT routes (`PUT /v1/settings`, `POST /v1/settings/default`, `GET /v1/settings`, `/export`, `/import`) answer
 *    401 and mutate nothing;
 *  - `core` keeps its workload access; `read-api` and other ceiling callers are refused on `/v1/internal/settings/user`.
 * In-memory repository keeps this DB-free. Synthetic callers, credentials and learners only.
 */

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { TestTokenVerifier, createServiceAuthHeaders } from "@kpss/service-core";
import { InMemorySettingsRepository } from "../adapters/in-memory-settings-repository.js";
import { createSettingsApp, type SettingsAppInstance } from "../app.js";

const CRED = {
  "ai-api": "synthetic-w10h-ceiling-ai-api-credential",
  core: "synthetic-w10h-ceiling-core-credential",
  "read-api": "synthetic-w10h-ceiling-read-api-credential",
} as const;
type Caller = keyof typeof CRED;
const LEGACY = "synthetic-w10h-ceiling-legacy-secret";
const USER = "11111111-aaaa-4000-8000-000000000057";
const USER_TOKEN = "synthetic-w10h-settings-user-jwt";
const DENIAL = "Invalid service authentication credential.";

const own = (callerId: Caller) => createServiceAuthHeaders({ callerId, credential: CRED[callerId] });
const invalidCredential = () => createServiceAuthHeaders({ callerId: "core", credential: "synthetic-w10h-wrong" });

async function errorBody(res: Response): Promise<{ status: number; code: string; message: string }> {
  const body = (await res.json()) as { error: { code: string; message: string } };
  return { status: res.status, code: body.error.code, message: body.error.message };
}

let app: SettingsAppInstance;
let base: string;
let repo: InMemorySettingsRepository;
let invalidInternalBody: { status: number; code: string; message: string };

beforeAll(async () => {
  repo = new InMemorySettingsRepository();
  await repo.createDefaultSettings(USER, {});

  const verifier = new TestTokenVerifier();
  verifier.registerMockToken(USER_TOKEN, { sub: USER, email: "w10h-settings@kpss.test", role: "authenticated" });

  app = createSettingsApp({
    config: {
      port: 0,
      environment: "test",
      serviceName: "kpss-settings-w10h-ceiling",
      serviceAuthCallersJson: JSON.stringify(CRED),
      serviceSecret: LEGACY,
    },
    verifier,
    repository: repo,
  });
  base = `http://127.0.0.1:${(await app.server.listen(0)).port}`;

  const probe = await fetch(`${base}/v1/internal/settings/refresh-markers?userId=${USER}`, { headers: invalidCredential() });
  expect(probe.status).toBe(403);
  invalidInternalBody = await errorBody(probe);
  expect(invalidInternalBody.message).toBe(DENIAL);
});

afterAll(async () => {
  await app?.close();
});

interface Route {
  readonly label: string;
  readonly method: "GET" | "POST" | "PUT";
  readonly path: string;
  readonly body?: unknown;
  readonly invalidStatus: number;
}

const REFUSED_ROUTES: readonly Route[] = [
  // Mutating internal routes
  {
    label: "POST /v1/internal/settings/refresh-attempt (mutating)",
    method: "POST",
    path: "/v1/internal/settings/refresh-attempt",
    body: { userId: USER },
    invalidStatus: 403,
  },
  {
    label: "POST /v1/internal/settings/refresh-success (mutating)",
    method: "POST",
    path: "/v1/internal/settings/refresh-success",
    body: { userId: USER, date: "2026-07-15" },
    invalidStatus: 403,
  },
  // Non-allowlisted internal read/query routes
  {
    label: "POST /v1/internal/settings/refresh-candidates",
    method: "POST",
    path: "/v1/internal/settings/refresh-candidates",
    body: { today: "2026-07-15", priorityUserIds: [], priorityLimit: 5, totalLimit: 10 },
    invalidStatus: 403,
  },
  {
    label: "GET /v1/internal/settings/refresh-markers",
    method: "GET",
    path: `/v1/internal/settings/refresh-markers?userId=${USER}`,
    invalidStatus: 403,
  },
  // User-JWT mutating and read routes
  {
    label: "PUT /v1/settings (mutating user route)",
    method: "PUT",
    path: "/v1/settings",
    body: { examDate: "2026-10-18", targetNetTotal: 105, targetNets: {}, dailyReviewCap: 30, srDebtThreshold: 5, theme: "dark" },
    invalidStatus: 401,
  },
  {
    label: "POST /v1/settings/default (mutating user route)",
    method: "POST",
    path: "/v1/settings/default",
    body: {},
    invalidStatus: 401,
  },
  {
    label: "GET /v1/settings (user read)",
    method: "GET",
    path: "/v1/settings",
    invalidStatus: 401,
  },
  {
    label: "GET /v1/settings/export (user read)",
    method: "GET",
    path: "/v1/settings/export",
    invalidStatus: 401,
  },
  {
    label: "PUT /v1/settings/import (mutating user route)",
    method: "PUT",
    path: "/v1/settings/import",
    body: {
      examDate: "2026-10-18",
      targetNetTotal: 105,
      targetNets: {},
      dailyReviewCap: 30,
      srDebtThreshold: 5,
      theme: "dark",
    },
    invalidStatus: 401,
  },
];

function send(route: Route, headers: Record<string, string>): Promise<Response> {
  return fetch(`${base}${route.path}`, {
    method: route.method,
    headers: route.body === undefined ? headers : { ...headers, "Content-Type": "application/json" },
    body: route.body === undefined ? undefined : JSON.stringify(route.body),
  });
}

describe("W10-H — ai-api is refused on every non-allowlisted Settings route", () => {
  it.each(REFUSED_ROUTES.map((r) => [r.label, r] as const))(
    "%s treats ai-api identically to an invalid credential and changes no state",
    async (_label, route) => {
      const beforeSettings = await repo.getSettings(USER);
      const beforeMarkers = await repo.refreshSchedule.getRefreshMarkers(USER);

      const ai = await errorBody(await send(route, own("ai-api")));
      const invalid = await errorBody(await send(route, invalidCredential()));
      expect(ai.status).toBe(route.invalidStatus);
      expect(ai).toEqual(invalid);
      if (route.invalidStatus === 403) {
        expect(ai).toEqual(invalidInternalBody);
      }

      expect(await repo.getSettings(USER)).toEqual(beforeSettings);
      expect(await repo.refreshSchedule.getRefreshMarkers(USER)).toEqual(beforeMarkers);
    },
  );
});

describe("W10-H — ai-api is served on its /v1/internal/settings/user opt-in", () => {
  it("GET /v1/internal/settings/user serves ai-api and core, and refuses read-api with the SAME 403", async () => {
    const path = `${base}/v1/internal/settings/user?userId=${USER}`;
    const aiRes = await fetch(path, { headers: own("ai-api") });
    expect(aiRes.status).toBe(200);
    expect(await aiRes.json()).toMatchObject({ userId: USER, examDate: "2026-10-04" });

    const coreRes = await fetch(path, { headers: own("core") });
    expect(coreRes.status).toBe(200);

    const readApiRes = await fetch(path, { headers: own("read-api") });
    expect(readApiRes.status).toBe(403);
    expect(await errorBody(readApiRes)).toEqual(invalidInternalBody);

    // core keeps access to the other internal routes
    const markersRes = await fetch(`${base}/v1/internal/settings/refresh-markers?userId=${USER}`, { headers: own("core") });
    expect(markersRes.status).toBe(200);
    // user JWT keeps access to /v1/settings
    const userRes = await fetch(`${base}/v1/settings`, { headers: { Authorization: `Bearer ${USER_TOKEN}` } });
    expect(userRes.status).toBe(200);
  });
});

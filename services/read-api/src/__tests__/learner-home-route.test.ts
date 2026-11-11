/**
 * @fileoverview W4-O — the read server over real HTTP (port 0 on loopback) and the server configuration resolvers:
 * health probes, caller authentication + the exact `core` allowlist (the projection-read-only `read-api` workload and any
 * other registered workload are refused with the SAME 403), query validation (auth first), 404 for a fenced learner and an
 * unknown path, and an unknown learner as a valid all-warming 200. And (W4-O finding) the server never migrates: on an
 * unmigrated store it starts, applies no DDL and reports not-ready until the worker / `db:migrate` created the schema.
 */

import { randomUUID } from "node:crypto";
import { LEARNER_HOME_ROUTE_PATH, isLearnerHomeResponse } from "@kpss/contracts";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { resolveReadApiPort, resolveReadApiServerConfig, resolveReadApiServiceAuthCallersJson } from "../config.js";
import { recordLearnerHomePreparation } from "../projection/learner-home-read-model.js";
import { LEARNER_HOME_PROJECTION } from "../projection/study-session-source.js";
import { fenceAndPurgeUser } from "../projection/subject-fence.js";
import { createReadApiServer, createReadApiServiceAuthPolicy, startReadApiServer } from "../server/read-api-server.js";
import { READ_SERVER_SCHEMA_TABLES, missingReadServerSchemaTables, runReadApiMigrations } from "../db/migrate.js";
import { createTestL4Database, createUnmigratedTestL4Database, type TestDb } from "./test-db.js";

const CREDENTIALS = { core: "core-pair-credential-1", "read-api": "read-api-pair-credential-2", analytics: "analytics-pair-credential-3" } as const;
const REGISTRY = JSON.stringify(CREDENTIALS);
const PREP = "00000000-0000-4000-8000-00000000c0c0";
const NOW = new Date("2026-11-11T09:00:00Z");

let db: TestDb;
let server: ReturnType<typeof createReadApiServer>;
let base: string;

beforeAll(async () => {
  db = await createTestL4Database();
  server = createReadApiServer({ sql: db.sql, serviceAuthCallersJson: REGISTRY, now: () => NOW });
  const { port } = await startReadApiServer(server, 0, "127.0.0.1");
  base = `http://127.0.0.1:${port}`;
});
afterAll(async () => {
  await server?.close();
  await db?.close();
});

function as(caller: keyof typeof CREDENTIALS | null, credential?: string): Record<string, string> {
  if (caller === null) return {};
  return { "x-service-caller": caller, "x-service-auth": credential ?? CREDENTIALS[caller] };
}

async function get(path: string, headers: Record<string, string> = as("core")): Promise<{ status: number; body: unknown; text: string; headers: Headers }> {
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

const home = (userId: string): string => `${LEARNER_HOME_ROUTE_PATH}?userId=${userId}`;

async function liveLearner(): Promise<string> {
  const userId = randomUUID();
  for (const [i, source] of ["progress.study_sessions", "planner.days", "assessment.exams", "progress.review_items", "analytics.insights"].entries()) {
    await db.sql`
      INSERT INTO projection_checkpoints (projection_name, projection_version, source_name, source_stream, user_id, bootstrap_mode, baseline_attached, last_applied_sequence, highest_seen_sequence, stream_state)
      VALUES (${LEARNER_HOME_PROJECTION.name}, ${LEARNER_HOME_PROJECTION.version}, ${source}, ${userId}, ${userId}::uuid, 'SNAPSHOT_REQUIRED', true, ${i + 1}, ${i + 1}, 'LIVE')
    `;
  }
  await db.sql`
    INSERT INTO learner_home_review_items (projection_version, user_id, review_item_id, ref_type, topic_id, wrong_answer_id, current_step, next_review_date, status, lapse_count)
    VALUES (${LEARNER_HOME_PROJECTION.version}, ${userId}::uuid, ${randomUUID()}::uuid, 'konu', 'mat-1', NULL, 1, '2026-11-01'::date, 'aktif', 0)
  `;
  await recordLearnerHomePreparation(db.sql, LEARNER_HOME_PROJECTION, userId, PREP);
  return userId;
}

describe("W4-O read server — health", () => {
  it("serves liveness and a real L4 readiness probe without authentication", async () => {
    expect(await get("/health/live", {})).toMatchObject({ status: 200, body: { status: "alive" } });
    expect(await get("/health/ready", {})).toMatchObject({ status: 200, body: { status: "ready" } });
  });
});

describe("W4-O read server — never migrates (the worker / db:migrate own the L4 schema)", () => {
  it("starts on an UNMIGRATED store, creates nothing, answers 503 not-ready until the schema exists, then ready", async () => {
    const empty = await createUnmigratedTestL4Database();
    const own = createReadApiServer({ sql: empty.sql, serviceAuthCallersJson: REGISTRY, now: () => NOW });
    try {
      const { port } = await startReadApiServer(own, 0, "127.0.0.1");
      const probe = async () => {
        const res = await fetch(`http://127.0.0.1:${port}/health/ready`);
        return { status: res.status, body: (await res.json()) as unknown };
      };
      expect(await probe()).toEqual({ status: 503, body: { status: "unavailable", reason: "read-api schema not migrated" } });
      expect(await probe()).toMatchObject({ status: 503 }); // re-checked, never cached as ready
      // starting and probing applied no DDL: every read-model table is still missing
      expect(await missingReadServerSchemaTables(empty.sql)).toEqual([...READ_SERVER_SCHEMA_TABLES]);
      // the worker (or db:migrate) migrates — the server becomes ready without a restart
      await runReadApiMigrations(empty.sql);
      expect(await missingReadServerSchemaTables(empty.sql)).toEqual([]);
      expect(await probe()).toEqual({ status: 200, body: { status: "ready" } });
    } finally {
      await own.close();
      await empty.close();
    }
  });
});

describe("W4-O read server — caller authentication and the exact `core` allowlist", () => {
  it("serves caller `core` with a valid pair credential", async () => {
    const userId = await liveLearner();
    const res = await get(home(userId));
    expect(res.status).toBe(200);
    expect(isLearnerHomeResponse(res.body)).toBe(true);
    expect(res.body).toMatchObject({ userId, preparationId: PREP, today: "2026-11-11", tiles: { reviewQueueCount: { status: "ready", value: 1 } } });
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it("refuses no credential, a wrong credential, an unregistered caller, the projection-read-only read-api workload and any other registered workload — all with the SAME 403", async () => {
    const userId = await liveLearner();
    const denials = [
      {},
      as("core", "wrong-credential"),
      as("core", CREDENTIALS.analytics),
      { "x-service-caller": "stranger", "x-service-auth": "whatever" },
      { "x-service-auth": CREDENTIALS.core },
      { authorization: `Bearer ${CREDENTIALS.core}` },
      as("read-api"),
      as("analytics"),
    ];
    const messages = new Set<string>();
    for (const headers of denials) {
      const res = await get(home(userId), headers);
      expect(res.status, JSON.stringify(Object.keys(headers))).toBe(403);
      expect(res.text).not.toContain(userId);
      expect(res.text).not.toContain(CREDENTIALS.core);
      messages.add(String((res.body as { error?: { message?: unknown } }).error?.message));
    }
    expect([...messages]).toEqual(["Invalid service authentication credential."]);
  });

  it("authenticates BEFORE it validates: an unauthenticated malformed request is 403, never 400", async () => {
    expect((await get(`${LEARNER_HOME_ROUTE_PATH}?userId=nope`, {})).status).toBe(403);
    expect((await get(LEARNER_HOME_ROUTE_PATH, as("read-api"))).status).toBe(403);
  });
});

describe("W4-O read server — validation, 404 and the empty learner", () => {
  it("rejects anything but exactly one UUID userId with 400", async () => {
    const userId = randomUUID();
    for (const query of ["", "?userId=", "?userId=not-a-uuid", `?userId=${userId}&userId=${userId}`, `?userId=${userId}&preparationId=${PREP}`, `?user=${userId}`, `?userId=${userId}x`]) {
      const res = await get(`${LEARNER_HOME_ROUTE_PATH}${query}`);
      expect(res.status, query).toBe(400);
      expect(res.body, query).toMatchObject({ success: false, error: { code: "BAD_REQUEST" } });
    }
  });

  it("an unknown learner is a valid 200 with every source WARMING and every tile warming (the unresolved-Preparation rule)", async () => {
    const userId = randomUUID();
    const res = await get(home(userId));
    expect(res.status).toBe(200);
    expect(isLearnerHomeResponse(res.body)).toBe(true);
    const body = res.body as { preparationId: unknown; sources: Array<{ streamState: string; watermark: number }>; tiles: Record<string, unknown> };
    expect(body.preparationId).toBeNull();
    expect(body.sources.every((s) => s.streamState === "WARMING" && s.watermark === 0)).toBe(true);
    expect(Object.values(body.tiles)).toEqual(Array(9).fill({ status: "warming" }));
  });

  it("a fenced (purged) learner is 404 without echoing the learner id", async () => {
    const userId = await liveLearner();
    await fenceAndPurgeUser(db.sql, userId);
    const res = await get(home(userId));
    expect(res.status).toBe(404);
    expect(res.body).toMatchObject({ success: false, error: { code: "NOT_FOUND" } });
    expect(res.text).not.toContain(userId);
  });

  it("serves nothing else: other paths and other verbs on the route are 404", async () => {
    const userId = randomUUID();
    expect((await get(`${LEARNER_HOME_ROUTE_PATH}/extra?userId=${userId}`)).status).toBe(404);
    expect((await get(`/v1/internal/learner-homes?userId=${userId}`)).status).toBe(404);
    expect((await get("/")).status).toBe(404);
    const post = await fetch(`${base}${home(userId)}`, { method: "POST", headers: as("core") });
    await post.text();
    expect(post.status).toBe(404);
  });
});

describe("W4-O read server — strict Stage-1 policy", () => {
  it("refuses a registry that is malformed or does not register caller `core` (fail closed at start)", () => {
    expect(() => createReadApiServiceAuthPolicy("not json")).toThrow(/READ_API_SERVICE_AUTH_CALLERS_JSON is malformed/);
    expect(() => createReadApiServiceAuthPolicy("{}")).toThrow(/malformed/);
    expect(() => createReadApiServiceAuthPolicy(JSON.stringify({ "read-api": "x-1" }))).toThrow(/must register the caller "core"/);
    expect(() => createReadApiServer({ sql: db.sql, serviceAuthCallersJson: JSON.stringify({ analytics: "x-1" }) })).toThrow(/core/);
    expect(createReadApiServiceAuthPolicy(JSON.stringify({ core: "x-1" }))).toMatchObject({ mode: "stage1" });
  });
});

describe("W4-O server configuration — zero fallback", () => {
  const l4 = "postgres://u:p@db-host:5432/read_api";
  const good = { READ_API_DATABASE_URL: l4, READ_API_PORT: "3010", READ_API_SERVICE_AUTH_CALLERS_JSON: REGISTRY };

  it("READ_API_PORT is required and must be an integer in 1..65535", () => {
    expect(resolveReadApiPort({ READ_API_PORT: "3010" })).toBe(3010);
    expect(resolveReadApiPort({ READ_API_PORT: " 65535 " })).toBe(65535);
    for (const bad of [undefined, "", "0", "65536", "-1", "30.5", "3010abc", "0x10", "08"]) {
      expect(() => resolveReadApiPort({ READ_API_PORT: bad }), String(bad)).toThrow(/READ_API_PORT/);
    }
    expect(() => resolveReadApiPort({ PORT: "3010" })).toThrow(/READ_API_PORT is required/);
  });

  it("READ_API_SERVICE_AUTH_CALLERS_JSON is required, has no legacy-secret fallback, and is never echoed", () => {
    expect(resolveReadApiServiceAuthCallersJson({ READ_API_SERVICE_AUTH_CALLERS_JSON: REGISTRY })).toBe(REGISTRY);
    for (const other of ["READ_API_SERVICE_SECRET", "SERVICE_SECRET", "INTERNAL_SERVICE_SECRET"]) {
      expect(() => resolveReadApiServiceAuthCallersJson({ [other]: "x" }), other).toThrow(/READ_API_SERVICE_AUTH_CALLERS_JSON is required/);
    }
    expect(() => resolveReadApiServiceAuthCallersJson({ READ_API_SERVICE_AUTH_CALLERS_JSON: "   " })).toThrow(/required/);
  });

  it("resolveReadApiServerConfig needs the L4 URL, the port and the registry; the backbone is not needed", () => {
    expect(resolveReadApiServerConfig(good)).toEqual({ readApiDatabaseUrl: l4, port: 3010, serviceAuthCallersJson: REGISTRY });
    for (const missing of Object.keys(good)) {
      const env: Record<string, string | undefined> = { ...good, [missing]: undefined };
      expect(() => resolveReadApiServerConfig(env), missing).toThrow(new RegExp(missing));
    }
  });

  it("the L4 store must not be another service's logical database, and the inbound registry must not reuse an outbound credential", () => {
    expect(() => resolveReadApiServerConfig({ ...good, PROGRESS_DATABASE_URL: "postgres://x:y@DB-HOST/read_api" })).toThrow(/same logical database as PROGRESS_DATABASE_URL/);
    expect(() => resolveReadApiServerConfig({ ...good, READ_API_PROGRESS_SERVICE_SECRET: CREDENTIALS.core })).toThrow(/must not reuse the READ_API_PROGRESS_SERVICE_SECRET credential/);
    let message = "";
    try {
      resolveReadApiServerConfig({ ...good, KPSS_PLATFORM_SERVICE_SECRET: CREDENTIALS.analytics });
    } catch (e) {
      message = e instanceof Error ? e.message : "";
    }
    expect(message).toMatch(/KPSS_PLATFORM_SERVICE_SECRET/);
    expect(message).not.toContain(CREDENTIALS.analytics);
    expect(() => resolveReadApiServerConfig({ ...good, READ_API_PROGRESS_SERVICE_SECRET: "a-different-one" })).not.toThrow();
  });
});

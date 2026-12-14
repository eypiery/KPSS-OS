/**
 * @fileoverview W4-R — the Planner command routes report the causal position of their write
 * (docs/architecture/W4O_TO_W4T_READ_PATH.md "W4-R"; PLATFORM_ARCHITECTURE §R6).
 *
 * Against the real PostgreSQL repository (embedded PGlite under `npm test`): a task status change and a rest-day
 * declaration return, additively, `causal: { stream: "planner.days", streamSequence }` where the sequence is the
 * `aggregateVersion` of the LAST `planner.day.changed` event the transaction committed (= the learner stream position
 * right after the write). A write that emitted nothing (a status set to the status it already has) carries no `causal`
 * field, and a refused write carries none either. Every other field of the response is unchanged. Synthetic learners only.
 */

import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { TestTokenVerifier } from "@kpss/service-core";
import { createTestPlannerDatabase, type TestPostgresInstance } from "./test-pg-helper.js";
import { PostgresPlannerRepository } from "../adapters/postgres-planner-repository.js";
import {
  CanonicalPlannerCurriculumProvider,
  InMemoryPlannerProgressProvider,
  InMemoryPlannerSettingsProvider,
} from "../adapters/providers.js";
import { createPlannerApp, type PlannerAppInstance } from "../app.js";
import { MockPlannerClock } from "../domain/clock.js";
import { readPlannerStreamSequence } from "../events/planner-stream.js";

const curriculum = new CanonicalPlannerCurriculumProvider();
const TOKEN = "w4r-planner-jwt";

let db: TestPostgresInstance;
let repo: PostgresPlannerRepository;
let app: PlannerAppInstance;
let base: string;
let userId: string;

/** The learner's last committed outbox event sequence, read independently from the outbox rows. */
async function lastOutboxSequence(): Promise<number> {
  const rows = await db.sql<{ envelope: unknown }[]>`SELECT envelope FROM domain_outbox WHERE aggregate_id = ${userId} AND aggregate_type = 'learner_planner_days' /* W8-P isolation: only the W4-L planner.day.changed stream (facts share aggregate_id) */`;
  const versions = rows.map((r) => (typeof r.envelope === "string" ? JSON.parse(r.envelope) : r.envelope) as { aggregateVersion: number });
  return versions.reduce((max, e) => Math.max(max, e.aggregateVersion), 0);
}

async function post(path: string, body: unknown): Promise<{ status: number; json: Record<string, unknown> }> {
  const res = await fetch(`${base}${path}`, {
    method: "POST",
    headers: { authorization: `Bearer ${TOKEN}`, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  return { status: res.status, json: (await res.json()) as Record<string, unknown> };
}

beforeAll(async () => {
  db = await createTestPlannerDatabase();
  repo = new PostgresPlannerRepository(db.sql);
  userId = randomUUID();
  await repo.ensureProvisioned(userId, "2026-07-15", curriculum);
  const verifier = new TestTokenVerifier();
  verifier.registerMockToken(TOKEN, { sub: userId, role: "authenticated" });
  app = createPlannerApp({
    config: { port: 0, environment: "test", serviceName: "kpss-planner-w4r-causal" },
    verifier,
    repository: repo,
    clock: new MockPlannerClock("2026-07-15"),
    progressProvider: new InMemoryPlannerProgressProvider(),
    settingsProvider: new InMemoryPlannerSettingsProvider(),
    curriculumProvider: curriculum,
  });
  base = `http://127.0.0.1:${(await app.server.listen(0)).port}`;
});

afterAll(async () => {
  await app?.close();
  await db?.close();
});

async function dayWithTasks(from: number): Promise<{ id: string; tasks: { id: string; status: string }[] }> {
  for (let n = from; n < 82; n++) {
    const day = await repo.getProgramDay(userId, n);
    if (day && day.tasks.length > 0) return day;
  }
  throw new Error("no program day with tasks");
}

describe("W4-R — Planner command responses carry the causal position", () => {
  it("task status: causal = planner.days at the sequence of the write's last committed event; the task body is unchanged", async () => {
    const task = (await dayWithTasks(21)).tasks[0];
    const before = await readPlannerStreamSequence(db.sql, userId);
    const res = await post(`/v1/planner/tasks/${task.id}/status`, { status: "tamamlandi" });
    expect(res.status).toBe(200);
    const after = await readPlannerStreamSequence(db.sql, userId);
    expect(after).toBe(before + 1);
    expect(res.json.causal).toEqual({ stream: "planner.days", streamSequence: after });
    expect(await lastOutboxSequence()).toBe(after);
    expect(res.json.id).toBe(task.id);
    expect(res.json.status).toBe("tamamlandi");
  });

  it("task status set to the status it already has emits nothing and carries NO causal field", async () => {
    const task = (await dayWithTasks(23)).tasks[0];
    await repo.setTaskStatus(userId, task.id, { status: "tamamlandi" });
    const before = await readPlannerStreamSequence(db.sql, userId);
    const res = await post(`/v1/planner/tasks/${task.id}/status`, { status: "tamamlandi" });
    expect(res.status).toBe(200);
    expect(await readPlannerStreamSequence(db.sql, userId)).toBe(before);
    expect(Object.prototype.hasOwnProperty.call(res.json, "causal")).toBe(false);
  });

  it("rest day: causal is the LAST of the declaration's events (the day and the next day it carried tasks into)", async () => {
    const day = await dayWithTasks(30);
    const before = await readPlannerStreamSequence(db.sql, userId);
    const res = await post(`/v1/planner/program-days/${day.id}/rest`, {});
    expect(res.status).toBe(200);
    const after = await readPlannerStreamSequence(db.sql, userId);
    expect(after).toBeGreaterThan(before);
    expect(res.json).toEqual({ ok: true, causal: { stream: "planner.days", streamSequence: after } });
    expect(await lastOutboxSequence()).toBe(after);
  });

  it("task append (createExam's follow-up): causal = planner.days at the appended day's event; a dedupe hit carries none (review finding 2)", async () => {
    const before = await readPlannerStreamSequence(db.sql, userId);
    const res = await post("/v1/planner/tasks/append", { type: "deneme_analizi", title: "W4-R deneme — Analiz" });
    expect(res.status).toBe(200);
    const after = await readPlannerStreamSequence(db.sql, userId);
    expect(after).toBe(before + 1);
    expect(res.json.causal).toEqual({ stream: "planner.days", streamSequence: after });
    expect(await lastOutboxSequence()).toBe(after);
    expect(res.json.title).toBe("W4-R deneme — Analiz");

    const dedupe = await post("/v1/planner/tasks/append", { type: "deneme_analizi", title: "W4-R deneme — Analiz", dedupeByTitle: true });
    expect(dedupe.status).toBe(200);
    expect(await readPlannerStreamSequence(db.sql, userId)).toBe(after);
    expect(Object.prototype.hasOwnProperty.call(dedupe.json, "causal")).toBe(false);
  });

  it("a refused write carries no causal field and consumes no sequence", async () => {
    const day = await dayWithTasks(30); // already a rest day (previous test)
    const before = await readPlannerStreamSequence(db.sql, userId);
    const res = await post(`/v1/planner/program-days/${day.id}/rest`, {});
    expect(res.status).toBe(400);
    expect(Object.prototype.hasOwnProperty.call(res.json, "causal")).toBe(false);
    expect(await readPlannerStreamSequence(db.sql, userId)).toBe(before);
  });
});

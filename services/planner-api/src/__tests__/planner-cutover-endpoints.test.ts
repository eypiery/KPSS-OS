/**
 * @fileoverview PLANNER-CUTOVER-A — in-process proofs for the new application-traffic
 * endpoints (reconcile / metrics-input / day-states / append / export-import) and
 * the internal service-auth seam.
 */

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { TestTokenVerifier } from "@kpss/service-core";
import { createPlannerApp, type PlannerAppInstance } from "../app.js";
import { InMemoryPlannerRepository } from "../adapters/in-memory-planner-repository.js";
import {
  CanonicalPlannerCurriculumProvider,
  InMemoryPlannerProgressProvider,
  InMemoryPlannerSettingsProvider,
} from "../adapters/providers.js";
import { MockPlannerClock } from "../domain/clock.js";

const SERVICE_SECRET = "planner-internal-secret-cutover-test";
const USER_A = "11111111-aaaa-4000-8000-000000000001";
const USER_B = "22222222-bbbb-4000-8000-000000000002";
const TOKEN_A = "test-jwt-planner-cutover-a";

describe("PLANNER-CUTOVER-A: application-traffic endpoints + internal auth", () => {
  let app: PlannerAppInstance;
  let repo: InMemoryPlannerRepository;
  let progress: InMemoryPlannerProgressProvider;
  let clock: MockPlannerClock;
  let baseUrl: string;

  beforeAll(async () => {
    const verifier = new TestTokenVerifier();
    verifier.registerMockToken(TOKEN_A, { sub: USER_A, email: "a@kpss.test", role: "authenticated" });

    repo = new InMemoryPlannerRepository();
    progress = new InMemoryPlannerProgressProvider();
    clock = new MockPlannerClock("2026-07-15");

    app = createPlannerApp({
      config: { port: 0, environment: "test", serviceName: "kpss-planner-cutover-test", serviceSecret: SERVICE_SECRET },
      verifier,
      repository: repo,
      clock,
      progressProvider: progress,
      settingsProvider: new InMemoryPlannerSettingsProvider(),
      curriculumProvider: new CanonicalPlannerCurriculumProvider(),
    });
    const { port } = await app.server.listen(0);
    baseUrl = `http://127.0.0.1:${port}`;

    await repo.ensureProvisioned(USER_A, "2026-07-15", new CanonicalPlannerCurriculumProvider());
  });

  afterAll(async () => {
    await app.close();
  });

  it("reconcile (user JWT): auto-completes a soru_cozumu task from question totals", async () => {
    const day = await repo.getProgramDay(USER_A, 3);
    const soru = day!.tasks.find((t) => t.type === "soru_cozumu" && t.targetQuestions !== null)!;
    progress.setTaskCount(soru.id, soru.targetQuestions!);

    const res = await fetch(`${baseUrl}/v1/planner/tasks/reconcile`, {
      method: "POST",
      headers: { Authorization: `Bearer ${TOKEN_A}`, "Content-Type": "application/json" },
      body: JSON.stringify({ taskIds: [soru.id] }),
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.reconciled[0]).toMatchObject({ taskId: soru.id, status: "tamamlandi", changed: true });
    expect(body.affectedDates).toContain(day!.date);
  });

  it("reconcile (internal service auth): explicit userId honoured only with the secret", async () => {
    const day = await repo.getProgramDay(USER_A, 4);
    const soru = day!.tasks.find((t) => t.type === "soru_cozumu" && t.targetQuestions !== null)!;
    progress.setTaskCount(soru.id, soru.targetQuestions!);

    const ok = await fetch(`${baseUrl}/v1/planner/tasks/reconcile`, {
      method: "POST",
      headers: { "x-service-auth": SERVICE_SECRET, "Content-Type": "application/json" },
      body: JSON.stringify({ userId: USER_A, taskIds: [soru.id] }),
    });
    expect(ok.status).toBe(200);
    expect((await ok.json()).reconciled[0].status).toBe("tamamlandi");

    const noAuth = await fetch(`${baseUrl}/v1/planner/tasks/reconcile`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: USER_A, taskIds: [soru.id] }),
    });
    expect(noAuth.status).toBe(401);

    const badAuth = await fetch(`${baseUrl}/v1/planner/tasks/reconcile`, {
      method: "POST",
      headers: { "x-service-auth": "wrong-secret", "Content-Type": "application/json" },
      body: JSON.stringify({ userId: USER_A, taskIds: [soru.id] }),
    });
    expect(badAuth.status).toBe(401);
  });

  it("metrics-input (internal): raw Planner day state, cross-user safe", async () => {
    const res = await fetch(
      `${baseUrl}/v1/planner/days/2026-07-15/metrics-input?userId=${USER_A}`,
      { headers: { "x-service-auth": SERVICE_SECRET } },
    );
    expect(res.status).toBe(200);
    const m = await res.json();
    expect(m.exists).toBe(true);
    expect(m.programStarted).toBe(true);
    expect(m.tasksTotal).toBeGreaterThan(0);

    const other = await fetch(
      `${baseUrl}/v1/planner/days/2026-07-15/metrics-input?userId=${USER_B}`,
      { headers: { "x-service-auth": SERVICE_SECRET } },
    );
    expect((await other.json()).exists).toBe(false);
  });

  it("day-states (internal): per-day flags through a date", async () => {
    const res = await fetch(
      `${baseUrl}/v1/planner/day-states?through=2026-07-18&userId=${USER_A}`,
      { headers: { "x-service-auth": SERVICE_SECRET } },
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.states.length).toBe(4);
    expect(body.states[0].date).toBe("2026-07-15");
  });

  it("append (user JWT): adds a Planner task; append (internal) requires the secret+userId", async () => {
    const jwtRes = await fetch(`${baseUrl}/v1/planner/tasks/append`, {
      method: "POST",
      headers: { Authorization: `Bearer ${TOKEN_A}`, "Content-Type": "application/json" },
      body: JSON.stringify({ type: "deneme_analizi", title: "Deneme analizi", date: "2026-07-15" }),
    });
    expect(jwtRes.status).toBe(200);
    expect((await jwtRes.json()).type).toBe("deneme_analizi");

    const internalRes = await fetch(`${baseUrl}/v1/planner/tasks/append`, {
      method: "POST",
      headers: { "x-service-auth": SERVICE_SECRET, "Content-Type": "application/json" },
      body: JSON.stringify({ userId: USER_A, type: "tekrar", title: "Sistemsel tekrar", date: "2026-07-15" }),
    });
    expect(internalRes.status).toBe(200);
  });

  it("export/import (user JWT): round-trips through the API", async () => {
    const exp = await fetch(`${baseUrl}/v1/planner/export`, {
      headers: { Authorization: `Bearer ${TOKEN_A}` },
    });
    expect(exp.status).toBe(200);
    const snapshot = await exp.json();
    expect(snapshot.days.length).toBe(82);

    // wipe + re-import into the same user
    (repo as unknown as { clear: () => void }).clear();
    await repo.ensureProvisioned(USER_B, "2026-07-15", new CanonicalPlannerCurriculumProvider());

    const imp = await fetch(`${baseUrl}/v1/planner/import`, {
      method: "POST",
      headers: { Authorization: `Bearer ${TOKEN_A}`, "Content-Type": "application/json" },
      body: JSON.stringify({ days: snapshot.days }),
    });
    expect(imp.status).toBe(200);
    expect((await imp.json()).daysImported).toBe(82);
  });

  it("internal rest-day route rejects a request without the service secret", async () => {
    const res = await fetch(`${baseUrl}/v1/internal/planner/program-days/${crypto.randomUUID()}/rest`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: USER_A }),
    });
    expect(res.status).toBe(403);
  });

  it("pending-closures (internal): fair cross-user backlog window, service secret only", async () => {
    (repo as unknown as { clear: () => void }).clear();
    await repo.ensureProvisioned(USER_A, "2026-07-15", new CanonicalPlannerCurriculumProvider());
    await repo.ensureProvisioned(USER_B, "2026-07-15", new CanonicalPlannerCurriculumProvider());
    clock.setToday("2026-07-18");
    // USER_A already closed its first overdue day; USER_B closed nothing.
    await repo.sealDay(USER_A, "2026-07-15");

    const forbidden = await fetch(
      `${baseUrl}/v1/internal/planner/pending-closures?perUserLimit=2&totalLimit=50`,
    );
    expect(forbidden.status).toBe(403);

    const res = await fetch(
      `${baseUrl}/v1/internal/planner/pending-closures?perUserLimit=2&totalLimit=50`,
      { headers: { "x-service-auth": SERVICE_SECRET } },
    );
    expect(res.status).toBe(200);
    const { items } = await res.json();

    const byUser = (uid: string) =>
      items.filter((i: { userId: string }) => i.userId === uid).map((i: { closingDate: string }) => i.closingDate);
    // date < today(07-18) and unsealed, oldest two per user
    expect(byUser(USER_A)).toEqual(["2026-07-16", "2026-07-17"]);
    expect(byUser(USER_B)).toEqual(["2026-07-15", "2026-07-16"]);
    // fair ordering: every user's rn=1 (their oldest overdue day) before any rn=2
    expect(items.map((i: { userId: string; closingDate: string }) => [i.userId, i.closingDate])).toEqual([
      [USER_B, "2026-07-15"],
      [USER_A, "2026-07-16"],
      [USER_B, "2026-07-16"],
      [USER_A, "2026-07-17"],
    ]);

    clock.setToday("2026-07-15");
  });

  it("pending-closures (internal): rejects out-of-range limits", async () => {
    const bad = await fetch(
      `${baseUrl}/v1/internal/planner/pending-closures?perUserLimit=0&totalLimit=50`,
      { headers: { "x-service-auth": SERVICE_SECRET } },
    );
    expect(bad.status).toBe(400);
  });
});

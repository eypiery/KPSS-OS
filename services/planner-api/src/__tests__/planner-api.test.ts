import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import { createPlannerApp, type PlannerAppInstance } from "../app.js";
import { InMemoryPlannerRepository } from "../adapters/in-memory-planner-repository.js";
import {
  CanonicalPlannerCurriculumProvider,
  InMemoryPlannerProgressProvider,
  InMemoryPlannerSettingsProvider,
} from "../adapters/providers.js";
import { MockPlannerClock } from "../domain/clock.js";
import { TestTokenVerifier } from "@kpss/service-core";
import type {
  EnsureProgramProvisionedResponse,
  PlannerMetaDto,
  PlannerProgramDayDto,
  PlannerProgramOverviewDto,
  PlannerTaskDto,
  PlannerTodayDto,
} from "@kpss/contracts";

describe("PLANNER-SERVICE-EXTRACT-A: Standalone Planner API Independent Tests", () => {
  let app: PlannerAppInstance;
  let repo: InMemoryPlannerRepository;
  let clock: MockPlannerClock;
  let testVerifier: TestTokenVerifier;
  let progressProvider: InMemoryPlannerProgressProvider;
  let settingsProvider: InMemoryPlannerSettingsProvider;
  let curriculumProvider: CanonicalPlannerCurriculumProvider;
  let serverUrl: string;

  const USER_A_ID = "11111111-aaaa-4000-8000-000000000001";
  const USER_B_ID = "22222222-bbbb-4000-8000-000000000002";
  const TOKEN_A = "test-jwt-token-planner-user-a";
  const TOKEN_B = "test-jwt-token-planner-user-b";
  const INVALID_TOKEN = "invalid-expired-garbage-token";

  beforeAll(async () => {
    testVerifier = new TestTokenVerifier();
    testVerifier.registerMockToken(TOKEN_A, {
      sub: USER_A_ID,
      email: "planner_a@kpss.test",
      role: "authenticated",
    });
    testVerifier.registerMockToken(TOKEN_B, {
      sub: USER_B_ID,
      email: "planner_b@kpss.test",
      role: "authenticated",
    });

    repo = new InMemoryPlannerRepository();
    clock = new MockPlannerClock("2026-07-15");
    progressProvider = new InMemoryPlannerProgressProvider();
    settingsProvider = new InMemoryPlannerSettingsProvider();
    curriculumProvider = new CanonicalPlannerCurriculumProvider();

    app = createPlannerApp({
      config: {
        port: 0,
        environment: "test",
        serviceName: "kpss-planner-api-test",
      },
      verifier: testVerifier,
      repository: repo,
      clock,
      progressProvider,
      settingsProvider,
      curriculumProvider,
    });

    const { port } = await app.server.listen(0);
    serverUrl = `http://127.0.0.1:${port}`;
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  beforeEach(() => {
    repo.clear();
    clock.setToday("2026-07-15");
  });

  it("1. Health Live: Returns alive status", async () => {
    const res = await fetch(`${serverUrl}/health/live`);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.status).toBe("alive");
  });

  it("2. Health Ready: Returns ready status", async () => {
    const res = await fetch(`${serverUrl}/health/ready`);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.status).toBe("ready");
  });

  it("3. Meta: Returns canonical 82-day / 399-task program metadata", async () => {
    const res = await fetch(`${serverUrl}/meta`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as PlannerMetaDto;
    expect(body.service).toBe("kpss-planner-api-test");
    expect(body.canonicalProgram.totalDays).toBe(82);
    expect(body.canonicalProgram.totalTasks).toBe(399);
    expect(body.canonicalProgram.firstDate).toBe("2026-07-15");
    expect(body.canonicalProgram.examDate).toBe("2026-10-04");
  });

  it("4. Missing auth returns 401 Unauthorized", async () => {
    const res = await fetch(`${serverUrl}/v1/planner/program`);
    expect(res.status).toBe(401);
  });

  it("5. Invalid auth token returns 401 Unauthorized", async () => {
    const res = await fetch(`${serverUrl}/v1/planner/program`, {
      headers: { Authorization: `Bearer ${INVALID_TOKEN}` },
    });
    expect(res.status).toBe(401);
  });

  it("6. POST /v1/planner/provisioning/ensure provisions 82 days and 399 tasks idempotently", async () => {
    const res = await fetch(`${serverUrl}/v1/planner/provisioning/ensure`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${TOKEN_A}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ provisioningDate: "2026-07-15" }),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as EnsureProgramProvisionedResponse;
    expect(body.status).toBe("provisioned");
    expect(body.daysCreated).toBe(82);
    expect(body.tasksCreated).toBe(399);

    // Repeat provisioning is idempotent
    const repeat = await fetch(`${serverUrl}/v1/planner/provisioning/ensure`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${TOKEN_A}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ provisioningDate: "2026-07-15" }),
    });
    expect(repeat.status).toBe(200);
    const repeatBody = (await repeat.json()) as EnsureProgramProvisionedResponse;
    expect(repeatBody.status).toBe("already_provisioned");
  });

  it("7. GET /v1/planner/program returns full program overview", async () => {
    await repo.ensureProvisioned(USER_A_ID, "2026-07-15", curriculumProvider);

    const res = await fetch(`${serverUrl}/v1/planner/program`, {
      headers: { Authorization: `Bearer ${TOKEN_A}` },
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as PlannerProgramOverviewDto;
    expect(body.totalDays).toBe(82);
    expect(body.days.length).toBe(82);
    expect(body.days[0].dayNumber).toBe(1);
    expect(body.days[0].date).toBe("2026-07-15");
  });

  it("8. GET /v1/planner/program/:dayNumber returns day detail with tasks", async () => {
    await repo.ensureProvisioned(USER_A_ID, "2026-07-15", curriculumProvider);

    const res = await fetch(`${serverUrl}/v1/planner/program/1`, {
      headers: { Authorization: `Bearer ${TOKEN_A}` },
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as PlannerProgramDayDto;
    expect(body.dayNumber).toBe(1);
    expect(body.date).toBe("2026-07-15");
    expect(body.tasks.length).toBeGreaterThan(0);
    expect(body.tasks[0].status).toBe("bekliyor");
  });

  it("9. GET /v1/planner/today returns today's tasks and focus", async () => {
    await repo.ensureProvisioned(USER_A_ID, "2026-07-15", curriculumProvider);
    clock.setToday("2026-07-15");

    const res = await fetch(`${serverUrl}/v1/planner/today`, {
      headers: { Authorization: `Bearer ${TOKEN_A}` },
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as PlannerTodayDto;
    expect(body.todayDate).toBe("2026-07-15");
    expect(body.programDay).not.toBeNull();
    expect(body.programDay?.dayNumber).toBe(1);
    expect(body.pendingTasksCount).toBeGreaterThan(0);
  });

  it("10. POST /v1/planner/tasks/:id/status updates task status", async () => {
    await repo.ensureProvisioned(USER_A_ID, "2026-07-15", curriculumProvider);
    const day1 = await repo.getProgramDay(USER_A_ID, 1);
    const task = day1?.tasks[0];
    expect(task).toBeDefined();

    // Mark completed
    const res = await fetch(`${serverUrl}/v1/planner/tasks/${task!.id}/status`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${TOKEN_A}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ status: "tamamlandi" }),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as PlannerTaskDto;
    expect(body.status).toBe("tamamlandi");
    expect(body.completedAt).not.toBeNull();
  });

  it("11. POST /v1/planner/program-days/:id/rest declares rest day and moves pending tasks to next day", async () => {
    await repo.ensureProvisioned(USER_A_ID, "2026-07-15", curriculumProvider);
    const day1 = await repo.getProgramDay(USER_A_ID, 1);
    expect(day1).toBeDefined();
    const day1InitialPending = day1!.tasks.filter((t) => t.status === "bekliyor").length;

    const res = await fetch(`${serverUrl}/v1/planner/program-days/${day1!.id}/rest`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${TOKEN_A}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({}),
    });
    expect(res.status).toBe(200);

    const day1After = await repo.getProgramDay(USER_A_ID, 1);
    expect(day1After?.isRestDay).toBe(true);
    // All day 1 pending tasks are now devredildi
    expect(day1After?.tasks.every((t) => t.status === "devredildi")).toBe(true);

    const day2After = await repo.getProgramDay(USER_A_ID, 2);
    // Day 2 received the carried tasks
    const carriedInDay2 = day2After?.tasks.filter((t) => t.carriedFromTaskId !== null);
    expect(carriedInDay2?.length).toBe(day1InitialPending);
  });

  it("12. Cross-User Isolation: User B cannot access or mutate User A program or tasks", async () => {
    await repo.ensureProvisioned(USER_A_ID, "2026-07-15", curriculumProvider);
    const day1A = await repo.getProgramDay(USER_A_ID, 1);
    const taskA = day1A!.tasks[0];

    // User B requesting their own program gets empty overview
    const resB = await fetch(`${serverUrl}/v1/planner/program`, {
      headers: { Authorization: `Bearer ${TOKEN_B}` },
    });
    expect(resB.status).toBe(200);
    const bodyB = (await resB.json()) as PlannerProgramOverviewDto;
    expect(bodyB.totalDays).toBe(0);

    // User B cannot mutate User A task
    const mutateRes = await fetch(`${serverUrl}/v1/planner/tasks/${taskA.id}/status`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${TOKEN_B}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ status: "tamamlandi" }),
    });
    expect(mutateRes.status).toBe(404);
  });

  it("13. Carryover & Day Sealing via internal closing routes", async () => {
    await repo.ensureProvisioned(USER_A_ID, "2026-07-15", curriculumProvider);

    // Carryover pending tasks from 2026-07-15
    const carryRes = await fetch(`${serverUrl}/v1/internal/planner/closing/2026-07-15/carryover`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${TOKEN_A}`,
      },
    });
    expect(carryRes.status).toBe(200);
    const carryBody = await carryRes.json();
    expect(carryBody.carriedCount).toBeGreaterThan(0);

    // Seal day
    const sealRes = await fetch(`${serverUrl}/v1/internal/planner/closing/2026-07-15/seal`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${TOKEN_A}`,
      },
    });
    expect(sealRes.status).toBe(200);
    const sealBody = await sealRes.json();
    expect(sealBody.sealed).toBe(true);

    const day1 = await repo.getProgramDayByDate(USER_A_ID, "2026-07-15");
    expect(day1?.closedAt).not.toBeNull();
  });

  it("14. Istanbul Date Authority: 00:30 TRT translates correctly across midnight boundaries", () => {
    // 2026-07-15T21:30:00.000Z is 2026-07-16T00:30:00+03:00 (TRT)
    const formatter = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Europe/Istanbul",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });
    const utcDate = new Date("2026-07-15T21:30:00.000Z");
    const trtDateStr = formatter.format(utcDate);
    expect(trtDateStr).toBe("2026-07-16");
  });

  it("15. Carryover Limit: Tasks carried twice (carryCount=2) are blocked from third carryover", async () => {
    await repo.ensureProvisioned(USER_A_ID, "2026-07-15", curriculumProvider);
    const day1 = await repo.getProgramDay(USER_A_ID, 1);
    const task = day1!.tasks[0];

    // First carryover: 1 -> 2
    await repo.carryOverPendingTasks(USER_A_ID, "2026-07-15", progressProvider);
    const day2 = await repo.getProgramDay(USER_A_ID, 2);
    const carriedTask1 = day2!.tasks.find((t) => t.carriedFromTaskId === task.id);
    expect(carriedTask1).toBeDefined();
    expect(carriedTask1!.carryCount).toBe(1);

    // Second carryover: 2 -> 3
    await repo.carryOverPendingTasks(USER_A_ID, "2026-07-16", progressProvider);
    const day3 = await repo.getProgramDay(USER_A_ID, 3);
    const carriedTask2 = day3!.tasks.find((t) => t.carriedFromTaskId === carriedTask1!.id);
    expect(carriedTask2).toBeDefined();
    expect(carriedTask2!.carryCount).toBe(2);

    // Third carryover: 3 -> 4 (should be BLOCKED)
    await repo.carryOverPendingTasks(USER_A_ID, "2026-07-17", progressProvider);
    const day4 = await repo.getProgramDay(USER_A_ID, 4);
    const carriedTask3 = day4!.tasks.find((t) => t.carriedFromTaskId === carriedTask2!.id);
    expect(carriedTask3).toBeUndefined(); // Blocked because carryCount >= 2
  });

  it("16. Soru Cozumu Carryover: Partial questions remaining only carry forward remainder", async () => {
    await repo.ensureProvisioned(USER_A_ID, "2026-07-15", curriculumProvider);
    const day1 = await repo.getProgramDay(USER_A_ID, 1);
    const soruCozumuTask = day1!.tasks.find((t) => t.type === "soru_cozumu" && t.targetQuestions !== null);
    if (soruCozumuTask) {
      const originalTarget = soruCozumuTask.targetQuestions!;
      // Simulate 15 questions completed out of original target
      progressProvider.setTaskCount(soruCozumuTask.id, 15);

      await repo.carryOverPendingTasks(USER_A_ID, "2026-07-15", progressProvider);
      const day2 = await repo.getProgramDay(USER_A_ID, 2);
      const carried = day2!.tasks.find((t) => t.carriedFromTaskId === soruCozumuTask.id);
      expect(carried).toBeDefined();
      expect(carried!.targetQuestions).toBe(originalTarget - 15);
    }
  });

  it("17. Concurrent Provisioning Protection Simulation: Multiple parallel calls result in single provisioning", async () => {
    const results = await Promise.all([
      repo.ensureProvisioned(USER_B_ID, "2026-07-15", curriculumProvider),
      repo.ensureProvisioned(USER_B_ID, "2026-07-15", curriculumProvider),
      repo.ensureProvisioned(USER_B_ID, "2026-07-15", curriculumProvider),
    ]);

    const provisionedCount = results.filter((r) => r.status === "provisioned").length;
    const alreadyProvisionedCount = results.filter((r) => r.status === "already_provisioned").length;

    expect(provisionedCount).toBe(1);
    expect(alreadyProvisionedCount).toBe(2);

    const overview = await repo.getProgramOverview(USER_B_ID);
    expect(overview.totalDays).toBe(82);
  });
});

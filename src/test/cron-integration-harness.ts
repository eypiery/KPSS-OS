/**
 * @fileoverview PLANNER-CUTOVER-CLOSE-A — reusable live-service harness for the
 * gated cron / backup integration suites.
 *
 * After the HTTP cutover the nightly cron and the backup restore reach the
 * Planner service (and, transitively, the Progress service) over the wire. This
 * harness boots both in-process:
 *   - planner-api  → a real dedicated Planner PostgreSQL (Docker PG16 when
 *     TEST_PLANNER_DATABASE_URL is set, otherwise embedded PGlite)
 *   - progress-api → in-memory repositories (question totals / day activity)
 * and points the production `plannerServiceClient` / `progressServiceClient`
 * singletons at them via env. Core (Supabase) is untouched — the tests own that.
 *
 * NO production. NO .env.local. Planner + Progress only.
 */

import { randomUUID } from "node:crypto";
import type { PlannerProgramDayDto, PlannerTaskDto } from "@kpss/contracts";
import { TestTokenVerifier } from "@kpss/service-core";
import { createPlannerApp, type PlannerAppInstance } from "../../services/planner-api/src/app.js";
import {
  createTestPlannerDatabase,
  type TestPostgresInstance,
} from "../../services/planner-api/src/__tests__/test-pg-helper.js";
import { PostgresPlannerRepository } from "../../services/planner-api/src/adapters/postgres-planner-repository.js";
import {
  CanonicalPlannerCurriculumProvider,
  HttpPlannerProgressProvider,
  InMemoryPlannerSettingsProvider,
} from "../../services/planner-api/src/adapters/providers.js";
import { IstanbulPlannerClock } from "../../services/planner-api/src/domain/clock.js";
import { createProgressApp, type ProgressAppInstance } from "../../services/progress-api/src/app.js";
import { createInMemoryProgressRepositories } from "../../services/progress-api/src/adapters/in-memory-progress-repository.js";

const PLANNER_SECRET = "planner-cron-harness-secret";
const PROGRESS_SECRET = "progress-cron-harness-secret";

export interface CronHarness {
  plannerBaseUrl: string;
  progressBaseUrl: string;
  plannerSecret: string;
  progressSecret: string;
  plannerDb: TestPostgresInstance;
  /** Mint a verified test token for a user id (both services trust it). */
  token(userId: string): string;
  /** Seed an arbitrary Planner program for a user (bypasses the 82-day canonical program). */
  seedPlannerProgram(userId: string, days: SyntheticDay[]): Promise<void>;
  /** Log a study session into the in-process Progress service (question totals / activity). */
  seedProgressSession(
    userId: string,
    input: {
      taskId?: string;
      date: string;
      subjectId?: string;
      topicId?: string;
      questionCount: number;
      correct?: number;
      wrong?: number;
      blank?: number;
    },
  ): Promise<void>;
  /** Remove a user's Planner rows (call in afterEach for disposable ids). */
  clearPlannerUser(userId: string): Promise<void>;
  close(): Promise<void>;
}

export interface SyntheticDay {
  date: string;
  dayNumber: number;
  phase?: PlannerProgramDayDto["phase"];
  isBuffer?: boolean;
  isExamDay?: boolean;
  isRestDay?: boolean;
  closedAt?: string | null;
  tasks?: SyntheticTask[];
}

export interface SyntheticTask {
  id?: string;
  subjectKey?: string | null;
  topicKey?: string | null;
  type: PlannerTaskDto["type"];
  title: string;
  targetQuestions?: number | null;
  status?: PlannerTaskDto["status"];
  carriedFromTaskId?: string | null;
  carryCount?: number;
  sortOrder?: number;
}

export async function startCronHarness(): Promise<CronHarness> {
  const verifier = new TestTokenVerifier();
  const tokens = new Map<string, string>();
  const token = (userId: string): string => {
    const existing = tokens.get(userId);
    if (existing) return existing;
    const t = `harness-jwt-${userId}`;
    verifier.registerMockToken(t, { sub: userId, email: `${userId}@kpss.test`, role: "authenticated" });
    tokens.set(userId, t);
    return t;
  };

  const plannerDb = await createTestPlannerDatabase();

  const progressApp: ProgressAppInstance = createProgressApp({
    config: { port: 0, environment: "test", serviceName: "kpss-progress-cron-harness", serviceSecret: PROGRESS_SECRET },
    verifier,
    repositories: createInMemoryProgressRepositories(),
  });
  const { port: progressPort } = await progressApp.server.listen(0);
  const progressBaseUrl = `http://127.0.0.1:${progressPort}`;

  const plannerApp: PlannerAppInstance = createPlannerApp({
    config: { port: 0, environment: "test", serviceName: "kpss-planner-cron-harness", serviceSecret: PLANNER_SECRET },
    verifier,
    repository: new PostgresPlannerRepository(plannerDb.sql),
    clock: new IstanbulPlannerClock(),
    curriculumProvider: new CanonicalPlannerCurriculumProvider(),
    settingsProvider: new InMemoryPlannerSettingsProvider(),
    progressProvider: new HttpPlannerProgressProvider(progressBaseUrl, PROGRESS_SECRET),
  });
  const { port: plannerPort } = await plannerApp.server.listen(0);
  const plannerBaseUrl = `http://127.0.0.1:${plannerPort}`;

  // Point the production singletons at the in-process services.
  process.env.PLANNER_API_BASE_URL = plannerBaseUrl;
  process.env.PLANNER_SERVICE_SECRET = PLANNER_SECRET;
  process.env.PROGRESS_API_BASE_URL = progressBaseUrl;
  process.env.PROGRESS_SERVICE_SECRET = PROGRESS_SECRET;

  return {
    plannerBaseUrl,
    progressBaseUrl,
    plannerSecret: PLANNER_SECRET,
    progressSecret: PROGRESS_SECRET,
    plannerDb,
    token,

    async seedPlannerProgram(userId, days) {
      const payload: PlannerProgramDayDto[] = days.map((d) => {
        const dayId = randomUUID();
        return {
          id: dayId,
          userId,
          date: d.date,
          dayNumber: d.dayNumber,
          phase: d.phase ?? "temel",
          isBuffer: d.isBuffer ?? false,
          isExamDay: d.isExamDay ?? false,
          isRestDay: d.isRestDay ?? false,
          note: null,
          closedAt: d.closedAt ?? null,
          tasks: (d.tasks ?? []).map((t, i) => ({
            id: t.id ?? randomUUID(),
            programDayId: dayId,
            userId,
            subjectKey: t.subjectKey ?? null,
            topicKey: t.topicKey ?? null,
            type: t.type,
            title: t.title,
            targetQuestions: t.targetQuestions ?? null,
            status: t.status ?? "bekliyor",
            cancelNote: null,
            carriedFromTaskId: t.carriedFromTaskId ?? null,
            carryCount: t.carryCount ?? 0,
            sortOrder: t.sortOrder ?? i + 1,
            completedAt: t.status === "tamamlandi" ? new Date().toISOString() : null,
          })),
        };
      });
      const res = await fetch(`${plannerBaseUrl}/v1/planner/import`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token(userId)}`, "Content-Type": "application/json" },
        body: JSON.stringify({ days: payload }),
      });
      if (!res.ok) throw new Error(`seedPlannerProgram failed [${res.status}]: ${await res.text()}`);
    },

    async seedProgressSession(userId, input) {
      const res = await fetch(`${progressBaseUrl}/v1/study-sessions`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token(userId)}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          subjectId: input.subjectId ?? randomUUID(),
          topicId: input.topicId ?? randomUUID(),
          taskId: input.taskId ?? null,
          questionCount: input.questionCount,
          correct: input.correct ?? input.questionCount,
          wrong: input.wrong ?? 0,
          blank: input.blank ?? 0,
          date: input.date,
        }),
      });
      if (!res.ok) throw new Error(`seedProgressSession failed [${res.status}]: ${await res.text()}`);
    },

    async clearPlannerUser(userId) {
      await plannerDb.sql`DELETE FROM tasks WHERE user_id = ${userId}::uuid`;
      await plannerDb.sql`DELETE FROM program_days WHERE user_id = ${userId}::uuid`;
    },

    async close() {
      await plannerApp.close();
      await progressApp.close();
      await plannerDb.close();
      delete process.env.PLANNER_API_BASE_URL;
      delete process.env.PLANNER_SERVICE_SECRET;
      delete process.env.PROGRESS_API_BASE_URL;
      delete process.env.PROGRESS_SERVICE_SECRET;
    },
  };
}

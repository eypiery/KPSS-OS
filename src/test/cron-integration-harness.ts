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
 * INSIGHTS-CUTOVER-A — the cron's insight step now persists the `insights`
 * table through the Standalone Analytics service, so a real in-process
 * analytics-api (its own dedicated Analytics PostgreSQL, Docker PG16 when
 * TEST_ANALYTICS_DATABASE_URL is set, otherwise embedded PGlite) is booted too
 * and the `analyticsServiceClient` singleton is pointed at it.
 *
 * NO production. NO .env.local. Planner + Progress + Analytics only.
 */

import { randomUUID } from "node:crypto";
import type { InsightDto, PlannerProgramDayDto, PlannerTaskDto } from "@kpss/contracts";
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
import { InMemoryProgressRepository } from "../../services/progress-api/src/adapters/in-memory-progress-repository.js";
import { createAnalyticsApp, type AnalyticsAppInstance } from "../../services/analytics-api/src/app.js";
import {
  createTestAnalyticsDatabase,
  type TestAnalyticsPostgresInstance,
} from "../../services/analytics-api/src/__tests__/test-pg-helper.js";

const PLANNER_SECRET = "planner-cron-harness-secret";
const PROGRESS_SECRET = "progress-cron-harness-secret";
const ANALYTICS_SECRET = "analytics-cron-harness-secret";

export interface CronHarness {
  plannerBaseUrl: string;
  progressBaseUrl: string;
  analyticsBaseUrl: string;
  plannerSecret: string;
  progressSecret: string;
  analyticsSecret: string;
  plannerDb: TestPostgresInstance;
  analyticsDb: TestAnalyticsPostgresInstance;
  /** Mint a verified test token for a user id (all services trust it). */
  token(userId: string): string;
  /** All persisted insights (any status) for a user, straight from the Analytics DB. */
  analyticsInsights(userId: string): Promise<InsightDto[]>;
  /** Insert one persisted insight directly into the Analytics DB (backup / feed fixtures). */
  seedAnalyticsInsight(userId: string, over?: Partial<InsightDto>): Promise<string>;
  /** Remove a user's Analytics insight rows (call in afterEach for disposable ids). */
  clearAnalyticsUser(userId: string): Promise<void>;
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
  /**
   * INSIGHT-RULE-RESTORE-A — seed wrong answers into the in-process Progress
   * service (R5 behavioral inputs). `createdAt` defaults to now (inside the
   * 14-day behavioral window).
   */
  seedProgressWrongAnswers(
    userId: string,
    input: { subjectId: string; topicId: string; mistakeReason: string; difficulty?: string; count?: number },
  ): Promise<void>;
  /** INSIGHT-RULE-RESTORE-A — seed active SR items (R4 backlog inputs). */
  seedProgressSrItems(
    userId: string,
    input: { topicId?: string; nextReviewDate: string; count?: number },
  ): Promise<void>;
  /** Drop every in-memory Progress row for a user (call in afterEach for disposable ids). */
  resetProgressUser(userId: string): void;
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

  const progressRepo = new InMemoryProgressRepository();
  const progressRepositories = {
    progress: progressRepo,
    wrongAnswers: progressRepo,
    sr: progressRepo,
    studySessions: progressRepo,
    backup: progressRepo,
    system: progressRepo,
  };
  const progressApp: ProgressAppInstance = createProgressApp({
    config: { port: 0, environment: "test", serviceName: "kpss-progress-cron-harness", serviceSecret: PROGRESS_SECRET },
    verifier,
    repositories: progressRepositories,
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

  const analyticsDb = await createTestAnalyticsDatabase();
  const analyticsApp: AnalyticsAppInstance = createAnalyticsApp({
    config: {
      port: 0,
      environment: "test",
      serviceName: "kpss-analytics-cron-harness",
      serviceSecret: ANALYTICS_SECRET,
    },
    verifier,
    dbClient: analyticsDb.sql,
  });
  const { port: analyticsPort } = await analyticsApp.server.listen(0);
  const analyticsBaseUrl = `http://127.0.0.1:${analyticsPort}`;

  // Point the production singletons at the in-process services.
  process.env.PLANNER_API_BASE_URL = plannerBaseUrl;
  process.env.PLANNER_SERVICE_SECRET = PLANNER_SECRET;
  process.env.PROGRESS_API_BASE_URL = progressBaseUrl;
  process.env.PROGRESS_SERVICE_SECRET = PROGRESS_SECRET;
  process.env.ANALYTICS_API_BASE_URL = analyticsBaseUrl;
  process.env.ANALYTICS_SERVICE_SECRET = ANALYTICS_SECRET;

  return {
    plannerBaseUrl,
    progressBaseUrl,
    analyticsBaseUrl,
    plannerSecret: PLANNER_SECRET,
    progressSecret: PROGRESS_SECRET,
    analyticsSecret: ANALYTICS_SECRET,
    plannerDb,
    analyticsDb,
    token,

    async analyticsInsights(userId) {
      const rows = await analyticsDb.sql<Record<string, unknown>[]>`
        SELECT id, user_id, type, severity, title, body, subject_id, topic_id, status, rule_key, dedupe_key, created_at, updated_at
        FROM insights WHERE user_id = ${userId}::uuid ORDER BY created_at ASC
      `;
      return rows.map((r) => ({
        id: String(r.id),
        userId: String(r.user_id),
        type: r.type as InsightDto["type"],
        severity: r.severity as InsightDto["severity"],
        title: String(r.title),
        body: String(r.body),
        subjectId: r.subject_id ? String(r.subject_id) : null,
        topicId: r.topic_id ? String(r.topic_id) : null,
        status: r.status as InsightDto["status"],
        ruleKey: String(r.rule_key),
        dedupeKey: String(r.dedupe_key),
        createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at),
        updatedAt: r.updated_at instanceof Date ? r.updated_at.toISOString() : String(r.updated_at),
      }));
    },

    async seedAnalyticsInsight(userId, over = {}) {
      const id = over.id ?? randomUUID();
      await analyticsDb.sql`
        INSERT INTO insights (id, user_id, type, severity, title, body, subject_id, topic_id, status, rule_key, dedupe_key)
        VALUES (
          ${id}::uuid, ${userId}::uuid,
          ${over.type ?? "zayif_konu"}, ${over.severity ?? "uyari"},
          ${over.title ?? "Test içgörü"}, ${over.body ?? "Test gövde"},
          ${over.subjectId ?? null}::uuid, ${over.topicId ?? null}::uuid,
          ${over.status ?? "aktif"}, ${over.ruleKey ?? "R1"},
          ${over.dedupeKey ?? `R1:test:${randomUUID()}`}
        )
      `;
      return id;
    },

    async clearAnalyticsUser(userId) {
      await analyticsDb.sql`DELETE FROM insights WHERE user_id = ${userId}::uuid`;
    },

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

    async seedProgressWrongAnswers(userId, input) {
      const n = input.count ?? 1;
      for (let i = 0; i < n; i++) {
        await progressRepo.createWrongAnswer(userId, {
          subjectId: input.subjectId,
          topicId: input.topicId,
          difficulty: (input.difficulty ?? "orta") as "kolay" | "orta" | "zor",
          mistakeReason: input.mistakeReason,
          correctReasoning: "harness fixture",
          tags: [],
        });
      }
    },

    async seedProgressSrItems(userId, input) {
      const n = input.count ?? 1;
      for (let i = 0; i < n; i++) {
        await progressRepo.createSrItem(userId, {
          refType: "konu",
          topicId: input.topicId,
          nextReviewDate: input.nextReviewDate,
        });
      }
    },

    resetProgressUser(userId) {
      progressRepo.resetUserForTests(userId);
    },

    async clearPlannerUser(userId) {
      await plannerDb.sql`DELETE FROM tasks WHERE user_id = ${userId}::uuid`;
      await plannerDb.sql`DELETE FROM program_days WHERE user_id = ${userId}::uuid`;
    },

    async close() {
      await plannerApp.close();
      await progressApp.close();
      await analyticsApp.close();
      await plannerDb.close();
      await analyticsDb.close();
      delete process.env.PLANNER_API_BASE_URL;
      delete process.env.PLANNER_SERVICE_SECRET;
      delete process.env.PROGRESS_API_BASE_URL;
      delete process.env.PROGRESS_SERVICE_SECRET;
      delete process.env.ANALYTICS_API_BASE_URL;
      delete process.env.ANALYTICS_SERVICE_SECRET;
    },
  };
}

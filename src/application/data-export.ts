import { eq, sql } from "drizzle-orm";
import type {
  InsightDto,
  PlannerProgramDayDto,
  PlannerTaskDto,
  SettingsBackupDto,
  TopicProgressDto,
  WrongAnswerDto,
  SrItemDto,
  SrReviewBackupDto,
  StudySessionDto,
} from "@kpss/contracts";

import type { RlsTx } from "@/db/rls-client";
import { plannerServiceClient } from "@/lib/api-edge/planner-client";
import { settingsServiceClient } from "@/lib/api-edge/settings-client";
import { progressServiceClient } from "@/lib/api-edge/progress-client";
import { analyticsServiceClient } from "@/lib/api-edge/analytics-client";
import { MAX_IMPORT_TOTAL_ROWS } from "./data-import";
import type { ComputedDailyMetrics } from "./daily-metrics";
import {
  computeStreakEndingAt,
  deriveDailyMetrics,
  type PerSubjectMetric,
} from "@/domain/report";
import {
  examSubjectResults,
  examTopicResults,
  exams,
} from "@/db/schema";

/**
 * Bölüm 6.13/21.2 (RT2-01) — "veri yedekleme: tek tık JSON dışa/içe
 * aktarım (tüm tablolar)".
 *
 * PROGRESS-RESIDUAL-CUTOVER-A — Progress slice comes from the Standalone
 * Progress API. INSIGHTS-CUTOVER-A — the `insights` slice comes from the
 * Standalone Analytics API / Analytics PostgreSQL. Zero Core insights reads.
 *
 * DAILY-METRICS-NONCRON-CUTOVER-A — the legacy `dailyMetrics` backup slice
 * (kept only for backward-compatible restores of older exports) is now
 * derived in-memory from the ONE canonical formula (`deriveDailyMetrics` +
 * `computeStreakEndingAt`, `domain/report.ts`) using the already-fetched
 * Planner + Progress in-memory export state — zero Core `daily_metrics` reads.
 */
export type ExportedProgramDay = Omit<PlannerProgramDayDto, "tasks">;

/** Legacy `daily_metrics`-shaped backup row — derived, never Core-read. */
export type LegacyDailyMetricsBackupItem = ComputedDailyMetrics & {
  userId: string;
  date: string;
};

/**
 * Pure in-memory derivation of the legacy dailyMetrics backup slice from
 * already-fetched Planner and Progress backup arrays. Zero network calls, zero DB reads.
 */
function deriveLegacyDailyMetricsBackup(
  userId: string,
  plannerDays: PlannerProgramDayDto[],
  studySessions: StudySessionDto[],
): LegacyDailyMetricsBackupItem[] {
  const sessionsByDate = new Map<string, StudySessionDto[]>();
  for (const session of studySessions) {
    const list = sessionsByDate.get(session.date) ?? [];
    list.push(session);
    sessionsByDate.set(session.date, list);
  }

  const sortedDays = [...plannerDays].sort((a, b) => a.date.localeCompare(b.date));
  const dayActivityMap = new Map<string, { isNeutral: boolean; isActive: boolean }>();
  for (const d of sortedDays) {
    const isNeutral = d.isBuffer || d.isRestDay || d.phase === "sinav";
    const daySessions = sessionsByDate.get(d.date) ?? [];
    const hasSessionActivity = daySessions.some((s) => s.questionCount > 0 || (s.durationMin ?? 0) > 0);
    const hasCompletedTask = d.tasks.some((t) => t.status === "tamamlandi");
    dayActivityMap.set(d.date, {
      isNeutral,
      isActive: hasSessionActivity || hasCompletedTask,
    });
  }

  const result: LegacyDailyMetricsBackupItem[] = [];

  for (let i = 0; i < sortedDays.length; i++) {
    const d = sortedDays[i];
    const daySessions = sessionsByDate.get(d.date) ?? [];

    let totalQuestions = 0;
    let totalCorrect = 0;
    let totalWrong = 0;
    let totalBlank = 0;
    let studyMinutes = 0;
    const perSubject: Record<string, PerSubjectMetric> = {};

    for (const s of daySessions) {
      const qCount = s.questionCount ?? 0;
      const cCount = s.correct ?? 0;
      const wCount = s.wrong ?? 0;
      const bCount = s.blank ?? 0;
      const dMin = s.durationMin ?? 0;

      totalQuestions += qCount;
      totalCorrect += cCount;
      totalWrong += wCount;
      totalBlank += bCount;
      studyMinutes += dMin;

      const subj = perSubject[s.subjectId] ?? {
        questionCount: 0,
        correct: 0,
        wrong: 0,
        blank: 0,
      };
      subj.questionCount += qCount;
      subj.correct += cCount;
      subj.wrong += wCount;
      subj.blank += bCount;
      perSubject[s.subjectId] = subj;
    }

    const tasksTotal = d.tasks.length;
    const tasksCompleted = d.tasks.filter((t) => t.status === "tamamlandi").length;
    const tasksCarried = d.tasks.filter((t) => t.carryCount > 0 || t.status === "devredildi").length;
    const questionsTarget = d.tasks.reduce((sum, t) => sum + (t.targetQuestions ?? 0), 0);
    const isNeutralDay = d.isBuffer || d.isRestDay || d.phase === "sinav";

    const pastDaysState = sortedDays
      .slice(0, i + 1)
      .map((day) => {
        const state = dayActivityMap.get(day.date)!;
        return { isNeutralDay: state.isNeutral, isActive: state.isActive };
      });
    const streak = computeStreakEndingAt(pastDaysState);

    const snapshot = deriveDailyMetrics({
      totalQuestions,
      totalCorrect,
      totalWrong,
      totalBlank,
      perSubject,
      studyMinutes,
      tasksTotal,
      tasksCompleted,
      tasksCarried,
      questionsTarget,
      reviewsDue: 0,
      reviewsDone: 0,
      isNeutralDay,
      previousStreak: 0,
    });

    result.push({
      userId,
      date: d.date,
      ...snapshot,
      streak,
    });
  }

  return result;
}

export type ExportedData = {
  version: 3;
  exportedAt: string;
  settings: SettingsBackupDto[];
  userTopicProgress: TopicProgressDto[];
  programDays: ExportedProgramDay[];
  tasks: PlannerTaskDto[];
  studySessions: StudySessionDto[];
  exams: (typeof exams.$inferSelect)[];
  examSubjectResults: (typeof examSubjectResults.$inferSelect)[];
  examTopicResults: (typeof examTopicResults.$inferSelect)[];
  wrongAnswers: WrongAnswerDto[];
  srItems: SrItemDto[];
  srReviews: SrReviewBackupDto[];
  insights: InsightDto[];
  dailyMetrics: LegacyDailyMetricsBackupItem[];
};

export const MAX_EXPORT_TOTAL_ROWS = MAX_IMPORT_TOTAL_ROWS;

export async function exportDataJsonCore(
  tx: RlsTx,
  userId: string,
  /** User JWT — transport for Planner, Settings, and Progress services. */
  authToken: string,
): Promise<ExportedData> {
  const [plannerExport, settingsBackup, progressBackup, insightsBackup] = await Promise.all([
    plannerServiceClient.exportProgram(authToken),
    settingsServiceClient.exportSettings(authToken),
    progressServiceClient.exportProgress(authToken),
    analyticsServiceClient.exportInsightsBackup(authToken),
  ]);

  const plannerDays: ExportedProgramDay[] = plannerExport.days.map((d) => ({
    id: d.id,
    userId: d.userId,
    date: d.date,
    dayNumber: d.dayNumber,
    phase: d.phase,
    isBuffer: d.isBuffer,
    isExamDay: d.isExamDay,
    isRestDay: d.isRestDay,
    note: d.note ?? null,
    closedAt: d.closedAt ?? null,
  }));
  const plannerTasks: PlannerTaskDto[] = plannerExport.days.flatMap((d) => d.tasks);

  // C-14 preflight — Core tables counted on Core DB; microservices counted in
  // memory. `daily_metrics` is derived (one row per Planner day), so it is no
  // longer part of the Core SQL count below.
  const [counts] = await tx.execute<{ total: number }>(sql`
    select (
      (select count(*) from exams where user_id = ${userId}) +
      (select count(*) from exam_subject_results where user_id = ${userId}) +
      (select count(*) from exam_topic_results where user_id = ${userId})
    )::int as total
  `);

  const progressRowCount =
    progressBackup.userTopicProgress.length +
    progressBackup.studySessions.length +
    progressBackup.wrongAnswers.length +
    progressBackup.srItems.length +
    progressBackup.srReviews.length;

  const total =
    (counts?.total ?? 0) +
    (settingsBackup ? 1 : 0) +
    plannerDays.length +
    plannerTasks.length +
    progressRowCount +
    insightsBackup.insights.length +
    plannerDays.length; // legacy `dailyMetrics`: one derived row per Planner day

  if (total > MAX_EXPORT_TOTAL_ROWS) {
    throw new Error(
      `Dışa aktarım çok büyük: ${total} satır, üst sınır ${MAX_EXPORT_TOTAL_ROWS}. Senkron dışa aktarım bu boyutu desteklemiyor.`,
    );
  }

  const [examsRows, examSubjectResultsRows, examTopicResultsRows] = await Promise.all([
    tx.select().from(exams).where(eq(exams.userId, userId)),
    tx.select().from(examSubjectResults).where(eq(examSubjectResults.userId, userId)),
    tx.select().from(examTopicResults).where(eq(examTopicResults.userId, userId)),
  ]);

  // DAILY-METRICS-NONCRON-CUTOVER-A — derive the legacy `dailyMetrics` slice
  // purely in-memory from the already-fetched plannerExport + progressBackup
  // states (same canonical formula: deriveDailyMetrics + computeStreakEndingAt).
  // ZERO additional network requests, ZERO Core daily_metrics queries.
  const dailyMetricsRows = deriveLegacyDailyMetricsBackup(
    userId,
    plannerExport.days,
    progressBackup.studySessions,
  );

  return {
    version: 3,
    exportedAt: new Date().toISOString(),
    settings: settingsBackup ? [settingsBackup] : [],
    userTopicProgress: progressBackup.userTopicProgress,
    programDays: plannerDays,
    tasks: plannerTasks,
    studySessions: progressBackup.studySessions,
    exams: examsRows,
    examSubjectResults: examSubjectResultsRows,
    examTopicResults: examTopicResultsRows,
    wrongAnswers: progressBackup.wrongAnswers,
    srItems: progressBackup.srItems,
    srReviews: progressBackup.srReviews,
    insights: insightsBackup.insights,
    dailyMetrics: dailyMetricsRows,
  };
}

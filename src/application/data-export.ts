import { eq, sql } from "drizzle-orm";
import type {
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
import { MAX_IMPORT_TOTAL_ROWS } from "./data-import";
import {
  dailyMetrics,
  examSubjectResults,
  examTopicResults,
  exams,
  insights,
} from "@/db/schema";

/**
 * Bölüm 6.13/21.2 (RT2-01) — "veri yedekleme: tek tık JSON dışa/içe
 * aktarım (tüm tablolar)".
 *
 * PROGRESS-RESIDUAL-CUTOVER-A — Progress slice (`userTopicProgress`, `studySessions`,
 * `wrongAnswers`, `srItems`, `srReviews`) comes directly from Standalone Progress API /
 * Progress PostgreSQL via `progressServiceClient.exportProgress`. Zero Core Progress reads.
 */
export type ExportedProgramDay = Omit<PlannerProgramDayDto, "tasks">;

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
  insights: (typeof insights.$inferSelect)[];
  dailyMetrics: (typeof dailyMetrics.$inferSelect)[];
};

export const MAX_EXPORT_TOTAL_ROWS = MAX_IMPORT_TOTAL_ROWS;

export async function exportDataJsonCore(
  tx: RlsTx,
  userId: string,
  /** User JWT — transport for Planner, Settings, and Progress services. */
  authToken: string,
): Promise<ExportedData> {
  const [plannerExport, settingsBackup, progressBackup] = await Promise.all([
    plannerServiceClient.exportProgram(authToken),
    settingsServiceClient.exportSettings(authToken),
    progressServiceClient.exportProgress(authToken),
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

  // C-14 preflight — Core tables counted on Core DB; microservices counted in memory.
  const [counts] = await tx.execute<{ total: number }>(sql`
    select (
      (select count(*) from exams where user_id = ${userId}) +
      (select count(*) from exam_subject_results where user_id = ${userId}) +
      (select count(*) from exam_topic_results where user_id = ${userId}) +
      (select count(*) from insights where user_id = ${userId}) +
      (select count(*) from daily_metrics where user_id = ${userId})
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
    progressRowCount;

  if (total > MAX_EXPORT_TOTAL_ROWS) {
    throw new Error(
      `Dışa aktarım çok büyük: ${total} satır, üst sınır ${MAX_EXPORT_TOTAL_ROWS}. Senkron dışa aktarım bu boyutu desteklemiyor.`,
    );
  }

  const [
    examsRows,
    examSubjectResultsRows,
    examTopicResultsRows,
    insightsRows,
    dailyMetricsRows,
  ] = await Promise.all([
    tx.select().from(exams).where(eq(exams.userId, userId)),
    tx.select().from(examSubjectResults).where(eq(examSubjectResults.userId, userId)),
    tx.select().from(examTopicResults).where(eq(examTopicResults.userId, userId)),
    tx.select().from(insights).where(eq(insights.userId, userId)),
    tx.select().from(dailyMetrics).where(eq(dailyMetrics.userId, userId)),
  ]);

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
    insights: insightsRows,
    dailyMetrics: dailyMetricsRows,
  };
}

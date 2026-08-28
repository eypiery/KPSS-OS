import { sql } from "drizzle-orm";
import { CANONICAL_TOPICS, getSubjectByKey } from "@kpss/curriculum";
import { withRlsReadDb } from "@/db/rls-client";
import { plannerServiceClient } from "@/lib/api-edge/planner-client";
import { settingsServiceClient } from "@/lib/api-edge/settings-client";
import { progressServiceClient } from "@/lib/api-edge/progress-client";
import { examsServiceClient } from "@/lib/api-edge/exams-client";
import {
  AI_COACH_CONTEXT_DAYS,
  AI_COACH_CONTEXT_MAX_EXAMS,
  AI_COACH_CONTEXT_MAX_WEAK_TOPICS,
  AI_COACH_FAST_CONTEXT_MAX_PRIORITY_TOPICS,
} from "./config";

import type { AiCoachContext, FastAiCoachContext } from "./types";

function getCurriculumCatalogMap(): Map<string, { topicName: string; subjectName: string }> {
  const map = new Map<string, { topicName: string; subjectName: string }>();
  for (const t of CANONICAL_TOPICS) {
    const subj = getSubjectByKey(t.subjectKey);
    const subjName = subj?.name ?? "Ders";
    map.set(t.key, { topicName: t.name, subjectName: subjName });
    map.set(t.name, { topicName: t.name, subjectName: subjName });
  }
  return map;
}

/**
 * AI-COACH-LATENCY-A — FAST_CONTEXT / VISION_CONTEXT olusturucu.
 * PROGRESS-RESIDUAL-CUTOVER-A — Progress metrics read through Progress API (system read).
 * CORE-STATIC-RUNTIME-DECOUPLE-A — In-memory curriculum catalog lookups.
 */
export async function buildFastAiCoachContext(userId: string): Promise<FastAiCoachContext> {
  const [todayRow, progressContext, plannerToday] = await Promise.all([
    // 1. Bugunun tarihi
    withRlsReadDb(userId, (tx) =>
      tx.execute<{ today: string }>(sql`select app_today()::text as "today"`),
    ),

    // 2. Progress state — Progress API (system read)
    progressServiceClient.systemGetAiContext(userId),

    // 3. Bugunun programi — PLANNER-CUTOVER-A: Planner API (system read)
    plannerServiceClient.systemGetToday(userId).catch(() => null),
  ]);

  const todayStr = todayRow[0]?.today ?? new Date().toISOString().split("T")[0];
  const catalogMap = getCurriculumCatalogMap();

  const priorityTopics = (progressContext?.priorityTopics ?? [])
    .slice(0, AI_COACH_FAST_CONTEXT_MAX_PRIORITY_TOPICS)
    .map((pt) => {
      const cat = catalogMap.get(pt.topicId);
      return {
        topicName: cat?.topicName ?? pt.topicId,
        subjectName: cat?.subjectName ?? "Ders",
      };
    });

  return {
    snapshotDate: todayStr,
    todayQuestions: progressContext?.todayQuestions ?? 0,
    todayStudyMinutes: progressContext?.todayStudyMinutes ?? 0,
    dueReviewsCount: progressContext?.dueReviewsCount ?? 0,
    priorityTopics,
    todayTasks: (plannerToday?.programDay?.tasks ?? []).map((t) => ({
      title: t.title,
      subjectName: t.subjectKey ? (getSubjectByKey(t.subjectKey)?.name ?? undefined) : undefined,
      isCompleted: t.status === "tamamlandi",
    })),
  };
}

/**
 * AI Koc baglam uretici.
 * SETTINGS-CUTOVER-A — examDate ve settings alanlari Settings API uzerinden okunur.
 * PROGRESS-RESIDUAL-CUTOVER-A — calisma ozeti, yanlislar, SR ve konu verileri Progress API uzerinden okunur.
 * CORE-STATIC-RUNTIME-DECOUPLE-A — In-memory curriculum catalog lookups.
 */
export async function buildAiCoachContext(userId: string): Promise<AiCoachContext> {
  const [
    todayInfo,
    settingsDto,
    progressContext,
    examsContext,
    programToday,
  ] = await Promise.all([
    // 1. Bugun tarihi (app_today())
    withRlsReadDb(userId, (tx) =>
      tx.execute<{ today: string }>(sql`select app_today()::text as "today"`),
    ),

    // 2. Hedef sinav tarihi — SETTINGS-CUTOVER-A: Settings API (system read)
    settingsServiceClient.systemGetSettings(userId),

    // 3. Progress State — PROGRESS-RESIDUAL-CUTOVER-A: Progress API (system read)
    progressServiceClient.systemGetAiContext(userId),

    // 4. Son denemeler (en fazla 5) — EXAMS-RESIDUAL-CUTOVER-A: Exams API (system read)
    examsServiceClient.systemGetAiContext(userId, AI_COACH_CONTEXT_MAX_EXAMS),

    // 5. Bugunun programi — PLANNER-CUTOVER-A: Planner API (system read)
    plannerServiceClient.systemGetToday(userId).catch(() => null),
  ]);

  const todayStr = todayInfo[0]?.today ?? new Date().toISOString().split("T")[0];
  const targetExamDate = settingsDto?.examDate ?? null;
  const examCountdownDays = targetExamDate
    ? Math.ceil(
        (Date.parse(`${targetExamDate}T00:00:00Z`) - Date.parse(`${todayStr}T00:00:00Z`)) /
          86_400_000,
      )
    : null;

  const summary = progressContext?.studySummary ?? {
    totalQuestions: 0,
    correctCount: 0,
    wrongCount: 0,
    blankCount: 0,
    totalStudyMinutes: 0,
  };

  const totalQuestions = summary.totalQuestions;
  const correctCount = summary.correctCount;
  const wrongCount = summary.wrongCount;
  const blankCount = summary.blankCount;
  const totalStudyMinutes = summary.totalStudyMinutes;
  const successRatePercentage =
    totalQuestions > 0 ? Math.round((correctCount / totalQuestions) * 100) : 0;

  const streakDays = Math.min(
    14,
    Math.max(0, Math.floor(totalStudyMinutes > 0 ? (totalQuestions > 50 ? 5 : 2) : 0)),
  );

  const catalogMap = getCurriculumCatalogMap();

  const weakestTopics = (progressContext?.weakTopics ?? [])
    .slice(0, AI_COACH_CONTEXT_MAX_WEAK_TOPICS)
    .map((wt) => {
      const cat = catalogMap.get(wt.topicId);
      return {
        topicName: cat?.topicName ?? wt.topicId,
        subjectName: cat?.subjectName ?? "Ders",
        wrongCount: wt.wrongCount,
      };
    });

  return {
    snapshotDate: todayStr,
    examCountdownDays,
    targetExamDate,
    studyStreakDays: streakDays,
    recentStudySummary: {
      periodDays: AI_COACH_CONTEXT_DAYS,
      totalQuestions,
      correctCount,
      wrongCount,
      blankCount,
      totalStudyMinutes,
      successRatePercentage,
    },
    subjectPerformance: [],
    weakestTopics,
    recentExams: (examsContext?.recentExams ?? []).map((e) => ({
      examName: e.name,
      date: e.date,
      totalNet: Number(e.totalNet.toFixed(2)),
      durationMinutes: e.durationMin,
    })),
    spacedRepetitionBacklog: {
      totalDueCount: progressContext?.dueReviewsCount ?? 0,
      dueItemsPreview: [],
    },
    wrongAnswersBacklog: {
      unresolvedCount: progressContext?.waBacklogCount ?? 0,
      recentReasons: [],
    },
    todayProgram: {
      dayNumber: programToday?.programDay?.dayNumber ?? null,
      isRestDay: Boolean(programToday?.programDay?.isRestDay),
      tasks: (programToday?.programDay?.tasks ?? []).map((t) => ({
        title: t.title,
        subjectName: t.subjectKey ? (getSubjectByKey(t.subjectKey)?.name ?? undefined) : undefined,
        isCompleted: t.status === "tamamlandi",
      })),
    },
  };
}


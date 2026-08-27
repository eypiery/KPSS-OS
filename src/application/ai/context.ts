import { sql } from "drizzle-orm";
import { getSubjectByKey } from "@kpss/curriculum";
import { withRlsReadDb } from "@/db/rls-client";
import { plannerServiceClient } from "@/lib/api-edge/planner-client";
import { settingsServiceClient } from "@/lib/api-edge/settings-client";
import {
  AI_COACH_CONTEXT_DAYS,
  AI_COACH_CONTEXT_MAX_DUE_REVIEWS,
  AI_COACH_CONTEXT_MAX_EXAMS,
  AI_COACH_CONTEXT_MAX_WEAK_TOPICS,
  AI_COACH_FAST_CONTEXT_MAX_PRIORITY_TOPICS,
} from "./config";
import type { AiCoachContext, FastAiCoachContext } from "./types";

/**
 * AI-COACH-LATENCY-A — FAST_CONTEXT / VISION_CONTEXT olusturucu.
 */
export async function buildFastAiCoachContext(userId: string): Promise<FastAiCoachContext> {
  const [todayRow, dueReviewsRow, priorityTopicsRows, plannerToday] = await Promise.all([
    // 1. Bugunun tarihi + bugunku calisma toplamlari
    withRlsReadDb(userId, (tx) =>
      tx.execute<{ today: string; totalQuestions: number; studyMinutes: number }>(sql`
        select
          app_today()::text as "today",
          coalesce(sum(total_questions), 0)::int as "totalQuestions",
          coalesce(sum(study_minutes), 0)::int as "studyMinutes"
        from daily_metrics
        where user_id = ${userId} and date = app_today()
      `),
    ),

    // 2. Bekleyen tekrar SAYISI
    withRlsReadDb(userId, (tx) =>
      tx.execute<{ count: number }>(sql`
        select count(*)::int as "count"
        from sr_items
        where user_id = ${userId}
          and status = 'aktif'
          and next_review_date <= app_today()
      `),
    ),

    // 3. Oncelikli konular
    withRlsReadDb(userId, (tx) =>
      tx.execute<{ topicName: string; subjectName: string }>(sql`
        select t.name as "topicName", s.name as "subjectName"
        from wrong_answers wa
        join topics t on t.id = wa.topic_id
        join subjects s on s.id = wa.subject_id
        where wa.user_id = ${userId} and wa.status = 'acik'
        group by t.name, s.name, t.sort_order
        order by count(*) desc, t.sort_order asc
        limit ${AI_COACH_FAST_CONTEXT_MAX_PRIORITY_TOPICS}
      `),
    ),

    // 4. Bugunun programi — PLANNER-CUTOVER-A: Planner API (system read)
    plannerServiceClient.systemGetToday(userId).catch(() => null),
  ]);

  const todayStr = todayRow[0]?.today ?? new Date().toISOString().split("T")[0];
  const totalQuestionsToday = todayRow[0]?.totalQuestions ?? 0;
  const studyMinutesToday = todayRow[0]?.studyMinutes ?? 0;
  const dueReviewsCount = dueReviewsRow[0]?.count ?? 0;

  return {
    snapshotDate: todayStr,
    todayQuestions: totalQuestionsToday,
    todayStudyMinutes: studyMinutesToday,
    dueReviewsCount,
    priorityTopics: priorityTopicsRows.map((t) => ({
      topicName: t.topicName,
      subjectName: t.subjectName,
    })),
    todayTasks: (plannerToday?.programDay?.tasks ?? []).map((t) => ({
      title: t.title,
      subjectName: t.subjectKey ? (getSubjectByKey(t.subjectKey)?.name ?? undefined) : undefined,
      isCompleted: t.status === "tamamlandi",
    })),
  };
}

/**
 * AI Koc baglam uretici.
 * SETTINGS-CUTOVER-A — examDate ve settings alanlari Settings API (system read) uzerinden okunur.
 */
export async function buildAiCoachContext(userId: string): Promise<AiCoachContext> {
  const [
    todayInfo,
    settingsDto,
    studySummary,
    subjectStats,
    weakTopicsRows,
    recentExamRows,
    srBacklog,
    waBacklog,
    programToday,
  ] = await Promise.all([
    // 1. Bugun tarihi (app_today())
    withRlsReadDb(userId, (tx) =>
      tx.execute<{ today: string }>(sql`select app_today()::text as "today"`),
    ),

    // 2. Hedef sinav tarihi — SETTINGS-CUTOVER-A: Settings API (system read)
    settingsServiceClient.systemGetSettings(userId),

    // 3. Son 14 gunluk calisma toplamlari
    withRlsReadDb(userId, (tx) =>
      tx.execute<{
        totalQuestions: number;
        correctCount: number;
        wrongCount: number;
        blankCount: number;
        totalStudyMinutes: number;
      }>(sql`
        select
          coalesce(sum(total_questions), 0)::int as "totalQuestions",
          coalesce(sum(total_correct), 0)::int as "correctCount",
          coalesce(sum(total_wrong), 0)::int as "wrongCount",
          coalesce(sum(total_blank), 0)::int as "blankCount",
          coalesce(sum(study_minutes), 0)::int as "totalStudyMinutes"
        from daily_metrics
        where user_id = ${userId}
          and date >= (app_today() - ${AI_COACH_CONTEXT_DAYS}::int)
      `),
    ),

    // 4. Ders bazinda basari ve soru sayilari (son 30 gun)
    withRlsReadDb(userId, (tx) =>
      tx.execute<{
        subjectName: string;
        totalQuestions: number;
        correctCount: number;
        wrongCount: number;
      }>(sql`
        select
          s.name as "subjectName",
          coalesce(sum(ss.question_count), 0)::int as "totalQuestions",
          coalesce(sum(ss.correct), 0)::int as "correctCount",
          coalesce(sum(ss.wrong), 0)::int as "wrongCount"
        from study_sessions ss
        join subjects s on s.id = ss.subject_id
        where ss.user_id = ${userId}
          and ss.date >= (app_today() - 30)
        group by s.name, s.sort_order
        order by s.sort_order asc
      `),
    ),

    // 5. En cok yanlis yapilan / zayif konular (en fazla 7)
    withRlsReadDb(userId, (tx) =>
      tx.execute<{
        topicName: string;
        subjectName: string;
        wrongCount: number;
      }>(sql`
        select
          t.name as "topicName",
          s.name as "subjectName",
          count(*)::int as "wrongCount"
        from wrong_answers wa
        join topics t on t.id = wa.topic_id
        join subjects s on s.id = wa.subject_id
        where wa.user_id = ${userId}
          and wa.status = 'acik'
        group by t.name, s.name, t.sort_order
        order by count(*) desc, t.sort_order asc
        limit ${AI_COACH_CONTEXT_MAX_WEAK_TOPICS}
      `),
    ),

    // 6. Son denemeler (en fazla 5)
    withRlsReadDb(userId, (tx) =>
      tx.execute<{
        examName: string;
        date: string;
        totalNet: number;
        durationMinutes: number | null;
      }>(sql`
        select
          e.name as "examName",
          e.date::text as "date",
          coalesce(sum(esr.net), 0)::float as "totalNet",
          e.duration_min as "durationMinutes"
        from exams e
        left join exam_subject_results esr on esr.exam_id = e.id and esr.user_id = e.user_id
        where e.user_id = ${userId}
        group by e.id, e.name, e.date, e.duration_min, e.created_at
        order by e.date desc, e.created_at desc
        limit ${AI_COACH_CONTEXT_MAX_EXAMS}
      `),
    ),

    // 7. Tekrar sistemi (Spaced Repetition) birikimi
    withRlsReadDb(userId, (tx) =>
      tx.execute<{
        totalDueCount: number;
        subjectName: string | null;
        topicName: string | null;
        intervalDays: number | null;
      }>(sql`
        with due_items as (
          select
            si.id,
            coalesce(s_topic.name, s_wa.name) as "subjectName",
            coalesce(t_direct.name, t_wa.name) as "topicName",
            si.current_step as "intervalDays"
          from sr_items si
          left join topics t_direct on t_direct.id = si.topic_id
          left join subjects s_topic on s_topic.id = t_direct.subject_id
          left join wrong_answers wa on wa.id = si.wrong_answer_id and wa.user_id = si.user_id
          left join topics t_wa on t_wa.id = wa.topic_id
          left join subjects s_wa on s_wa.id = wa.subject_id
          where si.user_id = ${userId}
            and si.status = 'aktif'
            and si.next_review_date <= app_today()
          order by si.next_review_date asc
        )
        select
          (select count(*)::int from due_items) as "totalDueCount",
          d."subjectName",
          d."topicName",
          d."intervalDays"
        from due_items d
        limit ${AI_COACH_CONTEXT_MAX_DUE_REVIEWS}
      `),
    ),

    // 8. Yanlis defteri birikimi
    withRlsReadDb(userId, (tx) =>
      tx.execute<{ unresolvedCount: number; mistakeReason: string | null }>(sql`
        with open_wa as (
          select mistake_reason as "mistakeReason"
          from wrong_answers
          where user_id = ${userId} and status = 'acik'
          order by created_at desc
        )
        select
          (select count(*)::int from open_wa) as "unresolvedCount",
          "mistakeReason"
        from open_wa
        limit 5
      `),
    ),

    // 9. Bugunun programi — PLANNER-CUTOVER-A: Planner API (system read)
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

  const totalQuestions = studySummary[0]?.totalQuestions ?? 0;
  const correctCount = studySummary[0]?.correctCount ?? 0;
  const wrongCount = studySummary[0]?.wrongCount ?? 0;
  const blankCount = studySummary[0]?.blankCount ?? 0;
  const totalStudyMinutes = studySummary[0]?.totalStudyMinutes ?? 0;
  const successRatePercentage =
    totalQuestions > 0 ? Math.round((correctCount / totalQuestions) * 100) : 0;

  const streakDays = Math.min(
    14,
    Math.max(0, Math.floor(totalStudyMinutes > 0 ? (totalQuestions > 50 ? 5 : 2) : 0)),
  );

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
    subjectPerformance: subjectStats.map((s) => {
      const q = s.totalQuestions;
      const c = s.correctCount;
      return {
        subjectName: s.subjectName,
        totalQuestions: q,
        correctCount: c,
        wrongCount: s.wrongCount,
        successRatePercentage: q > 0 ? Math.round((c / q) * 100) : 0,
      };
    }),
    weakestTopics: weakTopicsRows.map((t) => ({
      topicName: t.topicName,
      subjectName: t.subjectName,
      wrongCount: t.wrongCount,
    })),
    recentExams: recentExamRows.map((e) => ({
      examName: e.examName,
      date: e.date,
      totalNet: Number(e.totalNet.toFixed(2)),
      durationMinutes: e.durationMinutes,
    })),
    spacedRepetitionBacklog: {
      totalDueCount: srBacklog[0]?.totalDueCount ?? 0,
      dueItemsPreview: srBacklog
        .filter((r) => r.subjectName && r.topicName)
        .map((r) => ({
          subjectName: r.subjectName!,
          topicName: r.topicName!,
          intervalDays: r.intervalDays ?? 1,
        })),
    },
    wrongAnswersBacklog: {
      unresolvedCount: waBacklog[0]?.unresolvedCount ?? 0,
      recentReasons: waBacklog
        .map((r) => r.mistakeReason)
        .filter((reason): reason is string => Boolean(reason && reason.trim().length > 0)),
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

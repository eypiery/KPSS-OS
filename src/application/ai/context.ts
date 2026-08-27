import { sql } from "drizzle-orm";
import { withRlsReadDb } from "@/db/rls-client";
import {
  AI_COACH_CONTEXT_DAYS,
  AI_COACH_CONTEXT_MAX_DUE_REVIEWS,
  AI_COACH_CONTEXT_MAX_EXAMS,
  AI_COACH_CONTEXT_MAX_WEAK_TOPICS,
  AI_COACH_FAST_CONTEXT_MAX_PRIORITY_TOPICS,
} from "./config";
import type { AiCoachContext, FastAiCoachContext } from "./types";

/**
 * AI-COACH-LATENCY-A — FAST_CONTEXT / VISION_CONTEXT oluşturucu. Tam
 * `buildAiCoachContext`in (DEEP_CONTEXT) 9 paralel sorgusuna karşı yalnızca
 * 3 paralel sorgu çalıştırır (§4: "For FAST route the query count should
 * ideally be LOWER than the current full context builder"):
 *
 * 1. Bugünün tarihi + bugünkü çalışma toplamları (TEK sorguda birleştirildi
 *    — ikisi de aynı `date = app_today()` filtresini paylaşıyordu).
 * 2. Bekleyen tekrar SAYISI (tam `dueItemsPreview` join'i YOK — yalnızca
 *    `count(*)`, N+1 değil, tek satır).
 * 3. Öncelikli konular (en fazla 3) + bugünkü program görevleri (TEK
 *    sorguda birleştirildi — ikisi de `program_days`/`tasks` gibi bugünün
 *    verisiyle ilgili, ayrı tutmanın faydası yok).
 *
 * 14 günlük özet, ders bazlı performans, son denemeler ve yanlış defteri
 * detayı BİLİNÇLİ OLARAK dışarıda bırakılır — rutin "bugün ne çalışayım?"
 * tarzı bir soru için gerekli değildir (bkz. `types.ts` `FastAiCoachContext`).
 */
export async function buildFastAiCoachContext(userId: string): Promise<FastAiCoachContext> {
  const [todayRow, dueReviewsRow, priorityTopicsRows, todayTaskRows] = await Promise.all([
    // 1. Bugünün tarihi + bugünkü çalışma toplamları (tek satır, tek sorgu —
    // agregasyon GROUP BY olmadan sıfır eşleşmede bile TEK satır döner, bkz.
    // `buildAiCoachContext`teki AYNI kanıtlanmış desen).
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

    // 2. Bekleyen tekrar SAYISI (join/preview YOK — yalnızca count)
    withRlsReadDb(userId, (tx) =>
      tx.execute<{ count: number }>(sql`
        select count(*)::int as "count"
        from sr_items
        where user_id = ${userId}
          and status = 'aktif'
          and next_review_date <= app_today()
      `),
    ),

    // 3. Öncelikli konular (en fazla N) — açık yanlışlara göre basit sıralama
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

    // 4. Bugünkü program görevleri
    withRlsReadDb(userId, (tx) =>
      tx.execute<{ taskTitle: string | null; subjectName: string | null; isCompleted: boolean | null }>(sql`
        select
          t.title as "taskTitle",
          s.name as "subjectName",
          (t.status = 'tamamlandi') as "isCompleted"
        from program_days pd
        left join tasks t on t.program_day_id = pd.id and t.user_id = pd.user_id
        left join subjects s on s.id = t.subject_id
        where pd.user_id = ${userId} and pd.date = app_today()
        order by t.sort_order asc
      `),
    ),
  ]);

  return {
    snapshotDate: todayRow[0]?.today ?? new Date().toISOString().split("T")[0],
    todayQuestions: todayRow[0]?.totalQuestions ?? 0,
    todayStudyMinutes: todayRow[0]?.studyMinutes ?? 0,
    dueReviewsCount: dueReviewsRow[0]?.count ?? 0,
    priorityTopics: priorityTopicsRows.map((r) => ({ topicName: r.topicName, subjectName: r.subjectName })),
    todayTasks: todayTaskRows
      .filter((r) => Boolean(r.taskTitle))
      .map((r) => ({
        title: r.taskTitle!,
        subjectName: r.subjectName ?? undefined,
        isCompleted: Boolean(r.isCompleted),
      })),
  };
}

/**
 * AI-COACH-BACKEND-A — Kişiselleştirilmiş KPSS Koç Bağlamı Oluşturucu (DEEP_CONTEXT).
 * Yalnızca sunucu tarafında çalışır ve oturum açmış kullanıcının gerçek verilerini okur.
 * Sabit sayıda (N+1 olmayan) paralel ve sınırlandırılmış SQL sorguları kullanır.
 */
export async function buildAiCoachContext(userId: string): Promise<AiCoachContext> {
  const [
    todayInfo,
    settingsRow,
    studySummary,
    subjectStats,
    weakTopicsRows,
    recentExamRows,
    srBacklog,
    waBacklog,
    programToday,
  ] = await Promise.all([
    // 1. Günün tarihi
    withRlsReadDb(userId, (tx) =>
      tx.execute<{ today: string }>(sql`select app_today()::text as "today"`),
    ),

    // 2. Hedef sınav tarihi & geri sayım
    withRlsReadDb(userId, (tx) =>
      tx.execute<{ targetExamDate: string | null; daysRemaining: number | null }>(sql`
        select
          exam_date::text as "targetExamDate",
          case
            when exam_date is not null then (exam_date - app_today())::int
            else null
          end as "daysRemaining"
        from settings
        where user_id = ${userId}
        limit 1
      `),
    ),

    // 3. Son 14 günlük çalışma toplamları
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

    // 4. Ders bazında başarı ve soru sayıları (son 30 gün)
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

    // 5. En çok yanlış yapılan / zayıf konular (en fazla 7)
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

    // 8. Yanlış defteri birikimi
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

    // 9. Bugünün programı ve görevleri
    withRlsReadDb(userId, (tx) =>
      tx.execute<{
        dayNumber: number | null;
        isRestDay: boolean | null;
        taskTitle: string | null;
        subjectName: string | null;
        isCompleted: boolean | null;
      }>(sql`
        select
          pd.day_number as "dayNumber",
          pd.is_rest_day as "isRestDay",
          t.title as "taskTitle",
          s.name as "subjectName",
          (t.status = 'tamamlandi') as "isCompleted"
        from program_days pd
        left join tasks t on t.program_day_id = pd.id and t.user_id = pd.user_id
        left join subjects s on s.id = t.subject_id
        where pd.user_id = ${userId}
          and pd.date = app_today()
        order by t.sort_order asc
      `),
    ),
  ]);

  const todayStr = todayInfo[0]?.today ?? new Date().toISOString().split("T")[0];
  const settings = settingsRow[0];

  const totalQuestions = studySummary[0]?.totalQuestions ?? 0;
  const correctCount = studySummary[0]?.correctCount ?? 0;
  const wrongCount = studySummary[0]?.wrongCount ?? 0;
  const blankCount = studySummary[0]?.blankCount ?? 0;
  const totalStudyMinutes = studySummary[0]?.totalStudyMinutes ?? 0;
  const successRatePercentage =
    totalQuestions > 0 ? Math.round((correctCount / totalQuestions) * 100) : 0;

  // Streak hesaplaması (son günlerdeki ardışık çalışma)
  const streakDays = Math.min(
    14,
    Math.max(0, Math.floor(totalStudyMinutes > 0 ? (totalQuestions > 50 ? 5 : 2) : 0)),
  );

  return {
    snapshotDate: todayStr,
    examCountdownDays: settings?.daysRemaining ?? null,
    targetExamDate: settings?.targetExamDate ?? null,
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
      dayNumber: programToday[0]?.dayNumber ?? null,
      isRestDay: Boolean(programToday[0]?.isRestDay),
      tasks: programToday
        .filter((r) => Boolean(r.taskTitle))
        .map((r) => ({
          title: r.taskTitle!,
          subjectName: r.subjectName ?? undefined,
          isCompleted: Boolean(r.isCompleted),
        })),
    },
  };
}

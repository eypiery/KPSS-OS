import "server-only";
import { randomUUID } from "node:crypto";
import { sql, type SQL } from "drizzle-orm";
import type { RlsTx } from "@/db/rls-client";
import { dailyMetrics } from "@/db/schema";
import { deriveDailyMetrics, type DailyMetricsSnapshot, type PerSubjectMetric } from "@/domain/report";

export type DerivedDailyMetric = DailyMetricsSnapshot & {
  userId: string;
  date: string;
};

export type DerivedWeekTotals = {
  tasksCompleted: number;
  tasksTotal: number;
  tasksCarried: number;
  questionsActual: number;
  reviewsDone: number;
  reviewsDue: number;
};

function normalizeDate(dateInput: string | Date): string {
  return dateInput instanceof Date ? dateInput.toISOString().slice(0, 10) : dateInput;
}

async function loadDailyRawData(tx: RlsTx, ownerUserId: string, date: string) {
  const [dayTotals] = await tx.execute<{
    total_questions: number;
    total_correct: number;
    total_wrong: number;
    total_blank: number;
    study_minutes: number;
    per_subject: Record<string, PerSubjectMetric>;
  }>(sql`
    select
      coalesce((select sum(question_count) from study_sessions where user_id = ${ownerUserId} and date = ${date}), 0)::int as total_questions,
      coalesce((select sum(correct) from study_sessions where user_id = ${ownerUserId} and date = ${date}), 0)::int as total_correct,
      coalesce((select sum(wrong) from study_sessions where user_id = ${ownerUserId} and date = ${date}), 0)::int as total_wrong,
      coalesce((select sum(blank) from study_sessions where user_id = ${ownerUserId} and date = ${date}), 0)::int as total_blank,
      coalesce((select sum(duration_min) from study_sessions where user_id = ${ownerUserId} and date = ${date}), 0)::int as study_minutes,
      coalesce(
        (select jsonb_object_agg(subject_id, obj) from (
          select subject_id, jsonb_build_object(
            'questionCount', sum(question_count), 'correct', sum(correct), 'wrong', sum(wrong), 'blank', sum(blank)
          ) as obj
          from study_sessions where user_id = ${ownerUserId} and date = ${date}
          group by subject_id
        ) grouped),
        '{}'::jsonb
      ) as per_subject
  `);

  const [dayMeta] = await tx.execute<{
    is_buffer: boolean;
    is_rest_day: boolean;
    phase: string;
  }>(sql`
    select is_buffer, is_rest_day, phase::text as phase
    from program_days where user_id = ${ownerUserId} and date = ${date}
  `);

  const [taskTotals] = await tx.execute<{
    tasks_total: number;
    tasks_completed: number;
    tasks_carried: number;
    questions_target: number;
  }>(sql`
    select
      count(*)::int as tasks_total,
      count(*) filter (where t.status = 'tamamlandi')::int as tasks_completed,
      count(*) filter (where t.carried_from_task_id is not null)::int as tasks_carried,
      coalesce(sum(t.target_questions) filter (where t.type = 'soru_cozumu'), 0)::int as questions_target
    from tasks t
    join program_days p on p.id = t.program_day_id
    where t.user_id = ${ownerUserId} and p.date = ${date}
  `);

  const [reviewTotals] = await tx.execute<{
    reviews_due: number;
    reviews_done: number;
  }>(sql`
    select
      coalesce((select count(*) from sr_items where user_id = ${ownerUserId} and status = 'aktif' and next_review_date = ${date}), 0)::int as reviews_due,
      coalesce((select count(*) from sr_reviews where user_id = ${ownerUserId} and reviewed_at::date = ${date}), 0)::int as reviews_done
  `);

  const isNeutralDay = dayMeta
    ? dayMeta.is_buffer || dayMeta.is_rest_day || dayMeta.phase === "sinav"
    : false;

  return {
    totalQuestions: dayTotals?.total_questions ?? 0,
    totalCorrect: dayTotals?.total_correct ?? 0,
    totalWrong: dayTotals?.total_wrong ?? 0,
    totalBlank: dayTotals?.total_blank ?? 0,
    perSubject: dayTotals?.per_subject ?? {},
    studyMinutes: dayTotals?.study_minutes ?? 0,
    tasksTotal: taskTotals?.tasks_total ?? 0,
    tasksCompleted: taskTotals?.tasks_completed ?? 0,
    tasksCarried: taskTotals?.tasks_carried ?? 0,
    questionsTarget: taskTotals?.questions_target ?? 0,
    reviewsDue: reviewTotals?.reviews_due ?? 0,
    reviewsDone: reviewTotals?.reviews_done ?? 0,
    isNeutralDay,
  };
}

async function listMetricDatesThrough(tx: RlsTx, ownerUserId: string, endDate: string): Promise<string[]> {
  const rows = await tx.execute<{ date: string }>(sql`
    select distinct date::text as "date"
    from (
      select date from program_days where user_id = ${ownerUserId} and date <= ${endDate}
      union
      select date from study_sessions where user_id = ${ownerUserId} and date <= ${endDate}
      union
      select reviewed_at::date as date from sr_reviews where user_id = ${ownerUserId} and reviewed_at::date <= ${endDate}
      union
      select next_review_date as date from sr_items where user_id = ${ownerUserId} and next_review_date <= ${endDate}
    ) metric_dates
    order by date asc
  `);

  return rows.map((row) => row.date);
}

export async function deriveDailyMetricFromCanonicalState(
  tx: RlsTx,
  ownerUserId: string,
  dateInput: string | Date,
): Promise<DerivedDailyMetric> {
  const date = normalizeDate(dateInput);
  const dates = await listMetricDatesThrough(tx, ownerUserId, date);
  let previousStreak = 0;
  let requested: DerivedDailyMetric | null = null;

  for (const metricDate of dates) {
    const raw = await loadDailyRawData(tx, ownerUserId, metricDate);
    const snapshot = deriveDailyMetrics({ ...raw, previousStreak });
    previousStreak = snapshot.streak;

    if (metricDate === date) {
      requested = { userId: ownerUserId, date: metricDate, ...snapshot };
    }
  }

  if (requested) return requested;

  const raw = await loadDailyRawData(tx, ownerUserId, date);
  const snapshot = deriveDailyMetrics({ ...raw, previousStreak });
  return { userId: ownerUserId, date, ...snapshot };
}

export async function getLatestDerivedDailyMetric(
  tx: RlsTx,
  ownerUserId: string,
): Promise<DerivedDailyMetric | null> {
  const [row] = await tx.execute<{ date: string | null }>(sql`
    select max(date)::text as "date"
    from (
      select date from program_days where user_id = ${ownerUserId} and date <= app_today()
      union
      select date from study_sessions where user_id = ${ownerUserId} and date <= app_today()
      union
      select reviewed_at::date as date from sr_reviews where user_id = ${ownerUserId} and reviewed_at::date <= app_today()
      union
      select next_review_date as date from sr_items where user_id = ${ownerUserId} and next_review_date <= app_today()
    ) metric_dates
  `);

  if (!row?.date) return null;
  return deriveDailyMetricFromCanonicalState(tx, ownerUserId, row.date);
}

export async function getDerivedWeekTotals(
  tx: RlsTx,
  ownerUserId: string,
  startDate: string,
  endDate: string,
): Promise<DerivedWeekTotals> {
  const [[taskTotals], [questionTotals], [reviewTotals]] = await Promise.all([
    tx.execute<{
      tasksCompleted: number;
      tasksTotal: number;
      tasksCarried: number;
    }>(sql`
      select
        count(*) filter (where t.status = 'tamamlandi')::int as "tasksCompleted",
        count(*)::int as "tasksTotal",
        count(*) filter (where t.carried_from_task_id is not null)::int as "tasksCarried"
      from tasks t
      join program_days p on p.id = t.program_day_id
      where t.user_id = ${ownerUserId} and p.date >= ${startDate} and p.date <= ${endDate}
    `),
    tx.execute<{ questionsActual: number }>(sql`
      select coalesce(sum(question_count), 0)::int as "questionsActual"
      from study_sessions
      where user_id = ${ownerUserId} and date >= ${startDate} and date <= ${endDate}
    `),
    tx.execute<{ reviewsDue: number; reviewsDone: number }>(sql`
      select
        coalesce((select count(*) from sr_items where user_id = ${ownerUserId} and status = 'aktif' and next_review_date >= ${startDate} and next_review_date <= ${endDate}), 0)::int as "reviewsDue",
        coalesce((select count(*) from sr_reviews where user_id = ${ownerUserId} and reviewed_at::date >= ${startDate} and reviewed_at::date <= ${endDate}), 0)::int as "reviewsDone"
    `),
  ]);

  return {
    tasksCompleted: taskTotals?.tasksCompleted ?? 0,
    tasksTotal: taskTotals?.tasksTotal ?? 0,
    tasksCarried: taskTotals?.tasksCarried ?? 0,
    questionsActual: questionTotals?.questionsActual ?? 0,
    reviewsDone: reviewTotals?.reviewsDone ?? 0,
    reviewsDue: reviewTotals?.reviewsDue ?? 0,
  };
}

export async function listDerivedMetricDates(
  tx: RlsTx,
  ownerUserId: string,
  endDateExpression: SQL = sql`app_today()`,
): Promise<string[]> {
  const rows = await tx.execute<{ date: string }>(sql`
    select distinct date::text as "date"
    from (
      select date from program_days where user_id = ${ownerUserId} and date <= ${endDateExpression}
      union
      select date from study_sessions where user_id = ${ownerUserId} and date <= ${endDateExpression}
      union
      select reviewed_at::date as date from sr_reviews where user_id = ${ownerUserId} and reviewed_at::date <= ${endDateExpression}
      union
      select next_review_date as date from sr_items where user_id = ${ownerUserId} and next_review_date <= ${endDateExpression}
    ) metric_dates
    order by date desc
  `);

  return rows.map((row) => row.date);
}

export async function deriveDailyMetricsForExport(
  tx: RlsTx,
  ownerUserId: string,
): Promise<(typeof dailyMetrics.$inferSelect)[]> {
  const dates = (await listDerivedMetricDates(tx, ownerUserId)).reverse();
  let previousStreak = 0;
  const exportedAt = new Date();
  const rows: (typeof dailyMetrics.$inferSelect)[] = [];

  for (const date of dates) {
    const raw = await loadDailyRawData(tx, ownerUserId, date);
    const snapshot = deriveDailyMetrics({ ...raw, previousStreak });
    previousStreak = snapshot.streak;
    rows.push({
      id: randomUUID(),
      userId: ownerUserId,
      date,
      totalQuestions: snapshot.totalQuestions,
      totalCorrect: snapshot.totalCorrect,
      totalWrong: snapshot.totalWrong,
      totalBlank: snapshot.totalBlank,
      perSubject: snapshot.perSubject,
      studyMinutes: snapshot.studyMinutes,
      tasksTotal: snapshot.tasksTotal,
      tasksCompleted: snapshot.tasksCompleted,
      tasksCarried: snapshot.tasksCarried,
      reviewsDue: snapshot.reviewsDue,
      reviewsDone: snapshot.reviewsDone,
      isNeutralDay: snapshot.isNeutralDay,
      disciplineScore: snapshot.disciplineScore,
      streak: snapshot.streak,
      createdAt: exportedAt,
      updatedAt: exportedAt,
    });
  }

  return rows;
}

/**
 * Cron compatibility shim. Non-cron runtime code must use the derived read
 * helpers above; cron still materializes the legacy compatibility table until
 * Claude's cron work removes the final caller.
 */
export async function resnapshotDay(
  tx: RlsTx,
  ownerUserId: string,
  dateInput: string | Date,
): Promise<void> {
  const date = normalizeDate(dateInput);

  const [previousDay] = await tx.execute<{ streak: number }>(sql`
    select streak from daily_metrics where user_id = ${ownerUserId} and date = (${date}::date - 1)
  `);

  const raw = await loadDailyRawData(tx, ownerUserId, date);
  const snapshot = deriveDailyMetrics({
    ...raw,
    previousStreak: previousDay?.streak ?? 0,
  });

  const values = {
    userId: ownerUserId,
    date,
    totalQuestions: snapshot.totalQuestions,
    totalCorrect: snapshot.totalCorrect,
    totalWrong: snapshot.totalWrong,
    totalBlank: snapshot.totalBlank,
    perSubject: snapshot.perSubject,
    studyMinutes: snapshot.studyMinutes,
    tasksTotal: snapshot.tasksTotal,
    tasksCompleted: snapshot.tasksCompleted,
    tasksCarried: snapshot.tasksCarried,
    reviewsDue: snapshot.reviewsDue,
    reviewsDone: snapshot.reviewsDone,
    isNeutralDay: snapshot.isNeutralDay,
    disciplineScore: snapshot.disciplineScore,
    streak: snapshot.streak,
  };

  await tx
    .insert(dailyMetrics)
    .values(values)
    .onConflictDoUpdate({
      target: [dailyMetrics.userId, dailyMetrics.date],
      set: values,
    });
}

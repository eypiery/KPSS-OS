import { sql } from "drizzle-orm";
import type { RlsTx } from "@/db/rls-client";
import { computeStreakEndingAt, deriveDailyMetrics, type DailyMetricsSnapshot, type PerSubjectMetric } from "@/domain/report";
import { dailyMetrics } from "@/db/schema/legacy";

/**
 * Bölüm 8 ilke 1 / RT2-04 — `daily_metrics` snapshot'ı ham veriden yeniden türetir.
 *
 * PLANNER-CUTOVER-A: the formula stays here (ONE formula); its raw inputs now
 * arrive through an `inputProvider` (Planner API + Progress API) instead of Core
 * `program_days` / `tasks` / `study_sessions` reads. `daily_metrics` itself is
 * still Core — a temporary derived-snapshot compatibility table.
 */

export type DaySessionTotals = {
  total_questions: number;
  total_correct: number;
  total_wrong: number;
  total_blank: number;
  study_minutes: number;
  per_subject: Record<string, PerSubjectMetric>;
};

export type ResnapshotPlannerInput = {
  tasksTotal: number;
  tasksCompleted: number;
  tasksCarried: number;
  questionsTarget: number;
  isBuffer: boolean;
  isRestDay: boolean;
  phase: string | null;
};

export type ResnapshotInputs = {
  dayTotals: DaySessionTotals;
  planner: ResnapshotPlannerInput;
  /** Merged Planner (neutral + completed) + Progress (activity) per-day state; all days <= date, ascending. */
  dayStates: Array<{ date: string; isNeutral: boolean; isActive: boolean }>;
};

export type ResnapshotInputProvider = (userId: string, date: string) => Promise<ResnapshotInputs>;
export type ResnapshotDayHooks = { afterLock?: () => Promise<void> };

/** Pure, non-persisting result of applying the ONE canonical formula for a single day. */
export type ComputedDailyMetrics = Omit<DailyMetricsSnapshot, "streak"> & { streak: number };

/**
 * NON-CRON-CUTOVER-A — the same derivation `resnapshotDay` persists, exposed as
 * a pure (no tx write, no advisory lock) computation. Read-only non-cron
 * consumers (Dashboard/Layout/Koç/Reports) call this directly through the
 * Planner API + Progress API `inputProvider`s (see resnapshot-inputs.ts) to get
 * a live, on-the-fly equivalent of a `daily_metrics` row WITHOUT ever reading
 * or writing the Core `daily_metrics` table. `resnapshotDay` itself now calls
 * this — ONE formula, one implementation.
 */
export async function computeDailyMetricsSnapshot(
  ownerUserId: string,
  date: string,
  inputProvider: ResnapshotInputProvider,
): Promise<ComputedDailyMetrics> {
  const { dayTotals, planner, dayStates } = await inputProvider(ownerUserId, date);

  const isNeutralDay = planner.isBuffer || planner.isRestDay || planner.phase === "sinav";
  const streak = computeStreakEndingAt(
    dayStates.map((s) => ({ isNeutralDay: s.isNeutral, isActive: s.isActive })),
  );

  const snapshot = deriveDailyMetrics({
    totalQuestions: dayTotals.total_questions,
    totalCorrect: dayTotals.total_correct,
    totalWrong: dayTotals.total_wrong,
    totalBlank: dayTotals.total_blank,
    perSubject: dayTotals.per_subject,
    studyMinutes: dayTotals.study_minutes,
    tasksTotal: planner.tasksTotal,
    tasksCompleted: planner.tasksCompleted,
    tasksCarried: planner.tasksCarried,
    questionsTarget: planner.questionsTarget,
    reviewsDue: 0,
    reviewsDone: 0,
    isNeutralDay,
    previousStreak: 0,
  });

  return { ...snapshot, streak };
}

export async function resnapshotDay(
  tx: RlsTx,
  ownerUserId: string,
  dateInput: string | Date,
  inputProvider: ResnapshotInputProvider,
  hooks?: ResnapshotDayHooks,
): Promise<void> {
  const date = dateInput instanceof Date ? dateInput.toISOString().slice(0, 10) : dateInput;

  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtextextended(${"daily-metrics:" + ownerUserId + ":" + date}, 0))`,
  );
  await hooks?.afterLock?.();

  const snapshot = await computeDailyMetricsSnapshot(ownerUserId, date, inputProvider);
  const streak = snapshot.streak;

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
    streak,
  };

  const [existingRow] = await tx.execute<{ streak: number }>(
    sql`select streak from daily_metrics where user_id = ${ownerUserId} and date = ${date}`,
  );
  const previousStoredStreak = existingRow?.streak ?? null;

  await tx
    .insert(dailyMetrics)
    .values(values)
    .onConflictDoUpdate({
      target: [dailyMetrics.userId, dailyMetrics.date],
      set: values,
    });

  // Bounded downstream streak propagation — only if this day's streak actually
  // changed AND a later day already has a stored row.
  if (previousStoredStreak !== null && previousStoredStreak !== streak) {
    const [nextDay] = await tx.execute<{ date: string }>(sql`
      select date::text as date from daily_metrics
      where user_id = ${ownerUserId} and date > ${date}
      order by date asc limit 1
    `);
    if (nextDay) {
      await resnapshotDay(tx, ownerUserId, nextDay.date, inputProvider, hooks);
    }
  }
}

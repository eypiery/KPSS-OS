/**
 * @fileoverview W4-O — the ONE implementation of the PURE dashboard (LearnerHome) formulas
 * (docs/architecture/W4O_TO_W4T_READ_PATH.md "W4-O"; PLATFORM_ARCHITECTURE §R5).
 *
 * Both the BFF (`src/`, through `src/domain/discipline.ts` and `src/domain/report.ts`, which RE-EXPORT the functions
 * below) and read-api (`services/read-api`, which composes the LearnerHome read model from its L4 projections) call
 * these functions, so the two read paths can never drift into two implementations of the same formula. No new package:
 * `@kpss/contracts` is already a dependency of both.
 *
 * Every function here is pure and deterministic: no I/O, no clock (the caller passes `today`, a Europe/Istanbul
 * calendar date `YYYY-MM-DD`), no framework import.
 */

// ---------------------------------------------------------------------------------------------------------------------
// Discipline score (moved verbatim from src/domain/discipline.ts)
// ---------------------------------------------------------------------------------------------------------------------

/**
 * Bölüm 3.4 — Disiplin Skoru (0–100, günlük):
 *   disiplin = 0.50 × görevTamamlamaOranı
 *            + 0.30 × soruHedefiGerçekleşmeOranı (üst sınır %100; fazla soru bonus vermez)
 *            + 0.20 × tekrarTamamlamaOranı
 *
 * Sıfır-payda kuralı (RT2-13): planlanan görev sayısı 0 ise (buffer günü,
 * ilan edilen dinlenme günü, sınav günü) disiplin hesaplanmaz — gün nötrdür,
 * `null` döner. Çağıran taraf (report.ts) bu günde streak'i kırmaz.
 */
export type DisciplineInput = {
  tasksTotal: number;
  tasksCompleted: number;
  questionsTarget: number;
  questionsActual: number;
  reviewsDue: number;
  reviewsDone: number;
};

function cappedRatio(actual: number, target: number): number {
  // Hedef 0 ise o bileşen zaten trivially karşılanmış sayılır (bölme-sıfıra
  // NaN üretmez) — ör. günün SR kuyruğu boşsa tekrar oranı cezalandırmaz.
  if (target <= 0) return 1;
  return Math.min(1, actual / target);
}

export function calculateDisciplineScore(input: DisciplineInput): number | null {
  if (input.tasksTotal === 0) return null;

  const taskRatio = cappedRatio(input.tasksCompleted, input.tasksTotal);
  const questionRatio = cappedRatio(input.questionsActual, input.questionsTarget);
  const reviewRatio = cappedRatio(input.reviewsDone, input.reviewsDue);

  const score = 0.5 * taskRatio + 0.3 * questionRatio + 0.2 * reviewRatio;

  return Math.round(score * 100);
}

// ---------------------------------------------------------------------------------------------------------------------
// Streak (moved verbatim from src/domain/report.ts)
// ---------------------------------------------------------------------------------------------------------------------

/**
 * P1-G Exit Gate #2 — the streak is derived WITHOUT reading any `daily_metrics` row, directly from the raw program days
 * and their activity state (every day up to the target date, ASCENDING): "a neutral day neither breaks nor extends the
 * streak, an inactive non-neutral day breaks it, otherwise +1". `days` is expected gap-free from the program start to
 * the target date (inclusive), ascending — the result is the streak of the last (newest) day.
 */
export type DayActivityState = { isNeutralDay: boolean; isActive: boolean };

export function computeStreakEndingAt(days: DayActivityState[]): number {
  let streak = 0;
  for (let i = days.length - 1; i >= 0; i--) {
    const day = days[i];
    if (day.isNeutralDay) continue; // nötr gün seriyi ne kırar ne uzatır — şeffaf geçilir.
    if (!day.isActive) break; // nötr olmayan, aktivitesiz gün — seri burada kırılır.
    streak++;
  }
  return streak;
}

// ---------------------------------------------------------------------------------------------------------------------
// Day classification (the rules the canonical daily formula and the Planner day states apply)
// ---------------------------------------------------------------------------------------------------------------------

/** The program-day fields that decide neutrality. `phase` is `null` when the date has no program day. */
export type ProgramDayNeutralityInput = { isBuffer: boolean; isRestDay: boolean; phase: string | null };

/**
 * RT2-13 — a program day is NEUTRAL (no discipline score, transparent for the streak) when it is a buffer day, a
 * declared rest day or an exam-phase (`sinav`) day. Exactly the Planner `getDayStates` `is_neutral` expression and the
 * `isNeutralDay` of `src/application/daily-metrics.ts`.
 */
export function isNeutralProgramDay(day: ProgramDayNeutralityInput): boolean {
  return day.isBuffer || day.isRestDay || day.phase === "sinav";
}

/**
 * A day is ACTIVE for the streak when it has at least one completed task or at least one answered question (the merge
 * rule of `src/lib/resnapshot-inputs.ts`: Planner `hasCompletedTask` OR Progress daily activity > 0).
 */
export function isActiveProgramDay(day: { hasCompletedTask: boolean; questionsAnswered: number }): boolean {
  return day.hasCompletedTask || day.questionsAnswered > 0;
}

/** The inputs of one day's LearnerHome discipline score. */
export type LearnerHomeDayDisciplineInput = {
  isNeutralDay: boolean;
  tasksTotal: number;
  tasksCompleted: number;
  questionsTarget: number;
  /** Questions answered on the day. */
  questionsActual: number;
};

/**
 * Today's discipline score as the dashboard shows it: `null` on a neutral day, otherwise
 * {@link calculateDisciplineScore} with `reviewsDue` / `reviewsDone` both 0 — the canonical daily formula
 * (`src/application/daily-metrics.ts` `computeDailyMetricsSnapshot`) derives both as 0 for every day.
 */
export function computeLearnerHomeDisciplineScore(input: LearnerHomeDayDisciplineInput): number | null {
  if (input.isNeutralDay) return null;
  return calculateDisciplineScore({
    tasksTotal: input.tasksTotal,
    tasksCompleted: input.tasksCompleted,
    questionsTarget: input.questionsTarget,
    questionsActual: input.questionsActual,
    reviewsDue: 0,
    reviewsDone: 0,
  });
}

// ---------------------------------------------------------------------------------------------------------------------
// Calendar helpers (ISO calendar dates, no clock)
// ---------------------------------------------------------------------------------------------------------------------

/** `iso` ("YYYY-MM-DD") shifted by `deltaDays` calendar days. */
export function shiftIsoDate(iso: string, deltaDays: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + deltaDays);
  return d.toISOString().slice(0, 10);
}

/** Whole calendar days from `fromDate` to `toDate` (both "YYYY-MM-DD"); negative when `toDate` is earlier. */
export function daysBetweenIsoDates(fromDate: string, toDate: string): number {
  return Math.round((Date.parse(`${toDate}T00:00:00Z`) - Date.parse(`${fromDate}T00:00:00Z`)) / 86_400_000);
}

// ---------------------------------------------------------------------------------------------------------------------
// Tile value types (the dashboard's `src/app/(app)/dashboard-data.ts` shapes) and their derivations
// ---------------------------------------------------------------------------------------------------------------------

/** "Program has not started yet" (dashboard `ProgramStartInfo` non-null branch). */
export type LearnerHomeProgramStart = { startsInDays: number; startDate: string };

/**
 * The program-start notice: `null` when there is no program day or the first day is today or earlier; otherwise the
 * whole days until the first day.
 */
export function computeLearnerHomeProgramStart(firstDayDate: string | null, today: string): LearnerHomeProgramStart | null {
  if (!firstDayDate) return null;
  const startsInDays = daysBetweenIsoDates(today, firstDayDate);
  if (startsInDays <= 0) return null;
  return { startsInDays, startDate: firstDayDate };
}

/** The week window of the dashboard: `today-7 .. today-1`, both inclusive. */
export type LearnerHomeWeekWindow = { from: string; to: string };

export function learnerHomeWeekWindow(today: string): LearnerHomeWeekWindow {
  return { from: shiftIsoDate(today, -7), to: shiftIsoDate(today, -1) };
}

/** True iff `date` ("YYYY-MM-DD") lies in `window` (inclusive). */
export function isInLearnerHomeWeekWindow(date: string, window: LearnerHomeWeekWindow): boolean {
  return date >= window.from && date <= window.to;
}

/** The dashboard `WeekSummary`. */
export type LearnerHomeWeekSummary = {
  tasksCompleted: number;
  tasksTotal: number;
  tasksCarried: number;
  questionsActual: number;
  questionsTarget: number;
  reviewsDone: number;
  reviewsDue: number;
};

/** The aggregated inputs of the week window (planner days + study sessions of `today-7 .. today-1`). */
export type LearnerHomeWeekTotals = {
  tasksTotal: number;
  tasksCompleted: number;
  tasksCarried: number;
  questionsTarget: number;
  questionsActual: number;
};

/**
 * The week summary, or `null` when the window has neither a planned task nor a questions target (the dashboard's
 * "no week data" rule). `reviewsDone` / `reviewsDue` are 0 (the canonical daily formula).
 */
export function deriveLearnerHomeWeekSummary(totals: LearnerHomeWeekTotals): LearnerHomeWeekSummary | null {
  if (totals.tasksTotal <= 0 && totals.questionsTarget <= 0) return null;
  return {
    tasksCompleted: totals.tasksCompleted,
    tasksTotal: totals.tasksTotal,
    tasksCarried: totals.tasksCarried,
    questionsActual: totals.questionsActual,
    questionsTarget: totals.questionsTarget,
    reviewsDone: 0,
    reviewsDue: 0,
  };
}

/** The review-item fields the due rules read. */
export type LearnerHomeReviewItemInput = { id: string; status: string; nextReviewDate: string };

/** The number of due items the at-risk tile shows. */
export const LEARNER_HOME_AT_RISK_LIMIT = 3 as const;

/** A review item is DUE when it is `aktif` and its `nextReviewDate` is today or earlier (the Progress due query). */
export function isReviewItemDue(item: LearnerHomeReviewItemInput, today: string): boolean {
  return item.status === "aktif" && item.nextReviewDate <= today;
}

/**
 * The due items, earliest `nextReviewDate` first (the Progress due query order); equal dates fall back to `id`
 * ascending so the order is deterministic (the owner query leaves it unspecified).
 */
export function selectDueReviewItems<T extends LearnerHomeReviewItemInput>(items: readonly T[], today: string): T[] {
  return items
    .filter((item) => isReviewItemDue(item, today))
    .sort((a, b) => (a.nextReviewDate < b.nextReviewDate ? -1 : a.nextReviewDate > b.nextReviewDate ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/** The review queue count: every due item counted ONCE (the fan-out adds the overdue items a second time). */
export function countDueReviewItems(items: readonly LearnerHomeReviewItemInput[], today: string): number {
  return items.reduce((n, item) => (isReviewItemDue(item, today) ? n + 1 : n), 0);
}

/** The at-risk tile: the first {@link LEARNER_HOME_AT_RISK_LIMIT} due items. */
export function selectAtRiskReviewItems<T extends LearnerHomeReviewItemInput>(items: readonly T[], today: string): T[] {
  return selectDueReviewItems(items, today).slice(0, LEARNER_HOME_AT_RISK_LIMIT);
}

/** The insight strip severity order: kritik > uyari > bilgi. */
export const LEARNER_HOME_INSIGHT_SEVERITY_RANK: Readonly<Record<"kritik" | "uyari" | "bilgi", number>> = {
  kritik: 3,
  uyari: 2,
  bilgi: 1,
};

/** The insight fields the strip selection reads; `createdAt` is an RFC 3339 UTC timestamp (`Z`). */
export type LearnerHomeInsightInput = { id: string; status: string; severity: "bilgi" | "uyari" | "kritik"; createdAt: string };

/** `createdAt` as a fixed-width, lexicographically ordered key (fraction padded to 6 digits). */
function instantKey(ts: string): string {
  const m = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.(\d{1,6}))?Z$/.exec(ts);
  if (!m) return ts;
  return `${m[1]}.${(m[2] ?? "").padEnd(6, "0")}`;
}

/**
 * Strip order: higher severity first, then the most recent `createdAt`, then `id` ascending (deterministic; the owner
 * query leaves full ties unspecified).
 */
export function compareInsightsForStrip(a: LearnerHomeInsightInput, b: LearnerHomeInsightInput): number {
  const bySeverity = LEARNER_HOME_INSIGHT_SEVERITY_RANK[b.severity] - LEARNER_HOME_INSIGHT_SEVERITY_RANK[a.severity];
  if (bySeverity !== 0) return bySeverity;
  const ka = instantKey(a.createdAt);
  const kb = instantKey(b.createdAt);
  if (ka !== kb) return ka > kb ? -1 : 1;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/** The strip insight: the first `aktif` insight in {@link compareInsightsForStrip} order, or `null`. */
export function selectActiveInsight<T extends LearnerHomeInsightInput>(insights: readonly T[]): T | null {
  let best: T | null = null;
  for (const insight of insights) {
    if (insight.status !== "aktif") continue;
    if (best === null || compareInsightsForStrip(insight, best) < 0) best = insight;
  }
  return best;
}

/** The dashboard `ExamTrend`. */
export type LearnerHomeExamTrend = { latestNet: number; previousNet: number | null };

/**
 * An exam's total net: the sum of its subject nets, rounded to two decimals (subject nets are two-decimal values, so
 * the rounding only removes binary floating-point noise and makes the sum independent of the subject order).
 */
export function examTotalNet(subjectNets: readonly number[]): number {
  const sum = subjectNets.reduce((acc, net) => acc + net, 0);
  return Math.round(sum * 100) / 100;
}

/** The exam fields the trend order reads: exam date ("YYYY-MM-DD"), creation instant (RFC 3339 UTC) and id. */
export type LearnerHomeExamOrderInput = { id: string; date: string; createdAt: string };

/** Newest first: exam date descending, then creation instant descending, then `id` ascending (deterministic). */
export function compareExamsNewestFirst(a: LearnerHomeExamOrderInput, b: LearnerHomeExamOrderInput): number {
  if (a.date !== b.date) return a.date > b.date ? -1 : 1;
  const ka = instantKey(a.createdAt);
  const kb = instantKey(b.createdAt);
  if (ka !== kb) return ka > kb ? -1 : 1;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/** The exam trend from the exams' total nets NEWEST FIRST, or `null` when there is no exam. */
export function deriveLearnerHomeExamTrend(totalNetsNewestFirst: readonly number[]): LearnerHomeExamTrend | null {
  if (totalNetsNewestFirst.length === 0) return null;
  return { latestNet: totalNetsNewestFirst[0], previousNet: totalNetsNewestFirst[1] ?? null };
}

import { calculateDisciplineScore } from "./discipline";

/**
 * Bölüm 8 ilke 1 / 10.14 — `daily_metrics` bir günün ham kayıtlarından
 * (`study_sessions`, `tasks`, `sr_reviews`) deterministik olarak yeniden
 * üretilebilir bir snapshot'tır. Bu modül o türetimi saf bir fonksiyon
 * olarak yapar; server action/cron bunu ham verilerle çağırıp sonucu
 * `on conflict (user_id, date)` ile upsert eder (RT2-04, RT2-06).
 *
 * Streak formülü mimaride açık bir sayısal tanım taşımaz — yalnızca "nötr
 * gün seriyi kırmaz" belirtilir (RT2-13, Bölüm 3.4/10.14). Bu yüzden en
 * dar/en savunulabilir kural uygulanır: nötr olmayan bir günde hiç soru
 * çözülmemiş ve hiç görev tamamlanmamışsa seri kırılır; aksi halde önceki
 * seri üzerine +1 eklenir.
 */
export type PerSubjectMetric = {
  questionCount: number;
  correct: number;
  wrong: number;
  blank: number;
};

export type DailyRawData = {
  totalQuestions: number;
  totalCorrect: number;
  totalWrong: number;
  totalBlank: number;
  perSubject: Record<string, PerSubjectMetric>;
  studyMinutes: number;
  tasksTotal: number;
  tasksCompleted: number;
  tasksCarried: number;
  questionsTarget: number;
  reviewsDue: number;
  reviewsDone: number;
  isNeutralDay: boolean;
  previousStreak: number;
};

export type DailyMetricsSnapshot = {
  totalQuestions: number;
  totalCorrect: number;
  totalWrong: number;
  totalBlank: number;
  perSubject: Record<string, PerSubjectMetric>;
  studyMinutes: number;
  tasksTotal: number;
  tasksCompleted: number;
  tasksCarried: number;
  reviewsDue: number;
  reviewsDone: number;
  isNeutralDay: boolean;
  disciplineScore: number | null;
  streak: number;
};

export function deriveDailyMetrics(input: DailyRawData): DailyMetricsSnapshot {
  const disciplineScore = input.isNeutralDay
    ? null
    : calculateDisciplineScore({
        tasksTotal: input.tasksTotal,
        tasksCompleted: input.tasksCompleted,
        questionsTarget: input.questionsTarget,
        questionsActual: input.totalQuestions,
        reviewsDue: input.reviewsDue,
        reviewsDone: input.reviewsDone,
      });

  const wasInactive =
    !input.isNeutralDay && input.totalQuestions === 0 && input.tasksCompleted === 0;

  const streak = input.isNeutralDay
    ? input.previousStreak
    : wasInactive
      ? 0
      : input.previousStreak + 1;

  return {
    totalQuestions: input.totalQuestions,
    totalCorrect: input.totalCorrect,
    totalWrong: input.totalWrong,
    totalBlank: input.totalBlank,
    perSubject: input.perSubject,
    studyMinutes: input.studyMinutes,
    tasksTotal: input.tasksTotal,
    tasksCompleted: input.tasksCompleted,
    tasksCarried: input.tasksCarried,
    reviewsDue: input.reviewsDue,
    reviewsDone: input.reviewsDone,
    isNeutralDay: input.isNeutralDay,
    disciplineScore,
    streak,
  };
}

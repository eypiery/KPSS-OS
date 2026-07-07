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

/**
 * Bölüm 6.12/S4 "Servisler" — "rapor türetim sorguları (report.ts üzerinden
 * haftalık/deneme/faz)". Haftalık rapor rotası (`/analiz/rapor/hafta/[isoHafta]`)
 * bir ISO 8601 hafta string'i (ör. "2026-W28", `insight-rules.ts`teki
 * `getIsoWeekString`in ürettiği aynı format) alır; bu fonksiyon o haftanın
 * Pazartesi–Pazar tarih aralığını üretir ki çağıran taraf `daily_metrics`/
 * `exams`i bu aralıkla sorgulayabilsin. Standart ISO 8601 hafta-tarih
 * dönüşümüdür (yeni bir iş kuralı değil, `getIsoWeekString`in ters yönü).
 */
export function getIsoWeekDateRange(isoWeek: string): { startDate: string; endDate: string } {
  const match = /^(\d{4})-W(\d{2})$/.exec(isoWeek);
  if (!match) {
    throw new Error(`Geçersiz ISO hafta formatı: ${isoWeek}`);
  }
  const year = Number(match[1]);
  const week = Number(match[2]);

  // ISO 8601: yılın 4 Ocak'ı her zaman o yılın 1. haftasındadır.
  const jan4 = new Date(Date.UTC(year, 0, 4));
  const jan4DayNumber = jan4.getUTCDay() || 7; // Pazartesi=1 .. Pazar=7
  const week1Monday = new Date(jan4);
  week1Monday.setUTCDate(jan4.getUTCDate() - jan4DayNumber + 1);

  const monday = new Date(week1Monday);
  monday.setUTCDate(week1Monday.getUTCDate() + (week - 1) * 7);
  const sunday = new Date(monday);
  sunday.setUTCDate(monday.getUTCDate() + 6);

  return {
    startDate: monday.toISOString().slice(0, 10),
    endDate: sunday.toISOString().slice(0, 10),
  };
}

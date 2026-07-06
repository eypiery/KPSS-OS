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

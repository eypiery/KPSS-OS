/**
 * Bölüm 6.7 — Aralıklı Tekrar (SR) Motoru: sabit merdiven 1→3→7→14→30.
 * Sonuç geçişleri:
 *   hatırladım → sonraki basamak (adım 30'da ise 'kalici'ya geçer, kuyruktan çıkar)
 *   kısmen     → aynı basamak, +2 gün sonra tekrar
 *   unuttum    → basamak 1'e sıfırlanır, +1 gün sonra tekrar, lapse_count artar
 *
 * Tarih matematiği native `Date` ile yapılır (`today` her zaman çağıran
 * tarafından `app_today()`'den alınmış bir "YYYY-MM-DD" string'idir — RT2-03).
 */
export type SrStep = 1 | 3 | 7 | 14 | 30;

export type ReviewResult = "unuttum" | "kismen" | "hatirladim";

export type SrItemStatus = "aktif" | "kalici" | "donduruldu";

export type SrTransition = {
  stepAfter: SrStep;
  // `sr_items.next_review_date` NOT NULL'dur (10.8); 'kalici' geçişinde bu
  // alan artık zamanlama için okunmaz (tüm sorgular status='aktif' filtreler)
  // — sütunu doldurmak için geçiş anının tarihine sabitlenir.
  nextReviewDate: string;
  statusAfter: "aktif" | "kalici";
  lapseCountDelta: 0 | 1;
};

const STEP_LADDER: readonly SrStep[] = [1, 3, 7, 14, 30];

function addDays(dateStr: string, days: number): string {
  const date = new Date(`${dateStr}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function nextRung(step: SrStep): SrStep {
  const index = STEP_LADDER.indexOf(step);
  return STEP_LADDER[Math.min(index + 1, STEP_LADDER.length - 1)];
}

export function transitionSrItem(input: {
  currentStep: SrStep;
  today: string;
  result: ReviewResult;
}): SrTransition {
  const { currentStep, today, result } = input;

  if (result === "unuttum") {
    return { stepAfter: 1, nextReviewDate: addDays(today, 1), statusAfter: "aktif", lapseCountDelta: 1 };
  }

  if (result === "kismen") {
    return {
      stepAfter: currentStep,
      nextReviewDate: addDays(today, 2),
      statusAfter: "aktif",
      lapseCountDelta: 0,
    };
  }

  // hatirladim
  if (currentStep === 30) {
    return { stepAfter: 30, nextReviewDate: today, statusAfter: "kalici", lapseCountDelta: 0 };
  }

  const stepAfter = nextRung(currentStep);
  return {
    stepAfter,
    nextReviewDate: addDays(today, stepAfter),
    statusAfter: "aktif",
    lapseCountDelta: 0,
  };
}

/** Bölüm 3.3 — SR seviyesinin hakimiyet skoruna katkısı: 1→20, 3→40, 7→60, 14→80, 30/kalıcı→100. */
export function srStepToLevelScore(step: SrStep, status: SrItemStatus): number {
  if (status === "kalici") return 100;
  const index = STEP_LADDER.indexOf(step);
  return (index + 1) * 20;
}

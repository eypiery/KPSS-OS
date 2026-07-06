/**
 * Bölüm 3.3 — Konu Hakimiyet Skoru (0–100):
 *   hakimiyet = w_s × son50SoruDoğrulukYüzdesi
 *             + w_r × srSeviyePuanı
 *             + w_d × sonDenemeKonuNormPerf
 *
 * Varsayılan ağırlıklar w_s=0.50, w_r=0.30, w_d=0.20. Konunun deneme
 * kırılımı hiç girilmemişse (`examNormPerf === null`) deneme bileşeni 100
 * varsayılmaz; ağırlık yalnızca w_s/w_r'ye oranlı yeniden dağıtılır
 * (w_s=0.625, w_r=0.375) — "veri yok" yapay olarak "mükemmel" sayılmaz.
 *
 * `srLevelScore` çağıran taraf tarafından `sr.ts`'teki `srStepToLevelScore`
 * ile hesaplanır (konunun aktif/kalıcı bir SR maddesi yoksa 0 verilir).
 * `examNormPerf` normalizasyonu (`100 × correct / (correct + wrong)`, RT2-11)
 * bu modülün dışındadır — deneme verisi S3'te doğduğunda çağıran taraf hesaplar.
 */
const WEIGHTS_WITH_EXAM = { ws: 0.5, wr: 0.3, wd: 0.2 } as const;
const WEIGHTS_WITHOUT_EXAM = { ws: 0.625, wr: 0.375, wd: 0 } as const;

export type MasteryComponents = {
  accuracy: number;
  srLevel: number;
  exam: number | null;
  weights: { ws: number; wr: number; wd: number };
};

export type MasteryResult = {
  score: number;
  components: MasteryComponents;
};

export function calculateMasteryScore(input: {
  last50AccuracyPct: number;
  srLevelScore: number;
  examNormPerf: number | null;
}): MasteryResult {
  const { last50AccuracyPct, srLevelScore, examNormPerf } = input;
  const weights = examNormPerf === null ? WEIGHTS_WITHOUT_EXAM : WEIGHTS_WITH_EXAM;

  const score =
    weights.ws * last50AccuracyPct + weights.wr * srLevelScore + weights.wd * (examNormPerf ?? 0);

  return {
    score: Math.round(score),
    components: {
      accuracy: last50AccuracyPct,
      srLevel: srLevelScore,
      exam: examNormPerf,
      weights,
    },
  };
}

import { splitSentences } from "./validation/rules/rule-helpers";

/**
 * Knowledge Density (Bilgi Yoğunluğu) determinantı — Content Spec §11.2
 * birebir transkripsiyonu (Architecture §15 domain modülü `density.ts`,
 * §18.1 "density ≥80%").
 *
 * Saf/IO'suz. §11.2 dört ölçüt tanımlar:
 *   (1) değer katan cümle oranı ≥ %80
 *   (2) dolgu (hedefe katkısız) cümle sayısı ≤ 1
 *   (3) "Bu bölümde X'i öğreneceğiz" türü meta-cümle YASAK
 *   (4) aynı olgunun aynı Block içinde ikinci kez ifadesi YASAK (tekrar)
 *
 * DETERMİNİSTİK ALT-KÜME (bu modülün kapsamı): (1)/(2)'deki "değer katan"
 * ölçütü, tam anlamıyla bir cümlenin bir Learning Objective'e katkı verip
 * vermediğini gerektirir — bu SEMANTİK bir yargıdır ve cümle-başına LO
 * eşlemesi saf domain'de yoktur (bkz. Sprint 5 teslim raporu §6). Bu yüzden
 * "dolgu" burada, §11.2/§11.5'in verdiği DOLGU İMZALARIYLA (meta-cümle
 * açıcıları + öğrenme-vaadi kalıbı) deterministik olarak yaklaşıklanır —
 * kesin NLP anlam analizi DEĞİLDİR, kaynağın örneklediği kalıpların
 * saptanmasıdır. (3) tam deterministik; (4) yalnızca BİREBİR tekrar için
 * deterministik (yakın-anlam tekrarı semantiktir).
 */

/** §11.2/§11.5 dolgu/geçiş cümlesi açıcıları (kaynak örnekleri; tamlık iddia etmez). */
export const FILLER_SENTENCE_OPENERS: readonly string[] = [
  "şimdi",
  "burada",
  "bu bölümde",
  "gelin",
  "hadi",
  "unutmayalım ki",
];

/** §11.2(3) meta/öğrenme-vaadi kalıbı: "... öğreneceğiz/öğreneceksiniz/göreceğiz ...". */
const META_LEARNING_PROMISE = /(öğrenece|görece|inceleyece|ele alaca)(ğiz|ksiniz|k)\b/iu;

function isFillerSentence(sentence: string): boolean {
  const lower = sentence.trim().toLocaleLowerCase("tr");
  if (FILLER_SENTENCE_OPENERS.some((opener) => lower.startsWith(opener))) return true;
  return META_LEARNING_PROMISE.test(lower);
}

export interface DensityMeasurement {
  readonly totalSentences: number;
  readonly fillerSentences: number;
  readonly valueAddingSentences: number;
  /** Değer katan / toplam. Cümle yoksa 1 (boş metin dolgu içermez). */
  readonly ratio: number;
}

/** Bir metnin yoğunluk ölçümünü (deterministik dolgu-imzası yaklaşımı) hesaplar. */
export function measureDensity(text: string): DensityMeasurement {
  const sentences = splitSentences(text);
  if (sentences.length === 0) {
    return { totalSentences: 0, fillerSentences: 0, valueAddingSentences: 0, ratio: 1 };
  }
  const fillerSentences = sentences.filter(isFillerSentence).length;
  const valueAddingSentences = sentences.length - fillerSentences;
  return {
    totalSentences: sentences.length,
    fillerSentences,
    valueAddingSentences,
    ratio: valueAddingSentences / sentences.length,
  };
}

/** §11.2 eşiği: değer katan cümle oranı ≥ %80. */
export const DENSITY_MIN_RATIO = 0.8;

/** §11.2(1): değer katan oran ≥ %80 mı. (P-02'nin kullandığı ölçüt.) */
export function meetsDensityRatio(text: string): boolean {
  return measureDensity(text).ratio >= DENSITY_MIN_RATIO;
}

/** §11.2(2): dolgu cümle sayısı ≤ 1 mi. */
export function meetsFillerLimit(text: string): boolean {
  return measureDensity(text).fillerSentences <= 1;
}

/** §11.2(4): aynı cümlenin (normalize edilmiş) BİREBİR tekrarı var mı (deterministik alt-küme). */
export function hasExactRepeatedSentence(text: string): boolean {
  const seen = new Set<string>();
  for (const sentence of splitSentences(text)) {
    const key = sentence.trim().toLocaleLowerCase("tr").replace(/\s+/gu, " ");
    if (key.length === 0) continue;
    if (seen.has(key)) return true;
    seen.add(key);
  }
  return false;
}

/** §11.2 bütünü (deterministik alt-küme): oran ≥%80 VE dolgu ≤1 VE birebir tekrar yok. */
export function meetsDensityRequirements(text: string): boolean {
  return meetsDensityRatio(text) && meetsFillerLimit(text) && !hasExactRepeatedSentence(text);
}

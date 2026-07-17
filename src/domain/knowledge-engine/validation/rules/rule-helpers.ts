/**
 * Metin analizi yardımcıları — P-04/P-05/EG·TONE/EG·VOICE/EG·F* için ortak,
 * saf (IO'suz) tokenizasyon. Bu bir doğal dil işleme kütüphanesi DEĞİLDİR;
 * Content Spec §11.3 / Editorial §3.1'in verdiği ÖLÇÜLEBİLİR eşikleri
 * (cümle ≤35 kelime, paragraf ≤5 cümle) uygulamak için yeterli, basit,
 * deterministik bölme kurallarıdır.
 */

export function splitSentences(text: string): readonly string[] {
  return text
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

export function splitParagraphs(text: string): readonly string[] {
  return text
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter((p) => p.length > 0);
}

export function wordCount(sentence: string): number {
  return sentence
    .trim()
    .split(/\s+/)
    .filter((w) => w.length > 0).length;
}

export function countOccurrences(text: string, pattern: RegExp): number {
  return [...text.matchAll(pattern)].length;
}

/**
 * Editoryal Blacklist / F-ailesi — YALNIZCA kaynak belgelerde verilen
 * ÇEKİRDEK örnekler (Editorial §3.4, §10). Tam ve bağlayıcı liste
 * Governance-sahipli bir register'dadır (B-3, Sprint 1'de IMPLEMENTATION
 * BLOCKED olarak raporlandı — editorial_blacklist tablosu şeması
 * tanımsız). Bu yüzden bu liste KASITLI OLARAK eksiktir; "tamlık iddia
 * etmez" (Editorial §3.4 sınır notu) — kaynağın kendisi de aynı sınırı
 * kabul eder.
 */
export const BLACKLIST_CORE_EXAMPLES: readonly string[] = [
  "harika",
  "kolayca",
  "basitçe",
  "ne yazık ki",
  "maalesef",
  "son derece",
  "muhteşem",
  "asla",
  "her zaman",
  "korkunç",
  "mükemmel",
];

export function containsBlacklistedTerm(text: string, terms: readonly string[] = BLACKLIST_CORE_EXAMPLES): boolean {
  const lower = text.toLocaleLowerCase("tr");
  return terms.some((term) => lower.includes(term.toLocaleLowerCase("tr")));
}

/** F4 / EG·VOICE — ikinci/birinci şahıs zamiri veya çekimi (Editorial §3.2). Soru-yönergesi istisnası çağıran tarafça ele alınır. */
const SECOND_FIRST_PERSON_PATTERN =
  /\b(sen|siz|senin|sizin|bence|ben|biz|bizim|hadi)\b|(\wsın\b)|(\wsınız\b)|(\wyorum\b)|(\wyoruz\b)/iu;

export function containsDirectAddress(text: string): boolean {
  return SECOND_FIRST_PERSON_PATTERN.test(text);
}

/** F5 — belirsizleştirme kalıpları (Editorial §10 F5 örnekleri). */
const HEDGING_PATTERN = /\b(yaklaşık|genelde|bir çeşit|galiba|sanırım)\b/iu;

export function containsHedging(text: string): boolean {
  return HEDGING_PATTERN.test(text);
}

/** F9 — süsleme noktalama (çoklu ünlem/soru işareti). */
const DECORATIVE_PUNCTUATION_PATTERN = /([!?])\1+/u;

export function containsDecorativePunctuation(text: string): boolean {
  return DECORATIVE_PUNCTUATION_PATTERN.test(text);
}

export function exclamationCount(text: string): number {
  return countOccurrences(text, /!/gu);
}

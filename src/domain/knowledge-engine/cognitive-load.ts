import { splitParagraphs, splitSentences, wordCount } from "./validation/rules/rule-helpers";

/**
 * Cognitive Load (Bilişsel Yük) determinantı — Content Spec §11.3 birebir
 * transkripsiyonu (Architecture §15 domain modülü `cognitive-load.ts`,
 * §18.1 "cognitive-load thresholds").
 *
 * Saf/IO'suz. §11.3'ün ALTI ölçütünden DETERMİNİSTİK olanlar burada
 * uygulanır (sayısal eşikler — §18.1'in "thresholds" dediği küme):
 *   - Yeni kavram sayısı ≤ 1
 *   - Paragraf ≤ 5 cümle
 *   - Cümle ≤ 25 kelime (ÖNERİLİR) / ≤ 35 kelime (ZORUNLU)
 *   - `procedure` ≤ 7 adım
 *
 * SAF DOMAIN'DE DEĞERLENDİRİLEMEYEN iki ölçüt (bkz. Sprint 5 teslim raporu §6):
 *   - "Eşzamanlı bilinmeyen terim = 0": bir terimin tanımlı/önkoşullu olup
 *     olmadığı Concept Registry/Glossary IO'su gerektirir → burada ancak
 *     ENJEKTE edilen bir `isKnownTerm` yüklemi ile (IO çağırana ait)
 *     sağlanabilir; motor bu bilgiyi uydurmaz.
 *   - "İç içe koşul ≤ 2": gerçek NESTING DERİNLİĞİ metin ayrıştırma
 *     (parse) gerektirir; yüzeysel kelime sayımı yanıltıcı olurdu, bu yüzden
 *     sahte-deterministik bir yaklaşım ÜRETİLMEZ (dürüst boşluk).
 */

export const MAX_NEW_CONCEPTS_PER_BLOCK = 1;
export const MAX_SENTENCES_PER_PARAGRAPH = 5;
export const MAX_WORDS_PER_SENTENCE_RECOMMENDED = 25;
export const MAX_WORDS_PER_SENTENCE_HARD = 35;
export const MAX_PROCEDURE_STEPS = 7;

/** §11.3: Tek Block en fazla 1 yeni Concept tanıtabilir. */
export function exceedsNewConceptLimit(newConceptCount: number): boolean {
  return newConceptCount > MAX_NEW_CONCEPTS_PER_BLOCK;
}

/** §11.3: `procedure`/`worked_example` en fazla 7 adım. */
export function exceedsStepLimit(stepCount: number): boolean {
  return stepCount > MAX_PROCEDURE_STEPS;
}

/** Kelime sayısı verilen sınırı aşan cümleler (varsayılan: ZORUNLU 35). */
export function oversizedSentences(text: string, wordLimit: number = MAX_WORDS_PER_SENTENCE_HARD): readonly string[] {
  return splitSentences(text).filter((s) => wordCount(s) > wordLimit);
}

/** §11.3 ZORUNLU: hiçbir cümle 35 kelimeyi aşmamalı. */
export function exceedsHardSentenceLength(text: string): boolean {
  return oversizedSentences(text, MAX_WORDS_PER_SENTENCE_HARD).length > 0;
}

/** §11.3 ÖNERİLİR: tüm cümleler ≤ 25 kelime mi. */
export function withinRecommendedSentenceLength(text: string): boolean {
  return oversizedSentences(text, MAX_WORDS_PER_SENTENCE_RECOMMENDED).length === 0;
}

/**
 * §11.3 paragraf+cümle eşiği (ZORUNLU): her paragraf ≤ 5 cümle VE her cümle
 * ≤ 35 kelime. Paragraf ayrımı yoksa tüm metin tek paragraf sayılır.
 * (P-04'ün kullandığı bileşik ölçüt.)
 */
export function violatesParagraphOrSentenceLimits(text: string): boolean {
  const paragraphs = splitParagraphs(text);
  const toCheck = paragraphs.length > 0 ? paragraphs : [text];
  for (const paragraph of toCheck) {
    const sentences = splitSentences(paragraph);
    if (sentences.length > MAX_SENTENCES_PER_PARAGRAPH) return true;
    for (const sentence of sentences) {
      if (wordCount(sentence) > MAX_WORDS_PER_SENTENCE_HARD) return true;
    }
  }
  return false;
}

/**
 * §11.3 paragraf/cümle ihlalinin İLK türünü döner (P-04'ün locus ayrımını
 * korumak için): "paragraph" (>5 cümle) | "sentence" (>35 kelime) | null.
 */
export function firstParagraphOrSentenceViolation(text: string): "paragraph" | "sentence" | null {
  const paragraphs = splitParagraphs(text);
  const toCheck = paragraphs.length > 0 ? paragraphs : [text];
  for (const paragraph of toCheck) {
    const sentences = splitSentences(paragraph);
    if (sentences.length > MAX_SENTENCES_PER_PARAGRAPH) return "paragraph";
    for (const sentence of sentences) {
      if (wordCount(sentence) > MAX_WORDS_PER_SENTENCE_HARD) return "sentence";
    }
  }
  return null;
}

/**
 * §11.3 "eşzamanlı bilinmeyen = 0" — ENJEKTE edilen bilinen-terim yüklemiyle
 * (IO çağırana ait; domain §1.2 saf kalır). `tokenize` verilen cümleyi
 * kelimelerine böler; her kelime `isKnownTerm` ile denetlenir. Bilinmeyen
 * (tanımsız/önkoşulsuz) terim sayısını döner. Çağıran bir Glossary/Concept
 * Registry araması sağlamadıkça bu ölçüt uygulanamaz.
 */
export function countUnknownTerms(sentence: string, isKnownTerm: (term: string) => boolean): number {
  return sentence
    .split(/\s+/u)
    .map((w) => w.replace(/[.,;:!?()"']/gu, "").trim())
    .filter((w) => w.length > 0)
    .filter((w) => !isKnownTerm(w)).length;
}

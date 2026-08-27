import { createRng, sample, seedFromString, shuffle, type Rng } from "./rng";
import type {
  AnswerShape,
  GameItem,
  ItemCandidate,
  RunBlueprint,
  RunScope,
} from "./types";
import { RUN_LENGTH } from "./types";

/**
 * SORU HAVUZU — mevcut ders içeriğinden türetilir, ASLA üretilmez.
 * ============================================================================
 *
 * Kaynak: `notlar/lesson/content/*.ts` → `LessonSection.miniChallenge`
 * ({question, answer}) ve `LessonSection.misconception` ({whyWrong}).
 * Bunlar elle yazılmış, gerçek KPSS içeriğidir; oyun bu dosyalara HİÇBİR
 * şey eklemez ve ayrı bir soru bankası KURMAZ.
 *
 * ÇELDİRİCİ (yanlış şık) SÖZLEŞMESİ — en kritik karar:
 *
 *   Bir çeldirici, AYNI DERS SAYFASINDAKİ BAŞKA BİR `miniChallenge`'ın
 *   GERÇEK cevabıdır. Hiçbir şık uydurulmaz, yeniden yazılmaz, LLM'e
 *   sorulmaz. Yani ekrandaki dört metnin dördü de yazarın yazdığı
 *   cümlelerdir; yalnızca biri BU soruya aittir.
 *
 * Bu, "aynı konunun komşu bilgileri" olduğu için pedagojik olarak da doğru
 * çeldiricidir (TAR-11'de "Türk Dil Kurumu hangi yıl?" → 1932 / 1930 / 1925
 * / 1933 — hepsi o dersin gerçek tarihleri). Yanlış eşleşme riskine karşı üç
 * kapı vardır:
 *
 *   1. BİÇİM KAPISI (`classifyShape`) — yıl cevabına yalnızca yıl çeldirici.
 *   2. UZUNLUK KAPISI — çeldirici, doğru cevabın 0.45x–2.2x uzunluk
 *      bandında olmalı; yoksa doğru şık uzunluğundan belli olur.
 *   3. ÇAKIŞMA KAPISI — normalize edilmiş metin eşitse veya biri diğerini
 *      kapsıyorsa çeldirici DÜŞÜRÜLÜR (iki doğru şık olmasın diye).
 *
 * Üç kapıdan sonra 3 çeldirici KALMIYORSA soru havuza HİÇ girmez. Eksik
 * şıkkı doldurmak için metin uydurmak yerine soruyu kaybetmeyi seçiyoruz.
 */

/** Havuz üreticisinin ihtiyaç duyduğu TEK şey — React/JSX taşımaz. */
export type PlayableSection = {
  step: number;
  title: string;
  rule: string;
  challenge: { question: string; answer: string } | null;
  /** Bölümün yazılı "sık yapılan hata" açıklaması (varsa). */
  whyWrong: string | null;
};

export type PlayableLesson = {
  subjectSlug: string;
  subjectLabel: string;
  topicSlug: string;
  topicTitle: string;
  sections: PlayableSection[];
};

const MIN_DISTRACTORS = 3;
const OPTION_COUNT = MIN_DISTRACTORS + 1;
const LENGTH_BAND_MIN = 0.45;
const LENGTH_BAND_MAX = 2.2;

const TURKISH_MONTHS = [
  "ocak",
  "şubat",
  "mart",
  "nisan",
  "mayıs",
  "haziran",
  "temmuz",
  "ağustos",
  "eylül",
  "ekim",
  "kasım",
  "aralık",
];

/** Karşılaştırma için sadeleştirme: küçük harf (tr), noktalama ve fazla boşluk yok. */
export function normalizeAnswer(text: string): string {
  return text
    .toLocaleLowerCase("tr")
    .replace(/[.,;:!?"'“”‘’()[\]{}«»]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Cevabın biçimi — çeldirici uyumluluğunun birinci kapısı. */
export function classifyShape(answer: string): AnswerShape {
  const normalized = normalizeAnswer(answer);
  if (/^\d{3,4}$/.test(normalized)) return "yil";
  if (TURKISH_MONTHS.some((month) => normalized.includes(month)) && /\d{3,4}/.test(normalized)) {
    return "tarih";
  }
  // "yaklaşık 16 ay", "5 bölge" gibi kısa sayısal cevaplar.
  if (/\d/.test(normalized) && normalized.length <= 24) return "sayi";
  return "metin";
}

/**
 * Süre bütçesi — SORU + ŞIK metinlerinin uzunluğundan hesaplanır.
 *
 * Zorluk tahmini DEĞİLDİR (içerikte zorluk metaverisi yok). Amaç tersi:
 * uzun okumalı Türkçe/Tarih sorularının kısa matematik sorularıyla aynı
 * saniyeye sıkışmasını ENGELLEMEK. ~13 karakter/saniye okuma + 12 saniye
 * düşünme payı; 20–45 sn arasına sabitlenir.
 */
export function timeLimitFor(prompt: string, options: readonly string[]): number {
  const charCount = prompt.length + options.reduce((total, option) => total + option.length, 0);
  const seconds = 12 + charCount / 13;
  return Math.round(Math.min(45, Math.max(20, seconds))) * 1000;
}

function isCompatibleDistractor(correct: string, candidate: string, shape: AnswerShape): boolean {
  if (classifyShape(candidate) !== shape) return false;

  const ratio = candidate.length / Math.max(1, correct.length);
  if (ratio < LENGTH_BAND_MIN || ratio > LENGTH_BAND_MAX) return false;

  const a = normalizeAnswer(correct);
  const b = normalizeAnswer(candidate);
  if (a === b) return false;
  // Kapsama: "1930" ile "1930 belediye seçimleri" ikisi de doğru sayılabilir.
  if (a.includes(b) || b.includes(a)) return false;

  return true;
}

/**
 * Tek bir ders sayfasından aday soruları çıkarır. Çeldiriciler YALNIZCA
 * aynı sayfanın diğer cevaplarından gelir (bkz. dosya başlığı).
 */
export function buildLessonCandidates(lesson: PlayableLesson): ItemCandidate[] {
  const answerable = lesson.sections.filter(
    (section) => section.challenge !== null && section.challenge.question.trim() !== "" && section.challenge.answer.trim() !== "",
  );

  const candidates: ItemCandidate[] = [];

  for (const section of answerable) {
    const challenge = section.challenge;
    if (!challenge) continue;

    const correct = challenge.answer.trim();
    const shape = classifyShape(correct);

    const seen = new Set<string>([normalizeAnswer(correct)]);
    const distractors: string[] = [];

    for (const other of answerable) {
      if (other.step === section.step) continue;
      const text = other.challenge?.answer.trim();
      if (!text) continue;

      const key = normalizeAnswer(text);
      if (seen.has(key)) continue;
      if (!isCompatibleDistractor(correct, text, shape)) continue;

      seen.add(key);
      distractors.push(text);
    }

    if (distractors.length < MIN_DISTRACTORS) continue;

    candidates.push({
      id: `${lesson.topicSlug}#${section.step}`,
      subjectSlug: lesson.subjectSlug,
      subjectLabel: lesson.subjectLabel,
      topicSlug: lesson.topicSlug,
      topicTitle: lesson.topicTitle,
      sectionTitle: section.title,
      prompt: challenge.question.trim(),
      correct,
      distractors,
      shape,
      // Yazılmış "sık yapılan hata" varsa öğretici olan odur; yoksa kural.
      explanation: section.whyWrong
        ? { kind: "hata", text: section.whyWrong }
        : { kind: "kural", text: section.rule },
    });
  }

  return candidates;
}

export function buildPool(lessons: readonly PlayableLesson[]): ItemCandidate[] {
  return lessons.flatMap(buildLessonCandidates);
}

export function filterByScope(pool: readonly ItemCandidate[], scope: RunScope): ItemCandidate[] {
  if (scope.mode === "karisik") return pool.slice();
  if (scope.mode === "ders") return pool.filter((item) => item.subjectSlug === scope.subjectSlug);
  return pool.filter((item) => item.subjectSlug === scope.subjectSlug && item.topicSlug === scope.topicSlug);
}

/**
 * Aday havuzundan OYNANABİLİR bir tur kurar.
 *
 * Tamamen `runId` tohumuna bağlıdır: aynı `runId` her zaman aynı 10 soruyu,
 * aynı şık sırasıyla üretir. Bu, sunucunun ileride puanı yeniden
 * hesaplayabilmesinin ön koşuludur (bkz. `rng.ts`).
 *
 * Aynı konudan arka arkaya soru gelmemesi için hafif bir serpiştirme
 * uygulanır — "karışık" modda tur tek bir dersin içinde sıkışmasın diye.
 */
export function materializeRun(
  pool: readonly ItemCandidate[],
  scope: RunScope,
  scopeLabel: string,
  runId: string,
  length: number = RUN_LENGTH,
): RunBlueprint {
  const rng = createRng(seedFromString(runId));
  const scoped = filterByScope(pool, scope);
  const picked = spreadByTopic(sample(scoped, length, rng), rng);

  const items: GameItem[] = picked.map((candidate, position) => {
    // Her sorunun kendi alt-tohumu — şık sırası, soru sırasından bağımsız.
    const optionRng = createRng(seedFromString(`${runId}:${candidate.id}:${position}`));
    const distractors = sample(candidate.distractors, OPTION_COUNT - 1, optionRng);
    const options = shuffle([candidate.correct, ...distractors], optionRng);

    return {
      id: candidate.id,
      subjectSlug: candidate.subjectSlug,
      subjectLabel: candidate.subjectLabel,
      topicSlug: candidate.topicSlug,
      topicTitle: candidate.topicTitle,
      sectionTitle: candidate.sectionTitle,
      prompt: candidate.prompt,
      options,
      correctIndex: options.indexOf(candidate.correct),
      shape: candidate.shape,
      explanation: candidate.explanation,
      timeLimitMs: timeLimitFor(candidate.prompt, options),
      href: `/notlar/${candidate.subjectSlug}/${candidate.topicSlug}`,
    };
  });

  return { runId, scope, scopeLabel, items };
}

/**
 * Aynı konudan gelen soruları mümkün olduğunca ayırır (round-robin).
 * Tur ritmi için: üst üste 3 "Atatürk İlkeleri" sorusu turu tek bir konu
 * sınavına çevirir.
 */
function spreadByTopic(items: readonly ItemCandidate[], rng: Rng): ItemCandidate[] {
  const buckets = new Map<string, ItemCandidate[]>();
  for (const item of items) {
    const bucket = buckets.get(item.topicSlug);
    if (bucket) bucket.push(item);
    else buckets.set(item.topicSlug, [item]);
  }

  const queues = shuffle([...buckets.values()], rng);
  const out: ItemCandidate[] = [];
  let remaining = items.length;

  while (remaining > 0) {
    for (const queue of queues) {
      const next = queue.shift();
      if (!next) continue;
      out.push(next);
      remaining -= 1;
    }
  }

  return out;
}

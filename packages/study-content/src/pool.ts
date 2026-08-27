/**
 * @fileoverview Pure question pool generation and deterministic run materialization.
 */

import { createRng, sample, seedFromString, shuffle, type Rng } from "./rng.js";
import type {
  AnswerShape,
  CanonicalGameItem,
  CanonicalRunBlueprint,
  GameScope,
  ItemCandidate,
  PlayableLesson,
} from "./types.js";

export const DEFAULT_RUN_LENGTH = 10;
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

export function normalizeAnswer(text: string): string {
  return text
    .toLocaleLowerCase("tr")
    .replace(/[.,;:!?"'“”‘’()[\]{}«»]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function classifyShape(answer: string): AnswerShape {
  const normalized = normalizeAnswer(answer);
  if (/^\d{3,4}$/.test(normalized)) return "yil";
  if (TURKISH_MONTHS.some((month) => normalized.includes(month)) && /\d{3,4}/.test(normalized)) {
    return "tarih";
  }
  if (/\d/.test(normalized) && normalized.length <= 24) return "sayi";
  return "metin";
}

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
  if (a.includes(b) || b.includes(a)) return false;

  return true;
}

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

export function filterByScope(pool: readonly ItemCandidate[], scope: GameScope): ItemCandidate[] {
  if (scope.mode === "karisik") return pool.slice();
  if (scope.mode === "ders") return pool.filter((item) => item.subjectSlug === scope.subjectSlug);
  return pool.filter((item) => item.subjectSlug === scope.subjectSlug && item.topicSlug === scope.topicSlug);
}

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

export function materializeRun(
  pool: readonly ItemCandidate[],
  scope: GameScope,
  scopeLabel: string,
  runId: string,
  length: number = DEFAULT_RUN_LENGTH,
): CanonicalRunBlueprint {
  const rng = createRng(seedFromString(runId));
  const scoped = filterByScope(pool, scope);
  const picked = spreadByTopic(sample(scoped, length, rng), rng);

  const items: CanonicalGameItem[] = picked.map((candidate, position) => {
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

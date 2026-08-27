import { describe, expect, it } from "vitest";
import { getCatalog, getPlayableLessons, getQuestionPool } from "./content-source";
import { materializeRun, normalizeAnswer } from "./engine/pool";
import { RUN_LENGTH } from "./engine/types";

/**
 * İÇERİK SADAKATİ TESTİ — sahte veriyle değil, GERÇEK ders içeriğiyle çalışır.
 *
 * Amaç tek bir iddiayı sürekli doğrulamak: oyunda ekrana çıkan HER metin
 * (soru, doğru şık, çeldirici, açıklama) `notlar/lesson/content/*.ts`
 * içinde elle yazılmış bir metindir. Bir gün biri havuzu "zenginleştirmek"
 * için üretilmiş metin eklerse bu test kırılır.
 */
describe("oyun içerik kaynağı (gerçek ders içeriği)", () => {
  const lessons = getPlayableLessons();
  const pool = getQuestionPool();

  it("mevcut ders kayıt defterinden konu yükler", () => {
    expect(lessons.length).toBeGreaterThan(30);
    expect(lessons.every((lesson) => lesson.topicTitle.length > 0)).toBe(true);
  });

  it("oynanabilir bir havuz üretir", () => {
    expect(pool.length).toBeGreaterThanOrEqual(RUN_LENGTH * 10);
  });

  it("havuzdaki her soru en az 3 çeldiriciye sahiptir", () => {
    expect(pool.every((candidate) => candidate.distractors.length >= 3)).toBe(true);
  });

  it("hiçbir soruda doğru cevapla çakışan çeldirici yoktur", () => {
    for (const candidate of pool) {
      const correct = normalizeAnswer(candidate.correct);
      for (const distractor of candidate.distractors) {
        expect(normalizeAnswer(distractor)).not.toBe(correct);
      }
    }
  });

  it("HER şık, kaynak dersin gerçekten yazılmış bir cevabıdır (uydurma metin yok)", () => {
    const authoredByTopic = new Map<string, Set<string>>();
    for (const lesson of lessons) {
      authoredByTopic.set(
        lesson.topicSlug,
        new Set(
          lesson.sections
            .map((section) => section.challenge?.answer.trim())
            .filter((answer): answer is string => Boolean(answer)),
        ),
      );
    }

    for (const candidate of pool) {
      const authored = authoredByTopic.get(candidate.topicSlug);
      expect(authored).toBeDefined();
      expect(authored!.has(candidate.correct)).toBe(true);
      for (const distractor of candidate.distractors) {
        expect(authored!.has(distractor)).toBe(true);
      }
    }
  });

  it("her açıklama, kaynak bölümün kuralı veya yazılı hata notudur", () => {
    const authoredText = new Set<string>();
    for (const lesson of lessons) {
      for (const section of lesson.sections) {
        authoredText.add(section.rule);
        if (section.whyWrong) authoredText.add(section.whyWrong);
      }
    }

    for (const candidate of pool) {
      expect(authoredText.has(candidate.explanation.text)).toBe(true);
    }
  });

  it("katalog gerçek havuz sayılarını raporlar", () => {
    const catalog = getCatalog();

    expect(catalog.totalItems).toBe(pool.length);
    expect(catalog.subjects.length).toBeGreaterThan(0);

    const summed = catalog.subjects.reduce((total, subject) => total + subject.itemCount, 0);
    expect(summed).toBe(pool.length);

    for (const subject of catalog.subjects) {
      const topicSum = subject.topics.reduce((total, topic) => total + topic.itemCount, 0);
      expect(topicSum).toBe(subject.itemCount);
    }
  });

  it("karışık modda gerçek içerikle tam bir tur kurulabilir", () => {
    const run = materializeRun(pool, { mode: "karisik" }, "Karışık", "gercek-tur");

    expect(run.items).toHaveLength(RUN_LENGTH);
    for (const item of run.items) {
      expect(item.options).toHaveLength(4);
      expect(item.options[item.correctIndex]).toBeTruthy();
      expect(item.prompt.length).toBeGreaterThan(0);
      expect(item.timeLimitMs).toBeGreaterThanOrEqual(20_000);
      expect(item.timeLimitMs).toBeLessThanOrEqual(45_000);
    }
  });

  it("her dersin kendi başına bir tur kuracak kadar sorusu vardır", () => {
    for (const subject of getCatalog().subjects) {
      expect(subject.itemCount).toBeGreaterThanOrEqual(RUN_LENGTH);
    }
  });
});

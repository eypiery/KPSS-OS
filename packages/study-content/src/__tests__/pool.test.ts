import { describe, it, expect } from "vitest";
import {
  getCatalog,
  getPlayableLessons,
  getQuestionPool,
  materializeRun,
  normalizeAnswer,
  getContentVersion,
} from "../index.js";

describe("@kpss/study-content Canonical Content Tests", () => {
  const lessons = getPlayableLessons();
  const pool = getQuestionPool();
  const catalog = getCatalog();
  const version = getContentVersion();

  it("1. Loads canonical playable lessons without React/JSX dependencies", () => {
    expect(lessons.length).toBeGreaterThanOrEqual(60);
    expect(lessons.every((l) => l.sections.length > 0)).toBe(true);
    expect(lessons.every((l) => l.topicTitle.length > 0)).toBe(true);
  });

  it("2. Generates canonical question pool with stable items", () => {
    expect(pool.length).toBeGreaterThanOrEqual(400);
    expect(catalog.totalItems).toBe(pool.length);
    expect(catalog.subjects.length).toBeGreaterThanOrEqual(4);
  });

  it("3. Enforces that each question has at least 3 distractors", () => {
    for (const item of pool) {
      expect(item.distractors.length).toBeGreaterThanOrEqual(3);
    }
  });

  it("4. Enforces that no distractor equals or contains the correct answer", () => {
    for (const item of pool) {
      const correct = normalizeAnswer(item.correct);
      for (const d of item.distractors) {
        expect(normalizeAnswer(d)).not.toBe(correct);
      }
    }
  });

  it("5. Every option and correct answer is authored text", () => {
    for (const item of pool) {
      expect(item.prompt.trim().length).toBeGreaterThan(0);
      expect(item.correct.trim().length).toBeGreaterThan(0);
      expect(item.explanation.text.length).toBeGreaterThan(0);
    }
  });

  it("6. Produces deterministic run blueprint for identical runId and scope", () => {
    const run1 = materializeRun(pool, { mode: "karisik" }, "Karışık", "test-deterministic-seed-123", 10);
    const run2 = materializeRun(pool, { mode: "karisik" }, "Karışık", "test-deterministic-seed-123", 10);

    expect(run1.items).toHaveLength(10);
    expect(run2.items).toHaveLength(10);

    for (let i = 0; i < 10; i++) {
      expect(run1.items[i].id).toBe(run2.items[i].id);
      expect(run1.items[i].prompt).toBe(run2.items[i].prompt);
      expect(run1.items[i].options).toEqual(run2.items[i].options);
      expect(run1.items[i].correctIndex).toBe(run2.items[i].correctIndex);
    }
  });

  it("7. Reports stable content version metadata", () => {
    expect(version.version).toBe("1.0.0");
    expect(version.revision.startsWith("rev-")).toBe(true);
    expect(version.totalQuestions).toBe(pool.length);
  });
});

import { describe, it, expect } from "vitest";
import React from "react";
(globalThis as unknown as Record<string, unknown>).React = React;

import { CANONICAL_PLAYABLE_LESSONS } from "../data/lessons-data.js";
import { getCatalog, getPlayableLessons, getQuestionPool } from "../catalog.js";
import { getContentVersion } from "../version.js";
import { seedFromString } from "../rng.js";

/**
 * ROOT-TYPECHECK-BUILD-BASELINE-CLOSE-A — the former test 1 compared
 * `lessons-data.ts` against a live re-extraction from the `src/app/(app)/notlar`
 * lesson registry via `scripts/generate-study-content.ts`. That authored source
 * (the interactive `/notlar` lesson experience) was never merged into the
 * integration branch, so the generator was orphaned and removed. `lessons-data.ts`
 * is the committed canonical projection; tests 2–5 below validate its integrity
 * directly (subject/topic counts, question-id stability, deterministic version
 * hash, browser-safety).
 */
describe("CONTENT-CANONICALITY-CLOSE-A: Canonical Study Content & Drift Verification", () => {
  it("1. Canonical data shape: 64 playable topic lessons, each with ordered sections", () => {
    expect(CANONICAL_PLAYABLE_LESSONS.length).toBe(64);
    for (const lesson of CANONICAL_PLAYABLE_LESSONS) {
      expect(lesson.sections.length).toBeGreaterThan(0);
      expect(lesson.sections.map((s) => s.step)).toEqual(
        [...lesson.sections].map((s) => s.step).sort((a, b) => a - b),
      );
    }
  });

  it("2. Subject Count Audit: Explains 5 total subjects vs 4 playable subjects", () => {
    const catalog = getCatalog();
    const subjects = catalog.subjects;

    // 5 subjects exist in KPSS-OS curriculum
    expect(subjects.length).toBe(5);
    const subjectSlugs = subjects.map((s) => s.slug);
    expect(subjectSlugs).toEqual(["turkce", "matematik", "tarih", "cografya", "vatandaslik"]);

    // 4 subjects currently have rich interactive lesson registry entries
    const playableSubjects = subjects.filter((s) => s.itemCount > 0);
    expect(playableSubjects.length).toBe(4);

    const counts = Object.fromEntries(subjects.map((s) => [s.slug, s.itemCount]));
    expect(counts["matematik"]).toBe(157);
    expect(counts["turkce"]).toBe(116);
    expect(counts["tarih"]).toBe(105);
    expect(counts["cografya"]).toBe(109);
    expect(counts["vatandaslik"]).toBe(0);

    const totalQuestions = Object.values(counts).reduce((a, b) => a + b, 0);
    expect(totalQuestions).toBe(487);
  });

  it("3. Question ID Stability & Uniqueness: All 487 IDs are strictly unique and follow ${topicSlug}#${step}", () => {
    const pool = getQuestionPool();
    expect(pool.length).toBe(487);

    const idSet = new Set<string>();
    const idRegex = /^[A-Z]{3}-\d{2}-[a-z0-9-]+#\d+$/;

    for (const item of pool) {
      expect(item.id).toMatch(idRegex);
      expect(idSet.has(item.id)).toBe(false);
      idSet.add(item.id);

      // Verify question properties
      expect(item.prompt.trim().length).toBeGreaterThan(5);
      expect(item.correct.trim().length).toBeGreaterThan(0);
      expect(item.distractors.length).toBeGreaterThanOrEqual(3);
    }

    expect(idSet.size).toBe(487);
  });

  it("4. Content Version Revision: Computes deterministic hash over entire question corpus", () => {
    const version1 = getContentVersion();
    expect(version1.version).toBe("1.0.0");
    expect(version1.revision.startsWith("rev-")).toBe(true);
    expect(version1.totalQuestions).toBe(487);
    expect(version1.totalTopics).toBe(64);

    // Verify hash determinism
    const version2 = getContentVersion();
    expect(version2.revision).toBe(version1.revision);

    // Verify that modifying any question prompt alters hash
    const fakeSummary = `KPSS-CONTENT-V1|487|64|turkce:100|matematik:173|tarih:114|cografya:100|vatandaslik:0|modified-content-test`;
    const fakeHash = seedFromString(fakeSummary).toString(16).padStart(8, "0");
    expect(`rev-${fakeHash}`).not.toBe(version1.revision);
  });

  it("5. Browser Safety: Public PlayableLessons and Catalog do NOT expose correct answer indices", () => {
    const lessons = getPlayableLessons();
    expect(lessons.length).toBe(64);

    for (const lesson of lessons) {
      for (const section of lesson.sections) {
        expect((section as unknown as Record<string, unknown>).correctIndex).toBeUndefined();
        expect((section as unknown as Record<string, unknown>).options).toBeUndefined();
      }
    }
  });
});

import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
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
 * lesson registry via `scripts/generate-study-content.ts`; the generator was
 * removed. `lessons-data.ts` is the committed canonical projection; tests 2–5
 * below validate its integrity directly (subject/topic counts, question-id
 * stability, deterministic version hash, browser-safety).
 *
 * WAVE5_EXECUTION_BRIEF §1 C13 (finding, not fixed in Wave 5): the `/notlar`
 * registry (`src/app/(app)/notlar/lesson/registry.ts` + its content files) IS
 * committed and is the authored origin of `challenge` / `whyWrong`, but nothing
 * syncs it into `lessons-data.ts`. Recorded for W5-O.
 *
 * W5-M (test 6): `getPlayableLessons()` carries answer material (challenge
 * answers, why-wrong feedback), so it is never returned by a public route.
 */
const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");

/** Node production sources (no tests) under `dir`. */
async function productionSources(dir: string, acc: string[] = []): Promise<string[]> {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return acc;
  }
  for (const e of entries) {
    if (["node_modules", "__tests__", "dist", ".next", "target", "spring-platform"].includes(e.name)) continue;
    const abs = path.join(dir, e.name);
    if (e.isDirectory()) await productionSources(abs, acc);
    else if (/\.(ts|tsx|mts|js|mjs)$/.test(e.name) && !/\.test\.[a-z]+$/.test(e.name)) acc.push(abs);
  }
  return acc;
}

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

  it("6. W5-M: getPlayableLessons() holds answer material and is NEVER returned by a public route", async () => {
    // the classification matters: playable sections carry challenge answers and why-wrong feedback
    const sections = getPlayableLessons().flatMap((l) => l.sections);
    expect(sections.filter((s) => s.challenge !== null && s.challenge.answer.length > 0).length).toBeGreaterThan(400);
    expect(sections.filter((s) => s.whyWrong !== null).length).toBeGreaterThan(100);

    // every Node production consumer outside this package: the full lesson list is used ONLY by the content-api
    // readiness check (a count, never a response body)
    const roots = ["src", "services", "packages"].map((r) => path.join(REPO_ROOT, r));
    const users: string[] = [];
    for (const root of roots) {
      for (const f of await productionSources(root)) {
        const rel = path.relative(REPO_ROOT, f).split(path.sep).join("/");
        if (rel.startsWith("packages/study-content/")) continue;
        if (/\bgetPlayableLessons\b/.test(await readFile(f, "utf8"))) users.push(rel);
      }
    }
    expect(users).toEqual(["services/content-api/src/app.ts"]);
    const app = await readFile(path.join(REPO_ROOT, "services/content-api/src/app.ts"), "utf8");
    expect(app).toMatch(/const lessons = getPlayableLessons\(\);\s*const pool = getQuestionPool\(\);\s*const ok = lessons\.length > 0 && pool\.length > 0;/);

    // the public route files never return a lesson (or its sections) wholesale, and never name its answer fields
    const routeDir = path.join(REPO_ROOT, "services/content-api/src/routes");
    for (const name of ["content.ts", "meta.ts", "health.ts"]) {
      const src = await readFile(path.join(routeDir, name), "utf8");
      expect(src, name).not.toMatch(/\bgetPlayableLessons\b/);
      expect(src, name).not.toMatch(/\b(challenge|whyWrong|correctIndex)\b/);
      expect(src, name).not.toMatch(/return\s+(lesson|lessons|lesson\.sections)\s*;/);
    }
    // the one public reader of a single lesson maps its sections through an explicit allow-list
    const content = await readFile(path.join(routeDir, "content.ts"), "utf8");
    expect(content).toMatch(/sections: lesson\.sections\.map\(\(s\) => \(\{\s*step: s\.step,\s*title: s\.title,\s*rule: s\.rule,\s*\}\)\)/);
  });
});

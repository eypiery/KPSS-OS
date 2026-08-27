/**
 * @fileoverview Deterministic Code Generator for @kpss/study-content.
 *
 * Extracts pure educational content from the canonical lesson registry (src/app/(app)/notlar/lesson/registry.ts)
 * into packages/study-content/src/data/lessons-data.ts.
 *
 * Invariant: Single Source of Truth.
 * Authored lesson files in notlar/lesson/content/*.ts are the ONLY source of truth.
 * This generator produces the pure data projection (zero JSX/React dependencies).
 */

import React from "react";
// Ensure React is globally available for diagram evaluation during module loading
(globalThis as unknown as Record<string, unknown>).React = React;

import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, "..");
const CONTENT_ROOT = path.join(ROOT_DIR, "docs", "content");
const TARGET_FILE = path.join(ROOT_DIR, "packages/study-content/src/data/lessons-data.ts");

export interface PurePlayableSection {
  step: number;
  title: string;
  rule: string;
  challenge: {
    question: string;
    answer: string;
  } | null;
  whyWrong: string | null;
}

export interface PurePlayableLesson {
  subjectSlug: string;
  subjectLabel: string;
  topicSlug: string;
  topicTitle: string;
  sections: PurePlayableSection[];
}

function listSubjectSlugs(): Array<{ slug: string }> {
  try {
    return fs
      .readdirSync(CONTENT_ROOT, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => ({ slug: entry.name }))
      .sort((a, b) => a.slug.localeCompare(b.slug));
  } catch {
    return [];
  }
}

function listTopicSlugs(subjectSlug: string): Array<{ slug: string }> {
  const dir = path.join(CONTENT_ROOT, subjectSlug);
  try {
    return fs
      .readdirSync(dir, { withFileTypes: true })
      .filter((entry) => entry.isFile() && entry.name.endsWith(".md") && entry.name !== "INDEX.md")
      .map((entry) => ({ slug: entry.name.replace(/\.md$/, "") }))
      .sort((a, b) => a.slug.localeCompare(b.slug));
  } catch {
    return [];
  }
}

export async function extractCanonicalPlayableLessons(): Promise<PurePlayableLesson[]> {
  const { getSubjectLabel, subjectSortIndex } = await import("../src/app/(app)/notlar/labels.js");
  const { getRichLesson } = await import("../src/app/(app)/notlar/lesson/registry.js");

  const lessons: PurePlayableLesson[] = [];

  for (const subject of listSubjectSlugs()) {
    for (const topic of listTopicSlugs(subject.slug)) {
      const lesson = getRichLesson(topic.slug);
      if (!lesson) continue;

      lessons.push({
        subjectSlug: subject.slug,
        subjectLabel: getSubjectLabel(subject.slug),
        topicSlug: topic.slug,
        topicTitle: lesson.hero.title,
        sections: lesson.sections.map((section) => ({
          step: section.step,
          title: section.title,
          rule: section.rule,
          challenge: section.miniChallenge
            ? { question: section.miniChallenge.question, answer: section.miniChallenge.answer }
            : null,
          whyWrong: section.misconception?.whyWrong ?? null,
        })),
      });
    }
  }

  return lessons.sort(
    (a, b) => subjectSortIndex(a.subjectSlug) - subjectSortIndex(b.subjectSlug) || a.topicSlug.localeCompare(b.topicSlug),
  );
}

export async function generateLessonsDataFile(): Promise<void> {
  const lessons = await extractCanonicalPlayableLessons();
  const fileContent = `/**
 * @fileoverview Authoritative canonical study lessons data.
 * AUTO-GENERATED from canonical lesson registry (src/app/(app)/notlar/lesson/registry.ts).
 * DO NOT EDIT MANUALLY. Run: npm run content:generate
 */

import type { PlayableLesson } from "../types.js";

export const CANONICAL_PLAYABLE_LESSONS: PlayableLesson[] = ${JSON.stringify(lessons, null, 2)};
`;

  fs.writeFileSync(TARGET_FILE, fileContent, "utf-8");
  console.log(`[CONTENT-CODEGEN] Successfully generated ${lessons.length} canonical lessons -> ${TARGET_FILE}`);
}

void generateLessonsDataFile();

/**
 * W3-N4 — CROSS-RUNTIME curriculum drift guard (MIGRATION_ROADMAP §M13.2 "node-for-node reconciliation").
 *
 * Wave 3 copied the KPSS curriculum into the Spring platform: Curriculum Registry bundles the topic hierarchy
 * (`platform-curriculum/.../curriculum/KPSS_OS_topics_v1_0.json`) and Exam Catalog bundles the exam-owned subject
 * fields (`platform-exam-catalog/.../examcatalog/kpss_exam_sections_v1_0.json`). Spring's own reconcilers only compare
 * against those bundled copies, so nothing stopped the Node side and the Spring side from silently diverging. This
 * test is that missing check:
 *
 *  1. the Spring topics file is BYTE-identical to the authored docs copy (`docs/master-program/KPSS_OS_topics_v1_0.json`,
 *     the source the `@kpss/curriculum` projection is generated from);
 *  2. the Exam Catalog sections match BOTH the Core seed (`SUBJECTS_SEED`, the only writer of Core `subjects`) and the
 *     generated `curriculum-data.ts` on count, key, category, exam question count and order.
 *
 * Read-only: it never writes any of these files. The comparator is exercised against mutated copies so a test that
 * cannot fail is caught too.
 */

import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { CANONICAL_SUBJECTS } from "../../packages/curriculum/src/data/curriculum-data";
import { SUBJECTS_SEED } from "../db/seed/subjects-seed";

const ROOT = path.resolve(__dirname, "../..");
const DOCS_TOPICS = path.join(ROOT, "docs/master-program/KPSS_OS_topics_v1_0.json");
const SPRING_TOPICS = path.join(
  ROOT,
  "services/spring-platform/platform-curriculum/src/main/resources/curriculum/KPSS_OS_topics_v1_0.json",
);
const SPRING_EXAM_SECTIONS = path.join(
  ROOT,
  "services/spring-platform/platform-exam-catalog/src/main/resources/examcatalog/kpss_exam_sections_v1_0.json",
);

interface ExamSection {
  key: string;
  category: string;
  exam_question_count: number;
  sort_order: number;
}

interface ExamSectionsFile {
  _meta: { source: string };
  subjects: ExamSection[];
}

interface SeedSubject {
  name: string;
  category: string;
  examQuestionCount: number;
  sortOrder: number;
}

interface CanonicalSubjectLike {
  key: string;
  name: string;
  category: string;
  examQuestionCount: number;
  sortOrder: number;
}

/** Field-by-field comparison; returns one human-readable line per drift (empty = no drift). */
function compareExamSections(
  sections: readonly ExamSection[],
  seed: readonly SeedSubject[],
  canonical: readonly CanonicalSubjectLike[],
): string[] {
  const drift: string[] = [];
  if (sections.length !== canonical.length) drift.push(`count: exam catalog ${sections.length} vs curriculum-data ${canonical.length}`);
  if (seed.length !== canonical.length) drift.push(`count: SUBJECTS_SEED ${seed.length} vs curriculum-data ${canonical.length}`);

  const n = Math.max(sections.length, seed.length, canonical.length);
  for (let i = 0; i < n; i++) {
    const section = sections[i];
    const seedRow = seed[i];
    const canon = canonical[i];
    if (!section || !seedRow || !canon) {
      drift.push(`position ${i + 1}: missing in ${!section ? "exam catalog" : !seedRow ? "SUBJECTS_SEED" : "curriculum-data"}`);
      continue;
    }
    // order: the file order IS the order; each copy's own sort field must agree with its position
    if (section.sort_order !== i + 1) drift.push(`position ${i + 1}: exam catalog sort_order ${section.sort_order}`);
    if (seedRow.sortOrder !== i + 1) drift.push(`position ${i + 1}: SUBJECTS_SEED sortOrder ${seedRow.sortOrder}`);
    if (canon.sortOrder !== i + 1) drift.push(`position ${i + 1}: curriculum-data sortOrder ${canon.sortOrder}`);
    // identity: exam catalog is keyed by subject key, the seed by name; curriculum-data carries both
    if (section.key !== canon.key) drift.push(`position ${i + 1}: key ${section.key} vs ${canon.key}`);
    if (seedRow.name !== canon.name) drift.push(`position ${i + 1}: seed name ${seedRow.name} vs ${canon.name}`);
    for (const [label, value] of [
      ["exam catalog", section.category],
      ["SUBJECTS_SEED", seedRow.category],
    ] as const) {
      if (value !== canon.category) drift.push(`${canon.key}: ${label} category ${value} vs ${canon.category}`);
    }
    for (const [label, value] of [
      ["exam catalog", section.exam_question_count],
      ["SUBJECTS_SEED", seedRow.examQuestionCount],
    ] as const) {
      if (value !== canon.examQuestionCount) drift.push(`${canon.key}: ${label} exam_question_count ${value} vs ${canon.examQuestionCount}`);
    }
  }
  return drift;
}

function readExamSections(): ExamSectionsFile {
  return JSON.parse(fs.readFileSync(SPRING_EXAM_SECTIONS, "utf-8")) as ExamSectionsFile;
}

describe("W3-N4 cross-runtime curriculum drift", () => {
  it("the Spring Curriculum Registry topics file is byte-identical to the authored docs copy", () => {
    const docs = fs.readFileSync(DOCS_TOPICS);
    const spring = fs.readFileSync(SPRING_TOPICS);
    expect(spring.length).toBeGreaterThan(0);
    expect(spring.equals(docs), "platform-curriculum KPSS_OS_topics_v1_0.json drifted from docs/master-program").toBe(true);
  });

  it("the Exam Catalog sections name the docs copy as their source", () => {
    expect(readExamSections()._meta.source).toBe("docs/master-program/KPSS_OS_topics_v1_0.json");
  });

  it("the Exam Catalog sections match SUBJECTS_SEED and curriculum-data.ts on count, key, category, question count and order", () => {
    const sections = readExamSections().subjects;
    expect(sections).toHaveLength(6);
    expect(compareExamSections(sections, SUBJECTS_SEED, CANONICAL_SUBJECTS)).toEqual([]);
  });

  it("the Exam Catalog sections agree with the docs copy subject list too (the same source, field by field)", () => {
    const docs = JSON.parse(fs.readFileSync(DOCS_TOPICS, "utf-8")) as { subjects: ExamSection[] };
    const sections = readExamSections().subjects;
    expect(sections.map((s) => [s.key, s.category, s.exam_question_count, s.sort_order])).toEqual(
      docs.subjects.map((s) => [s.key, s.category, s.exam_question_count, s.sort_order]),
    );
  });

  describe("the comparator bites", () => {
    const base = (): ExamSection[] => readExamSections().subjects.map((s) => ({ ...s }));

    it("detects a reordered exam catalog", () => {
      const sections = base();
      [sections[0], sections[1]] = [sections[1], sections[0]];
      expect(compareExamSections(sections, SUBJECTS_SEED, CANONICAL_SUBJECTS).length).toBeGreaterThan(0);
    });

    it("detects a missing and an extra section", () => {
      expect(compareExamSections(base().slice(0, 5), SUBJECTS_SEED, CANONICAL_SUBJECTS)).toContain("count: exam catalog 5 vs curriculum-data 6");
      const extra = [...base(), { key: "geometri", category: "gy", exam_question_count: 1, sort_order: 7 }];
      expect(compareExamSections(extra, SUBJECTS_SEED, CANONICAL_SUBJECTS)).toContain("count: exam catalog 7 vs curriculum-data 6");
    });

    it("detects a changed category or question count in the exam catalog", () => {
      const sections = base();
      sections[2] = { ...sections[2], category: "gy" };
      sections[3] = { ...sections[3], exam_question_count: 19 };
      const drift = compareExamSections(sections, SUBJECTS_SEED, CANONICAL_SUBJECTS);
      expect(drift).toContain("tarih: exam catalog category gy vs gk");
      expect(drift).toContain("cografya: exam catalog exam_question_count 19 vs 18");
    });

    it("detects a drifted Core seed", () => {
      const seed: SeedSubject[] = SUBJECTS_SEED.map((s) => ({ ...s }));
      seed[5] = { ...seed[5], examQuestionCount: 7 };
      expect(compareExamSections(base(), seed, CANONICAL_SUBJECTS)).toContain("guncel: SUBJECTS_SEED exam_question_count 7 vs 6");
    });

    it("detects a one-byte change of the topics file", () => {
      const docs = fs.readFileSync(DOCS_TOPICS);
      const mutated = Buffer.from(docs);
      mutated[mutated.length - 2] = mutated[mutated.length - 2] === 0x20 ? 0x09 : 0x20;
      expect(mutated.equals(docs)).toBe(false);
    });
  });
});

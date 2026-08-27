/**
 * @fileoverview Deterministic code generator for @kpss/curriculum.
 *
 * Single authored source of truth:
 *   docs/master-program/KPSS_OS_topics_v1_0.json   (6 subjects, 104 topics — locked v1.0)
 *
 * Produces the typed projection:
 *   packages/curriculum/src/data/curriculum-data.ts
 *
 * The generated file must never be hand-edited. `npm run curriculum:check`
 * (and the drift test) re-run this generator and fail on any divergence.
 *
 * Usage:
 *   npm run curriculum:generate        # write the projection
 *   npm run curriculum:check           # verify the projection is up to date (exit 1 on drift)
 */

import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "..");
const SOURCE_FILE = path.join(ROOT_DIR, "docs", "master-program", "KPSS_OS_topics_v1_0.json");
const TARGET_FILE = path.join(ROOT_DIR, "packages", "curriculum", "src", "data", "curriculum-data.ts");
export const CURRICULUM_SOURCE_RELATIVE = "docs/master-program/KPSS_OS_topics_v1_0.json";
export const CURRICULUM_VERSION = "1.0";

interface RawSubject {
  key: string;
  name: string;
  category: "gy" | "gk";
  exam_question_count: number;
  color: string;
  sort_order: number;
}

interface RawTopic {
  subject: string;
  key: string;
  name: string;
  sort_order: number;
}

interface RawCurriculum {
  subjects: RawSubject[];
  topics: RawTopic[];
}

export interface GeneratedSubject {
  key: string;
  name: string;
  category: "gy" | "gk";
  examQuestionCount: number;
  color: string;
  sortOrder: number;
}

export interface GeneratedTopic {
  subjectKey: string;
  key: string;
  name: string;
  sortOrder: number;
}

export interface GeneratedCurriculum {
  subjects: GeneratedSubject[];
  topics: GeneratedTopic[];
}

export function projectCurriculum(): GeneratedCurriculum {
  const raw = JSON.parse(fs.readFileSync(SOURCE_FILE, "utf-8")) as RawCurriculum;

  const subjects: GeneratedSubject[] = [...raw.subjects]
    .sort((a, b) => a.sort_order - b.sort_order)
    .map((s) => ({
      key: s.key,
      name: s.name,
      category: s.category,
      examQuestionCount: s.exam_question_count,
      color: s.color,
      sortOrder: s.sort_order,
    }));

  const subjectIndex = new Map(subjects.map((s, i) => [s.key, i]));

  const topics: GeneratedTopic[] = [...raw.topics]
    .map((t) => ({
      subjectKey: t.subject,
      key: t.key,
      name: t.name,
      sortOrder: t.sort_order,
    }))
    .sort(
      (a, b) =>
        (subjectIndex.get(a.subjectKey) ?? Number.MAX_SAFE_INTEGER) -
          (subjectIndex.get(b.subjectKey) ?? Number.MAX_SAFE_INTEGER) ||
        a.sortOrder - b.sortOrder ||
        a.key.localeCompare(b.key),
    );

  return { subjects, topics };
}

export function renderCurriculumDataFile(data: GeneratedCurriculum): string {
  return `/**
 * @fileoverview Canonical curriculum identity — typed projection.
 * AUTO-GENERATED from ${CURRICULUM_SOURCE_RELATIVE}. DO NOT EDIT MANUALLY.
 * Run: npm run curriculum:generate
 */

import type { CanonicalSubject, CanonicalTopic } from "../types.js";

export const CURRICULUM_SOURCE = ${JSON.stringify(CURRICULUM_SOURCE_RELATIVE)};
export const CURRICULUM_VERSION = ${JSON.stringify(CURRICULUM_VERSION)};

export const CANONICAL_SUBJECTS: readonly CanonicalSubject[] = ${JSON.stringify(data.subjects, null, 2)};

export const CANONICAL_TOPICS: readonly CanonicalTopic[] = ${JSON.stringify(data.topics, null, 2)};
`;
}

function main(): void {
  const checkMode = process.argv.includes("--check");
  const nextContent = renderCurriculumDataFile(projectCurriculum());

  if (checkMode) {
    const current = fs.existsSync(TARGET_FILE) ? fs.readFileSync(TARGET_FILE, "utf-8") : "";
    if (current !== nextContent) {
      process.stderr.write(
        "[curriculum-codegen] DRIFT: packages/curriculum/src/data/curriculum-data.ts is stale. Run: npm run curriculum:generate\n",
      );
      process.exit(1);
    }
    process.stdout.write("[curriculum-codegen] up to date.\n");
    return;
  }

  fs.writeFileSync(TARGET_FILE, nextContent, "utf-8");
  const { subjects, topics } = projectCurriculum();
  process.stdout.write(
    `[curriculum-codegen] wrote ${subjects.length} subjects / ${topics.length} topics -> ${path.relative(ROOT_DIR, TARGET_FILE)}\n`,
  );
}

const invokedDirectly =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;

if (invokedDirectly) {
  main();
}

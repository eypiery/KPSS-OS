/**
 * W5-N (WAVE5_EXECUTION_BRIEF §4 "W5-N", owner decision D2) — export the `@kpss/study-content` question pool as the
 * deterministic, checked-in input of the Spring Question Bank import (`questionbank.baseline.BaselineQuestionImporter`).
 *
 * What it writes (into `services/spring-platform/platform-question-bank/src/main/resources/baseline/`):
 *   - `study-content-pool.<revision>.json` — the pool pinned to `getContentVersion().revision`;
 *   - `study-content-pool.current`         — one line: the file name of the pool the Spring side imports by default.
 * Older `study-content-pool.<revision>.json` files are never deleted: a re-import at a new revision only appends.
 *
 * Format `kpss-qb-study-content-pool/v1` (object members sorted by UTF-16 code units at every level, 2-space
 * indentation, LF line ends, one trailing newline — byte-identical for the same content on every machine):
 *   {
 *     "format": "kpss-qb-study-content-pool/v1",
 *     "source": "@kpss/study-content",
 *     "contentVersion": "1.0.0",
 *     "revision": "rev-xxxxxxxx",
 *     "totalQuestions": 487, "totalTopics": 64,
 *     "subjects": { "turkce": 116, "matematik": 157, "tarih": 105, "cografya": 109, "vatandaslik": 0 },
 *     "items": [ { "legacyId", "subject", "topicSlug", "prompt", "correct", "distractors": [..], "shape",
 *                  "explanation": { "kind", "text" } } ],                 // ascending legacyId (code units)
 *     "nonPoolChallenges": [ { "legacyId", "subject", "topicSlug", "reason" } ]  // ascending legacyId
 *   }
 *
 * Rules:
 *  - NO database and no network: the input is `getQuestionPool()` + `getContentVersion()` of the in-repo package. The
 *    lesson list is read ONLY to name the challenges that `buildLessonCandidates` left out of the pool (their ids and
 *    why), never to copy their answer material.
 *  - `sectionTitle` is NEVER carried (decision T8: it leaks the answer for many items).
 *  - No identity is minted here: every Question Bank id (the RFC 4122 name-based UUID (MD5) of the legacy id) is
 *    computed on the Spring side only. Legacy ids are copied verbatim, never renamed.
 *  - Fail closed: a pool that disagrees with its own version metadata (count, duplicate id, unknown subject) aborts.
 *
 * Usage:
 *   npx tsx scripts/qb/export-study-content-pool.ts            # (re)write the pinned file + pointer
 *   npx tsx scripts/qb/export-study-content-pool.ts --check    # exit 1 when the checked-in files are stale
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { getContentVersion, getPlayableLessons, getQuestionPool } from "../../packages/study-content/src/index";
import type { ItemCandidate, PlayableLesson } from "../../packages/study-content/src/index";

export const STUDY_CONTENT_POOL_FORMAT = "kpss-qb-study-content-pool/v1" as const;
export const STUDY_CONTENT_POOL_SOURCE = "@kpss/study-content" as const;
export const STUDY_CONTENT_POOL_POINTER = "study-content-pool.current" as const;
/** The five fixed curriculum subjects, in the Question Bank (V017 `chk_question_subject`) vocabulary. */
export const STUDY_CONTENT_SUBJECTS = ["turkce", "matematik", "tarih", "cografya", "vatandaslik"] as const;

const MIN_DISTRACTORS = 3;
const NON_POOL_REASON_DISTRACTORS =
  "not in getQuestionPool(): fewer than 3 compatible distractors in its lesson (buildLessonCandidates)";
const NON_POOL_REASON_BLANK = "not in getQuestionPool(): the challenge question or answer is blank";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
export const DEFAULT_OUT_DIR = path.join(
  REPO_ROOT,
  "services/spring-platform/platform-question-bank/src/main/resources/baseline",
);

export interface StudyContentPoolItem {
  legacyId: string;
  subject: string;
  topicSlug: string;
  prompt: string;
  correct: string;
  distractors: string[];
  shape: string;
  explanation: { kind: string; text: string };
}

export interface NonPoolChallenge {
  legacyId: string;
  subject: string;
  topicSlug: string;
  reason: string;
}

export interface StudyContentPoolExport {
  format: typeof STUDY_CONTENT_POOL_FORMAT;
  source: typeof STUDY_CONTENT_POOL_SOURCE;
  contentVersion: string;
  revision: string;
  totalQuestions: number;
  totalTopics: number;
  subjects: Record<string, number>;
  items: StudyContentPoolItem[];
  nonPoolChallenges: NonPoolChallenge[];
}

export interface StudyContentPoolInput {
  pool: readonly ItemCandidate[];
  lessons: readonly PlayableLesson[];
  version: { version: string; revision: string; totalQuestions: number; totalTopics: number };
}

export class StudyContentPoolExportError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "StudyContentPoolExportError";
  }
}

/** UTF-16 code-unit order (never `localeCompare`: the output must not depend on the machine's ICU / locale). */
function byCodeUnits(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function liveInput(): StudyContentPoolInput {
  return { pool: getQuestionPool(), lessons: getPlayableLessons(), version: getContentVersion() };
}

/** Builds the export object (pure). Throws {@link StudyContentPoolExportError} on any inconsistency. */
export function buildStudyContentPoolExport(input: StudyContentPoolInput = liveInput()): StudyContentPoolExport {
  const { pool, lessons, version } = input;
  if (!/^[A-Za-z0-9._-]{1,48}$/.test(version.revision)) {
    throw new StudyContentPoolExportError(`content revision ${JSON.stringify(version.revision)} is not a file-name-safe token`);
  }
  if (pool.length !== version.totalQuestions) {
    throw new StudyContentPoolExportError(`the pool holds ${pool.length} items but the content version says ${version.totalQuestions}`);
  }
  const subjects: Record<string, number> = Object.fromEntries(STUDY_CONTENT_SUBJECTS.map((s) => [s, 0]));
  const ids = new Set<string>();
  const items: StudyContentPoolItem[] = [];
  for (const item of pool) {
    if (ids.has(item.id)) throw new StudyContentPoolExportError(`duplicate pool id ${item.id}`);
    ids.add(item.id);
    if (!(item.subjectSlug in subjects)) throw new StudyContentPoolExportError(`pool item ${item.id} has an unknown subject`);
    if (item.distractors.length < MIN_DISTRACTORS) throw new StudyContentPoolExportError(`pool item ${item.id} has fewer than 3 distractors`);
    if (!item.id.startsWith(`${item.topicSlug}#`)) throw new StudyContentPoolExportError(`pool item ${item.id} is not <topicSlug>#<step>`);
    subjects[item.subjectSlug] += 1;
    items.push({
      legacyId: item.id,
      subject: item.subjectSlug,
      topicSlug: item.topicSlug,
      prompt: item.prompt,
      correct: item.correct,
      distractors: [...item.distractors],
      shape: item.shape,
      explanation: { kind: item.explanation.kind, text: item.explanation.text },
    });
  }
  items.sort((a, b) => byCodeUnits(a.legacyId, b.legacyId));

  const nonPoolChallenges: NonPoolChallenge[] = [];
  for (const lesson of lessons) {
    for (const section of lesson.sections) {
      if (section.challenge === null) continue;
      const legacyId = `${lesson.topicSlug}#${section.step}`;
      if (ids.has(legacyId)) continue;
      if (!(lesson.subjectSlug in subjects)) throw new StudyContentPoolExportError(`lesson ${lesson.topicSlug} has an unknown subject`);
      const blank = section.challenge.question.trim() === "" || section.challenge.answer.trim() === "";
      nonPoolChallenges.push({
        legacyId,
        subject: lesson.subjectSlug,
        topicSlug: lesson.topicSlug,
        reason: blank ? NON_POOL_REASON_BLANK : NON_POOL_REASON_DISTRACTORS,
      });
    }
  }
  nonPoolChallenges.sort((a, b) => byCodeUnits(a.legacyId, b.legacyId));
  for (let i = 1; i < nonPoolChallenges.length; i++) {
    if (nonPoolChallenges[i - 1].legacyId === nonPoolChallenges[i].legacyId) {
      throw new StudyContentPoolExportError(`duplicate challenge id ${nonPoolChallenges[i].legacyId}`);
    }
  }

  return {
    format: STUDY_CONTENT_POOL_FORMAT,
    source: STUDY_CONTENT_POOL_SOURCE,
    contentVersion: version.version,
    revision: version.revision,
    totalQuestions: items.length,
    totalTopics: version.totalTopics,
    subjects,
    items,
    nonPoolChallenges,
  };
}

/** Recursively re-creates objects with members in UTF-16 code-unit order (arrays keep their order). */
function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (value !== null && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>).sort(byCodeUnits)) {
      out[key] = sortKeys((value as Record<string, unknown>)[key]);
    }
    return out;
  }
  return value;
}

/** The canonical file text: sorted members, 2-space indentation, LF, one trailing newline. */
export function serializeStudyContentPoolExport(data: StudyContentPoolExport): string {
  return `${JSON.stringify(sortKeys(data), null, 2)}\n`;
}

export function studyContentPoolFileName(revision: string): string {
  return `study-content-pool.${revision}.json`;
}

export interface StudyContentPoolFiles {
  fileName: string;
  fileText: string;
  pointerText: string;
}

export function studyContentPoolFiles(data: StudyContentPoolExport = buildStudyContentPoolExport()): StudyContentPoolFiles {
  const fileName = studyContentPoolFileName(data.revision);
  return { fileName, fileText: serializeStudyContentPoolExport(data), pointerText: `${fileName}\n` };
}

/** `--check`: the problems that make the checked-in files stale (empty when they are current). */
export function checkStudyContentPoolFiles(outDir: string = DEFAULT_OUT_DIR, files: StudyContentPoolFiles = studyContentPoolFiles()): string[] {
  const problems: string[] = [];
  const read = (name: string): string | null => {
    const file = path.join(outDir, name);
    // a checkout with core.autocrlf=true may turn LF into CRLF; the content, not the line-end style, is compared
    return fs.existsSync(file) ? fs.readFileSync(file, "utf8").replace(/\r\n/g, "\n") : null;
  };
  const current = read(files.fileName);
  if (current === null) problems.push(`${files.fileName} is missing`);
  else if (current !== files.fileText) problems.push(`${files.fileName} differs from the live @kpss/study-content pool`);
  const pointer = read(STUDY_CONTENT_POOL_POINTER);
  if (pointer === null) problems.push(`${STUDY_CONTENT_POOL_POINTER} is missing`);
  else if (pointer !== files.pointerText) problems.push(`${STUDY_CONTENT_POOL_POINTER} does not name ${files.fileName}`);
  return problems;
}

/** Writes the pinned file and the pointer (never deletes an older revision's file). */
export function writeStudyContentPoolFiles(outDir: string = DEFAULT_OUT_DIR, files: StudyContentPoolFiles = studyContentPoolFiles()): string {
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, files.fileName), files.fileText, "utf8");
  fs.writeFileSync(path.join(outDir, STUDY_CONTENT_POOL_POINTER), files.pointerText, "utf8");
  return path.join(outDir, files.fileName);
}

function main(argv: string[]): number {
  const check = argv.includes("--check");
  const unknown = argv.filter((a) => a !== "--check");
  if (unknown.length > 0) {
    process.stderr.write(`unknown argument(s): ${unknown.join(" ")}\nusage: export-study-content-pool.ts [--check]\n`);
    return 2;
  }
  const files = studyContentPoolFiles();
  if (check) {
    const problems = checkStudyContentPoolFiles(DEFAULT_OUT_DIR, files);
    if (problems.length > 0) {
      process.stderr.write(`study-content pool export is stale:\n- ${problems.join("\n- ")}\nrun: npx tsx scripts/qb/export-study-content-pool.ts\n`);
      return 1;
    }
    process.stdout.write(`study-content pool export is current (${files.fileName})\n`);
    return 0;
  }
  const written = writeStudyContentPoolFiles(DEFAULT_OUT_DIR, files);
  process.stdout.write(`wrote ${path.relative(REPO_ROOT, written).split(path.sep).join("/")}\n`);
  return 0;
}

if (process.argv[1]?.replace(/\\/g, "/").endsWith("scripts/qb/export-study-content-pool.ts")) {
  process.exitCode = main(process.argv.slice(2));
}

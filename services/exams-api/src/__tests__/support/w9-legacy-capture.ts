/**
 * @fileoverview W9-L (WAVE9_EXECUTION_BRIEF §4 "W9-L") — the ONE shared capture of the legacy exams-api output and the
 * independent TS oracles behind the frozen Wave 9 fixtures.
 *
 * Used by:
 *   - `services/exams-api/src/__tests__/w9-legacy-output-golden.test.ts` (the golden + every drift check);
 *   - `scripts/assessment/generate-w9-fixtures.ts` (`--check` drift guard, `--write` regeneration);
 *   - `src/test/w9-net-formula-copies.test.ts` (the net formula checker).
 *
 * What lives here (no source edit of the app, no network outside loopback, no SQL against the app's tables):
 *   1. {@link parseW9Seed} — the strict reader of `fixtures/w9-legacy-seed.v1.json` (the import bodies + deletion script).
 *   2. {@link captureW9LegacyGolden} — boots the UNMODIFIED exams-api in-process on PGlite, seeds it ONLY through
 *      `PUT /v1/exams/import` and `DELETE /v1/exams/:id`, and records `/v1/exams` (list, by id), `/export`,
 *      `/trend-inputs`, `/ai-context` and `/snapshot` for every seed user. Normalization: the non-2xx envelope's
 *      `error.requestId` / `error.timestamp` only (WAVE6 C11 rule 3). The process clock is pinned for the capture
 *      ({@link W9_GOLDEN_CLOCK}) — an INPUT, not a normalization; see {@link withW9FixedClock}.
 *   3. {@link buildW9HistoricalRecordHashes} — the T7 record hash of every live seed record, computed from the SEED
 *      (never from route output).
 *   4. {@link buildW9NetFixtures} — `(correct, wrong, blank) → net` from BOTH legacy formula copies.
 *   5. {@link buildW9GradingFixtures} — ≥ 20 attempts over the QB baseline pool `rev-c46701e1`, expected per-subject
 *      tallies from an independent oracle (the documented QB option shuffle re-implemented here + legacy calculateNet).
 *
 * This file must stay inside `services/exams-api/src` (the package `rootDir`): it imports nothing outside it except the
 * workspace packages. Callers pass repo files (the pool text, the Core formula copy) in.
 */

import { createHash } from "node:crypto";
import { HEADER_REQUEST_ID, keCanonicalJson } from "@kpss/contracts";
import { TestTokenVerifier, createServiceAuthHeaders } from "@kpss/service-core";
import { createExamsApp } from "../../app.js";
import { calculateNet as examsApiCalculateNet } from "../../domain/net-calculator.js";
import { createTestExamsDatabase, type TestPostgresInstance } from "../test-pg-helper.js";

// ---------------------------------------------------------------------------------------------------------------------
// Paths, formats and fixed inputs
// ---------------------------------------------------------------------------------------------------------------------

export const W9_FIXTURE_DIR = "services/exams-api/src/__tests__/fixtures";
export const W9_SEED_FIXTURE = `${W9_FIXTURE_DIR}/w9-legacy-seed.v1.json`;
export const W9_GOLDEN_FIXTURE = `${W9_FIXTURE_DIR}/w9-legacy-output-golden.json`;
export const W9_HASHES_FIXTURE = `${W9_FIXTURE_DIR}/w9-historical-record-hashes.v1.json`;
export const W9_NET_FIXTURE = `${W9_FIXTURE_DIR}/w9-net-fixtures.v1.json`;
export const W9_GRADING_FIXTURE = `${W9_FIXTURE_DIR}/w9-grading-fixtures.v1.json`;
export const W9_EXAMS_NET_COPY = "services/exams-api/src/domain/net-calculator.ts";
export const W9_CORE_NET_COPY = "src/domain/net.ts";
export const W9_POOL_REVISION = "rev-c46701e1" as const;
export const W9_POOL_RESOURCE =
  "services/spring-platform/platform-question-bank/src/main/resources/baseline/study-content-pool.rev-c46701e1.json";

export const W9_SEED_FORMAT = "kpss-w9-legacy-seed/v1" as const;
export const W9_GOLDEN_FORMAT = "kpss-w9-legacy-output-golden/v1" as const;
export const W9_HASHES_FORMAT = "kpss-w9-historical-record-hashes/v1" as const;
export const W9_NET_FORMAT = "kpss-w9-net-fixtures/v1" as const;
export const W9_GRADING_FORMAT = "kpss-w9-grading-fixtures/v1" as const;

/**
 * The pinned capture clock. `GET /v1/exams/export` stamps `exportedAt` from `new Date()` (`postgres-exams-repository.ts`
 * `exportBackup`); it is the ONLY clock-dependent value in the captured outputs (proved by the golden test, which
 * captures again under {@link W9_ALTERNATE_CLOCK} and diffs). Pinning the clock fixes it as an input; nothing is dropped.
 */
export const W9_GOLDEN_CLOCK = "2026-11-18T00:00:00.000Z" as const;
export const W9_ALTERNATE_CLOCK = "2031-01-02T03:04:05.678Z" as const;
export const W9_CLOCK_DEPENDENT_FIELDS = Object.freeze(["GET /v1/exams/export $.exportedAt"]);

/**
 * The commit whose service source the golden is captured from (exams-api unmodified). `generate-w9-fixtures.ts --write`
 * refuses when HEAD differs from it under {@link W9_CAPTURE_SOURCE_PATHS} (W9-L's own files and package tests aside) or
 * when those paths carry uncommitted changes, so a later exams-api / service-core / contracts change (e.g. W9-B) can
 * never silently re-baseline the golden. Moving it is an explicit lead decision recorded in WAVE9 §7.
 */
export const W9_CAPTURE_SOURCE_COMMIT = "ce87bfd37e121c99c31306a4962c9d2a10e45406" as const;
/** The source the in-process app runs: exams-api plus the two workspace packages it imports. */
export const W9_CAPTURE_SOURCE_PATHS = Object.freeze(["services/exams-api/src", "packages/service-core/src", "packages/contracts/src"]);

/** The one documented normalization (WAVE6 C11 rule 3; WAVE9 §4 W9-L "requestId / timestamp only"). */
export const W9_NORMALIZATION = Object.freeze(["non-2xx $.error.requestId $.error.timestamp"]);

/** Synthetic Stage-1 credentials, only ever sent to a loopback test app. */
export const W9_GOLDEN_CORE_CREDENTIAL = "w9-golden-synthetic-core-to-exams-credential";
export const W9_GOLDEN_READ_API_CREDENTIAL = "w9-golden-synthetic-read-api-to-exams-credential";

/** The fixed app config of every capture (never `loadConfig()` defaults for anything that reaches an output). */
export const W9_GOLDEN_APP_CONFIG = Object.freeze({
  port: 0,
  environment: "test" as const,
  serviceName: "kpss-exams-api",
  examsDatabaseUrl: undefined,
  serviceSecret: undefined,
  serviceAuthCallersJson: JSON.stringify({ core: W9_GOLDEN_CORE_CREDENTIAL, "read-api": W9_GOLDEN_READ_API_CREDENTIAL }),
});

const EXAM_TYPES = ["genel_deneme", "gy_brans", "gk_brans", "konu_denemesi"] as const;
const UUID_LOWER_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
/** T7 timestamp form: RFC 3339 UTC, exactly 6 fraction digits and `Z`. */
const T7_TIMESTAMP_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/;

// ---------------------------------------------------------------------------------------------------------------------
// Seed
// ---------------------------------------------------------------------------------------------------------------------

export type W9ExamType = (typeof EXAM_TYPES)[number];

export interface W9SeedExam {
  readonly id: string;
  readonly date: string;
  readonly name: string;
  readonly publisher: string | null;
  readonly type: W9ExamType;
  readonly durationMin: number | null;
  readonly totalQuestions: number;
  readonly note: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface W9SeedSubjectResult {
  readonly id: string;
  readonly examId: string;
  readonly subjectId: string;
  readonly correct: number;
  readonly wrong: number;
  readonly blank: number;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface W9SeedTopicResult {
  readonly id: string;
  readonly examId: string;
  readonly topicId: string;
  readonly correctCount: number;
  readonly wrongCount: number;
  readonly blankCount: number;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface W9SeedImport {
  readonly exams: readonly W9SeedExam[];
  readonly examSubjectResults: readonly W9SeedSubjectResult[];
  readonly examTopicResults: readonly W9SeedTopicResult[];
}

export interface W9SeedUser {
  readonly userId: string;
  readonly label: string;
  /** The `PUT /v1/exams/import` body, or `null` for a user who never had exams (no request is sent). */
  readonly import: W9SeedImport | null;
}

export interface W9SeedDeletion {
  readonly userId: string;
  readonly examId: string;
}

export interface W9Seed {
  readonly format: typeof W9_SEED_FORMAT;
  readonly description: string;
  readonly users: readonly W9SeedUser[];
  /** The deletion script: `DELETE /v1/exams/:examId` as `userId`, in this order, after every import. */
  readonly deletions: readonly W9SeedDeletion[];
}

export class W9SeedError extends Error {
  constructor(message: string) {
    super(`w9 seed: ${message}`);
    this.name = "W9SeedError";
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function closed(value: unknown, members: readonly string[], where: string): Record<string, unknown> {
  if (!isPlainObject(value)) throw new W9SeedError(`${where} is not an object`);
  const keys = Object.keys(value).sort();
  const expected = [...members].sort();
  if (keys.length !== expected.length || keys.some((k, i) => k !== expected[i])) {
    throw new W9SeedError(`${where} must have exactly the members [${expected.join(", ")}], got [${keys.join(", ")}]`);
  }
  return value;
}

function uuid(value: unknown, where: string): string {
  if (typeof value !== "string" || !UUID_LOWER_RE.test(value)) throw new W9SeedError(`${where} is not a lowercase UUID`);
  return value;
}

function count(value: unknown, where: string, max = 32767): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0 || value > max) {
    throw new W9SeedError(`${where} is not an integer in 0..${max}`);
  }
  return value;
}

function positive(value: unknown, where: string): number {
  const n = count(value, where);
  if (n < 1) throw new W9SeedError(`${where} must be positive`);
  return n;
}

function t7Timestamp(value: unknown, where: string, microsecondsAllowed: boolean): string {
  if (typeof value !== "string" || !T7_TIMESTAMP_RE.test(value) || Number.isNaN(Date.parse(value))) {
    throw new W9SeedError(`${where} is not a T7 timestamp (YYYY-MM-DDTHH:MM:SS.ffffffZ)`);
  }
  // exams.created_at is bound as TEXT by the import (microseconds survive on every driver); every other timestamp is
  // bound as a plain parameter, which postgres.js serializes through a JS Date on a live server (milliseconds only).
  if (!microsecondsAllowed && !value.endsWith("000Z")) {
    throw new W9SeedError(`${where} must be millisecond-representable (the import binds it through a JS Date on a live server)`);
  }
  return value;
}

function verbatimTrimmed(value: unknown, where: string, max: number, allowEmpty: boolean): string {
  if (typeof value !== "string") throw new W9SeedError(`${where} is not a string`);
  // The import trims name/publisher (`validation.ts`); a seed value the import would rewrite is refused, so the stored
  // value — and therefore the T7 hash — is exactly the seed value.
  if (value !== value.trim()) throw new W9SeedError(`${where} has leading/trailing whitespace the import would trim`);
  if ((!allowEmpty && value.length === 0) || value.length > max) throw new W9SeedError(`${where} has an invalid length`);
  return value;
}

/** `note` is stored verbatim (the import does not trim it): `null`, `""` or any string of <= 1000 characters. */
function nullableNote(value: unknown, where: string): string | null {
  if (value === null) return null;
  if (typeof value !== "string" || value.length > 1000) throw new W9SeedError(`${where} must be null or a string of <= 1000 characters`);
  return value;
}

/** CP1252 code points 0x80..0x9F that are not Latin-1 (code point -> byte), for the double-encoding detector. */
const CP1252_HIGH: ReadonlyMap<number, number> = new Map([
  [0x20ac, 0x80], [0x201a, 0x82], [0x0192, 0x83], [0x201e, 0x84], [0x2026, 0x85], [0x2020, 0x86], [0x2021, 0x87],
  [0x02c6, 0x88], [0x2030, 0x89], [0x0160, 0x8a], [0x2039, 0x8b], [0x0152, 0x8c], [0x017d, 0x8e], [0x2018, 0x91],
  [0x2019, 0x92], [0x201c, 0x93], [0x201d, 0x94], [0x2022, 0x95], [0x2013, 0x96], [0x2014, 0x97], [0x02dc, 0x98],
  [0x2122, 0x99], [0x0161, 0x9a], [0x203a, 0x9b], [0x0153, 0x9c], [0x017e, 0x9e], [0x0178, 0x9f],
]);

/**
 * True when `value` is UTF-8 text that was read as CP1252/Latin-1 and written back as UTF-8 (mojibake such as
 * "YayÄ±nevi" for "Yayınevi"): every character maps back to one byte, those bytes are valid UTF-8, and the decoded
 * text differs. Genuine Turkish text never qualifies (ı, ş, ğ, İ, Ş, Ğ and combining marks have no single-byte form).
 */
export function w9IsDoubleEncoded(value: string): boolean {
  const bytes: number[] = [];
  for (const ch of value) {
    const c = ch.codePointAt(0)!;
    if (c <= 0xff) bytes.push(c);
    else if (CP1252_HIGH.has(c)) bytes.push(CP1252_HIGH.get(c)!);
    else return false;
  }
  if (bytes.every((b) => b < 0x80)) return false;
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(Uint8Array.from(bytes)) !== value;
  } catch {
    return false;
  }
}

/**
 * Every string in the seed (keys and values) must be clean Unicode: no C1 control character, no U+FFFD and no
 * double-encoded (mojibake) string — the T7 hash and the golden freeze these strings byte for byte.
 */
function assertCleanSeedText(node: unknown, where: string): void {
  if (typeof node === "string") {
    if (/[\u0080-\u009f�]/.test(node)) throw new W9SeedError(`${where} contains a C1 control character or U+FFFD (bad encoding)`);
    if (w9IsDoubleEncoded(node)) throw new W9SeedError(`${where} is double-encoded UTF-8 (mojibake): ${JSON.stringify(node)}`);
  } else if (Array.isArray(node)) {
    node.forEach((v, i) => assertCleanSeedText(v, `${where}[${i}]`));
  } else if (isPlainObject(node)) {
    for (const [k, v] of Object.entries(node)) {
      assertCleanSeedText(k, `${where} key`);
      assertCleanSeedText(v, `${where}.${k}`);
    }
  }
}

/** Strict, closed reader of the seed fixture. Throws {@link W9SeedError} on any defect. */
export function parseW9Seed(text: string): W9Seed {
  let root: unknown;
  try {
    root = JSON.parse(text);
  } catch {
    throw new W9SeedError("not valid JSON");
  }
  assertCleanSeedText(root, "the seed");
  const top = closed(root, ["format", "description", "users", "deletions"], "the seed");
  if (top.format !== W9_SEED_FORMAT) throw new W9SeedError(`format must be ${W9_SEED_FORMAT}`);
  if (typeof top.description !== "string") throw new W9SeedError("description must be a string");
  if (!Array.isArray(top.users) || top.users.length < 3) throw new W9SeedError("users must be an array of >= 3 users");

  const ids = new Set<string>();
  const unique = (id: string, where: string) => {
    if (ids.has(id)) throw new W9SeedError(`${where} repeats id ${id}`);
    ids.add(id);
  };
  const examOwner = new Map<string, string>();
  const users: W9SeedUser[] = top.users.map((rawUser, ui) => {
    const where = `users[${ui}]`;
    const u = closed(rawUser, ["userId", "label", "import"], where);
    const userId = uuid(u.userId, `${where}.userId`);
    unique(userId, where);
    if (typeof u.label !== "string" || u.label.length === 0) throw new W9SeedError(`${where}.label must be a non-empty string`);
    if (u.import === null) return { userId, label: u.label, import: null };
    const imp = closed(u.import, ["exams", "examSubjectResults", "examTopicResults"], `${where}.import`);
    if (!Array.isArray(imp.exams) || !Array.isArray(imp.examSubjectResults) || !Array.isArray(imp.examTopicResults)) {
      throw new W9SeedError(`${where}.import members must be arrays`);
    }
    const userExamIds = new Set<string>();
    const exams: W9SeedExam[] = imp.exams.map((raw, i) => {
      const w = `${where}.import.exams[${i}]`;
      const e = closed(raw, ["id", "date", "name", "publisher", "type", "durationMin", "totalQuestions", "note", "createdAt", "updatedAt"], w);
      const id = uuid(e.id, `${w}.id`);
      unique(id, w);
      userExamIds.add(id);
      examOwner.set(id, userId);
      if (typeof e.date !== "string" || !DATE_RE.test(e.date) || Number.isNaN(Date.parse(`${e.date}T00:00:00Z`))) {
        throw new W9SeedError(`${w}.date is not a YYYY-MM-DD date`);
      }
      if (!(EXAM_TYPES as readonly unknown[]).includes(e.type)) throw new W9SeedError(`${w}.type is not a legacy exam type`);
      return {
        id,
        date: e.date,
        name: verbatimTrimmed(e.name, `${w}.name`, 100, false),
        publisher: e.publisher === null ? null : verbatimTrimmed(e.publisher, `${w}.publisher`, 100, true),
        type: e.type as W9ExamType,
        durationMin: e.durationMin === null ? null : positive(e.durationMin, `${w}.durationMin`),
        totalQuestions: positive(e.totalQuestions, `${w}.totalQuestions`),
        note: nullableNote(e.note, `${w}.note`),
        createdAt: t7Timestamp(e.createdAt, `${w}.createdAt`, true),
        updatedAt: t7Timestamp(e.updatedAt, `${w}.updatedAt`, false),
      };
    });
    const subjectKeys = new Set<string>();
    const examSubjectResults: W9SeedSubjectResult[] = imp.examSubjectResults.map((raw, i) => {
      const w = `${where}.import.examSubjectResults[${i}]`;
      const s = closed(raw, ["id", "examId", "subjectId", "correct", "wrong", "blank", "createdAt", "updatedAt"], w);
      const id = uuid(s.id, `${w}.id`);
      unique(id, w);
      const examId = uuid(s.examId, `${w}.examId`);
      if (!userExamIds.has(examId)) throw new W9SeedError(`${w}.examId is not an exam of this user's import`);
      if (typeof s.subjectId !== "string" || s.subjectId.length === 0 || s.subjectId.length > 128 || s.subjectId !== s.subjectId.trim()) {
        throw new W9SeedError(`${w}.subjectId must be a trimmed non-empty string of <= 128 characters`);
      }
      const key = `${examId}/${s.subjectId}`;
      if (subjectKeys.has(key)) throw new W9SeedError(`${w} repeats (examId, subjectId)`);
      subjectKeys.add(key);
      const row = {
        id,
        examId,
        subjectId: s.subjectId,
        correct: count(s.correct, `${w}.correct`),
        wrong: count(s.wrong, `${w}.wrong`),
        blank: count(s.blank, `${w}.blank`),
        createdAt: t7Timestamp(s.createdAt, `${w}.createdAt`, false),
        updatedAt: t7Timestamp(s.updatedAt, `${w}.updatedAt`, false),
      };
      w9NetString(examsApiCalculateNet(row.correct, row.wrong), w); // NUMERIC(5,2) range check
      return row;
    });
    const topicKeys = new Set<string>();
    const examTopicResults: W9SeedTopicResult[] = imp.examTopicResults.map((raw, i) => {
      const w = `${where}.import.examTopicResults[${i}]`;
      const t = closed(raw, ["id", "examId", "topicId", "correctCount", "wrongCount", "blankCount", "createdAt", "updatedAt"], w);
      const id = uuid(t.id, `${w}.id`);
      unique(id, w);
      const examId = uuid(t.examId, `${w}.examId`);
      if (!userExamIds.has(examId)) throw new W9SeedError(`${w}.examId is not an exam of this user's import`);
      if (typeof t.topicId !== "string" || t.topicId.length === 0 || t.topicId.length > 128 || t.topicId !== t.topicId.trim()) {
        throw new W9SeedError(`${w}.topicId must be a trimmed non-empty string of <= 128 characters`);
      }
      const key = `${examId}/${t.topicId}`;
      if (topicKeys.has(key)) throw new W9SeedError(`${w} repeats (examId, topicId)`);
      topicKeys.add(key);
      return {
        id,
        examId,
        topicId: t.topicId,
        correctCount: count(t.correctCount, `${w}.correctCount`),
        wrongCount: count(t.wrongCount, `${w}.wrongCount`),
        blankCount: count(t.blankCount, `${w}.blankCount`),
        createdAt: t7Timestamp(t.createdAt, `${w}.createdAt`, false),
        updatedAt: t7Timestamp(t.updatedAt, `${w}.updatedAt`, false),
      };
    });
    for (const e of exams) {
      if (!examSubjectResults.some((s) => s.examId === e.id)) {
        throw new W9SeedError(`${where}: exam ${e.id} has no subject result (the snapshot route would not represent it faithfully)`);
      }
    }
    return { userId, label: u.label, import: { exams, examSubjectResults, examTopicResults } };
  });

  if (!Array.isArray(top.deletions)) throw new W9SeedError("deletions must be an array");
  const deleted = new Set<string>();
  const deletions: W9SeedDeletion[] = top.deletions.map((raw, i) => {
    const w = `deletions[${i}]`;
    const d = closed(raw, ["userId", "examId"], w);
    const userId = uuid(d.userId, `${w}.userId`);
    const examId = uuid(d.examId, `${w}.examId`);
    if (examOwner.get(examId) !== userId) throw new W9SeedError(`${w} does not name an exam this user imported`);
    if (deleted.has(examId)) throw new W9SeedError(`${w} deletes the same exam twice`);
    deleted.add(examId);
    return { userId, examId };
  });

  return { format: W9_SEED_FORMAT, description: top.description, users, deletions };
}

/** The exams of `seed` still live after the deletion script, with their owner. */
export function w9LiveSeedExams(seed: W9Seed): Array<{ userId: string; exam: W9SeedExam }> {
  const deleted = new Set(seed.deletions.map((d) => d.examId));
  return seed.users.flatMap((u) => (u.import?.exams ?? []).filter((e) => !deleted.has(e.id)).map((exam) => ({ userId: u.userId, exam })));
}

/** sha256 (lowercase hex) of the UTF-8 bytes of the RFC 8785 canonical form of `value`. */
export function w9Sha256OfCanonical(value: unknown): string {
  return createHash("sha256").update(keCanonicalJson(value), "utf8").digest("hex");
}

// ---------------------------------------------------------------------------------------------------------------------
// Net encoding (T7 `net`, net fixtures, grading fixtures)
// ---------------------------------------------------------------------------------------------------------------------

/**
 * `net` with exactly two fraction digits (`"7.50"`, `"-1.25"`, `"0.00"`) — T7: TS `Number(net).toFixed(2)`. Refuses a
 * value `exam_subject_results.net NUMERIC(5,2)` cannot store exactly (|net| > 999.99, or not a multiple of 0.01).
 */
export function w9NetString(net: number, where = "net"): string {
  if (!Number.isFinite(net) || Math.abs(net) > 999.99) throw new W9SeedError(`${where}: ${net} is outside NUMERIC(5,2)`);
  const text = Number(net).toFixed(2);
  if (Number(text) !== net) throw new W9SeedError(`${where}: ${net} is not exactly representable at scale 2`);
  return text === "-0.00" ? "0.00" : text;
}

// ---------------------------------------------------------------------------------------------------------------------
// T7 historical record + hash (from the SEED)
// ---------------------------------------------------------------------------------------------------------------------

export interface W9HistoricalRecord {
  readonly id: string;
  readonly userId: string;
  readonly date: string;
  readonly name: string;
  readonly publisher: string | null;
  readonly note: string | null;
  readonly type: string;
  readonly durationMin: number | null;
  readonly totalQuestions: number;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly subjects: ReadonlyArray<{ subjectId: string; correct: number; wrong: number; blank: number; net: string }>;
  readonly topics: ReadonlyArray<{ topicId: string; correctCount: number; wrongCount: number; blankCount: number }>;
}

/** Ordinal UTF-16 code-unit order (JS default sort = Java `String.compareTo`). */
const ordinal = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/**
 * The T7 record of one live seed exam, in exactly the T7 encodings. `net` is what the import stores: the legacy
 * `calculateNet(correct, wrong)` (the server recomputes it, `postgres-exams-repository.ts` importBackup) at scale 2.
 */
export function w9HistoricalRecord(userId: string, exam: W9SeedExam, imp: W9SeedImport): W9HistoricalRecord {
  return {
    id: exam.id,
    userId,
    date: exam.date,
    name: exam.name,
    publisher: exam.publisher,
    note: exam.note,
    type: exam.type,
    durationMin: exam.durationMin,
    totalQuestions: exam.totalQuestions,
    createdAt: exam.createdAt,
    updatedAt: exam.updatedAt,
    subjects: imp.examSubjectResults
      .filter((s) => s.examId === exam.id)
      .map((s) => ({
        subjectId: s.subjectId,
        correct: s.correct,
        wrong: s.wrong,
        blank: s.blank,
        net: w9NetString(examsApiCalculateNet(s.correct, s.wrong), `exam ${exam.id} subject ${s.subjectId}`),
      }))
      .sort((a, b) => ordinal(a.subjectId, b.subjectId)),
    topics: imp.examTopicResults
      .filter((t) => t.examId === exam.id)
      .map((t) => ({ topicId: t.topicId, correctCount: t.correctCount, wrongCount: t.wrongCount, blankCount: t.blankCount }))
      .sort((a, b) => ordinal(a.topicId, b.topicId)),
  };
}

/** `sha256(JCS(record))`, RFC 8785, UTF-8, lowercase hex (T7). */
export function w9HistoricalRecordHash(record: W9HistoricalRecord): string {
  return w9Sha256OfCanonical(record);
}

export interface W9HistoricalRecordHashes {
  readonly format: typeof W9_HASHES_FORMAT;
  readonly seed: string;
  readonly seedCanonicalSha256: string;
  readonly algorithm: string;
  readonly encoding: string;
  readonly recordCount: number;
  readonly records: ReadonlyArray<{ id: string; userId: string; sha256: string; canonical: string }>;
}

export function buildW9HistoricalRecordHashes(seed: W9Seed): W9HistoricalRecordHashes {
  const imports = new Map(seed.users.map((u) => [u.userId, u.import] as const));
  const records = w9LiveSeedExams(seed)
    .map(({ userId, exam }) => {
      const record = w9HistoricalRecord(userId, exam, imports.get(userId)!);
      return { id: exam.id, userId, sha256: w9HistoricalRecordHash(record), canonical: keCanonicalJson(record) };
    })
    .sort((a, b) => ordinal(a.userId, b.userId) || ordinal(a.id, b.id));
  return {
    format: W9_HASHES_FORMAT,
    seed: W9_SEED_FIXTURE,
    seedCanonicalSha256: w9Sha256OfCanonical(seed),
    algorithm: "sha256(JCS(record)) — RFC 8785 canonical JSON, UTF-8 bytes, lowercase hex",
    encoding:
      "WAVE9_EXECUTION_BRIEF T7: members id,userId,date,name,publisher,note,type,durationMin,totalQuestions,createdAt,updatedAt,subjects,topics; timestamps RFC 3339 UTC with exactly 6 fraction digits; subjects sorted by subjectId and topics by topicId (ordinal UTF-16); net a 2-fraction-digit string; null publisher/note as JSON null, \"\" kept",
    recordCount: records.length,
    records,
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// Fixed clock (capture input)
// ---------------------------------------------------------------------------------------------------------------------

/**
 * Runs `fn` with `new Date()` (no arguments) pinned to `isoInstant`. Everything else stays real: `Date.now()`, `Date`
 * called with arguments, `Date.parse/UTC`, and timers — so driver, PGlite and HTTP timing are unaffected. `instanceof
 * Date` keeps answering for every Date (created before or during the window). Restored in `finally`.
 */
export async function withW9FixedClock<T>(isoInstant: string, fn: () => Promise<T>): Promise<T> {
  const RealDate = globalThis.Date;
  const fixedMs = RealDate.parse(isoInstant);
  if (Number.isNaN(fixedMs)) throw new Error(`withW9FixedClock: ${isoInstant} is not an instant`);
  function W9FixedClockDate(this: unknown, ...args: unknown[]): unknown {
    if (!new.target) return RealDate();
    return args.length === 0 ? new RealDate(fixedMs) : new (RealDate as unknown as new (...a: unknown[]) => Date)(...args);
  }
  W9FixedClockDate.prototype = RealDate.prototype;
  Object.setPrototypeOf(W9FixedClockDate, RealDate);
  Object.defineProperty(W9FixedClockDate, Symbol.hasInstance, { value: (v: unknown) => v instanceof RealDate });
  globalThis.Date = W9FixedClockDate as unknown as DateConstructor;
  try {
    return await fn();
  } finally {
    globalThis.Date = RealDate;
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// Golden capture
// ---------------------------------------------------------------------------------------------------------------------

export interface W9GoldenCapture {
  readonly id: string;
  readonly method: "GET";
  readonly path: string;
  readonly caller: string;
  readonly status: number;
  readonly body: unknown;
}

export interface W9LegacyGolden {
  readonly format: typeof W9_GOLDEN_FORMAT;
  readonly seed: string;
  readonly seedCanonicalSha256: string;
  readonly engine: "pglite-pg16";
  readonly source: { readonly commit: string; readonly paths: readonly string[] };
  readonly clock: { readonly name: "W9_GOLDEN_CLOCK"; readonly instant: string; readonly affects: readonly string[] };
  readonly normalization: readonly string[];
  readonly config: { readonly serviceName: string; readonly callers: readonly string[] };
  readonly seeding: ReadonlyArray<{ method: string; path: string; caller: string; status: number }>;
  readonly captures: readonly W9GoldenCapture[];
}

/** Applies {@link W9_NORMALIZATION} to one body (never mutates the input). */
export function normalizeW9Body(status: number, body: unknown): unknown {
  const out = body === undefined ? undefined : (JSON.parse(JSON.stringify(body)) as unknown);
  if ((status < 200 || status > 299) && isPlainObject(out) && isPlainObject(out.error)) {
    delete out.error.requestId;
    delete out.error.timestamp;
  }
  return out;
}

/** The golden / fixture byte form: 2-space JSON, LF, trailing newline. */
export function serializeW9Json(value: unknown): string {
  return `${JSON.stringify(value, null, 2)}\n`;
}

const userToken = (userId: string) => `w9-golden-token-${userId}`;

/**
 * PGlite only: the live-PG variables of `test-pg-helper.ts` are hidden for the one factory call, so the golden is
 * always captured on the embedded engine whatever the shell exports.
 */
async function createW9PgliteDatabase(): Promise<TestPostgresInstance> {
  const saved = { TEST_EXAMS_DATABASE_URL: process.env.TEST_EXAMS_DATABASE_URL, EXAMS_DATABASE_URL: process.env.EXAMS_DATABASE_URL };
  delete process.env.TEST_EXAMS_DATABASE_URL;
  delete process.env.EXAMS_DATABASE_URL;
  try {
    const db = await createTestExamsDatabase();
    if (db.engine !== "pglite-pg16") {
      await db.close();
      throw new Error("w9 golden: the capture must run on PGlite");
    }
    return db;
  } finally {
    for (const [k, v] of Object.entries(saved)) if (v !== undefined) process.env[k] = v;
  }
}

/**
 * Boots the unmodified exams-api on a fresh PGlite, applies the seed through the real routes and captures every
 * golden route for every seed user. Throws on any seeding failure (never records a half-seeded state).
 */
export async function captureW9LegacyGolden(seed: W9Seed, options: { clock?: string } = {}): Promise<W9LegacyGolden> {
  const clock = options.clock ?? W9_GOLDEN_CLOCK;
  const db = await createW9PgliteDatabase();
  const verifier = new TestTokenVerifier();
  seed.users.forEach((u, i) =>
    verifier.registerMockToken(userToken(u.userId), { sub: u.userId, email: `w9-golden-${i + 1}@kpss.test`, role: "authenticated" }),
  );
  const app = createExamsApp({ config: { ...W9_GOLDEN_APP_CONFIG }, verifier, sql: db.sql });
  try {
    const { port } = await app.server.listen(0, "127.0.0.1");
    const base = `http://127.0.0.1:${port}`;
    return await withW9FixedClock(clock, async () => {
      let requestNo = 0;
      const send = async (method: string, path: string, caller: string, body?: unknown) => {
        requestNo += 1;
        const headers: Record<string, string> = { [HEADER_REQUEST_ID]: `w9-golden-request-${requestNo}` };
        if (caller.startsWith("user:")) headers.authorization = `Bearer ${userToken(caller.slice(5))}`;
        else if (caller === "service:core") Object.assign(headers, createServiceAuthHeaders({ callerId: "core", credential: W9_GOLDEN_CORE_CREDENTIAL }));
        else if (caller === "service:read-api") Object.assign(headers, createServiceAuthHeaders({ callerId: "read-api", credential: W9_GOLDEN_READ_API_CREDENTIAL }));
        else throw new Error(`w9 golden: unknown caller ${caller}`);
        if (body !== undefined) headers["content-type"] = "application/json";
        const res = await fetch(`${base}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
        const text = await res.text();
        return { status: res.status, body: text.length === 0 ? undefined : (JSON.parse(text) as unknown) };
      };

      // 1. Seeding — PUT /v1/exams/import per user, then the deletion script. No POST /v1/exams anywhere.
      const seeding: Array<{ method: string; path: string; caller: string; status: number }> = [];
      for (const u of seed.users) {
        if (u.import === null) continue;
        const res = await send("PUT", "/v1/exams/import", `user:${u.userId}`, u.import);
        const counts = (res.body as { counts?: Record<string, number> } | undefined)?.counts;
        if (
          res.status !== 200 ||
          counts?.exams !== u.import.exams.length ||
          counts?.examSubjectResults !== u.import.examSubjectResults.length ||
          counts?.examTopicResults !== u.import.examTopicResults.length
        ) {
          throw new Error(`w9 golden: import for ${u.userId} failed (${res.status} ${JSON.stringify(res.body)})`);
        }
        seeding.push({ method: "PUT", path: "/v1/exams/import", caller: `user:${u.userId}`, status: res.status });
      }
      for (const d of seed.deletions) {
        const path = `/v1/exams/${d.examId}`;
        const res = await send("DELETE", path, `user:${d.userId}`);
        if (res.status !== 200) throw new Error(`w9 golden: deletion of ${d.examId} failed (${res.status})`);
        seeding.push({ method: "DELETE", path, caller: `user:${d.userId}`, status: res.status });
      }

      // 2. Captures, in a fixed order.
      const captures: W9GoldenCapture[] = [];
      const capture = async (id: string, path: string, caller: string) => {
        const res = await send("GET", path, caller);
        captures.push({ id, method: "GET", path, caller, status: res.status, body: normalizeW9Body(res.status, res.body) });
        return res;
      };
      for (const [index, u] of seed.users.entries()) {
        const tag = `u${index + 1}`;
        const me = `user:${u.userId}`;
        await capture(`${tag} list`, "/v1/exams", me);
        await capture(`${tag} list page`, "/v1/exams?limit=3&offset=2", me);
        for (const e of u.import?.exams ?? []) await capture(`${tag} by-id ${e.id}`, `/v1/exams/${e.id}`, me);
        await capture(`${tag} export`, "/v1/exams/export", me);
        await capture(`${tag} trend-inputs`, `/v1/internal/exams/trend-inputs?userId=${u.userId}`, "service:core");
        await capture(`${tag} ai-context`, `/v1/internal/exams/ai-context?userId=${u.userId}`, "service:core");
        await capture(`${tag} ai-context limit 50`, `/v1/internal/exams/ai-context?userId=${u.userId}&limit=50`, "service:core");
        await capture(`${tag} snapshot`, `/v1/internal/exams/snapshot?userId=${u.userId}`, "service:read-api");
        let cursor: string | null = null;
        let page = 1;
        do {
          const path: string = `/v1/internal/exams/snapshot?userId=${u.userId}&limit=2${cursor === null ? "" : `&cursor=${encodeURIComponent(cursor)}`}`;
          const res = await capture(`${tag} snapshot limit 2 page ${page}`, path, "service:read-api");
          cursor = res.status === 200 ? ((res.body as { nextCursor: string | null }).nextCursor ?? null) : null;
          page += 1;
          if (page > 50) throw new Error("w9 golden: snapshot paging did not terminate");
        } while (cursor !== null);
      }
      // Cross-user probe: the second user asks for the first user's first exam (never served).
      const first = seed.users[0];
      const second = seed.users[1];
      const foreign = first?.import?.exams[0];
      if (foreign && second) await capture(`u2 by-id foreign ${foreign.id}`, `/v1/exams/${foreign.id}`, `user:${second.userId}`);

      return {
        format: W9_GOLDEN_FORMAT,
        seed: W9_SEED_FIXTURE,
        seedCanonicalSha256: w9Sha256OfCanonical(seed),
        engine: "pglite-pg16",
        source: { commit: W9_CAPTURE_SOURCE_COMMIT, paths: W9_CAPTURE_SOURCE_PATHS },
        clock: { name: "W9_GOLDEN_CLOCK", instant: clock, affects: W9_CLOCK_DEPENDENT_FIELDS },
        normalization: W9_NORMALIZATION,
        config: { serviceName: W9_GOLDEN_APP_CONFIG.serviceName, callers: ["core", "read-api"] },
        seeding,
        captures,
      };
    });
  } finally {
    await app.close();
    await db.close();
  }
}

/** Every difference between two goldens, as `"<capture id> <json path>"` lines (empty = equal). */
export function diffW9Goldens(expected: unknown, actual: unknown): string[] {
  const diffs: string[] = [];
  const walk = (a: unknown, b: unknown, at: string) => {
    if (diffs.length >= 200) return;
    if (Array.isArray(a) && Array.isArray(b)) {
      if (a.length !== b.length) diffs.push(`${at} length ${a.length} != ${b.length}`);
      for (let i = 0; i < Math.min(a.length, b.length); i++) walk(a[i], b[i], `${at}[${i}]`);
      return;
    }
    if (isPlainObject(a) && isPlainObject(b)) {
      const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
      for (const k of keys) walk(a[k], b[k], `${at}.${k}`);
      return;
    }
    if (JSON.stringify(a) !== JSON.stringify(b)) diffs.push(`${at}: ${JSON.stringify(a)} != ${JSON.stringify(b)}`);
  };
  walk(expected, actual, "$");
  return diffs;
}

// ---------------------------------------------------------------------------------------------------------------------
// Net fixtures (both legacy formula copies)
// ---------------------------------------------------------------------------------------------------------------------

export type W9NetFormula = (correct: number, wrong: number) => number;

export interface W9NetFormulaCopy {
  readonly source: string;
  readonly calculateNet: W9NetFormula;
}

export interface W9NetFixtures {
  readonly format: typeof W9_NET_FORMAT;
  readonly formula: string;
  readonly copies: readonly string[];
  readonly scale: 2;
  readonly netEncoding: string;
  readonly cases: ReadonlyArray<{ readonly correct: number; readonly wrong: number; readonly blank: number; readonly net: string }>;
}

/**
 * The fixed `(correct, wrong, blank)` inputs: zero, blank-only, wrong-only quarter steps, mixed quarter steps, KPSS-sized
 * sections, the negative range, and the NUMERIC(5,2) bounds (999.75 / -999.75 are the extreme representable values a
 * `correct - wrong/4` net can reach inside NUMERIC(5,2)).
 */
export const W9_NET_INPUTS: ReadonlyArray<readonly [number, number, number]> = Object.freeze([
  [0, 0, 0],
  [0, 0, 120],
  [0, 1, 0],
  [0, 2, 0],
  [0, 3, 0],
  [0, 4, 0],
  [0, 5, 0],
  [0, 7, 3],
  [1, 0, 0],
  [1, 1, 0],
  [1, 2, 0],
  [1, 3, 0],
  [1, 4, 0],
  [1, 5, 0],
  [2, 9, 1],
  [7, 1, 2],
  [9, 7, 4],
  [10, 4, 6],
  [18, 4, 5],
  [19, 3, 5],
  [20, 6, 4],
  [27, 3, 0],
  [30, 0, 0],
  [45, 12, 3],
  [60, 0, 0],
  [0, 120, 0],
  [120, 0, 0],
  [119, 1, 0],
  [100, 17, 3],
  [999, 0, 0],
  [999, 3, 0],
  [1000, 1, 0],
  [0, 3996, 0],
  [0, 3999, 0],
]);

/** Builds the net fixtures; every copy must agree on every input (fails closed otherwise). */
export function buildW9NetFixtures(copies: readonly W9NetFormulaCopy[]): W9NetFixtures {
  if (copies.length < 2) throw new Error("w9 net fixtures: both legacy formula copies are required");
  const cases = W9_NET_INPUTS.map(([correct, wrong, blank]) => {
    const values = copies.map((c) => c.calculateNet(correct, wrong));
    if (values.some((v) => !Object.is(v, values[0]))) {
      throw new Error(`w9 net fixtures: the formula copies disagree on (${correct}, ${wrong}): ${values.join(" / ")}`);
    }
    return { correct, wrong, blank, net: w9NetString(values[0]!, `(${correct}, ${wrong}, ${blank})`) };
  });
  return {
    format: W9_NET_FORMAT,
    formula: "net = correct - wrong / 4 (blank does not count)",
    copies: copies.map((c) => c.source),
    scale: 2,
    netEncoding: "string with exactly two fraction digits (T7 / BigDecimal scale 2 toPlainString)",
    cases,
  };
}

/** Every fixture case `formula` does not reproduce exactly at scale 2 (empty = the formula matches the fixtures). */
export function checkW9NetFormula(formula: W9NetFormula, fixtures: Pick<W9NetFixtures, "cases">): string[] {
  const mismatches: string[] = [];
  for (const c of fixtures.cases) {
    const value = formula(c.correct, c.wrong);
    const text = Number.isFinite(value) ? Number(value).toFixed(2) : String(value);
    if (Number(text) !== value || text !== c.net) mismatches.push(`(${c.correct}, ${c.wrong}, ${c.blank}) -> ${value}, expected ${c.net}`);
  }
  return mismatches;
}

// ---------------------------------------------------------------------------------------------------------------------
// Grading fixtures — independent oracle over the QB baseline pool
// ---------------------------------------------------------------------------------------------------------------------

const BIG = (n: number | string) => BigInt(n);
const JAVA_RANDOM_MULTIPLIER = BIG("0x5DEECE66D");
const JAVA_RANDOM_ADDEND = BIG(11);
const JAVA_RANDOM_MASK = (BIG(1) << BIG(48)) - BIG(1);

/**
 * `java.util.Random` (the 48-bit LCG fixed by the Java SE specification), re-implemented for the TS oracle. Only what the
 * documented QB shuffle needs: the seeded constructor, `next(bits)`, `nextInt()` and `nextInt(bound)`.
 */
export class W9JavaRandom {
  private seed: bigint;

  /** `seed` is the 64-bit Java `long` (two's complement bits; only the low 48 bits matter after the scramble). */
  constructor(seed: bigint) {
    this.seed = (BigInt.asUintN(64, seed) ^ JAVA_RANDOM_MULTIPLIER) & JAVA_RANDOM_MASK;
  }

  private next(bits: number): number {
    this.seed = (this.seed * JAVA_RANDOM_MULTIPLIER + JAVA_RANDOM_ADDEND) & JAVA_RANDOM_MASK;
    return Number(BigInt.asIntN(32, this.seed >> BIG(48 - bits)));
  }

  nextInt(bound?: number): number {
    if (bound === undefined) return this.next(32);
    if (!Number.isInteger(bound) || bound <= 0) throw new RangeError("bound must be positive");
    let r = this.next(31);
    const m = bound - 1;
    if ((bound & m) === 0) return Number((BIG(bound) * BIG(r)) >> BIG(31));
    // Java: for (int u = r; u - (r = u % bound) + m < 0; u = next(31)); — the `< 0` is a 32-bit overflow test.
    for (let u = r; u - (r = u % bound) + m > 0x7fffffff; u = this.next(31));
    return r;
  }
}

export interface W9PoolItem {
  readonly legacyId: string;
  readonly subject: string;
  readonly prompt: string;
  readonly correct: string;
  readonly distractors: readonly string[];
}

export interface W9Pool {
  readonly revision: string;
  readonly subjects: Readonly<Record<string, number>>;
  readonly items: readonly W9PoolItem[];
}

/** Reads the QB baseline pool export (`kpss-qb-study-content-pool/v1`), checking the revision and the declared counts. */
export function parseW9Pool(text: string): W9Pool {
  const root = JSON.parse(text) as Record<string, unknown>;
  if (root.format !== "kpss-qb-study-content-pool/v1") throw new Error("w9 pool: unexpected format");
  if (root.revision !== W9_POOL_REVISION) throw new Error(`w9 pool: revision must be ${W9_POOL_REVISION}`);
  const items = (root.items as Array<Record<string, unknown>>).map((i) => {
    if (typeof i.legacyId !== "string" || typeof i.subject !== "string" || typeof i.prompt !== "string" || typeof i.correct !== "string") {
      throw new Error("w9 pool: malformed item");
    }
    if (!Array.isArray(i.distractors) || i.distractors.some((d) => typeof d !== "string")) throw new Error("w9 pool: malformed distractors");
    return { legacyId: i.legacyId, subject: i.subject, prompt: i.prompt, correct: i.correct, distractors: i.distractors as string[] };
  });
  if (items.length !== root.totalQuestions) throw new Error("w9 pool: totalQuestions does not match the items");
  const subjects = root.subjects as Record<string, number>;
  for (const [subject, n] of Object.entries(subjects)) {
    if (items.filter((i) => i.subject === subject).length !== n) throw new Error(`w9 pool: declared count of ${subject} does not match`);
  }
  return { revision: root.revision, subjects, items };
}

/**
 * The QB stored option order of a pool item, re-stated from its documentation (`BaselineQuestionMapper` T8): the list
 * `[correct, ...distractors]` shuffled by Fisher–Yates with `java.util.Random` seeded by the first 8 bytes (big-endian)
 * of `SHA-256("kpss-os:question-bank:v1:baseline-option-order:" + legacyId)`.
 */
export function w9BaselineOptionOrder(item: Pick<W9PoolItem, "legacyId" | "correct" | "distractors">): string[] {
  const digest = createHash("sha256").update(`kpss-os:question-bank:v1:baseline-option-order:${item.legacyId}`, "utf8").digest();
  const random = new W9JavaRandom(digest.readBigUInt64BE(0));
  const options = [item.correct, ...item.distractors];
  for (let i = options.length - 1; i > 0; i--) {
    const j = random.nextInt(i + 1);
    const t = options[i]!;
    options[i] = options[j]!;
    options[j] = t;
  }
  return options;
}

/** The QB-imported items in legacy-id order: an item with the same prompt AND answer as an earlier one is a duplicate. */
export function w9ImportedPoolItems(pool: W9Pool): W9PoolItem[] {
  const sorted = [...pool.items].sort((a, b) => ordinal(a.legacyId, b.legacyId));
  const seen = new Set<string>();
  return sorted.filter((i) => {
    const key = `${i.prompt}\u0000${i.correct}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

type Outcome = "C" | "W" | "B";

interface AttemptSpec {
  readonly key: string;
  readonly description: string;
  /** Item picks: `subject` items in legacy-id order from `start` (wrapping), or an option-count filter over all subjects. */
  readonly picks: ReadonlyArray<{ subject?: string; optionCount?: number; start: number; count: number }>;
  /** Outcome pattern, applied cyclically over the attempt's item positions. */
  readonly pattern: string;
  /** Interleave the picks (round-robin) instead of concatenating them. */
  readonly interleave?: boolean;
}

const SUBJECTS_WITH_ITEMS = ["cografya", "matematik", "tarih", "turkce"] as const;

/** The fixed attempt matrix (≥ 20). Every attempt draws distinct items; n ≤ 120 (D-W9-6). */
export const W9_ATTEMPT_SPECS: readonly AttemptSpec[] = Object.freeze([
  { key: "a01-single-correct", description: "one item, answered correctly", picks: [{ subject: "cografya", start: 0, count: 1 }], pattern: "C" },
  { key: "a02-single-wrong", description: "one item, answered wrongly", picks: [{ subject: "tarih", start: 0, count: 1 }], pattern: "W" },
  { key: "a03-single-blank", description: "one item, left blank", picks: [{ subject: "turkce", start: 0, count: 1 }], pattern: "B" },
  { key: "a04-wrong-only-1", description: "wrong only, 1 wrong (net -0.25)", picks: [{ subject: "matematik", start: 0, count: 1 }], pattern: "W" },
  { key: "a05-wrong-only-2", description: "wrong only, 2 wrong (net -0.50)", picks: [{ subject: "matematik", start: 1, count: 2 }], pattern: "W" },
  { key: "a06-wrong-only-3", description: "wrong only, 3 wrong (net -0.75)", picks: [{ subject: "matematik", start: 3, count: 3 }], pattern: "W" },
  { key: "a07-wrong-only-4", description: "wrong only, 4 wrong (net -1.00)", picks: [{ subject: "matematik", start: 6, count: 4 }], pattern: "W" },
  { key: "a08-wrong-only-5", description: "wrong only, 5 wrong (net -1.25)", picks: [{ subject: "matematik", start: 10, count: 5 }], pattern: "W" },
  { key: "a09-all-correct-30", description: "30 matematik items, all correct", picks: [{ subject: "matematik", start: 15, count: 30 }], pattern: "C" },
  { key: "a10-all-blank-27", description: "27 turkce items, all blank", picks: [{ subject: "turkce", start: 5, count: 27 }], pattern: "B" },
  { key: "a11-all-wrong-18", description: "18 tarih items, all wrong", picks: [{ subject: "tarih", start: 3, count: 18 }], pattern: "W" },
  {
    key: "a12-cwb-four-subjects",
    description: "9 items per subject, correct/wrong/blank cycling",
    picks: SUBJECTS_WITH_ITEMS.map((subject) => ({ subject, start: 20, count: 9 })),
    pattern: "CWB",
  },
  {
    key: "a13-ccw-four-subjects",
    description: "12 items per subject, two correct then one wrong",
    picks: SUBJECTS_WITH_ITEMS.map((subject) => ({ subject, start: 30, count: 12 })),
    pattern: "CCW",
  },
  {
    key: "a14-max-size-120",
    description: "the D-W9-6 maximum: 120 items, 30 per subject with items",
    picks: SUBJECTS_WITH_ITEMS.map((subject) => ({ subject, start: 40, count: 30 })),
    pattern: "CCCWBCWCCB",
  },
  { key: "a15-eleven-options-wrong", description: "every 11-option item answered wrongly (wrong position sweeps)", picks: [{ optionCount: 11, start: 0, count: 18 }], pattern: "W" },
  { key: "a16-four-options-mixed", description: "12 four-option items, correct/wrong/blank/wrong", picks: [{ optionCount: 4, start: 0, count: 12 }], pattern: "CWBW" },
  {
    key: "a17-blank-heavy",
    description: "blank-heavy mix over two subjects",
    picks: [
      { subject: "cografya", start: 50, count: 8 },
      { subject: "turkce", start: 50, count: 8 },
    ],
    pattern: "BBBC",
  },
  {
    key: "a18-negative-net-mixed",
    description: "four wrong per correct, negative or zero section nets",
    picks: SUBJECTS_WITH_ITEMS.map((subject) => ({ subject, start: 60, count: 10 })),
    pattern: "WWWWC",
  },
  { key: "a19-one-of-each", description: "three cografya items: correct, wrong, blank", picks: [{ subject: "cografya", start: 70, count: 3 }], pattern: "CWB" },
  {
    key: "a20-interleaved-subjects",
    description: "subjects interleaved item by item (position order must not matter)",
    picks: SUBJECTS_WITH_ITEMS.map((subject) => ({ subject, start: 75, count: 6 })),
    pattern: "CW",
    interleave: true,
  },
  { key: "a21-quarter-step", description: "1 correct, 3 wrong (net 0.25)", picks: [{ subject: "tarih", start: 80, count: 4 }], pattern: "CWWW" },
  {
    key: "a22-wrap-around",
    description: "picks that wrap past the end of each subject's item list",
    picks: SUBJECTS_WITH_ITEMS.map((subject) => ({ subject, start: -5, count: 10 })),
    pattern: "CWCB",
  },
  {
    key: "a23-two-subjects-uneven",
    description: "two subjects of different sizes under one pattern",
    picks: [
      { subject: "matematik", start: 90, count: 5 },
      { subject: "turkce", start: 90, count: 8 },
    ],
    pattern: "CCCCW",
  },
  { key: "a24-ten-options-mixed", description: "ten-option items, mixed outcomes", picks: [{ optionCount: 10, start: 0, count: 10 }], pattern: "CWBWC" },
]);

export interface W9GradingAttempt {
  readonly key: string;
  readonly description: string;
  readonly questionCount: number;
  readonly items: ReadonlyArray<{ readonly legacyItemId: string; readonly selectedPosition: number | null }>;
  readonly expected: {
    readonly sections: ReadonlyArray<{ subject: string; correct: number; wrong: number; blank: number; net: string }>;
  };
}

export interface W9GradingFixtures {
  readonly format: typeof W9_GRADING_FORMAT;
  readonly pool: { readonly revision: string; readonly resource: string; readonly sha256: string; readonly importedItems: number };
  readonly positions: string;
  readonly oracle: string;
  readonly sectionOrder: string;
  readonly gaps: ReadonlyArray<{ readonly subject: string; readonly poolItems: number; readonly note: string }>;
  readonly attempts: readonly W9GradingAttempt[];
}

/**
 * Builds the grading fixtures from the pool TEXT. Selection rule per outcome: C = the correct position; W = position
 * `(correct + 1 + (i mod (n - 1))) mod n` (never the correct one, sweeping the wrong positions); B = `null`.
 */
export function buildW9GradingFixtures(poolText: string, netFormula: W9NetFormula = examsApiCalculateNet): W9GradingFixtures {
  const pool = parseW9Pool(poolText);
  const imported = w9ImportedPoolItems(pool);
  const bySubject = new Map<string, W9PoolItem[]>();
  for (const item of imported) bySubject.set(item.subject, [...(bySubject.get(item.subject) ?? []), item]);

  const attempts = W9_ATTEMPT_SPECS.map((spec) => {
    const groups = spec.picks.map((p) => {
      const source =
        p.subject !== undefined
          ? (bySubject.get(p.subject) ?? [])
          : imported.filter((i) => i.distractors.length + 1 === p.optionCount);
      if (p.count > source.length) throw new Error(`w9 grading: ${spec.key} asks for ${p.count} of ${source.length} items`);
      return Array.from({ length: p.count }, (_, k) => source[(((p.start + k) % source.length) + source.length) % source.length]!);
    });
    const picked: W9PoolItem[] = [];
    if (spec.interleave) {
      const longest = Math.max(...groups.map((g) => g.length));
      for (let k = 0; k < longest; k++) for (const g of groups) if (k < g.length) picked.push(g[k]!);
    } else {
      for (const g of groups) picked.push(...g);
    }
    if (new Set(picked.map((i) => i.legacyId)).size !== picked.length) throw new Error(`w9 grading: ${spec.key} repeats an item`);
    if (picked.length < 1 || picked.length > 120) throw new Error(`w9 grading: ${spec.key} has ${picked.length} items (1..120)`);

    const tally = new Map<string, { correct: number; wrong: number; blank: number }>();
    const items = picked.map((item, i) => {
      const options = w9BaselineOptionOrder(item);
      const n = options.length;
      const correctPosition = options.indexOf(item.correct);
      if (correctPosition < 0 || options.lastIndexOf(item.correct) !== correctPosition) throw new Error(`w9 grading: ${item.legacyId} has no unique correct option`);
      const outcome = spec.pattern[i % spec.pattern.length] as Outcome;
      const selectedPosition = outcome === "C" ? correctPosition : outcome === "W" ? (correctPosition + 1 + (i % (n - 1))) % n : null;
      // The oracle grades by comparing the selected option TEXT with the pool's `correct` text, independently of how the
      // position was chosen.
      const t = tally.get(item.subject) ?? { correct: 0, wrong: 0, blank: 0 };
      if (selectedPosition === null) t.blank += 1;
      else if (options[selectedPosition] === item.correct) t.correct += 1;
      else t.wrong += 1;
      tally.set(item.subject, t);
      return { legacyItemId: item.legacyId, selectedPosition };
    });
    const sections = [...tally.entries()]
      .sort(([a], [b]) => ordinal(a, b))
      .map(([subject, t]) => ({ subject, ...t, net: w9NetString(netFormula(t.correct, t.wrong), `${spec.key}/${subject}`) }));
    return { key: spec.key, description: spec.description, questionCount: items.length, items, expected: { sections } };
  });
  if (attempts.length < 20) throw new Error("w9 grading: fewer than 20 attempts");

  const gaps = Object.entries(pool.subjects)
    .filter(([, n]) => n === 0)
    .map(([subject, n]) => ({
      subject,
      poolItems: n,
      note: "recorded gap: the pool has no item of this subject, so no attempt can cover it (carried in W9-OWN-1)",
    }));
  return {
    format: W9_GRADING_FORMAT,
    pool: {
      revision: pool.revision,
      resource: W9_POOL_RESOURCE,
      sha256: createHash("sha256").update(poolText, "utf8").digest("hex"),
      importedItems: imported.length,
    },
    positions:
      "selectedPosition = 0-based position in the QB stored option order (BaselineQuestionMapper T8: [correct, ...distractors] Fisher-Yates-shuffled by java.util.Random seeded with the first 8 bytes, big-endian, of SHA-256(\"kpss-os:question-bank:v1:baseline-option-order:\" + legacyId)); null = blank",
    oracle:
      "independent TS oracle: the option order re-stated in TS, the selected option text compared with the pool `correct` text, per-subject counts, net = legacy services/exams-api/src/domain/net-calculator.ts calculateNet at scale 2",
    sectionOrder: "one section per QB subject wire value present in the attempt, sorted ordinally; net is a 2-fraction-digit string",
    gaps,
    attempts,
  };
}

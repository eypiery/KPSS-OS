/**
 * W3-N3 — export the Core curriculum (`subjects` / `topics`) of a LOCAL, disposable database as a deterministic JSON
 * snapshot (MIGRATION_ROADMAP §M13.2: the `legacy_topic_id -> curriculum_topic_id` map and node-for-node
 * reconciliation).
 *
 * Why: the real Core row ids (`subjects.id`, `topics.id`) are random `gen_random_uuid()` values that exist only inside
 * the database that was seeded. The Spring Curriculum Registry's shipped `LegacyCurriculumSource` therefore reports
 * them as `null`. This script reads them from a LOCAL database and writes a snapshot a Spring-side adapter
 * (`SnapshotLegacyCurriculumSource`, Wave 3 S4) can load to fill the legacy ids for local runs and to reconcile the
 * Core tree against the published CurriculumVersion.
 *
 * Safety:
 *  - LOCAL ONLY. `DATABASE_URL` must point at localhost / 127.0.0.0/8 / ::1 / *.localhost (or a unix socket). Any other
 *    host — a provider / Supabase / staging database — is REFUSED before a connection is opened. Real provider ids are an
 *    EXTERNAL item (they need governance approval and a cutover-time import), never something this script fetches.
 *  - READ ONLY. One `REPEATABLE READ READ ONLY` transaction, two SELECTs. Nothing is written to the database.
 *  - No dotenv: the URL is taken from the explicit environment only, so a provider URL in `.env.local` is never picked
 *    up by accident.
 *  - No fabrication. Core rows carry no keys; a row's canonical key is resolved by EXACT name from `@kpss/curriculum`
 *    (subject name; topic name within its subject). A row that does not resolve keeps `key: null` and is listed under
 *    `unresolved` — it is never guessed.
 *
 * Output (format `kpss-core-curriculum-snapshot/v1`), deterministic for a given database (no timestamp, stable order):
 *   {
 *     "format": "kpss-core-curriculum-snapshot/v1",
 *     "curriculumVersionMarker": "1.0",               // the @kpss/curriculum version the keys were resolved against
 *     "source": "core-local",
 *     "subjects": [ { "legacySubjectId", "key"|null, "name", "category", "examQuestionCount", "sortOrder",
 *                     "topics": [ { "legacyTopicId", "key"|null, "name", "sortOrder" } ] } ],
 *     "unresolved": { "subjects": [ "<name>" ], "topics": [ { "subject": "<name>", "name": "<name>" } ] }
 *   }
 * Subjects are ordered by (sortOrder, legacySubjectId); topics by (sortOrder, legacyTopicId) within their subject.
 *
 * Usage:  DATABASE_URL=postgres://postgres:postgres@127.0.0.1:54322/postgres \
 *           npx tsx scripts/export-curriculum-snapshot.ts --out <file.json>      (stdout when --out is omitted)
 */

import fs from "node:fs";
import path from "node:path";
import postgres from "postgres";
import { CANONICAL_SUBJECTS, CANONICAL_TOPICS, CURRICULUM_VERSION } from "../packages/curriculum/src/data/curriculum-data";

export const CURRICULUM_SNAPSHOT_FORMAT = "kpss-core-curriculum-snapshot/v1" as const;

export interface SnapshotTopic {
  legacyTopicId: string;
  key: string | null;
  name: string;
  sortOrder: number;
}

export interface SnapshotSubject {
  legacySubjectId: string;
  key: string | null;
  name: string;
  category: string;
  examQuestionCount: number;
  sortOrder: number;
  topics: SnapshotTopic[];
}

export interface CurriculumSnapshot {
  format: typeof CURRICULUM_SNAPSHOT_FORMAT;
  curriculumVersionMarker: string;
  source: "core-local";
  subjects: SnapshotSubject[];
  unresolved: { subjects: string[]; topics: { subject: string; name: string }[] };
}

export interface CoreSubjectRow {
  id: string;
  name: string;
  category: string;
  exam_question_count: number;
  sort_order: number;
}

export interface CoreTopicRow {
  id: string;
  subject_id: string;
  name: string;
  sort_order: number;
}

export class NonLocalDatabaseError extends Error {
  constructor(reason: string) {
    super(`export-curriculum-snapshot refuses to run: ${reason}. Only a LOCAL, disposable database is allowed.`);
    this.name = "NonLocalDatabaseError";
  }
}

const LOCAL_HOSTNAMES = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

function isLocalHostname(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (LOCAL_HOSTNAMES.has(host)) return true;
  if (host.endsWith(".localhost")) return true;
  return /^127\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.test(host) && host.split(".").every((part) => Number(part) <= 255);
}

/**
 * Accepts only a postgres URL whose every host is local. Throws {@link NonLocalDatabaseError} otherwise. Never echoes
 * the URL (it may carry a password).
 */
export function assertLocalDatabaseUrl(databaseUrl: string | undefined): void {
  if (!databaseUrl || !databaseUrl.trim()) throw new NonLocalDatabaseError("DATABASE_URL is not set");
  let url: URL;
  try {
    url = new URL(databaseUrl.trim());
  } catch {
    throw new NonLocalDatabaseError("DATABASE_URL is not a parseable URL");
  }
  if (url.protocol !== "postgres:" && url.protocol !== "postgresql:") {
    throw new NonLocalDatabaseError("DATABASE_URL is not a postgres:// URL");
  }
  // a `host` query parameter overrides the authority (libpq / postgres.js); a unix-socket directory is local
  const hostParams = url.searchParams.getAll("host");
  for (const hostParam of hostParams) {
    for (const host of hostParam.split(",")) {
      if (!(host.startsWith("/") || isLocalHostname(host.trim()))) {
        throw new NonLocalDatabaseError("DATABASE_URL names a non-local host");
      }
    }
  }
  if (url.hostname === "") {
    if (hostParams.length === 0) throw new NonLocalDatabaseError("DATABASE_URL names no host");
    return;
  }
  // multi-host authorities ("a:5432,b:5432") are refused outright: URL parsing would only see part of them
  if (url.host.includes(",") || !isLocalHostname(url.hostname)) {
    throw new NonLocalDatabaseError("DATABASE_URL names a non-local host");
  }
}

/** Pure: Core rows -> the deterministic snapshot. Throws on a topic whose subject is not in the subject rows. */
export function buildCurriculumSnapshot(subjectRows: readonly CoreSubjectRow[], topicRows: readonly CoreTopicRow[]): CurriculumSnapshot {
  const subjectKeyByName = new Map(CANONICAL_SUBJECTS.map((s) => [s.name, s.key]));
  const topicKeyBySubjectAndName = new Map(CANONICAL_TOPICS.map((t) => [`${t.subjectKey}\u0000${t.name}`, t.key]));
  const byOrderThenId = <T extends { sortOrder: number }>(id: (row: T) => string) => (a: T, b: T) =>
    a.sortOrder - b.sortOrder || (id(a) < id(b) ? -1 : id(a) > id(b) ? 1 : 0);

  const unresolved: CurriculumSnapshot["unresolved"] = { subjects: [], topics: [] };
  const subjects: SnapshotSubject[] = subjectRows.map((row) => {
    const key = subjectKeyByName.get(row.name) ?? null;
    if (key === null) unresolved.subjects.push(row.name);
    return {
      legacySubjectId: String(row.id),
      key,
      name: row.name,
      category: String(row.category),
      examQuestionCount: Number(row.exam_question_count),
      sortOrder: Number(row.sort_order),
      topics: [],
    };
  });
  const subjectById = new Map(subjects.map((s) => [s.legacySubjectId, s]));

  for (const row of topicRows) {
    const subject = subjectById.get(String(row.subject_id));
    if (!subject) throw new Error("a topic row references a subject that is not in the subject rows");
    const key = subject.key === null ? null : (topicKeyBySubjectAndName.get(`${subject.key}\u0000${row.name}`) ?? null);
    if (key === null) unresolved.topics.push({ subject: subject.name, name: row.name });
    subject.topics.push({ legacyTopicId: String(row.id), key, name: row.name, sortOrder: Number(row.sort_order) });
  }

  subjects.sort(byOrderThenId<SnapshotSubject>((s) => s.legacySubjectId));
  for (const subject of subjects) subject.topics.sort(byOrderThenId<SnapshotTopic>((t) => t.legacyTopicId));
  unresolved.subjects.sort();
  unresolved.topics.sort((a, b) => (a.subject + "\u0000" + a.name < b.subject + "\u0000" + b.name ? -1 : 1));

  return {
    format: CURRICULUM_SNAPSHOT_FORMAT,
    curriculumVersionMarker: CURRICULUM_VERSION,
    source: "core-local",
    subjects,
    unresolved,
  };
}

/** The two read-only SELECTs. `query` runs one statement and returns its rows (postgres.js / PGlite adapters). */
export const SELECT_CORE_SUBJECTS =
  "SELECT id::text AS id, name, category::text AS category, exam_question_count, sort_order FROM public.subjects ORDER BY sort_order, id";
export const SELECT_CORE_TOPICS =
  "SELECT id::text AS id, subject_id::text AS subject_id, name, sort_order FROM public.topics ORDER BY subject_id, sort_order, id";

export async function readCoreCurriculum(
  query: (text: string) => Promise<readonly Record<string, unknown>[]>,
): Promise<CurriculumSnapshot> {
  const subjectRows = (await query(SELECT_CORE_SUBJECTS)) as unknown as CoreSubjectRow[];
  const topicRows = (await query(SELECT_CORE_TOPICS)) as unknown as CoreTopicRow[];
  return buildCurriculumSnapshot(subjectRows, topicRows);
}

/** Stable serialization (2-space JSON + trailing newline). */
export function serializeCurriculumSnapshot(snapshot: CurriculumSnapshot): string {
  return `${JSON.stringify(snapshot, null, 2)}\n`;
}

async function main(argv: readonly string[]): Promise<void> {
  const outIndex = argv.indexOf("--out");
  const outFile = outIndex >= 0 ? argv[outIndex + 1] : undefined;
  if (outIndex >= 0 && !outFile) throw new Error("--out needs a file path");

  const databaseUrl = process.env.DATABASE_URL;
  assertLocalDatabaseUrl(databaseUrl); // before any connection is opened

  const sql = postgres(databaseUrl as string, { max: 1, prepare: false, onnotice: () => undefined });
  try {
    const snapshot = await sql.begin("isolation level repeatable read read only", (tx) =>
      readCoreCurriculum(async (text) => (await tx.unsafe(text)) as unknown as Record<string, unknown>[]),
    );
    const text = serializeCurriculumSnapshot(snapshot as CurriculumSnapshot);
    if (outFile) {
      fs.mkdirSync(path.dirname(path.resolve(outFile)), { recursive: true });
      fs.writeFileSync(outFile, text, "utf-8");
      const s = snapshot as CurriculumSnapshot;
      const topicCount = s.subjects.reduce((n, subject) => n + subject.topics.length, 0);
      console.error(
        `curriculum snapshot written: ${s.subjects.length} subjects, ${topicCount} topics, ` +
          `${s.unresolved.subjects.length + s.unresolved.topics.length} unresolved -> ${outFile}`,
      );
    } else {
      process.stdout.write(text);
    }
  } finally {
    await sql.end({ timeout: 1 });
  }
}

if (process.argv[1]?.replace(/\\/g, "/").endsWith("scripts/export-curriculum-snapshot.ts")) {
  main(process.argv.slice(2)).catch((err: unknown) => {
    console.error(err instanceof Error ? err.message : "export-curriculum-snapshot failed");
    process.exit(1);
  });
}

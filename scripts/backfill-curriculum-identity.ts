/**
 * @fileoverview CURRICULUM-IDENTITY-NORMALIZE-A — one-time curriculum identity backfill.
 *
 * Historical Progress rows (`study_sessions`, `wrong_answers`, `sr_items`,
 * `user_topic_progress`) and Analytics `insights` rows written before this
 * normalization carry environment-specific Core `subjects.id` / `topics.id`
 * UUIDs in their `subject_id` / `topic_id` columns. The runtime now stores and
 * expects canonical @kpss/curriculum string keys.
 *
 * Progress-owned data does NOT contain subject/topic NAMES, so it cannot
 * self-derive the UUID -> key mapping (Mission 5). The one-time input this tool
 * requires is a precomputed `{ "<coreUuid>": "<canonicalKey>" }` JSON map
 * (`--map <file>`), produced ONCE against the environment's Core taxonomy. This
 * keeps the Progress service codebase free of any Core DB reference — the boundary
 * is absolute, even for migration tooling.
 *
 * Generate the map (run against the Core / Supabase database, read-only):
 *
 *   SELECT jsonb_object_agg(x.id, x.key)
 *   FROM (
 *     SELECT s.id::text AS id,
 *            CASE lower(s.name)
 *              WHEN 'türkçe' THEN 'turkce'      WHEN 'matematik' THEN 'matematik'
 *              WHEN 'tarih' THEN 'tarih'        WHEN 'coğrafya' THEN 'cografya'
 *              WHEN 'vatandaşlık' THEN 'vatandaslik'
 *              WHEN 'güncel bilgiler' THEN 'guncel' WHEN 'güncel' THEN 'guncel'
 *            END AS key
 *     FROM subjects s
 *     UNION ALL
 *     SELECT t.id::text, cc.key
 *     FROM topics t JOIN subjects s ON s.id = t.subject_id
 *     JOIN <@kpss/curriculum topic table: (subject_key, name) -> key> cc
 *       ON cc.subject_name = s.name AND cc.topic_name = t.name
 *   ) x
 *   WHERE x.key IS NOT NULL;
 *
 * (The exact @kpss/curriculum name->key pairs are stable — see
 * `packages/curriculum/src/data/curriculum-data.ts`.)
 *
 * This is a migration-time tool. It is NEVER imported by service runtime code and
 * touches NO Core database. It is idempotent: only values that still look like a
 * UUID and resolve against the mapping are rewritten.
 *
 * After a clean pass it runs `VALIDATE CONSTRAINT` on the Progress `subject_id`
 * CHECK constraints (added `NOT VALID` by the migration).
 *
 * Exit codes: 0 = all rewritten / nothing to do; 3 = unresolved UUID rows remain
 * (reported, never silently dropped).
 */

import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import postgres from "postgres";
import { CANONICAL_TOPICS } from "@kpss/curriculum";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface CurriculumIdMaps {
  /** Core subject UUID -> canonical subject key */
  subjectKeyById: Map<string, string>;
  /** Core topic UUID -> canonical topic key */
  topicKeyById: Map<string, string>;
}

/** Build the maps from a precomputed `{ "<uuid>": "<key>" }` JSON file. */
export function buildMapsFromFile(filePath: string): CurriculumIdMaps {
  const raw = JSON.parse(readFileSync(filePath, "utf-8")) as Record<string, string>;
  const canonicalTopicKeys = new Set(CANONICAL_TOPICS.map((t) => t.key));
  const canonicalSubjectKeys = new Set(CANONICAL_TOPICS.map((t) => t.subjectKey));
  const subjectKeyById = new Map<string, string>();
  const topicKeyById = new Map<string, string>();
  for (const [uuid, key] of Object.entries(raw)) {
    if (canonicalTopicKeys.has(key)) topicKeyById.set(uuid, key);
    else if (canonicalSubjectKeys.has(key)) subjectKeyById.set(uuid, key);
  }
  return { subjectKeyById, topicKeyById };
}

interface ColumnTarget {
  table: string;
  column: "subject_id" | "topic_id";
  kind: "subject" | "topic";
}

const PROGRESS_TARGETS: ColumnTarget[] = [
  { table: "study_sessions", column: "subject_id", kind: "subject" },
  { table: "study_sessions", column: "topic_id", kind: "topic" },
  { table: "wrong_answers", column: "subject_id", kind: "subject" },
  { table: "wrong_answers", column: "topic_id", kind: "topic" },
  { table: "sr_items", column: "topic_id", kind: "topic" },
  { table: "user_topic_progress", column: "topic_id", kind: "topic" },
];

const ANALYTICS_TARGETS: ColumnTarget[] = [
  { table: "insights", column: "subject_id", kind: "subject" },
  { table: "insights", column: "topic_id", kind: "topic" },
];

export interface BackfillReport {
  rewritten: Record<string, number>;
  unresolved: Record<string, string[]>;
  totalRewritten: number;
  totalUnresolved: number;
}

// Only ever the fixed identifiers below — never user input — so string
// interpolation of table / column names is safe. A guard keeps it that way.
const SAFE_IDENT = /^[a-z_]+$/;

async function backfillTargets(
  sql: postgres.Sql,
  targets: ColumnTarget[],
  maps: CurriculumIdMaps,
  report: BackfillReport,
): Promise<void> {
  for (const t of targets) {
    if (!SAFE_IDENT.test(t.table) || !SAFE_IDENT.test(t.column)) {
      throw new Error(`backfill: refusing unsafe identifier ${t.table}.${t.column}`);
    }
    const map = t.kind === "subject" ? maps.subjectKeyById : maps.topicKeyById;
    const label = `${t.table}.${t.column}`;
    const col = t.column;
    const tbl = t.table;

    const distinct = (await sql.unsafe(
      `SELECT DISTINCT ${col} AS value FROM ${tbl} WHERE ${col} IS NOT NULL AND ${col} <> ''`,
    )) as unknown as { value: string }[];

    for (const { value } of distinct) {
      if (!UUID_RE.test(value)) continue; // already a canonical key (idempotent)
      const key = map.get(value);
      if (!key) {
        (report.unresolved[label] ??= []).push(value);
        report.totalUnresolved += 1;
        continue;
      }
      const updated = (await sql.unsafe(
        `UPDATE ${tbl} SET ${col} = $1 WHERE ${col} = $2 RETURNING 1`,
        [key, value],
      )) as unknown as unknown[];
      const n = Array.isArray(updated) ? updated.length : 0;
      report.rewritten[label] = (report.rewritten[label] ?? 0) + n;
      report.totalRewritten += n;
    }
  }
}

export async function runBackfill(opts: {
  progressSql: postgres.Sql;
  analyticsSql?: postgres.Sql;
  maps: CurriculumIdMaps;
}): Promise<BackfillReport> {
  const report: BackfillReport = { rewritten: {}, unresolved: {}, totalRewritten: 0, totalUnresolved: 0 };

  await backfillTargets(opts.progressSql, PROGRESS_TARGETS, opts.maps, report);
  if (opts.analyticsSql) {
    await backfillTargets(opts.analyticsSql, ANALYTICS_TARGETS, opts.maps, report);
  }

  // Promote the Progress subject_id CHECK constraints from NOT VALID to VALID
  // once every legacy row is a canonical key. Skipped if unresolved rows remain.
  if (report.totalUnresolved === 0) {
    for (const table of ["study_sessions", "wrong_answers"]) {
      await opts.progressSql.unsafe(
        `ALTER TABLE ${table} VALIDATE CONSTRAINT ${table}_subject_id_curriculum_key_check`,
      );
    }
  }

  return report;
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const mapFileIdx = args.indexOf("--map");
  const mapFile = mapFileIdx >= 0 ? args[mapFileIdx + 1] : undefined;

  if (!mapFile) {
    throw new Error(
      "backfill: --map <file.json> is required (a precomputed { \"<coreUuid>\": \"<canonicalKey>\" } map — see the file header for the generating query).",
    );
  }

  const progressUrl = process.env.PROGRESS_DATABASE_URL ?? process.env.TEST_PROGRESS_DATABASE_URL;
  if (!progressUrl) throw new Error("backfill: PROGRESS_DATABASE_URL is required.");
  const analyticsUrl = process.env.ANALYTICS_DATABASE_URL ?? process.env.TEST_ANALYTICS_DATABASE_URL;

  const progressSql = postgres(progressUrl, { max: 1, connect_timeout: 10, onnotice: () => {} });
  const analyticsSql = analyticsUrl
    ? postgres(analyticsUrl, { max: 1, connect_timeout: 10, onnotice: () => {} })
    : undefined;

  try {
    console.log(`[backfill] building UUID->key map from file ${mapFile}`);
    const maps = buildMapsFromFile(mapFile);
    console.log(
      `[backfill] mapped ${maps.subjectKeyById.size} subject UUIDs and ${maps.topicKeyById.size} topic UUIDs`,
    );

    const report = await runBackfill({ progressSql, analyticsSql, maps });
    console.log("[backfill] rewritten:", report.rewritten);
    if (report.totalUnresolved > 0) {
      console.error("[backfill] UNRESOLVED UUID rows remain — constraint NOT validated:", report.unresolved);
      process.exit(3);
    }
    console.log(`[backfill] done — ${report.totalRewritten} value(s) rewritten, CHECK constraints validated.`);
  } finally {
    await progressSql.end();
    if (analyticsSql) await analyticsSql.end();
  }
}

if (process.env.NODE_ENV !== "test" && process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error("[backfill] failed:", err);
    process.exit(1);
  });
}

/**
 * W3-N3 — `scripts/export-curriculum-snapshot.ts`: LOCAL-only, read-only, deterministic export of the Core
 * `subjects` / `topics` tree with the real row ids, for the Spring `SnapshotLegacyCurriculumSource` (Wave 3 S4).
 *
 * The database is an embedded PGlite with EVERY Core migration applied (the real schema, not a hand-written copy) and
 * the seed's own subject list plus the canonical topic list inserted — synthetic, disposable data only.
 */

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CANONICAL_TOPICS } from "../../packages/curriculum/src/data/curriculum-data";
import { SUBJECTS_SEED } from "../db/seed/subjects-seed";
import {
  CURRICULUM_SNAPSHOT_FORMAT,
  NonLocalDatabaseError,
  assertLocalDatabaseUrl,
  buildCurriculumSnapshot,
  readCoreCurriculum,
  serializeCurriculumSnapshot,
} from "../../scripts/export-curriculum-snapshot";

const ROOT = path.resolve(__dirname, "../..");

async function applyCoreMigrations(db: PGlite): Promise<void> {
  await db.exec(`
    DO $$ BEGIN CREATE ROLE authenticated; EXCEPTION WHEN OTHERS THEN NULL; END $$;
    DO $$ BEGIN CREATE ROLE anon; EXCEPTION WHEN OTHERS THEN NULL; END $$;
    DO $$ BEGIN CREATE ROLE service_role; EXCEPTION WHEN OTHERS THEN NULL; END $$;
    CREATE SCHEMA IF NOT EXISTS auth;
    CREATE TABLE IF NOT EXISTS auth.users (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), email text, created_at timestamptz DEFAULT now());
    CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid AS $$ SELECT '00000000-0000-0000-0000-000000000000'::uuid; $$ LANGUAGE sql STABLE;
    CREATE SCHEMA IF NOT EXISTS storage;
    CREATE TABLE IF NOT EXISTS storage.buckets (id text PRIMARY KEY, name text NOT NULL, public boolean DEFAULT false,
      file_size_limit bigint, allowed_mime_types text[], created_at timestamptz DEFAULT now(), updated_at timestamptz DEFAULT now());
    CREATE OR REPLACE FUNCTION storage.foldername(name text) RETURNS text[] AS $$ SELECT string_to_array(name, '/'); $$ LANGUAGE sql IMMUTABLE;
    CREATE TABLE IF NOT EXISTS storage.objects (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), bucket_id text REFERENCES storage.buckets(id),
      name text NOT NULL, owner uuid, created_at timestamptz DEFAULT now(), updated_at timestamptz DEFAULT now(),
      last_accessed_at timestamptz DEFAULT now(), metadata jsonb);
  `);
  const dir = path.join(ROOT, "src/db/migrations");
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
    for (const statement of fs.readFileSync(path.join(dir, file), "utf-8").split("--> statement-breakpoint")) {
      if (statement.trim()) await db.exec(statement.trim());
    }
  }
}

let db: PGlite;
const query = async (text: string) => (await db.query<Record<string, unknown>>(text)).rows;

beforeAll(async () => {
  db = new PGlite();
  await applyCoreMigrations(db);
  // seed: the seed's subjects (reverse insertion order: the export must not depend on it)
  for (const s of [...SUBJECTS_SEED].reverse()) {
    await db.query("INSERT INTO public.subjects (name, category, exam_question_count, color, sort_order) VALUES ($1, $2, $3, $4, $5)", [
      s.name,
      s.category,
      s.examQuestionCount,
      s.color,
      s.sortOrder,
    ]);
  }
  const subjectIdByName = new Map((await query("SELECT id::text AS id, name FROM public.subjects")).map((r) => [String(r.name), String(r.id)]));
  const nameByKey = new Map(SUBJECTS_SEED.map((s, i) => [["turkce", "matematik", "tarih", "cografya", "vatandaslik", "guncel"][i], s.name]));
  for (const t of [...CANONICAL_TOPICS].reverse()) {
    await db.query("INSERT INTO public.topics (subject_id, name, sort_order) VALUES ($1, $2, $3)", [
      subjectIdByName.get(nameByKey.get(t.subjectKey) ?? ""),
      t.name,
      t.sortOrder,
    ]);
  }
  // one Core-only topic that has no canonical counterpart (must be exported, keyed null, listed as unresolved)
  await db.query("INSERT INTO public.topics (subject_id, name, sort_order) VALUES ($1, $2, $3)", [
    subjectIdByName.get("Tarih"),
    "Yerel Ek Konu",
    99,
  ]);
}, 120_000);

afterAll(async () => {
  await db?.close();
});

describe("W3-N3 export-curriculum-snapshot — local-only guard", () => {
  it.each([
    "postgres://postgres:postgres@localhost:5432/postgres",
    "postgresql://u:p@127.0.0.1:54322/postgres",
    "postgres://u:p@127.10.0.3/db",
    "postgres://u:p@[::1]:5432/db",
    "postgres://u:p@db.localhost:5432/db",
    "postgres:///db?host=/var/run/postgresql",
  ])("accepts a local URL (%#)", (url) => {
    expect(() => assertLocalDatabaseUrl(url)).not.toThrow();
  });

  it.each([
    undefined,
    "",
    "not a url",
    "mysql://u:p@localhost/db",
    "postgres://u:p@db.abcdefgh.supabase.co:5432/postgres",
    "postgres://u:p@aws-0-eu-central-1.pooler.supabase.com:6543/postgres",
    "postgres://u:p@10.0.0.5:5432/db",
    "postgres://u:p@localhost.evil.example:5432/db",
    "postgres://u:p@127.0.0.1.nip.io:5432/db",
    "postgres://u:p@localhost:5432/db?host=db.example.com",
    "postgres://u:p@localhost:5432,db.example.com:5432/db",
    "postgres:///db",
  ])("refuses a missing / non-local URL (%#)", (url) => {
    expect(() => assertLocalDatabaseUrl(url)).toThrow(NonLocalDatabaseError);
  });

  it("never echoes the URL (it may carry a password)", () => {
    try {
      assertLocalDatabaseUrl("postgres://admin:SuperSecret123@db.example.com:5432/postgres");
      expect.unreachable();
    } catch (err) {
      expect((err as Error).message).not.toContain("SuperSecret123");
      expect((err as Error).message).not.toContain("db.example.com");
    }
  });

  it("the CLI refuses a provider DATABASE_URL before opening any connection", () => {
    let stderr = "";
    let status = 0;
    try {
      execFileSync(process.execPath, [path.join(ROOT, "node_modules/tsx/dist/cli.mjs"), "scripts/export-curriculum-snapshot.ts"], {
        cwd: ROOT,
        env: { ...process.env, DATABASE_URL: "postgres://u:p@db.abcdefgh.supabase.co:5432/postgres" },
        stdio: ["ignore", "pipe", "pipe"],
        timeout: 60_000,
      });
    } catch (err) {
      const e = err as { status?: number; stderr?: Buffer };
      status = e.status ?? -1;
      stderr = e.stderr?.toString() ?? "";
    }
    expect(status).toBe(1);
    expect(stderr).toContain("refuses to run");
    expect(stderr).not.toContain("supabase.co");
  }, 90_000);
});

describe("W3-N3 export-curriculum-snapshot — content", () => {
  it("exports every Core subject and topic with its real row id, resolving keys by exact name only", async () => {
    const snapshot = await readCoreCurriculum(query);
    expect(snapshot.format).toBe(CURRICULUM_SNAPSHOT_FORMAT);
    expect(snapshot.curriculumVersionMarker).toBe("1.0");
    expect(snapshot.source).toBe("core-local");
    expect(snapshot.subjects.map((s) => s.key)).toEqual(["turkce", "matematik", "tarih", "cografya", "vatandaslik", "guncel"]);
    expect(snapshot.subjects.map((s) => [s.category, s.examQuestionCount, s.sortOrder])).toEqual(
      SUBJECTS_SEED.map((s) => [s.category, s.examQuestionCount, s.sortOrder]),
    );

    const dbSubjectIds = new Set((await query("SELECT id::text AS id FROM public.subjects")).map((r) => String(r.id)));
    const dbTopicIds = new Set((await query("SELECT id::text AS id FROM public.topics")).map((r) => String(r.id)));
    expect(new Set(snapshot.subjects.map((s) => s.legacySubjectId))).toEqual(dbSubjectIds);
    const exportedTopics = snapshot.subjects.flatMap((s) => s.topics);
    expect(new Set(exportedTopics.map((t) => t.legacyTopicId))).toEqual(dbTopicIds);
    expect(exportedTopics).toHaveLength(CANONICAL_TOPICS.length + 1);

    // every canonical topic resolved to its key, in canonical order within its subject
    for (const subject of snapshot.subjects) {
      const canonical = CANONICAL_TOPICS.filter((t) => t.subjectKey === subject.key).map((t) => t.key);
      expect(subject.topics.filter((t) => t.key !== null).map((t) => t.key)).toEqual(canonical);
    }
    // the Core-only topic is exported, keyed null and reported — never guessed
    const tarih = snapshot.subjects.find((s) => s.key === "tarih");
    expect(tarih?.topics.at(-1)).toMatchObject({ key: null, name: "Yerel Ek Konu", sortOrder: 99 });
    expect(snapshot.unresolved).toEqual({ subjects: [], topics: [{ subject: "Tarih", name: "Yerel Ek Konu" }] });
  });

  it("is deterministic and independent of row order", async () => {
    const a = serializeCurriculumSnapshot(await readCoreCurriculum(query));
    const b = serializeCurriculumSnapshot(await readCoreCurriculum(query));
    expect(a).toBe(b);
    const subjects = (await query("SELECT id::text AS id, name, category::text AS category, exam_question_count, sort_order FROM public.subjects")) as never;
    const topics = (await query("SELECT id::text AS id, subject_id::text AS subject_id, name, sort_order FROM public.topics ORDER BY random()")) as never;
    expect(serializeCurriculumSnapshot(buildCurriculumSnapshot(subjects, topics))).toBe(a);
    expect(a.endsWith("}\n")).toBe(true);
  });

  it("an unknown subject name stays unresolved together with all its topics", () => {
    const snapshot = buildCurriculumSnapshot(
      [{ id: "00000000-0000-4000-8000-000000000001", name: "Geometri", category: "gy", exam_question_count: 5, sort_order: 7 }],
      [{ id: "00000000-0000-4000-8000-000000000002", subject_id: "00000000-0000-4000-8000-000000000001", name: "Üçgenler", sort_order: 1 }],
    );
    expect(snapshot.subjects[0]).toMatchObject({ key: null, topics: [{ key: null, name: "Üçgenler" }] });
    expect(snapshot.unresolved).toEqual({ subjects: ["Geometri"], topics: [{ subject: "Geometri", name: "Üçgenler" }] });
  });

  it("fails closed on a topic that points at a subject the export did not see", () => {
    expect(() =>
      buildCurriculumSnapshot([], [{ id: "00000000-0000-4000-8000-000000000002", subject_id: "00000000-0000-4000-8000-000000000009", name: "x", sort_order: 1 }]),
    ).toThrow(/not in the subject rows/);
  });

  it("only ever SELECTs", () => {
    const source = fs.readFileSync(path.join(ROOT, "scripts/export-curriculum-snapshot.ts"), "utf-8");
    expect(source).toMatch(/read only/);
    expect(source).not.toMatch(/\b(INSERT\s+INTO|UPDATE\s+public|DELETE\s+FROM|TRUNCATE)\b/);
    expect(source).not.toMatch(/from\s+["']dotenv["']/);
  });
});

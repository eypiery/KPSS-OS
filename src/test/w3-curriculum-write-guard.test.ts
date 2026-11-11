/**
 * W3-N5 — the Core curriculum tables (`subjects`, `topics`) are written ONLY by `src/db/seed/**`.
 *
 * The guard lives in `scripts/check-core-runtime-boundaries.ts` (`auditCurriculumTableWrites`, wired into
 * `checkCoreRuntimeBoundaries`, category CORE_CURRICULUM_WRITE). These tests prove it (a) accepts the repository as it
 * is, (b) catches every write shape it claims to catch, (c) does not flag reads or look-alike tables, and (d) fails the
 * whole boundary check when a violation is planted in a real (temporary) project tree.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  CORE_CURRICULUM_TABLES,
  CORE_CURRICULUM_WRITER_PREFIX,
  auditCurriculumTableWrites,
  checkCoreRuntimeBoundaries,
} from "../../scripts/check-core-runtime-boundaries";

const ROOT = path.resolve(__dirname, "../..");

describe("W3-N5 Core curriculum write guard", () => {
  it("pins the protected tables and the single writer prefix", () => {
    expect([...CORE_CURRICULUM_TABLES]).toEqual(["subjects", "topics"]);
    expect(CORE_CURRICULUM_WRITER_PREFIX).toBe("src/db/seed/");
  });

  it("allows the seed writers that exist today", () => {
    for (const file of ["src/db/seed/index.ts", "src/db/seed/program.ts"]) {
      const content = fs.readFileSync(path.join(ROOT, file), "utf-8");
      expect(content).toMatch(/\.insert\((subjects|topics)\)/); // the seed really writes — the allowance is not vacuous
      expect(auditCurriculumTableWrites(file, content)).toEqual([]);
    }
  });

  it("flags the very same seed write when it appears outside src/db/seed/", () => {
    const content = fs.readFileSync(path.join(ROOT, "src/db/seed/program.ts"), "utf-8");
    const violations = auditCurriculumTableWrites("src/application/curriculum-writer.ts", content);
    expect(violations.map((v) => v.table)).toContain("topics");
  });

  it("catches drizzle insert / update / delete, including an aliased import", () => {
    const content = [
      'import { subjects, topics as t } from "@/db/schema";',
      "export async function f(db: Db) {",
      "  await db.insert(subjects).values({});",
      "  await db.update(t).set({ name: 'x' });",
      "  await db.delete(subjects);",
      "}",
    ].join("\n");
    const violations = auditCurriculumTableWrites("src/lib/x.ts", content);
    expect(violations.map((v) => `${v.table}:${v.detail.split(" ")[1]}`)).toEqual([
      "subjects:.insert(subjects)",
      "topics:.update(t)",
      "subjects:.delete(subjects)",
    ]);
    expect(violations.every((v) => v.category === "CORE_CURRICULUM_WRITE")).toBe(true);
  });

  it("catches raw SQL writes in tagged templates, plain strings and templates with substitutions", () => {
    const content = [
      "export async function f(sql: Db, id: string) {",
      "  await sql`INSERT INTO topics (id) VALUES (${id})`;",
      "  await sql`update public.subjects set name = ${id}`;",
      '  await sql.unsafe("DELETE FROM \\"public\\".\\"topics\\" WHERE id = $1", [id]);',
      "  await sql.unsafe(`TRUNCATE TABLE subjects`);",
      "}",
    ].join("\n");
    const tables = auditCurriculumTableWrites("services/x-api/src/repo.ts", content).map((v) => v.table);
    expect(tables).toEqual(["topics", "subjects", "topics", "subjects"]);
  });

  it("catches drizzle writes through a namespace import of the schema module", () => {
    const content = [
      'import * as schema from "@/db/schema";',
      "export async function f(db: Db) {",
      "  await db.update(schema.topics).set({ name: 'x' });",
      "  await db.insert(schema.subjects).values({});",
      '  await db.delete(schema["topics"]);',
      "  await db.update((schema.subjects as Table)).set({});",
      "}",
    ].join("\n");
    const violations = auditCurriculumTableWrites("src/lib/ns.ts", content);
    expect(violations.map((v) => v.table)).toEqual(["topics", "subjects", "topics", "subjects"]);
    expect(violations[0].detail).toContain(".update(schema.topics)");
  });

  it("catches raw SQL that interpolates the drizzle table object instead of spelling its name", () => {
    const content = [
      'import { topics, subjects as s } from "@/db/schema";',
      'import * as schema from "../db/schema";',
      "export async function f(db: Db, id: string) {",
      "  await db.execute(sql`UPDATE ${topics} SET name = 'x' WHERE id = ${id}`);",
      "  await db.execute(sql`delete from ${s} where id = ${id}`);",
      "  await db.execute(sql`INSERT INTO ${schema.topics} (id) VALUES (${id})`);",
      "  await db.execute(sql`TRUNCATE TABLE ${schema.subjects}`);",
      "}",
    ].join("\n");
    const tables = auditCurriculumTableWrites("services/x-api/src/raw.ts", content).map((v) => v.table);
    expect(tables).toEqual(["topics", "subjects", "topics", "subjects"]);
  });

  it("does not flag interpolated reads, other tables or non-schema namespaces", () => {
    const content = [
      'import { topics, userTopicProgress } from "@/db/schema";',
      'import * as schema from "@/db/schema";',
      'import * as other from "@/lib/fixtures";',
      "export async function f(db: Db, id: string) {",
      "  await db.execute(sql`SELECT * FROM ${topics} WHERE id = ${id}`);",
      "  await db.execute(sql`UPDATE ${userTopicProgress} SET x = 1 FROM ${schema.topics} WHERE id = ${id}`);",
      "  await db.update(schema.userTopicProgress).set({});",
      "  await db.update(other.topics).set({});",
      "  await db.execute(sql`UPDATE ${other.topics} SET x = 1`);",
      "}",
    ].join("\n");
    expect(auditCurriculumTableWrites("src/lib/reads.ts", content)).toEqual([]);
  });

  it("does not flag reads, look-alike tables or unrelated identifiers", () => {
    const content = [
      'import { subjects, topics } from "@/db/schema";',
      "export async function f(db: Db, sql: Db, store: Db) {",
      "  await db.select().from(subjects).innerJoin(topics, undefined);",
      "  await sql`SELECT * FROM topics WHERE subject_id = ${1}`;",
      "  await sql`UPDATE user_topic_progress SET x = 1`;",
      "  await sql`INSERT INTO topics_archive (id) VALUES (1)`;",
      "  await sql`DELETE FROM topic_notes WHERE id = 1`;",
      "  const other = { topics: [] };",
      "  store.insert(other.topics);",
      "}",
    ].join("\n");
    expect(auditCurriculumTableWrites("src/lib/y.ts", content)).toEqual([]);
  });

  it("does not treat a local variable named like the table as the Core table", () => {
    const content = "export function f(db: Db, topics: Db) { return db.insert(topics); }";
    expect(auditCurriculumTableWrites("src/lib/z.ts", content)).toEqual([]);
  });

  it("fails the whole boundary check when a write is planted in a project tree, and passes without it", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "kpss-w3n5-"));
    try {
      fs.mkdirSync(path.join(tmp, "src/db/seed"), { recursive: true });
      fs.mkdirSync(path.join(tmp, "src/lib"), { recursive: true });
      fs.writeFileSync(
        path.join(tmp, "src/db/seed/index.ts"),
        'import { subjects } from "../schema/legacy";\nexport const run = (db: Db) => db.insert(subjects).values([]);\n',
      );
      fs.writeFileSync(path.join(tmp, "src/lib/ok.ts"), "export const ok = 1;\n");
      const clean = checkCoreRuntimeBoundaries(tmp);
      expect(clean.unexpectedViolations.filter((v) => v.category === "CORE_CURRICULUM_WRITE")).toEqual([]);

      fs.writeFileSync(
        path.join(tmp, "src/lib/curriculum-admin.ts"),
        "export const rename = (sql: Db, id: string) => sql`UPDATE topics SET name = 'x' WHERE id = ${id}`;\n",
      );
      const dirty = checkCoreRuntimeBoundaries(tmp);
      const found = dirty.unexpectedViolations.filter((v) => v.category === "CORE_CURRICULUM_WRITE");
      expect(found).toHaveLength(1);
      expect(found[0].file).toBe("src/lib/curriculum-admin.ts");
      expect(found[0].domain).toBe("curriculum-registry");
      expect(dirty.passed).toBe(false);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});

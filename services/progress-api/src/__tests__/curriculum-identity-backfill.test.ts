/**
 * CURRICULUM-IDENTITY-NORMALIZE-A — the one-time UUID -> canonical-key backfill.
 * Proves: (1) legacy Core-UUID rows are rewritten to canonical @kpss/curriculum
 * keys from the supplied mapping, (2) the pass is idempotent, (3) rows that do
 * not resolve are reported (never silently dropped) and block CHECK validation,
 * (4) once clean, the `NOT VALID` subject CHECK constraints validate.
 */

import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it } from "vitest";
import type postgres from "postgres";
import { createTestProgressDatabase } from "./test-pg-helper.js";
import { runBackfill, type CurriculumIdMaps } from "../../../../scripts/backfill-curriculum-identity.js";

const USER = randomUUID();
const CORE_MATH = randomUUID();
const CORE_TR = randomUUID();
const CORE_TOPIC_TEMEL = randomUUID();
const CORE_TOPIC_PARAGRAF = randomUUID();
const CORE_TOPIC_ORPHAN = randomUUID();

const maps: CurriculumIdMaps = {
  subjectKeyById: new Map([
    [CORE_MATH, "matematik"],
    [CORE_TR, "turkce"],
  ]),
  topicKeyById: new Map([
    [CORE_TOPIC_TEMEL, "temel-kavramlar"],
    [CORE_TOPIC_PARAGRAF, "paragraf"],
  ]),
};

let db: Awaited<ReturnType<typeof createTestProgressDatabase>>;
let sql: postgres.Sql;

beforeAll(async () => {
  db = await createTestProgressDatabase();
  sql = db.sql;

  // Simulate rows that predate the CHECK constraint: drop it, seed Core-UUID
  // rows, re-add it NOT VALID (exactly the production migration ordering).
  for (const table of ["study_sessions", "wrong_answers"]) {
    await sql.unsafe(`ALTER TABLE ${table} DROP CONSTRAINT IF EXISTS ${table}_subject_id_curriculum_key_check`);
  }

  await sql`
    INSERT INTO study_sessions (user_id, date, subject_id, topic_id, question_count, correct, wrong, blank)
    VALUES
      (${USER}::uuid, CURRENT_DATE, ${CORE_MATH}, ${CORE_TOPIC_TEMEL}, 10, 8, 2, 0),
      (${USER}::uuid, CURRENT_DATE, ${CORE_TR}, ${CORE_TOPIC_PARAGRAF}, 5, 5, 0, 0)
  `;
  await sql`
    INSERT INTO wrong_answers (user_id, subject_id, topic_id, mistake_reason, correct_reasoning)
    VALUES (${USER}::uuid, ${CORE_MATH}, ${CORE_TOPIC_ORPHAN}, 'dikkat_hatasi', 'x')
  `;
  await sql`
    INSERT INTO sr_items (user_id, ref_type, topic_id, next_review_date)
    VALUES (${USER}::uuid, 'konu', ${CORE_TOPIC_TEMEL}, CURRENT_DATE)
  `;
  await sql`
    INSERT INTO user_topic_progress (user_id, topic_id, mastery_score)
    VALUES (${USER}::uuid, ${CORE_TOPIC_PARAGRAF}, 40)
  `;

  for (const table of ["study_sessions", "wrong_answers"]) {
    await sql.unsafe(
      `ALTER TABLE ${table} ADD CONSTRAINT ${table}_subject_id_curriculum_key_check ` +
        `CHECK (subject_id IS NULL OR subject_id IN ('turkce','matematik','tarih','cografya','vatandaslik','guncel')) NOT VALID`,
    );
  }
});

afterAll(async () => {
  await db.close();
});

it("rewrites resolvable Core-UUID rows to canonical keys and reports the orphan", async () => {
  const report = await runBackfill({ progressSql: sql, maps });

  expect(report.rewritten["study_sessions.subject_id"]).toBe(2);
  expect(report.rewritten["study_sessions.topic_id"]).toBe(2);
  expect(report.rewritten["sr_items.topic_id"]).toBe(1);
  expect(report.rewritten["user_topic_progress.topic_id"]).toBe(1);
  // wrong_answers.subject_id resolves (matematik); its topic_id is an orphan
  expect(report.rewritten["wrong_answers.subject_id"]).toBe(1);
  expect(report.unresolved["wrong_answers.topic_id"]).toEqual([CORE_TOPIC_ORPHAN]);
  expect(report.totalUnresolved).toBe(1);

  const sessions = await sql<{ subject_id: string; topic_id: string }[]>`
    SELECT subject_id, topic_id FROM study_sessions WHERE user_id = ${USER}::uuid ORDER BY question_count DESC
  `;
  expect(sessions).toEqual([
    { subject_id: "matematik", topic_id: "temel-kavramlar" },
    { subject_id: "turkce", topic_id: "paragraf" },
  ]);
});

it("is idempotent — a second pass rewrites nothing", async () => {
  const report = await runBackfill({ progressSql: sql, maps });
  expect(report.totalRewritten).toBe(0);
});

it("leaves the subject CHECK unvalidated while an unresolved row remains, then validates once fixed", async () => {
  // orphan still present -> VALIDATE must not have run; a bad subject write is
  // still rejected (NOT VALID enforces new rows) but the constraint is not VALID.
  const [{ convalidated }] = await sql<{ convalidated: boolean }[]>`
    SELECT convalidated FROM pg_constraint WHERE conname = 'wrong_answers_subject_id_curriculum_key_check'
  `;
  expect(convalidated).toBe(false);

  // Resolve the orphan by hand (simulating a corrected mapping) and re-run.
  await sql`UPDATE wrong_answers SET topic_id = 'paragraf' WHERE topic_id = ${CORE_TOPIC_ORPHAN}`;
  const report = await runBackfill({ progressSql: sql, maps });
  expect(report.totalUnresolved).toBe(0);

  for (const name of [
    "study_sessions_subject_id_curriculum_key_check",
    "wrong_answers_subject_id_curriculum_key_check",
  ]) {
    const [{ convalidated: ok }] = await sql<{ convalidated: boolean }[]>`
      SELECT convalidated FROM pg_constraint WHERE conname = ${name}
    `;
    expect(ok, `${name} should be VALID after a clean backfill`).toBe(true);
  }
});

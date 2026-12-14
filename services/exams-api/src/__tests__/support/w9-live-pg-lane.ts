/**
 * W9-B — the Wave 9 test support of exams-api for the historical-results-baseline route (WAVE9_EXECUTION_BRIEF T11,
 * §4 "W9-B"): the live PostgreSQL 17 lane, a PGlite factory that ignores the shell's live-PG variables, the app harness
 * with the synthetic service credentials, and the seeding of W9-C's baseline dataset through the REAL routes.
 *
 *   W9_LIVE_PG_REQUIRED=1 W9_EXAMS_LIVE_PG_URL=<PG17 admin URL that may CREATE DATABASE> npx vitest run <file>
 *
 * - `W9_LIVE_PG_REQUIRED` unset → live callers SKIP their describe (`describe.skipIf(!W9_LIVE_PG_REQUIRED)`); that skip
 *   is evidence of nothing.
 * - `W9_LIVE_PG_REQUIRED=1` → a missing URL, an unreachable server or a server older than 17 FAILS (throws in the
 *   caller's `beforeAll`). Never a skip, never a PGlite fallback.
 * - Every live call creates its OWN scratch database (the Exams migrations applied) and `drop()` removes it.
 *
 * The dataset (`seedW9BaselineDataset`) is W9-L's seed (`fixtures/w9-legacy-seed.v1.json`: one `PUT /v1/exams/import`
 * per user, then the deletion script) plus the synthetic users of W9-C's pages golden that are not in that seed, each
 * imported with exactly the golden's values. No `POST /v1/exams`, so every id and timestamp is fixed. The two variable
 * names are the only ones this lane reads; they do not end in `DATABASE_URL` and this file sits under `__tests__/`.
 */

import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import postgres, { type Sql } from "postgres";
import { HEADER_REQUEST_ID, type GetHistoricalResultsBaselineResponseV1, type HistoricalBaselineUserV1 } from "@kpss/contracts";
import { TestTokenVerifier, createServiceAuthHeaders } from "@kpss/service-core";
import { createExamsApp, type ExamsAppInstance } from "../../app.js";
import { runExamsMigrations } from "../../db/migrate.js";
import { createTestExamsDatabase } from "../test-pg-helper.js";

export const W9_LIVE_PG_REQUIRED = process.env.W9_LIVE_PG_REQUIRED === "1";
export const W9_EXAMS_LIVE_PG_URL = process.env.W9_EXAMS_LIVE_PG_URL;

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../..");
export const W9B_SEED_PATH = "services/exams-api/src/__tests__/fixtures/w9-legacy-seed.v1.json";
export const W9B_HASHES_PATH = "services/exams-api/src/__tests__/fixtures/w9-historical-record-hashes.v1.json";
export const W9B_PAGES_GOLDEN_PATH = "contracts/conformance/assessment.get-historical-results-baseline.pages.v1.golden.json";

/** Synthetic Stage-1 credentials (EXAMS_SERVICE_AUTH_CALLERS_JSON of the test app). */
export const W9B_CRED = {
  "platform-assessment": "synthetic-w9b-platform-assessment-to-exams-credential",
  "platform-preparation": "synthetic-w9b-platform-preparation-to-exams-credential",
  "read-api": "synthetic-w9b-read-api-to-exams-credential",
  core: "synthetic-w9b-core-to-exams-credential",
} as const;
export type W9BServiceCaller = keyof typeof W9B_CRED;
export const W9B_LEGACY_SECRET = "synthetic-w9b-exams-legacy-secret";

export function readW9BJson<T>(rel: string): T {
  return JSON.parse(readFileSync(path.join(REPO_ROOT, rel), "utf8")) as T;
}

export interface W9BPagesGolden {
  limit: number;
  pages: Array<{ request: { afterUserId?: string; limit: number }; response: GetHistoricalResultsBaselineResponseV1 }>;
  recordHashes: Array<{ id: string; userId: string; sha256: string }>;
}

interface SeedExamRow {
  id: string;
  [k: string]: unknown;
}
interface SeedUser {
  userId: string;
  import: { exams: SeedExamRow[]; examSubjectResults: unknown[]; examTopicResults: unknown[] } | null;
}
interface Seed {
  users: SeedUser[];
  deletions: Array<{ userId: string; examId: string }>;
}

// --------------------------------------------------------------------------------------------------------- engines

/** A PGlite Exams database whatever the shell exports (the live-PG variables are hidden for the one factory call). */
export async function createW9BPgliteDatabase(): Promise<{ sql: Sql; close: () => Promise<void> }> {
  const saved = { TEST_EXAMS_DATABASE_URL: process.env.TEST_EXAMS_DATABASE_URL, EXAMS_DATABASE_URL: process.env.EXAMS_DATABASE_URL };
  delete process.env.TEST_EXAMS_DATABASE_URL;
  delete process.env.EXAMS_DATABASE_URL;
  try {
    const db = await createTestExamsDatabase();
    if (db.engine !== "pglite-pg16") {
      await db.close();
      throw new Error("w9-b: expected the embedded PGlite engine");
    }
    return { sql: db.sql, close: db.close };
  } finally {
    for (const [k, v] of Object.entries(saved)) if (v !== undefined) process.env[k] = v;
  }
}

export interface ExamsScratchDatabase {
  readonly name: string;
  /** A pool on the scratch database with the Exams schema applied. */
  readonly sql: Sql;
  /** Opens one more independent pool on the same scratch database (for concurrent-writer proofs). */
  connect(poolMax?: number): Sql;
  /** Ends every pool this helper opened and drops the scratch database. */
  drop(): Promise<void>;
}

/** Creates a scratch database on the live PG17 lane with the Exams migrations. Fails (never skips) when unusable. */
export async function createExamsScratchDatabase(prefix = "w9_exams", poolMax = 10): Promise<ExamsScratchDatabase> {
  if (!W9_EXAMS_LIVE_PG_URL) throw new Error("W9_LIVE_PG_REQUIRED=1 but W9_EXAMS_LIVE_PG_URL is not set");
  if (!/^[a-z][a-z0-9_]{0,40}$/.test(prefix)) throw new Error(`invalid scratch database prefix: ${prefix}`);
  const admin = postgres(W9_EXAMS_LIVE_PG_URL, { max: 1, onnotice: () => undefined, connect_timeout: 10 });
  const name = `${prefix}_${randomBytes(4).toString("hex")}`;
  try {
    const [{ version }] = await admin<{ version: string }[]>`SELECT current_setting('server_version') AS version`;
    if (!(Number(version.split(".")[0]) >= 17)) throw new Error(`W9 live-PG lane needs PostgreSQL >= 17, got ${version}`);
    await admin.unsafe(`CREATE DATABASE ${name}`);
  } catch (err) {
    await admin.end({ timeout: 2 });
    throw err;
  }
  const u = new URL(W9_EXAMS_LIVE_PG_URL);
  u.pathname = `/${name}`;
  const pools: Sql[] = [];
  const connect = (max = poolMax): Sql => {
    const pool = postgres(u.toString(), { max, onnotice: () => undefined, connect_timeout: 10 });
    pools.push(pool);
    return pool;
  };
  const sql = connect(poolMax);
  try {
    await runExamsMigrations(sql);
  } catch (err) {
    await sql.end({ timeout: 2 });
    await admin.unsafe(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
    await admin.end({ timeout: 2 });
    throw err;
  }
  return {
    name,
    sql,
    connect,
    async drop() {
      await Promise.allSettled(pools.map((p) => p.end({ timeout: 5 })));
      try {
        await admin.unsafe(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
      } finally {
        await admin.end({ timeout: 2 });
      }
    },
  };
}

// --------------------------------------------------------------------------------------------------------- app harness

export interface W9BHarness {
  app: ExamsAppInstance;
  base: string;
  /** `caller`: `user:<uuid>` (Bearer token), `service:<id>` (Stage-1 pair), `legacy` (Stage-0 secret) or `none`. */
  send(method: string, urlPath: string, caller: string, body?: unknown): Promise<{ status: number; body: unknown }>;
  close(): Promise<void>;
}

const userToken = (userId: string) => `w9b-token-${userId}`;

/** Boots exams-api on `sql` (PostgreSQL repository) with the synthetic credentials; every seed / golden user may sign in. */
export async function startW9BHarness(sql: Sql, userIds: readonly string[]): Promise<W9BHarness> {
  const verifier = new TestTokenVerifier();
  userIds.forEach((id, i) => verifier.registerMockToken(userToken(id), { sub: id, email: `w9b-${i + 1}@kpss.test`, role: "authenticated" }));
  const app = createExamsApp({
    config: {
      port: 0,
      environment: "test",
      serviceName: "kpss-exams-w9b",
      examsDatabaseUrl: undefined,
      serviceSecret: W9B_LEGACY_SECRET,
      serviceAuthCallersJson: JSON.stringify(W9B_CRED),
    },
    verifier,
    sql,
  });
  const { port } = await app.server.listen(0, "127.0.0.1");
  const base = `http://127.0.0.1:${port}`;
  let n = 0;
  return {
    app,
    base,
    async send(method, urlPath, caller, body) {
      n += 1;
      const headers: Record<string, string> = { [HEADER_REQUEST_ID]: `w9b-request-${n}` };
      if (caller.startsWith("user:")) headers.authorization = `Bearer ${userToken(caller.slice(5))}`;
      else if (caller.startsWith("service:")) {
        const id = caller.slice(8) as W9BServiceCaller;
        Object.assign(headers, createServiceAuthHeaders({ callerId: id, credential: W9B_CRED[id] }));
      } else if (caller === "legacy") Object.assign(headers, { "x-service-auth": W9B_LEGACY_SECRET, "x-service-caller": "platform-assessment" });
      else if (caller !== "none") throw new Error(`w9-b: unknown caller ${caller}`);
      if (body !== undefined) headers["content-type"] = "application/json";
      const res = await fetch(`${base}${urlPath}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
      const text = await res.text();
      return { status: res.status, body: text.length === 0 ? undefined : (JSON.parse(text) as unknown) };
    },
    async close() {
      await app.close();
    },
  };
}

// --------------------------------------------------------------------------------------------------------- dataset

/** The import body of a pages-golden user that is not in W9-L's seed (exactly the golden's values; row ids derived). */
export function w9bImportBodyOf(user: HistoricalBaselineUserV1): { exams: unknown[]; examSubjectResults: unknown[]; examTopicResults: unknown[] } {
  const rowId = (examId: string, kind: "s" | "t", i: number) => `${examId.slice(0, 24)}${kind === "s" ? "5" : "7"}${String(i).padStart(11, "0")}`;
  return {
    exams: user.exams.map((e) => ({
      id: e.id,
      date: e.date,
      name: e.name,
      publisher: e.publisher,
      type: e.type,
      durationMin: e.durationMin,
      totalQuestions: e.totalQuestions,
      note: e.note,
      createdAt: e.createdAt,
      updatedAt: e.updatedAt,
    })),
    examSubjectResults: user.exams.flatMap((e) =>
      e.subjects.map((s, i) => ({ id: rowId(e.id, "s", i), examId: e.id, subjectId: s.subjectId, correct: s.correct, wrong: s.wrong, blank: s.blank })),
    ),
    examTopicResults: user.exams.flatMap((e) =>
      e.topics.map((t, i) => ({ id: rowId(e.id, "t", i), examId: e.id, topicId: t.topicId, correctCount: t.correctCount, wrongCount: t.wrongCount, blankCount: t.blankCount })),
    ),
  };
}

/** Every user id of the dataset (W9-L's seed users plus the pages-golden users). */
export function w9bDatasetUserIds(): string[] {
  const seed = readW9BJson<Seed>(W9B_SEED_PATH);
  const golden = readW9BJson<W9BPagesGolden>(W9B_PAGES_GOLDEN_PATH);
  return [...new Set([...seed.users.map((u) => u.userId), ...golden.pages.flatMap((p) => p.response.users.map((u) => u.userId))])];
}

/**
 * Seeds the dataset through the REAL routes: W9-L's import per seed user, W9-L's deletion script, then one import per
 * pages-golden user that is not in the seed. Throws on any non-200 (never a half-seeded state).
 */
export async function seedW9BaselineDataset(h: W9BHarness): Promise<void> {
  const seed = readW9BJson<Seed>(W9B_SEED_PATH);
  const golden = readW9BJson<W9BPagesGolden>(W9B_PAGES_GOLDEN_PATH);
  const put = async (userId: string, body: unknown) => {
    const res = await h.send("PUT", "/v1/exams/import", `user:${userId}`, body);
    if (res.status !== 200) throw new Error(`w9-b: import for ${userId} failed (${res.status} ${JSON.stringify(res.body)})`);
  };
  for (const u of seed.users) if (u.import !== null) await put(u.userId, u.import);
  for (const d of seed.deletions) {
    const res = await h.send("DELETE", `/v1/exams/${d.examId}`, `user:${d.userId}`);
    if (res.status !== 200) throw new Error(`w9-b: deletion of ${d.examId} failed (${res.status})`);
  }
  const seeded = new Set(seed.users.map((u) => u.userId));
  for (const u of golden.pages.flatMap((p) => p.response.users)) if (!seeded.has(u.userId)) await put(u.userId, w9bImportBodyOf(u));
}

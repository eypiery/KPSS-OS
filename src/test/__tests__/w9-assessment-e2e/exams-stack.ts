/**
 * W9-X helper — boots a real PG17-backed `exams-api` scratch instance, seeds L's dataset (`w9-legacy-seed.v1.json`)
 * verbatim through `PUT /v1/exams/import` and `DELETE /v1/exams/:id` (NO `POST /v1/exams`), plus an eligible trend
 * learner with >= 3 non-tied `genel_deneme` exams so Step 3 (`run-parity --historical --trend --trend-url`) exercises
 * live `/trend-inputs` non-vacuously while keeping L's tied `u1` as the 1 deliberately ineligible learner (`skippedIneligibleUsers = 1`).
 */

import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import postgres, { type Sql } from "postgres";
import { HEADER_REQUEST_ID, type ExamsTrendInputsResponse } from "@kpss/contracts";
import { TestTokenVerifier, createServiceAuthHeaders } from "@kpss/service-core";
import { createExamsApp, type ExamsAppInstance } from "../../../../services/exams-api/src/app";
import { runExamsMigrations } from "../../../../services/exams-api/src/db/migrate";
import { REPO_ROOT } from "../../../../scripts/assessment/run-parity";

export const W9_LEGACY_SEED_PATH = path.join(REPO_ROOT, "services/exams-api/src/__tests__/fixtures/w9-legacy-seed.v1.json");
export const W9_GRADING_FIXTURES_PATH = path.join(REPO_ROOT, "services/exams-api/src/__tests__/fixtures/w9-grading-fixtures.v1.json");

export interface LegacySeedFile {
  users: Array<{
    userId: string;
    label: string;
    import: { exams: Array<{ id: string; [k: string]: unknown }>; examSubjectResults: unknown[]; examTopicResults: unknown[] } | null;
  }>;
  deletions: Array<{ userId: string; examId: string }>;
}

export interface ExamsLiveScratchDb {
  readonly name: string;
  readonly sql: Sql;
  drop(): Promise<void>;
}

export async function createW9XExamsScratchDatabase(fallbackAdminUrl?: string): Promise<ExamsLiveScratchDb> {
  const required = process.env.W9_LIVE_PG_REQUIRED === "1";
  const envUrl = process.env.W9_EXAMS_LIVE_PG_URL?.trim();
  if (required && !envUrl) {
    throw new Error("W9_LIVE_PG_REQUIRED=1 but W9_EXAMS_LIVE_PG_URL is not set");
  }
  const targetAdminUrl = envUrl || fallbackAdminUrl;
  if (!targetAdminUrl) {
    throw new Error("No PostgreSQL 17 admin URL provided for W9-X exams-api scratch database");
  }

  const admin = postgres(targetAdminUrl, { max: 1, onnotice: () => undefined, connect_timeout: 10 });
  const name = `w9x_exams_${randomBytes(4).toString("hex")}`;
  try {
    const [{ version }] = await admin<{ version: string }[]>`SELECT current_setting('server_version') AS version`;
    if (!(Number(version.split(".")[0]) >= 17)) {
      throw new Error(`W9-X exams-api scratch database requires PostgreSQL >= 17, got ${version}`);
    }
    await admin.unsafe(`CREATE DATABASE ${name}`);
  } catch (err) {
    await admin.end({ timeout: 2 });
    throw err;
  }

  const u = new URL(targetAdminUrl);
  u.pathname = `/${name}`;
  const sql = postgres(u.toString(), { max: 6, onnotice: () => undefined, connect_timeout: 10 });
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
    async drop() {
      await sql.end({ timeout: 5 }).catch(() => undefined);
      try {
        await admin.unsafe(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
      } finally {
        await admin.end({ timeout: 2 }).catch(() => undefined);
      }
    },
  };
}

export interface ExamsHarness {
  readonly app: ExamsAppInstance;
  readonly base: string;
  send(method: string, urlPath: string, caller: string, body?: unknown): Promise<{ status: number; body: unknown }>;
  close(): Promise<void>;
}

const tokenOf = (userId: string) => `w9x-exams-token-${userId}`;

export async function startW9XExamsHarness(opts: {
  sql: Sql;
  userIds: readonly string[];
  baselineCredential: string;
  coreCredential: string;
}): Promise<ExamsHarness> {
  const verifier = new TestTokenVerifier();
  opts.userIds.forEach((id, i) => {
    verifier.registerMockToken(tokenOf(id), { sub: id, email: `w9x-${i + 1}@kpss.test`, role: "authenticated" });
  });
  const callers = {
    "platform-assessment": opts.baselineCredential,
    core: opts.coreCredential,
    "read-api": `${opts.coreCredential}-read-api`,
  };
  const app = createExamsApp({
    config: {
      port: 0,
      environment: "test",
      serviceName: "kpss-exams-w9x",
      examsDatabaseUrl: undefined,
      serviceSecret: "synthetic-w9x-legacy-secret-unused",
      serviceAuthCallersJson: JSON.stringify(callers),
    },
    verifier,
    sql: opts.sql,
  });
  const { port } = await app.server.listen(0, "127.0.0.1");
  const base = `http://127.0.0.1:${port}`;
  let seq = 0;

  return {
    app,
    base,
    async send(method, urlPath, caller, body) {
      seq += 1;
      const headers: Record<string, string> = { [HEADER_REQUEST_ID]: `w9x-exams-${seq}` };
      if (caller.startsWith("user:")) {
        headers.authorization = `Bearer ${tokenOf(caller.slice(5))}`;
      } else if (caller === "service:core") {
        Object.assign(headers, createServiceAuthHeaders({ callerId: "core", credential: opts.coreCredential }));
      } else if (caller === "service:platform-assessment") {
        Object.assign(
          headers,
          createServiceAuthHeaders({ callerId: "platform-assessment", credential: opts.baselineCredential }),
        );
      } else {
        throw new Error(`w9x exams harness: unknown caller ${caller}`);
      }
      if (body !== undefined) {
        headers["content-type"] = "application/json";
      }
      const res = await fetch(`${base}${urlPath}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const text = await res.text();
      return { status: res.status, body: text.length === 0 ? undefined : (JSON.parse(text) as unknown) };
    },
    async close() {
      await app.close();
    },
  };
}

/**
 * Clones L's `u1` (`trend-and-tie`) import with fresh row UUIDs and a 1-day tie break on exam 4 so Step 3's
 * `--historical --trend --trend-url` exercises real KPSS subject/topic mapping and non-empty live `/trend-inputs`
 * while L's tied `u1` stays 100% verbatim as the 1 deliberately ineligible learner (`skippedIneligibleUsers = 1`).
 */
function buildNonTiedTrendUserImport(seed: LegacySeedFile): {
  exams: Array<Record<string, unknown>>;
  examSubjectResults: Array<Record<string, unknown>>;
  examTopicResults: Array<Record<string, unknown>>;
} {
  const u1 = seed.users[0];
  if (!u1 || !u1.import) {
    throw new Error("w9-x: expected seed.users[0] with import payload");
  }
  const remap = (id: string) => id.replace(/^(9[e57]000000-)0001(-)/, "$10005$2");
  const clone = JSON.parse(JSON.stringify(u1.import)) as {
    exams: Array<Record<string, unknown>>;
    examSubjectResults: Array<Record<string, unknown>>;
    examTopicResults: Array<Record<string, unknown>>;
  };
  for (const exam of clone.exams) {
    const newId = remap(String(exam.id));
    exam.id = newId;
    if (newId === "9e000000-0005-4000-8000-000000000004") {
      exam.date = "2026-07-06";
      exam.createdAt = "2026-07-06T07:45:00.125000Z";
    }
  }
  for (const sr of clone.examSubjectResults) {
    sr.id = remap(String(sr.id));
    sr.examId = remap(String(sr.examId));
  }
  for (const tr of clone.examTopicResults) {
    tr.id = remap(String(tr.id));
    tr.examId = remap(String(tr.examId));
  }
  return clone;
}

export function readLegacySeed(): LegacySeedFile {
  return JSON.parse(readFileSync(W9_LEGACY_SEED_PATH, "utf-8")) as LegacySeedFile;
}

/** Seeds L's exact dataset + eligible trend learner exclusively via `PUT /v1/exams/import` and `DELETE /v1/exams/:id`. */
export async function seedW9XExamsDataset(harness: ExamsHarness, trendUserId: string): Promise<LegacySeedFile> {
  const seed = readLegacySeed();
  const put = async (userId: string, payload: unknown) => {
    const res = await harness.send("PUT", "/v1/exams/import", `user:${userId}`, payload);
    if (res.status !== 200) {
      throw new Error(`w9-x: PUT /v1/exams/import for ${userId} failed (${res.status} ${JSON.stringify(res.body)})`);
    }
  };

  for (const user of seed.users) {
    if (user.import !== null) {
      await put(user.userId, user.import);
    }
  }
  for (const del of seed.deletions) {
    const res = await harness.send("DELETE", `/v1/exams/${del.examId}`, `user:${del.userId}`);
    if (res.status !== 200) {
      throw new Error(`w9-x: DELETE /v1/exams/${del.examId} failed (${res.status} ${JSON.stringify(res.body)})`);
    }
  }

  await put(trendUserId, buildNonTiedTrendUserImport(seed));
  return seed;
}

export async function fetchTrendInputsAsCore(harness: ExamsHarness, userId: string): Promise<ExamsTrendInputsResponse> {
  const res = await harness.send("GET", `/v1/internal/exams/trend-inputs?userId=${encodeURIComponent(userId)}`, "service:core");
  if (res.status !== 200) {
    throw new Error(`w9-x: GET /v1/internal/exams/trend-inputs?userId=${userId} returned ${res.status} ${JSON.stringify(res.body)}`);
  }
  return res.body as ExamsTrendInputsResponse;
}

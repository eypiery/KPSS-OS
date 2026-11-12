/**
 * W3-N6 — the NODE half of the Wave 3 cross-runtime end-to-end, driven as child processes by the Spring IT
 * `services/spring-platform/platform-app/src/test/java/dev/kpssos/platform/app/it/WaveThreeCrossRuntimeE2EIT.java`.
 *
 * Two steps (argv):
 *
 *  `snapshot` (one-shot) — the §M13.2 legacy-id path on a LOCAL Core database of the Spring suite's PostgreSQL 17
 *    container: Supabase stubs + EVERY committed Core migration → the Core catalogue rows written from the real seed data
 *    (`SUBJECTS_SEED`, topics from `@kpss/curriculum`; `gen_random_uuid()` row ids, exactly as a seeded Core database has)
 *    → the REAL exporter CLI `scripts/export-curriculum-snapshot.ts` (its own local-only guard, read-only transaction)
 *    → a snapshot file. The Java side points `SnapshotLegacyCurriculumSource` at it (legacy-id map + node-for-node
 *    reconciliation). Returns the Core row ids so the Java side can check the published legacy ids against them.
 *
 *  `serve` (long-running) — the REAL Node owners and the REAL BFF adapter:
 *    - progress-api, planner-api and exams-api as their REAL HTTP apps over their REAL schemas (embedded PGlite), with a
 *      Stage-1 caller registry; disposable learners' rows are written into each owner's own tables. Spring's
 *      `HttpLegacyLearnerSource` reads their `GET /v1/internal/{progress,planner,exams}/learner-state-evidence` routes;
 *    - a local control endpoint that runs ONE BFF read through the REAL selected-Preparation adapter
 *      (`src/lib/preparation/selected-preparation.ts`, flag on, real `fetch`) against the REAL Spring route, and binds a
 *      LearnerHome read model to the answer through the REAL scope (`src/lib/preparation/learner-home-scope.ts`,
 *      `readScopedLearnerHome` — the function the dashboard's `readPreparationScopedLearnerHome` calls). Only the session
 *      (the verified user id and that user's own access token, minted by the Java side's test JWKS) and the read model
 *      (a contract-valid LearnerHome whose `preparationId` the caller chooses) are supplied by the test.
 *    Prints `XRT-READY {progressBaseUrl, plannerBaseUrl, examsBaseUrl, controlUrl}` and serves until killed.
 *
 * Protocol: one JSON object on stdin; local hosts only; synthetic ids and credentials only; no environment variable
 * carries a database URL (the snapshot step passes the Core URL to the exporter as its documented `DATABASE_URL`).
 * Placement: under `__tests__` (Core-runtime boundary scan treats it as test code); not a vitest file.
 */

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import path from "node:path";
import { isGetSelectedPreparationResponse, type LearnerHomeCausalResponse } from "@kpss/contracts";
import { TestTokenVerifier, type HttpServer, type LearnerStateEvidenceRow, type LearnerStateEvidenceSource } from "@kpss/service-core";
import { CANONICAL_SUBJECTS, CANONICAL_TOPICS } from "../../../../packages/curriculum/src/data/curriculum-data";
import { SUBJECTS_SEED } from "../../../db/seed/subjects-seed";
import { learnerHomeResponse } from "../../../lib/learner-home/__tests__/learner-home-fixtures";
import { getLearnerHomeScopeCounters, readScopedLearnerHome } from "../../../lib/preparation/learner-home-scope";
import { SELECTED_PREPARATION_ROUTE, createSelectedPreparationAdapter } from "../../../lib/preparation/selected-preparation";
// --- the three legacy learner-state owners (real apps, real schemas) ---
import { createTestProgressDatabase } from "../../../../services/progress-api/src/__tests__/test-pg-helper";
import { createPostgresProgressRepositories } from "../../../../services/progress-api/src/adapters/postgres-progress-repository";
import { createProgressApp } from "../../../../services/progress-api/src/app";
import { createTestPlannerDatabase } from "../../../../services/planner-api/src/__tests__/test-pg-helper";
import { PostgresPlannerRepository } from "../../../../services/planner-api/src/adapters/postgres-planner-repository";
import {
  CanonicalPlannerCurriculumProvider,
  InMemoryPlannerProgressProvider,
  InMemoryPlannerSettingsProvider,
} from "../../../../services/planner-api/src/adapters/providers";
import { createPlannerApp } from "../../../../services/planner-api/src/app";
import { MockPlannerClock } from "../../../../services/planner-api/src/domain/clock";
import { createTestExamsDatabase } from "../../../../services/exams-api/src/__tests__/test-pg-helper";
import { PostgresExamsRepository } from "../../../../services/exams-api/src/adapters/postgres-exams-repository";
import { createExamsApp } from "../../../../services/exams-api/src/app";
import { REPO_ROOT, applyCoreMigrations, connect, emitReady, emitResult, fail, localOnly, readStdinJson, supabaseStubs } from "./core-db";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const OWNERS = ["progress", "planner", "assessment"] as const;
type Owner = (typeof OWNERS)[number];

function requiredString(value: unknown, name: string): string {
  if (typeof value !== "string" || value === "") throw new Error(`${name} is required`);
  return value;
}

// ---------------------------------------------------------------------------------------------------------------------
// snapshot
// ---------------------------------------------------------------------------------------------------------------------

async function snapshot(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const coreUrl = localOnly(requiredString(input.coreUrl, "coreUrl"));
  const out = requiredString(input.out, "out");
  const core = connect(coreUrl);
  try {
    await supabaseStubs(core);
    const migrations = await applyCoreMigrations(core);
    // the Core catalogue as a seeded database holds it: the seed's six subjects, the canonical topics under them
    for (const s of SUBJECTS_SEED) {
      await core`INSERT INTO public.subjects (name, category, exam_question_count, color, sort_order)
                 VALUES (${s.name}, ${s.category}, ${s.examQuestionCount}, ${s.color}, ${s.sortOrder})`;
    }
    const subjectIdByName = new Map(
      (await core<{ id: string; name: string }[]>`SELECT id::text AS id, name FROM public.subjects`).map((r) => [r.name, r.id]),
    );
    const subjectNameByKey = new Map(CANONICAL_SUBJECTS.map((s) => [s.key, s.name]));
    for (const t of CANONICAL_TOPICS) {
      const subjectId = subjectIdByName.get(subjectNameByKey.get(t.subjectKey) ?? "");
      if (!subjectId) throw new Error(`no Core subject for canonical subject key ${t.subjectKey}`);
      await core`INSERT INTO public.topics (subject_id, name, sort_order) VALUES (${subjectId}::uuid, ${t.name}, ${t.sortOrder})`;
    }
    const topics = await core<{ id: string; name: string; subject: string }[]>`
      SELECT t.id::text AS id, t.name, s.name AS subject FROM public.topics t JOIN public.subjects s ON s.id = t.subject_id`;

    // the REAL exporter CLI, exactly as documented (local-only guard, read-only transaction, --out file)
    execFileSync(process.execPath, [path.join(REPO_ROOT, "node_modules/tsx/dist/cli.mjs"), "scripts/export-curriculum-snapshot.ts", "--out", out], {
      cwd: REPO_ROOT,
      env: { ...process.env, DATABASE_URL: coreUrl },
      stdio: ["ignore", "ignore", "pipe"],
      timeout: 120_000,
    });
    const written = JSON.parse(fs.readFileSync(out, "utf-8")) as { format: string; unresolved: { subjects: unknown[]; topics: unknown[] } };
    return {
      migrations,
      format: written.format,
      unresolvedSubjects: written.unresolved.subjects.length,
      unresolvedTopics: written.unresolved.topics.length,
      coreSubjects: Object.fromEntries(subjectIdByName),
      coreTopics: topics.map((t) => ({ legacyTopicId: t.id, name: t.name, subject: t.subject })),
    };
  } finally {
    await core.end({ timeout: 5 });
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// serve
// ---------------------------------------------------------------------------------------------------------------------

interface LearnerSpec {
  readonly userId: string;
  readonly datasets: Partial<Record<Owner, readonly string[]>>;
}

function learnerSpecs(value: unknown): LearnerSpec[] {
  if (!Array.isArray(value)) throw new Error("learners must be a list");
  return value.map((raw: unknown) => {
    const spec = raw as { userId?: unknown; datasets?: unknown };
    if (typeof spec.userId !== "string" || !UUID_RE.test(spec.userId)) throw new Error("learner userId must be a lowercase UUID");
    const datasets = (spec.datasets ?? {}) as Record<string, unknown>;
    for (const [owner, labels] of Object.entries(datasets)) {
      if (!(OWNERS as readonly string[]).includes(owner) || !Array.isArray(labels) || labels.some((l) => typeof l !== "string")) {
        throw new Error(`invalid datasets for owner ${owner}`);
      }
    }
    return { userId: spec.userId, datasets: datasets as LearnerSpec["datasets"] };
  });
}

type Writers = Record<string, (userId: string) => Promise<void>>;

interface OwnerRuntime {
  readonly base: string;
  readonly writers: Writers;
  readonly reads: { count: number };
  close(): Promise<void>;
}

function spySource<T extends LearnerStateEvidenceSource>(source: T, reads: { count: number }): T {
  const spy = Object.create(source) as T;
  spy.listLearnerStateEvidence = async (afterUserId: string | null, limit: number): Promise<readonly LearnerStateEvidenceRow[]> => {
    reads.count += 1;
    return source.listLearnerStateEvidence(afterUserId, limit);
  };
  return spy;
}

async function listen(server: HttpServer): Promise<string> {
  return `http://127.0.0.1:${(await server.listen(0)).port}`;
}

function ownerConfig(serviceName: string, callersJson: string) {
  return { port: 0, environment: "test" as const, serviceName, serviceAuthCallersJson: callersJson, serviceSecret: undefined };
}

const verifier = () => new TestTokenVerifier();
const MARKER = "w3n6-row-marker";

async function progressOwner(callers: string): Promise<OwnerRuntime> {
  const db = await createTestProgressDatabase();
  const reads = { count: 0 };
  const repos = createPostgresProgressRepositories(db.sql);
  const repositories = { ...repos, learnerStateEvidence: spySource(repos.learnerStateEvidence as LearnerStateEvidenceSource, reads) };
  const app = createProgressApp({ config: ownerConfig("kpss-progress-w3n6", callers), verifier: verifier(), repositories });
  const sql = db.sql;
  const srItem = async (u: string) =>
    (await sql`INSERT INTO sr_items (user_id, ref_type, topic_id, next_review_date) VALUES (${u}, 'konu', 'temel-kavramlar', '2026-08-01') RETURNING id`)[0]
      .id as string;
  return {
    base: await listen(app.server),
    reads,
    writers: {
      USER_TOPIC_PROGRESS: async (u) => {
        await sql`INSERT INTO user_topic_progress (user_id, topic_id) VALUES (${u}, 'temel-kavramlar')`;
      },
      STUDY_SESSIONS: async (u) => {
        await sql`INSERT INTO study_sessions (user_id, subject_id, topic_id, question_count, correct, wrong, blank, source)
                  VALUES (${u}, 'matematik', 'temel-kavramlar', 3, 1, 1, 1, ${MARKER})`;
      },
      WRONG_ANSWERS: async (u) => {
        await sql`INSERT INTO wrong_answers (user_id, subject_id, topic_id, mistake_reason, correct_reasoning)
                  VALUES (${u}, 'matematik', 'temel-kavramlar', 'dikkat', ${MARKER})`;
      },
      SR_ITEMS: async (u) => {
        await srItem(u);
      },
      SR_REVIEWS: async (u) => {
        const item = await srItem(u);
        await sql`INSERT INTO sr_reviews (user_id, sr_item_id, result, step_before, step_after) VALUES (${u}, ${item}, 'dogru', 1, 3)`;
      },
    },
    close: async () => {
      await app.close();
      await db.close();
    },
  };
}

async function plannerOwner(callers: string): Promise<OwnerRuntime> {
  const db = await createTestPlannerDatabase();
  const reads = { count: 0 };
  const app = createPlannerApp({
    config: ownerConfig("kpss-planner-w3n6", callers),
    verifier: verifier(),
    repository: spySource(new PostgresPlannerRepository(db.sql), reads),
    clock: new MockPlannerClock("2026-07-15"),
    progressProvider: new InMemoryPlannerProgressProvider(),
    settingsProvider: new InMemoryPlannerSettingsProvider(),
    curriculumProvider: new CanonicalPlannerCurriculumProvider(),
  });
  const sql = db.sql;
  const day = async (u: string) =>
    (
      await sql`INSERT INTO program_days (user_id, date, day_number, phase, note) VALUES (${u}, '2026-07-15', 1, 'temel', ${MARKER})
                ON CONFLICT (user_id, date) DO UPDATE SET note = EXCLUDED.note RETURNING id`
    )[0].id as string;
  return {
    base: await listen(app.server),
    reads,
    writers: {
      PROGRAM_DAYS: async (u) => {
        await day(u);
      },
      TASKS: async (u) => {
        const d = await day(u);
        await sql`INSERT INTO tasks (user_id, program_day_id, type, title, sort_order) VALUES (${u}, ${d}, 'tekrar', ${MARKER}, 1)`;
      },
    },
    close: async () => {
      await app.close();
      await db.close();
    },
  };
}

async function examsOwner(callers: string): Promise<OwnerRuntime> {
  const db = await createTestExamsDatabase();
  const reads = { count: 0 };
  const app = createExamsApp({
    config: ownerConfig("kpss-exams-w3n6", callers),
    verifier: verifier(),
    repository: spySource(new PostgresExamsRepository(db.sql), reads),
  });
  const sql = db.sql;
  const exam = async (u: string) =>
    (await sql`INSERT INTO exams (user_id, name, type, total_questions, note) VALUES (${u}, 'w3n6', 'genel_deneme', 120, ${MARKER}) RETURNING id`)[0]
      .id as string;
  return {
    base: await listen(app.server),
    reads,
    writers: {
      EXAMS: async (u) => {
        await exam(u);
      },
      EXAM_SUBJECT_RESULTS: async (u) => {
        const e = await exam(u);
        await sql`INSERT INTO exam_subject_results (user_id, exam_id, subject_id, correct) VALUES (${u}, ${e}, 'matematik', 7)`;
      },
      EXAM_TOPIC_RESULTS: async (u) => {
        const e = await exam(u);
        await sql`INSERT INTO exam_topic_results (user_id, exam_id, topic_id, correct_count) VALUES (${u}, ${e}, 'temel-kavramlar', 7)`;
      },
    },
    close: async () => {
      await app.close();
      await db.close();
    },
  };
}

async function readBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  let text = "";
  for await (const chunk of req) text += typeof chunk === "string" ? chunk : (chunk as Buffer).toString("utf-8");
  const parsed: unknown = text ? JSON.parse(text) : {};
  return parsed !== null && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : {};
}

function send(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
}

interface OutboundCall {
  readonly method: string;
  readonly path: string;
  readonly query: string;
  readonly hasBody: boolean;
  readonly caller: string | null;
  readonly bearerIsSessionToken: boolean;
  readonly status: number;
}

/** One BFF read: the REAL adapter (flag on, real fetch) → the REAL Spring route → the REAL LearnerHome scope binding. */
async function bffSelectedPreparation(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const springBaseUrl = requiredString(input.springBaseUrl, "springBaseUrl");
  const userId = requiredString(input.userId, "userId");
  const token = requiredString(input.token, "token");
  const coreCredential = typeof input.coreCredential === "string" ? input.coreCredential : undefined;
  const readModelPreparationId = typeof input.readModelPreparationId === "string" ? input.readModelPreparationId : null;

  const calls: OutboundCall[] = [];
  let rawBody: unknown = null;
  const recordingFetch: typeof fetch = async (target, init) => {
    const url = new URL(typeof target === "string" ? target : target instanceof URL ? target.href : target.url);
    const headers = new Headers(init?.headers);
    const res = await fetch(target, init);
    rawBody = await res
      .clone()
      .json()
      .catch(() => null);
    calls.push({
      method: init?.method ?? "GET",
      path: url.pathname,
      query: url.search,
      hasBody: init?.body !== undefined && init.body !== null,
      caller: headers.get("x-service-caller"),
      bearerIsSessionToken: headers.get("authorization") === `Bearer ${token}`,
      status: res.status,
    });
    return res;
  };

  const adapter = createSelectedPreparationAdapter({
    env: { SELECTED_PREPARATION_ADAPTER: "on", SPRING_PLATFORM_BASE_URL: springBaseUrl, SPRING_PLATFORM_CORE_SERVICE_SECRET: coreCredential },
    fetch: recordingFetch,
    currentUser: async () => ({ id: userId }),
    userToken: async () => token,
    timeoutMs: 10_000,
  });
  const selection = await adapter.resolve();

  const before = getLearnerHomeScopeCounters();
  const readModel: LearnerHomeCausalResponse | null =
    readModelPreparationId === null ? null : { ...learnerHomeResponse({ userId }), preparationId: readModelPreparationId };
  const served = await readScopedLearnerHome({ resolveSelection: async () => selection, readLearnerHome: async () => readModel });
  const after = getLearnerHomeScopeCounters();
  const outcome = Object.keys(after).find((k) => after[k as keyof typeof after] !== before[k as keyof typeof before]) ?? null;

  return {
    route: SELECTED_PREPARATION_ROUTE,
    selection,
    responseIsContractValid: isGetSelectedPreparationResponse(rawBody),
    calls,
    scope: { outcome, servedPreparationId: served === null ? null : served.preparationId },
  };
}

async function serve(input: Record<string, unknown>): Promise<void> {
  const platformCredential = requiredString(input.platformCredential, "platformCredential");
  const learners = learnerSpecs(input.learners);
  // a realistic Stage-1 registry: the evidence routes admit only platform-preparation; core is a separate workload
  const callers = JSON.stringify({ "platform-preparation": platformCredential, core: "synthetic-w3n6-core-to-owner-credential" });
  const owners: Record<Owner, OwnerRuntime> = {
    progress: await progressOwner(callers),
    planner: await plannerOwner(callers),
    assessment: await examsOwner(callers),
  };
  for (const learner of learners) {
    for (const owner of OWNERS) {
      for (const label of learner.datasets[owner] ?? []) {
        const write = owners[owner].writers[label];
        if (!write) throw new Error(`owner ${owner} has no dataset ${label}`);
        await write(learner.userId);
      }
    }
  }

  const control = createServer((req, res) => {
    void (async () => {
      try {
        if (req.method === "POST" && req.url === "/bff/selected-preparation") {
          send(res, 200, await bffSelectedPreparation(await readBody(req)));
        } else if (req.method === "GET" && req.url === "/owners/reads") {
          send(res, 200, { progress: owners.progress.reads.count, planner: owners.planner.reads.count, assessment: owners.assessment.reads.count });
        } else {
          send(res, 404, {});
        }
      } catch (err) {
        send(res, 500, { error: err instanceof Error ? err.message : String(err) });
      }
    })();
  });
  await new Promise<void>((resolve) => control.listen(0, "127.0.0.1", () => resolve()));
  const address = control.address();
  const controlPort = typeof address === "object" && address ? address.port : 0;

  const shutdown = async () => {
    control.close();
    for (const owner of OWNERS) await owners[owner].close().catch(() => undefined);
    process.exit(0);
  };
  process.on("SIGTERM", () => void shutdown());
  process.on("SIGINT", () => void shutdown());

  emitReady({
    progressBaseUrl: owners.progress.base,
    plannerBaseUrl: owners.planner.base,
    examsBaseUrl: owners.assessment.base,
    controlUrl: `http://127.0.0.1:${controlPort}`,
  });
}

async function main(): Promise<void> {
  const name = process.argv[2] ?? "";
  const input = await readStdinJson();
  if (name === "snapshot") emitResult(await snapshot(input));
  else if (name === "serve") await serve(input);
  else throw new Error(`unknown step "${name}"`);
}

main().catch(fail);

/**
 * W3-N1 — the learner-state EVIDENCE routes of the three legacy owners (`migration.getLegacyLearnerStateEvidence` v1):
 *   progress-api  GET /v1/internal/progress/learner-state-evidence
 *   planner-api   GET /v1/internal/planner/learner-state-evidence
 *   exams-api     GET /v1/internal/exams/learner-state-evidence
 *
 * Each owner runs as its REAL HTTP app over its REAL PostgreSQL schema (embedded PGlite under `npm test`, live PostgreSQL
 * when the owner's TEST_*_DATABASE_URL is set) with a realistic multi-workload Stage-1 registry. Rows are written straight
 * into the owner's own tables (synthetic learners, valid curriculum keys). Proven per owner:
 *   - caller matrix: only `platform-preparation` is served; `core` / `read-api` (valid credentials for this owner), a wrong
 *     credential, the Stage-0 universal secret and an anonymous call are all denied with ONE identical body, and a denied
 *     call never reaches the data source;
 *   - content: every dataset label is reported for exactly the learners that hold rows in it; a learner without rows is
 *     absent; labels are canonical and owner-only;
 *   - evidence, not data: the body carries only the contract keys, and no row value written by the test appears in it;
 *   - paging: PostgreSQL uuid order (a `f…` id sorts after a `1…` id), FULL-page cursor, no repeat / no skip across pages,
 *     stable under writes landing behind and ahead of the cursor mid-run;
 *   - strict query validation (malformed cursor, limit bounds, unknown parameter).
 * Plus the central ceiling: the `platform-preparation` credential unlocks no other internal route of the owner.
 *
 * Placement: a root test because it drives three services (a service test must not import another service).
 */

import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  LEGACY_LEARNER_STATE_DATASETS_BY_OWNER,
  LEGACY_LEARNER_STATE_EVIDENCE_PATHS,
  isGetLegacyLearnerStateEvidenceResponse,
  type GetLegacyLearnerStateEvidenceResponse,
  type LegacyLearnerStateOwner,
} from "@kpss/contracts";
import { TestTokenVerifier, createServiceAuthHeaders, type LearnerStateEvidenceRow, type LearnerStateEvidenceSource } from "@kpss/service-core";
// --- Progress ---
import { createTestProgressDatabase } from "../../services/progress-api/src/__tests__/test-pg-helper.js";
import { createPostgresProgressRepositories } from "../../services/progress-api/src/adapters/postgres-progress-repository.js";
import { createProgressApp } from "../../services/progress-api/src/app.js";
// --- Planner ---
import { createTestPlannerDatabase } from "../../services/planner-api/src/__tests__/test-pg-helper.js";
import { PostgresPlannerRepository } from "../../services/planner-api/src/adapters/postgres-planner-repository.js";
import {
  CanonicalPlannerCurriculumProvider,
  InMemoryPlannerProgressProvider,
  InMemoryPlannerSettingsProvider,
} from "../../services/planner-api/src/adapters/providers.js";
import { createPlannerApp } from "../../services/planner-api/src/app.js";
import { MockPlannerClock } from "../../services/planner-api/src/domain/clock.js";
// --- Exams ---
import { createTestExamsDatabase } from "../../services/exams-api/src/__tests__/test-pg-helper.js";
import { PostgresExamsRepository } from "../../services/exams-api/src/adapters/postgres-exams-repository.js";
import { createExamsApp } from "../../services/exams-api/src/app.js";
import type postgres from "postgres";
import type { HttpServer } from "@kpss/service-core";

const PLATFORM = "platform-preparation";
const CRED: Record<string, string> = {
  [PLATFORM]: "synthetic-w3n1-platform-preparation-credential",
  core: "synthetic-w3n1-core-credential",
  "read-api": "synthetic-w3n1-read-api-credential",
};
const LEGACY = "synthetic-w3n1-legacy-universal-secret";
const TOKEN = "w3n1-user-jwt";
/** A value written into a free-text column of every row; it must never appear in an evidence body. */
const ROW_MARKER = "w3n1-row-marker-never-in-evidence";

const auth = (callerId: string, credential = CRED[callerId]) => createServiceAuthHeaders({ callerId, credential });

/** Deterministic ids with a chosen first nibble, so uuid order is known (and differs from Java signed-long order). */
const id = (lead: string, n: number) => `${lead}0000000-0000-4000-8000-${n.toString(16).padStart(12, "0")}`;

interface OwnerHarness {
  owner: LegacyLearnerStateOwner;
  sql: postgres.Sql;
  base: string;
  legacyBase: string;
  reads: Array<{ afterUserId: string | null; limit: number }>;
  /** dataset label -> writes one row of it for the learner */
  writers: Record<string, (userId: string) => Promise<void>>;
  /** another internal route of this owner a workload credential would normally unlock (the ceiling probe) */
  otherInternal: { method: "GET" | "POST"; path: (userId: string) => string; body?: unknown };
  close: () => Promise<void>;
}

function spySource<T extends LearnerStateEvidenceSource>(source: T, reads: OwnerHarness["reads"]): T {
  const spy = Object.create(source) as T;
  spy.listLearnerStateEvidence = async (afterUserId: string | null, limit: number): Promise<readonly LearnerStateEvidenceRow[]> => {
    reads.push({ afterUserId, limit });
    return source.listLearnerStateEvidence(afterUserId, limit);
  };
  return spy;
}

async function listen(server: HttpServer): Promise<string> {
  return `http://127.0.0.1:${(await server.listen(0)).port}`;
}

const config = (serviceName: string, callersJson: string | undefined) => ({
  port: 0,
  environment: "test" as const,
  serviceName,
  serviceAuthCallersJson: callersJson,
  serviceSecret: LEGACY,
});

function verifier(): TestTokenVerifier {
  const v = new TestTokenVerifier();
  v.registerMockToken(TOKEN, { sub: randomUUID(), role: "authenticated" });
  return v;
}

async function progressHarness(): Promise<OwnerHarness> {
  const db = await createTestProgressDatabase();
  const reads: OwnerHarness["reads"] = [];
  const repos = createPostgresProgressRepositories(db.sql);
  const spied = { ...repos, learnerStateEvidence: spySource(repos.learnerStateEvidence as LearnerStateEvidenceSource, reads) };
  const strict = createProgressApp({ config: config("kpss-progress-w3n1", JSON.stringify(CRED)), verifier: verifier(), repositories: spied });
  const legacy = createProgressApp({ config: config("kpss-progress-w3n1-legacy", undefined), verifier: verifier(), repositories: spied });
  const sql = db.sql;
  const wrongAnswer = async (userId: string) =>
    (
      await sql`INSERT INTO wrong_answers (user_id, subject_id, topic_id, mistake_reason, correct_reasoning)
                VALUES (${userId}, 'matematik', 'temel-kavramlar', 'dikkat', ${ROW_MARKER}) RETURNING id`
    )[0].id as string;
  const srItem = async (userId: string) =>
    (
      await sql`INSERT INTO sr_items (user_id, ref_type, topic_id, next_review_date)
                VALUES (${userId}, 'konu', 'temel-kavramlar', '2026-08-01') RETURNING id`
    )[0].id as string;
  return {
    owner: "progress",
    sql,
    base: await listen(strict.server),
    legacyBase: await listen(legacy.server),
    reads,
    writers: {
      USER_TOPIC_PROGRESS: async (u) => {
        await sql`INSERT INTO user_topic_progress (user_id, topic_id) VALUES (${u}, 'temel-kavramlar')`;
      },
      STUDY_SESSIONS: async (u) => {
        await sql`INSERT INTO study_sessions (user_id, subject_id, topic_id, question_count, correct, wrong, blank, source)
                  VALUES (${u}, 'matematik', 'temel-kavramlar', 3, 1, 1, 1, ${ROW_MARKER})`;
      },
      WRONG_ANSWERS: async (u) => {
        await wrongAnswer(u);
      },
      SR_ITEMS: async (u) => {
        await srItem(u);
      },
      SR_REVIEWS: async (u) => {
        const item = await srItem(u);
        await sql`INSERT INTO sr_reviews (user_id, sr_item_id, result, step_before, step_after) VALUES (${u}, ${item}, 'dogru', 1, 3)`;
      },
    },
    otherInternal: { method: "GET", path: (u) => `/v1/internal/progress/day-session-totals?userId=${u}&date=2026-07-15` },
    close: async () => {
      await strict.close();
      await legacy.close();
      await db.close();
    },
  };
}

async function plannerHarness(): Promise<OwnerHarness> {
  const db = await createTestPlannerDatabase();
  const reads: OwnerHarness["reads"] = [];
  const repo = new PostgresPlannerRepository(db.sql);
  const spied = spySource(repo, reads);
  const app = (name: string, callers: string | undefined) =>
    createPlannerApp({
      config: config(name, callers),
      verifier: verifier(),
      repository: spied,
      clock: new MockPlannerClock("2026-07-15"),
      progressProvider: new InMemoryPlannerProgressProvider(),
      settingsProvider: new InMemoryPlannerSettingsProvider(),
      curriculumProvider: new CanonicalPlannerCurriculumProvider(),
    });
  const strict = app("kpss-planner-w3n1", JSON.stringify(CRED));
  const legacy = app("kpss-planner-w3n1-legacy", undefined);
  const sql = db.sql;
  const day = async (userId: string) =>
    (
      await sql`INSERT INTO program_days (user_id, date, day_number, phase, note)
                VALUES (${userId}, '2026-07-15', 1, 'temel', ${ROW_MARKER})
                ON CONFLICT (user_id, date) DO UPDATE SET note = EXCLUDED.note RETURNING id`
    )[0].id as string;
  return {
    owner: "planner",
    sql,
    base: await listen(strict.server),
    legacyBase: await listen(legacy.server),
    reads,
    writers: {
      PROGRAM_DAYS: async (u) => {
        await day(u);
      },
      TASKS: async (u) => {
        const d = await day(u);
        await sql`INSERT INTO tasks (user_id, program_day_id, type, title, sort_order) VALUES (${u}, ${d}, 'tekrar', ${ROW_MARKER}, 1)`;
      },
    },
    otherInternal: { method: "GET", path: () => "/v1/internal/planner/pending-closures?perUserLimit=1&totalLimit=1" },
    close: async () => {
      await strict.close();
      await legacy.close();
      await db.close();
    },
  };
}

async function examsHarness(): Promise<OwnerHarness> {
  const db = await createTestExamsDatabase();
  const reads: OwnerHarness["reads"] = [];
  const repo = new PostgresExamsRepository(db.sql);
  const spied = spySource(repo, reads);
  const strict = createExamsApp({ config: config("kpss-exams-w3n1", JSON.stringify(CRED)), verifier: verifier(), repository: spied });
  const legacy = createExamsApp({ config: config("kpss-exams-w3n1-legacy", undefined), verifier: verifier(), repository: spied });
  const sql = db.sql;
  const exam = async (userId: string) =>
    (
      await sql`INSERT INTO exams (user_id, name, type, total_questions, note)
                VALUES (${userId}, 'w3n1', 'genel_deneme', 120, ${ROW_MARKER}) RETURNING id`
    )[0].id as string;
  return {
    owner: "assessment",
    sql,
    base: await listen(strict.server),
    legacyBase: await listen(legacy.server),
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
    otherInternal: { method: "GET", path: (u) => `/v1/internal/exams/trend-inputs?userId=${u}` },
    close: async () => {
      await strict.close();
      await legacy.close();
      await db.close();
    },
  };
}

async function getEvidence(h: OwnerHarness, query = "", headers: Record<string, string> = auth(PLATFORM)): Promise<Response> {
  return fetch(`${h.base}${LEGACY_LEARNER_STATE_EVIDENCE_PATHS[h.owner]}${query}`, { headers });
}

async function page(h: OwnerHarness, query = ""): Promise<GetLegacyLearnerStateEvidenceResponse> {
  const res = await getEvidence(h, query);
  expect(res.status, `${h.owner} ${query}`).toBe(200);
  const body = (await res.json()) as unknown;
  expect(isGetLegacyLearnerStateEvidenceResponse(body), JSON.stringify(body)).toBe(true);
  return body as GetLegacyLearnerStateEvidenceResponse;
}

async function denial(res: Response): Promise<{ status: number; code: unknown; message: unknown }> {
  const body = (await res.json()) as { error?: { code?: unknown; message?: unknown } };
  return { status: res.status, code: body.error?.code, message: body.error?.message };
}

/** A child dataset row can only be written with its parent row (foreign key). */
const IMPLIED_PARENT: Record<string, string> = { SR_REVIEWS: "SR_ITEMS", TASKS: "PROGRAM_DAYS", EXAM_SUBJECT_RESULTS: "EXAMS", EXAM_TOPIC_RESULTS: "EXAMS" };

const FACTORIES = { progress: progressHarness, planner: plannerHarness, assessment: examsHarness } as const;

describe.each(["progress", "planner", "assessment"] as const)("W3-N1 learner-state evidence — owner %s", (ownerName) => {
  let h: OwnerHarness;
  // learners: L1 holds every dataset; L2 only the first; HIGH (f…) the last; NONE has no state at all
  const L1 = id("1", 1);
  const L2 = id("2", 2);
  const HIGH = id("f", 3);
  const NONE = id("3", 4);
  let datasets: readonly string[];

  beforeAll(async () => {
    h = await FACTORIES[ownerName]();
    datasets = LEGACY_LEARNER_STATE_DATASETS_BY_OWNER[ownerName];
    for (const d of datasets) await h.writers[d](L1);
    await h.writers[datasets[0]](L2);
    await h.writers[datasets[datasets.length - 1]](HIGH);
  }, 120_000);

  afterAll(async () => {
    await h?.close();
  });

  describe("caller authorization", () => {
    it("serves the allowlisted platform-preparation workload", async () => {
      expect((await getEvidence(h)).status).toBe(200);
    });

    it("denies every other caller with one identical body and never touches the data source", async () => {
      const before = h.reads.length;
      const denied = [
        await getEvidence(h, "", auth("core")),
        await getEvidence(h, "", auth("read-api")),
        await getEvidence(h, "", auth(PLATFORM, "synthetic-w3n1-wrong-credential")),
        await getEvidence(h, "", auth("platform-preparation-ext", CRED[PLATFORM])),
        await getEvidence(h, "", { authorization: `Bearer ${TOKEN}` }),
        await getEvidence(h, "", {}),
        await fetch(`${h.legacyBase}${LEGACY_LEARNER_STATE_EVIDENCE_PATHS[h.owner]}`, { headers: { "x-service-auth": LEGACY, "x-service-caller": PLATFORM } }),
      ];
      const bodies = await Promise.all(denied.map(denial));
      for (const b of bodies) expect(b).toEqual(bodies[0]);
      expect(bodies[0].status).toBe(403);
      expect(h.reads.length).toBe(before);
    });

    it("authorizes before parsing: a denied caller with a malformed query still gets the generic 403", async () => {
      const res = await getEvidence(h, "?afterUserId=nope&limit=0", auth("core"));
      expect(res.status).toBe(403);
    });

    it("the platform-preparation credential unlocks no other internal route of the owner (central ceiling)", async () => {
      const probe = h.otherInternal;
      const asPlatform = await fetch(`${h.base}${probe.path(L1)}`, { method: probe.method, headers: auth(PLATFORM) });
      const wrong = await fetch(`${h.base}${probe.path(L1)}`, { method: probe.method, headers: auth("core", "synthetic-w3n1-wrong") });
      expect(asPlatform.status).toBe(wrong.status);
      expect(asPlatform.status).toBeGreaterThanOrEqual(400);
      const asCore = await fetch(`${h.base}${probe.path(L1)}`, { method: probe.method, headers: auth("core") });
      expect(asCore.status, "the probe route itself works for a legitimate workload").toBeLessThan(400);
    });
  });

  describe("content", () => {
    it("reports exactly the learners with state and exactly their datasets, in uuid order", async () => {
      const body = await page(h);
      expect(body.owner).toBe(ownerName);
      expect(body.learners).toEqual([
        { userId: L1, datasets: [...datasets] },
        { userId: L2, datasets: [datasets[0]] },
        // a child row needs its parent row (FK), so the last dataset brings its parent's label along
        { userId: HIGH, datasets: datasets.filter((d) => d === datasets[datasets.length - 1] || IMPLIED_PARENT[datasets[datasets.length - 1]] === d) },
      ]);
      expect(body.learners.map((l) => l.userId)).not.toContain(NONE);
      expect(body.nextAfterUserId).toBeNull();
    });

    it("is evidence, not data: only contract keys, and no written row value leaks", async () => {
      const res = await getEvidence(h);
      const text = await res.text();
      expect(text).not.toContain(ROW_MARKER);
      for (const leak of ["temel-kavramlar", "matematik", "genel_deneme", "2026-07-15", "2026-08-01", "tekrar"]) expect(text).not.toContain(leak);
      const body = JSON.parse(text) as Record<string, unknown> & { learners: Array<Record<string, unknown>> };
      expect(Object.keys(body).sort()).toEqual(["learners", "nextAfterUserId", "owner"]);
      for (const l of body.learners) expect(Object.keys(l).sort()).toEqual(["datasets", "userId"]);
    });
  });

  describe("paging", () => {
    it("pages with a FULL-page cursor and resumes strictly after it", async () => {
      const p1 = await page(h, "?limit=2");
      expect(p1.learners.map((l) => l.userId)).toEqual([L1, L2]);
      expect(p1.nextAfterUserId).toBe(L2);
      const p2 = await page(h, `?limit=2&afterUserId=${p1.nextAfterUserId}`);
      expect(p2.learners.map((l) => l.userId)).toEqual([HIGH]);
      expect(p2.nextAfterUserId).toBeNull();
      const p3 = await page(h, `?limit=2&afterUserId=${HIGH}`);
      expect(p3).toEqual({ owner: ownerName, learners: [], nextAfterUserId: null });
    });

    it("accepts an upper-case cursor as the same position", async () => {
      const p = await page(h, `?limit=5&afterUserId=${L2.toUpperCase()}`);
      expect(p.learners.map((l) => l.userId)).toEqual([HIGH]);
    });

    it("is stable under writes during a run: nothing repeats, nothing after the cursor is skipped", async () => {
      const behind = id("0", 90); // sorts before every learner — lands behind the cursor
      const ahead = id("e", 91); // sorts between L2 and HIGH — lands ahead of the cursor
      const seen: string[] = [];
      let cursor: string | null = null;
      let first = true;
      for (let guard = 0; guard < 10; guard++) {
        const p: GetLegacyLearnerStateEvidenceResponse = await page(h, `?limit=1${cursor ? `&afterUserId=${cursor}` : ""}`);
        seen.push(...p.learners.map((l) => l.userId));
        if (first) {
          first = false;
          await h.writers[datasets[0]](behind);
          await h.writers[datasets[0]](ahead);
        }
        if (p.nextAfterUserId === null) break;
        cursor = p.nextAfterUserId;
      }
      expect(seen).toEqual([L1, L2, ahead, HIGH]);
      expect(new Set(seen).size).toBe(seen.length);
      // the behind-the-cursor learner is picked up by the next (restartable) run
      expect((await page(h)).learners.map((l) => l.userId)).toEqual([behind, L1, L2, ahead, HIGH]);
    });
  });

  describe("query validation", () => {
    it.each(["?afterUserId=not-a-uuid", "?limit=0", "?limit=501", "?limit=1.5", "?limit=abc", "?userId=" + "1".repeat(8), "?cursor=x"])(
      "rejects %s with 400",
      async (query) => {
        const res = await getEvidence(h, query);
        expect(res.status).toBe(400);
      },
    );
  });
});

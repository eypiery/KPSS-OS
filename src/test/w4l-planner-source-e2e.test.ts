/**
 * W4-L — the Planner projection source END TO END across the service boundary (docs/architecture/W4L_PLANNER_SOURCE.md §5),
 * over the REAL code of both services and three distinct logical databases (embedded PGlite each under `npm test`, or the
 * repository's live lanes when `TEST_PLANNER_DATABASE_URL` / `EVENT_BACKBONE_DATABASE_URL` / `TEST_READ_API_DATABASE_URL`
 * are set):
 *
 *   planner write (PostgresPlannerRepository) → planner `domain_outbox` (same transaction)
 *     → planner relay (`relayDrainOnce`, PostgresEventBackbone) → shared `event_backbone.messages`
 *     → read-api consume (the composed runtime) → L4 gap buffer while WARMING
 *     → historical bootstrap through the REAL planner snapshot route (HTTP, Stage-1 caller `read-api`)
 *     → L4 `learner_home_planner_days` / `learner_home_planner_tasks`, then live day events.
 *
 * Only the Account / Preparation owner (eligibility + migrated baseline) and the unused Progress, Exams (W4-M) and
 * Analytics (W4-N) destinations are local stand-ins — they are not part of the Planner source path.
 *
 * Also proves W4-L D1 (amended, §6.1): a worst-case planner day (100 tasks, every field at its maximum — 200-code-point
 * titles of 1-, 2- and 4-byte characters, 128-character keys) passes the contract validator and is admitted by the
 * planner outbox, the backbone and the read-api gap buffer under the 262 144-byte envelope CHECKs.
 *
 * Placement: a root test (`src/test/`), because a test under `services/read-api/src/__tests__` must not import another
 * service (read-api scope fence) and vice versa; test files are outside the runtime boundary audit
 * (`scripts/check-core-runtime-boundaries.ts` skips `*.test.ts`). Synthetic learners and credentials only.
 */

import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { TestTokenVerifier } from "@kpss/service-core";
import {
  PLANNER_DAY_MAX_TASKS,
  PLANNER_TASK_CATALOG_KEY_MAX_LENGTH,
  PLANNER_TASK_TITLE_MAX_LENGTH,
  validatePlannerDayChangedEvent,
  type PlannerDayChangedEvent,
  type PlannerDayState,
} from "@kpss/contracts";
// --- Planner (producer) ---
import { createTestPlannerDatabase, type TestPostgresInstance } from "../../services/planner-api/src/__tests__/test-pg-helper.js";
import { createTestEventBackbone, type TestBackboneInstance } from "../../services/planner-api/src/__tests__/test-backbone-helper.js";
import { PostgresPlannerRepository } from "../../services/planner-api/src/adapters/postgres-planner-repository.js";
import {
  CanonicalPlannerCurriculumProvider,
  InMemoryPlannerProgressProvider,
  InMemoryPlannerSettingsProvider,
} from "../../services/planner-api/src/adapters/providers.js";
import { createPlannerApp, type PlannerAppInstance } from "../../services/planner-api/src/app.js";
import { MockPlannerClock } from "../../services/planner-api/src/domain/clock.js";
import { relayDrainOnce } from "../../services/planner-api/src/events/outbox-relay.js";
import { PostgresEventBackbone } from "../../services/planner-api/src/events/postgres-event-backbone.js";
import { readPlannerStreamSequence } from "../../services/planner-api/src/events/planner-stream.js";
import { buildPlannerDayChangedV1 } from "../../services/planner-api/src/events/materialize-planner-day-changed.js";
import { insertPlannerOutboxEvent } from "../../services/planner-api/src/events/planner-outbox-writer.js";
// --- Read API (consumer) ---
import { composeReadApiRuntime, type ReadApiRuntime } from "../../services/read-api/src/runtime/composition.js";
import { LEARNER_HOME_PROJECTION } from "../../services/read-api/src/projection/study-session-source.js";
import { PLANNER_DAYS_SOURCE_NAME } from "../../services/read-api/src/projection/planner-days-source.js";
import { ACCOUNT_MATERIALIZATION_ELIGIBILITY_PATH } from "../../services/read-api/src/sources/account-materialization-client.js";
import { MIGRATED_BASELINE_PREPARATION_PATH } from "../../services/read-api/src/sources/preparation-baseline-client.js";
import { json, startTestOwner, type TestOwner } from "../../services/read-api/src/__tests__/source-test-server.js";
import { createTestL4Database, type TestDb } from "../../services/read-api/src/__tests__/test-db.js";

const PREP = "00000000-0000-4000-8000-0000000f0e2e";
const READ_API_TO_PLANNER = "synthetic-w4l-e2e-read-api-to-planner-credential";
const SOURCE_CONFIG = { timeoutMs: 5_000, maxAttempts: 1 };
const ENVELOPE_CAP = 262_144;
const curriculum = new CanonicalPlannerCurriculumProvider();

let plannerDb: TestPostgresInstance;
let backboneDb: TestBackboneInstance;
let l4: TestDb;
let repo: PostgresPlannerRepository;
let backbone: PostgresEventBackbone;
let plannerApp: PlannerAppInstance;
let platform: TestOwner;
let progress: TestOwner;
let exams: TestOwner;
let analytics: TestOwner;
let rt: ReadApiRuntime;

beforeAll(async () => {
  plannerDb = await createTestPlannerDatabase();
  backboneDb = await createTestEventBackbone(); // the Planner relay's OWN backbone migration (pinned equal to Progress's)
  l4 = await createTestL4Database();
  repo = new PostgresPlannerRepository(plannerDb.sql);
  backbone = new PostgresEventBackbone(backboneDb.sql);
  // A persistent live planner DB may hold unrelated pending rows from other runs: start from an empty queue.
  await plannerDb.sql`UPDATE domain_outbox SET processed_at = NOW() WHERE processed_at IS NULL`;

  // The REAL Planner HTTP service; its Stage-1 registry knows exactly the read-api caller.
  plannerApp = createPlannerApp({
    config: {
      port: 0,
      environment: "test",
      serviceName: "kpss-planner-w4l-e2e",
      serviceAuthCallersJson: JSON.stringify({ "read-api": READ_API_TO_PLANNER }),
    },
    verifier: new TestTokenVerifier(),
    repository: repo,
    clock: new MockPlannerClock("2026-07-15"),
    progressProvider: new InMemoryPlannerProgressProvider(),
    settingsProvider: new InMemoryPlannerSettingsProvider(),
    curriculumProvider: curriculum,
  });
  const plannerBase = `http://127.0.0.1:${(await plannerApp.server.listen(0)).port}`;

  // Stand-ins OUTSIDE the planner path: the Account / Preparation owner states every learner eligible.
  platform = await startTestOwner((req, res) => {
    const url = new URL(req.url ?? "/", "http://owner.invalid");
    const userId = (url.searchParams.get("userId") ?? "").toLowerCase();
    if (url.pathname === ACCOUNT_MATERIALIZATION_ELIGIBILITY_PATH) return json(res, 200, { userId, eligible: true });
    if (url.pathname === MIGRATED_BASELINE_PREPARATION_PATH) return json(res, 200, { userId, preparationId: PREP, origin: "migration_baseline" });
    return json(res, 500, {});
  });
  progress = await startTestOwner((_req, res) => json(res, 500, {})); // never reached on the planner path
  exams = await startTestOwner((_req, res) => json(res, 500, {})); // never reached on the planner path (W4-M source)
  analytics = await startTestOwner((_req, res) => json(res, 500, {})); // never reached on the planner path (W4-N source)

  rt = composeReadApiRuntime({
    l4: l4.sql,
    backbone: backboneDb.sql,
    platform: { baseUrl: platform.baseUrl, credential: "synthetic-w4l-e2e-platform-credential", ...SOURCE_CONFIG },
    progress: { baseUrl: progress.baseUrl, credential: "synthetic-w4l-e2e-progress-credential", ...SOURCE_CONFIG },
    planner: { baseUrl: plannerBase, credential: READ_API_TO_PLANNER, ...SOURCE_CONFIG },
    exams: { baseUrl: exams.baseUrl, credential: "synthetic-w4l-e2e-exams-credential", ...SOURCE_CONFIG },
    analytics: { baseUrl: analytics.baseUrl, credential: "synthetic-w4l-e2e-analytics-credential", ...SOURCE_CONFIG },
    batchSize: 100,
  });
});

afterAll(async () => {
  await Promise.allSettled([plannerApp?.close(), platform?.close(), progress?.close(), exams?.close(), analytics?.close()]);
  await Promise.allSettled([plannerDb?.close(), backboneDb?.close(), l4?.close()]);
});

/** Drain the planner outbox to the backbone until nothing is pending. Returns the number published. */
async function relayAll(): Promise<number> {
  // W8-P isolation (W7-P precedent): planner writes also commit `learner_planner_facts` rows (the W8 Planner facts,
  // pinned in planner-api `planner-fact-producer.test.ts`); this file pins the planner.day.changed relay counts only.
  await plannerDb.sql`DELETE FROM domain_outbox WHERE aggregate_type = 'learner_planner_facts'`;
  let published = 0;
  for (let i = 0; i < 50; i++) {
    const r = await relayDrainOnce(plannerDb.sql, backbone, { batchSize: 200 });
    expect(r.failed, "relay failures").toBe(0);
    expect(r.rejectedBySourceAuthority, "relay source-authority rejections").toBe(0);
    published += r.published;
    if (r.claimed === 0) return published;
  }
  throw new Error("relay did not drain");
}

/** Consume the backbone until the read-api consumer has nothing pending. Returns the summed outcomes. */
async function consumeAll(): Promise<Record<string, number>> {
  const outcomes: Record<string, number> = {};
  for (let i = 0; i < 50; i++) {
    const pass = await rt.consume();
    for (const [k, v] of Object.entries(pass.byOutcome)) outcomes[k] = (outcomes[k] ?? 0) + v;
    if (Number((await rt.projectionStats()).backbonePending) === 0) return outcomes;
  }
  throw new Error("consumer did not drain");
}

async function plannerStream(userId: string): Promise<{ state: string; lastApplied: number } | null> {
  const rows = await l4.sql`
    SELECT stream_state, last_applied_sequence FROM projection_checkpoints
    WHERE projection_name = ${LEARNER_HOME_PROJECTION.name} AND projection_version = ${LEARNER_HOME_PROJECTION.version}
      AND source_name = ${PLANNER_DAYS_SOURCE_NAME} AND source_stream = ${userId}
  `;
  return rows[0] ? { state: String(rows[0].stream_state), lastApplied: Number(rows[0].last_applied_sequence) } : null;
}

async function gapBufferRows(userId: string): Promise<Array<{ sequence: number; size: number }>> {
  const rows = await l4.sql`
    SELECT sequence, pg_column_size((envelope::text)::jsonb) AS size FROM projection_gap_buffer
    WHERE projection_name = ${LEARNER_HOME_PROJECTION.name} AND source_name = ${PLANNER_DAYS_SOURCE_NAME} AND source_stream = ${userId}
    ORDER BY sequence
  `;
  return rows.map((r) => ({ sequence: Number(r.sequence), size: Number(r.size) }));
}

/** One normalized planner day (identical shape for both stores, so source and projection compare field by field). */
type Day = Omit<PlannerDayState, "userId">;

/** The learner's authoritative planner state, read RAW from the Planner DB (independent of both services' mappers). */
async function sourceState(userId: string): Promise<Day[]> {
  const days = await plannerDb.sql`
    SELECT id::text AS id, to_char(date, 'YYYY-MM-DD') AS d, day_number, phase, is_buffer, is_rest_day, is_exam_day,
           (closed_at IS NOT NULL) AS closed
    FROM program_days WHERE user_id = ${userId}::uuid ORDER BY date
  `;
  const tasks = await plannerDb.sql`
    SELECT id::text AS id, program_day_id::text AS day, type, status, title, subject_key, topic_key, target_questions,
           (carried_from_task_id IS NOT NULL) AS carried, sort_order
    FROM tasks WHERE user_id = ${userId}::uuid ORDER BY program_day_id, sort_order, id
  `;
  return days.map((d) => ({
    programDayId: String(d.id),
    date: String(d.d),
    dayNumber: Number(d.day_number),
    phase: String(d.phase) as Day["phase"],
    isBuffer: Boolean(d.is_buffer),
    isRestDay: Boolean(d.is_rest_day),
    isExamDay: Boolean(d.is_exam_day),
    closed: Boolean(d.closed),
    tasks: tasks
      .filter((t) => String(t.day) === String(d.id))
      .map((t) => ({
        taskId: String(t.id),
        type: String(t.type) as Day["tasks"][number]["type"],
        status: String(t.status) as Day["tasks"][number]["status"],
        title: String(t.title),
        subjectKey: t.subject_key === null ? null : String(t.subject_key),
        topicKey: t.topic_key === null ? null : String(t.topic_key),
        targetQuestions: t.target_questions === null ? null : Number(t.target_questions),
        carried: Boolean(t.carried),
        sortOrder: Number(t.sort_order),
      })),
  }));
}

/** The learner's PROJECTED planner state, read RAW from the read-api L4 tables. */
async function projectedState(userId: string): Promise<Day[]> {
  const v = LEARNER_HOME_PROJECTION.version;
  const days = await l4.sql`
    SELECT program_day_id::text AS id, to_char(day_date, 'YYYY-MM-DD') AS d, day_number, phase, is_buffer, is_rest_day, is_exam_day, closed
    FROM learner_home_planner_days WHERE projection_version = ${v} AND user_id = ${userId}::uuid ORDER BY day_date
  `;
  const tasks = await l4.sql`
    SELECT task_id::text AS id, program_day_id::text AS day, task_type, status, title, subject_key, topic_key, target_questions, carried, sort_order
    FROM learner_home_planner_tasks WHERE projection_version = ${v} AND user_id = ${userId}::uuid ORDER BY program_day_id, sort_order, task_id
  `;
  return days.map((d) => ({
    programDayId: String(d.id),
    date: String(d.d),
    dayNumber: Number(d.day_number),
    phase: String(d.phase) as Day["phase"],
    isBuffer: Boolean(d.is_buffer),
    isRestDay: Boolean(d.is_rest_day),
    isExamDay: Boolean(d.is_exam_day),
    closed: Boolean(d.closed),
    tasks: tasks
      .filter((t) => String(t.day) === String(d.id))
      .map((t) => ({
        taskId: String(t.id),
        type: String(t.task_type) as Day["tasks"][number]["type"],
        status: String(t.status) as Day["tasks"][number]["status"],
        title: String(t.title),
        subjectKey: t.subject_key === null ? null : String(t.subject_key),
        topicKey: t.topic_key === null ? null : String(t.topic_key),
        targetQuestions: t.target_questions === null ? null : Number(t.target_questions),
        carried: Boolean(t.carried),
        sortOrder: Number(t.sort_order),
      })),
  }));
}

describe("W4-L end to end — planner write → outbox → relay → backbone → read-api → L4", () => {
  it("historical bootstrap through the real snapshot route, then live day events, keep L4 equal to the planner source", async () => {
    const userId = randomUUID();

    // 1. a REAL planner write: provisioning creates 82 program days → 82 events in the planner outbox (same transaction)
    await repo.ensureProvisioned(userId, "2026-07-15", curriculum);
    expect(await readPlannerStreamSequence(plannerDb.sql, userId)).toBe(82);
    expect(await relayAll()).toBe(82);
    const onBackbone = await backboneDb.sql`
      SELECT count(*)::int AS n FROM event_backbone.messages WHERE aggregate_id = ${userId} AND event_type = 'planner.day.changed'
    `;
    expect(Number(onBackbone[0].n)).toBe(82);

    // 2. the read-api consumes them: the learner has no baseline yet, so all 82 are BUFFERED (WARMING), nothing projected
    const buffered = await consumeAll();
    expect(buffered.BUFFERED_WARMING).toBeGreaterThanOrEqual(82);
    expect(await plannerStream(userId)).toMatchObject({ state: "WARMING" });
    expect((await gapBufferRows(userId)).map((r) => r.sequence)).toEqual(Array.from({ length: 82 }, (_, i) => i + 1));
    expect(await projectedState(userId)).toEqual([]);
    expect(await rt.listWarmingLearners(500, [], PLANNER_DAYS_SOURCE_NAME)).toContain(userId);

    // 3. another real write lands in the planner (sequence 83) but is NOT relayed yet — the snapshot will include it
    const day3 = (await repo.getProgramDay(userId, 3))!;
    const firstTask = day3.tasks[0];
    expect(firstTask).toBeDefined();
    await repo.setTaskStatus(userId, firstTask.id, { status: "tamamlandi" });
    expect(await readPlannerStreamSequence(plannerDb.sql, userId)).toBe(83);

    // 4. historical bootstrap: the read-api calls the REAL planner snapshot route (Stage-1 caller read-api) and attaches
    //    the learner's whole planner state at W = 83; the buffered 1..82 are covered by the baseline
    const result = await rt.plannerOrchestrator.bootstrapLearner({ userId });
    expect(result).toMatchObject({ status: "attached", preparationId: PREP, watermark: { stream: userId, streamSequence: 83 }, itemCount: 82, streamState: "LIVE" });
    expect(await plannerStream(userId)).toEqual({ state: "LIVE", lastApplied: 83 });
    expect(await gapBufferRows(userId)).toEqual([]);
    const afterBootstrap = await projectedState(userId);
    expect(afterBootstrap).toHaveLength(82);
    expect(afterBootstrap.reduce((n, d) => n + d.tasks.length, 0)).toBe(399);
    expect(afterBootstrap).toEqual(await sourceState(userId));
    expect(afterBootstrap.find((d) => d.programDayId === day3.id)?.tasks.find((t) => t.taskId === firstTask.id)?.status).toBe("tamamlandi");

    // 5. the late relay of event 83 is a duplicate of the baseline: consumed and acked, nothing changes
    expect(await relayAll()).toBe(1);
    await consumeAll();
    expect(await plannerStream(userId)).toEqual({ state: "LIVE", lastApplied: 83 });
    expect(await projectedState(userId)).toEqual(afterBootstrap);

    // 6. live: several real writes of different kinds, relayed and consumed → applied in order, L4 == source
    const progressProvider = new InMemoryPlannerProgressProvider();
    await repo.appendTask(userId, "2026-07-15", { type: "deneme_analizi", title: "W4-L e2e — deneme analizi", subjectKey: "matematik", topicKey: "problemler", targetQuestions: 40, date: day3.date });
    await repo.carryOverPendingTasks(userId, day3.date, progressProvider); // day 3 → day 4 (two days in one write)
    await repo.sealDay(userId, day3.date);
    await repo.declareRestDay(userId, (await repo.getProgramDay(userId, 6))!.id);
    const sequence = await readPlannerStreamSequence(plannerDb.sql, userId);
    expect(sequence).toBeGreaterThan(85);
    expect(await relayAll()).toBe(sequence - 83);
    const live = await consumeAll();
    // The events of ONE write share the outbox `created_at`, so the relay may publish them in either order: a later
    // sequence that arrives first is BUFFERED_GAP and applied when the missing one lands. Never quarantined.
    expect(Object.keys(live).every((outcome) => outcome === "APPLIED" || outcome === "BUFFERED_GAP"), JSON.stringify(live)).toBe(true);
    expect((live.APPLIED ?? 0) + (live.BUFFERED_GAP ?? 0)).toBe(sequence - 83);
    expect(await plannerStream(userId)).toEqual({ state: "LIVE", lastApplied: sequence });
    expect(await gapBufferRows(userId)).toEqual([]);
    const final = await projectedState(userId);
    expect(final).toEqual(await sourceState(userId));
    const sealed = final.find((d) => d.programDayId === day3.id)!;
    expect(sealed.closed).toBe(true);
    expect(sealed.tasks.some((t) => t.title === "W4-L e2e — deneme analizi")).toBe(true);
    expect(final.find((d) => d.dayNumber === 6)?.isRestDay).toBe(true);
  });
});

/** A planner day with every field at its contract maximum: 100 tasks, 200-code-point titles, 128-char keys (D5). */
function worstCaseDay(userId: string, titleChar: string): PlannerDayState {
  const types = ["deneme_analizi", "yanlis_analizi"] as const; // the longest task type literals
  return {
    userId,
    programDayId: randomUUID(),
    date: "2026-12-31",
    dayNumber: 82,
    phase: "gelisim", // the longest phase literal
    isBuffer: true,
    isRestDay: true,
    isExamDay: true,
    closed: true,
    tasks: Array.from({ length: PLANNER_DAY_MAX_TASKS }, (_, i) => ({
      taskId: randomUUID(),
      type: types[i % 2],
      status: "tamamlandi" as const, // the longest status literal
      title: titleChar.repeat(PLANNER_TASK_TITLE_MAX_LENGTH),
      subjectKey: "s".repeat(PLANNER_TASK_CATALOG_KEY_MAX_LENGTH),
      topicKey: "t".repeat(PLANNER_TASK_CATALOG_KEY_MAX_LENGTH),
      targetQuestions: 32767,
      carried: true,
      sortOrder: -32768 + i, // six-character sort orders
    })),
  };
}

function worstCaseEvent(day: PlannerDayState, sequence: number): PlannerDayChangedEvent {
  return buildPlannerDayChangedV1(
    { userId: day.userId, streamSequence: sequence, eventId: randomUUID(), occurredAt: "2026-12-31T23:59:59.999Z" },
    day,
    {
      correlationId: "c".repeat(64),
      causationId: "d".repeat(64),
      traceparent: `00-${"a".repeat(32)}-${"b".repeat(16)}-01`,
      tracestate: `vendor=${"v".repeat(505)}`, // 512 characters, the tracestate maximum
    },
  );
}

/** The uncompressed byte size the `pg_column_size(envelope)` CHECKs measure for this envelope. */
async function envelopeBytes(event: PlannerDayChangedEvent): Promise<number> {
  const [row] = await plannerDb.sql`SELECT pg_column_size(${JSON.stringify(event)}::jsonb) AS size`;
  return Number(row.size);
}

describe("W4-L D1 (amended) — a worst-case planner day fits the 262 144-byte envelope bound end to end", () => {
  // Title characters by UTF-8 width: ASCII (1 byte), Turkish 'ğ' (2 bytes), an emoji (4 bytes, a UTF-16 surrogate pair).
  const WIDTHS: Array<[string, string, number]> = [
    ["1-byte (ASCII)", "T", 8192],
    ["2-byte (Turkish)", "ğ", 65_536],
    ["4-byte (emoji)", "\u{1F4DA}", 65_536],
  ];

  it.each(WIDTHS)(
    "%s titles: passes the contract validator and is admitted by the planner outbox, the backbone and the read-api gap buffer",
    async (_name, titleChar, formerBoundExceeded) => {
      const userId = randomUUID();
      const day = worstCaseDay(userId, titleChar);
      const event = worstCaseEvent(day, 1);
      expect(validatePlannerDayChangedEvent(event)).toBe(true);
      expect(event.payload.tasks).toHaveLength(100);
      expect(PLANNER_TASK_CATALOG_KEY_MAX_LENGTH).toBe(128);
      for (const t of event.payload.tasks) {
        expect(Array.from(t.title)).toHaveLength(PLANNER_TASK_TITLE_MAX_LENGTH);
        expect(t.subjectKey).toHaveLength(128);
        expect(t.topicKey).toHaveLength(128);
      }
      expect(event.tracestate).toHaveLength(512);
      const bytes = await envelopeBytes(event);
      expect(bytes).toBeGreaterThan(formerBoundExceeded); // a former (8 KiB) / interim (64 KiB) CHECK would have refused it
      expect(bytes).toBeLessThanOrEqual(ENVELOPE_CAP);

      // planner outbox (its own CHECK), written the way every planner write path writes it
      await plannerDb.sql.begin(async (tx) => {
        await insertPlannerOutboxEvent(tx, event);
      });
      // relay → backbone (its own CHECK)
      expect(await relayAll()).toBe(1);
      const [onBackbone] = await backboneDb.sql`
        SELECT pg_column_size((envelope::text)::jsonb) AS size FROM event_backbone.messages WHERE event_id = ${event.eventId}::uuid
      `;
      expect(Number(onBackbone.size)).toBe(bytes);
      // read-api consume → the learner is WARMING → the envelope is buffered (the gap buffer's own CHECK)
      const outcomes = await consumeAll();
      expect(outcomes.BUFFERED_WARMING).toBeGreaterThanOrEqual(1);
      expect(await gapBufferRows(userId)).toEqual([{ sequence: 1, size: bytes }]);
    },
  );
});

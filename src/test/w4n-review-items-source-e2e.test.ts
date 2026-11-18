/**
 * W4-N — the Progress review-item projection source END TO END across the service boundary
 * (docs/architecture/W4N_REMAINING_TILE_SOURCES.md §1, §3, §5), over the REAL code of both services and three distinct
 * logical databases (embedded PGlite each under `npm test`, or the repository's live lanes when
 * `TEST_PROGRESS_DATABASE_URL` / `EVENT_BACKBONE_DATABASE_URL` / `TEST_READ_API_DATABASE_URL` are set). Mirror of
 * `w4m-exams-source-e2e.test.ts`:
 *
 *   progress write (the PostgreSQL repositories: createSrItem / createWrongAnswer / setTopicCompleted / recordReview /
 *     deleteWrongAnswer / importBackup) → progress `domain_outbox` (same transaction, the SECOND aggregate next to the
 *     study sessions) → the EXISTING progress relay (`relayDrainOnce`, PostgresEventBackbone)
 *     → shared `event_backbone.messages` → read-api consume (the composed runtime) → L4 gap buffer while WARMING
 *     → historical bootstrap through the REAL review-item snapshot route (HTTP, Stage-1 caller `read-api`)
 *     → L4 `learner_home_review_items`, then live review-item events (incl. tombstones from the wrong-answer cascade and
 *       from an import).
 *
 * Only the Account / Preparation owner (eligibility + migrated baseline) and the unused Planner, Exams and Analytics
 * destinations are local stand-ins — they are not part of the review-item source path.
 *
 * Also proves the envelope bounds for this source: a worst-case review item (24-character ref type / status, a
 * 128-character topic id of 1-, 2- and 4-byte characters, every number at its extreme, maximal trace context) passes
 * the contract validator and is admitted by Progress's OWN 8 KiB outbox, the shared backbone (262 144) and the read-api
 * gap buffer.
 *
 * Expected values are read RAW from the Progress `sr_items` table with SQL (never through either service's mapper) and
 * compared with the L4 table read RAW the same way. Placement: a root test (`src/test/`), because a service test must
 * not import another service (scope fences); test files are outside the runtime boundary audit. Synthetic learners and
 * credentials only.
 */

import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { TestTokenVerifier } from "@kpss/service-core";
import {
  REVIEW_ITEM_TEXT_MAX_LENGTH,
  REVIEW_ITEM_TOPIC_ID_MAX_LENGTH,
  validateReviewItemChangedEvent,
  type ReviewItemChangedEvent,
  type ReviewItemLiveState,
  type SrItemDto,
} from "@kpss/contracts";
// --- Progress (producer) ---
import { createTestProgressDatabase, type TestPostgresInstance } from "../../services/progress-api/src/__tests__/test-pg-helper.js";
import { createTestEventBackbone, type TestBackboneInstance } from "../../services/progress-api/src/__tests__/test-backbone-helper.js";
import { createPostgresProgressRepositories } from "../../services/progress-api/src/adapters/postgres-progress-repository.js";
import type { ProgressRepositories } from "../../services/progress-api/src/domain/types.js";
import { createProgressApp, type ProgressAppInstance } from "../../services/progress-api/src/app.js";
import { relayDrainOnce } from "../../services/progress-api/src/events/outbox-relay.js";
import { PostgresEventBackbone } from "../../services/progress-api/src/events/postgres-event-backbone.js";
import { readReviewItemStreamSequence } from "../../services/progress-api/src/events/review-item-stream.js";
import { materializeReviewItemChangedV1 } from "../../services/progress-api/src/events/materialize-review-item-changed.js";
import { insertProgressOutboxEvent } from "../../services/progress-api/src/events/progress-outbox-writer.js";
// --- Read API (consumer) ---
import { composeReadApiRuntime, type ReadApiRuntime } from "../../services/read-api/src/runtime/composition.js";
import { LEARNER_HOME_PROJECTION } from "../../services/read-api/src/projection/study-session-source.js";
import { PROGRESS_REVIEW_ITEMS_SOURCE_NAME } from "../../services/read-api/src/projection/progress-review-items-source.js";
import { ACCOUNT_MATERIALIZATION_ELIGIBILITY_PATH } from "../../services/read-api/src/sources/account-materialization-client.js";
import { MIGRATED_BASELINE_PREPARATION_PATH } from "../../services/read-api/src/sources/preparation-baseline-client.js";
import { json, startTestOwner, type TestOwner } from "../../services/read-api/src/__tests__/source-test-server.js";
import { createTestL4Database, type TestDb } from "../../services/read-api/src/__tests__/test-db.js";

const PREP = "00000000-0000-4000-8000-0000000f0e4e";
const READ_API_TO_PROGRESS = "synthetic-w4n-e2e-read-api-to-progress-credential";
const SOURCE_CONFIG = { timeoutMs: 5_000, maxAttempts: 1 };
const PROGRESS_OUTBOX_CAP = 8_192;
const ENVELOPE_CAP = 262_144;

let progressDb: TestPostgresInstance;
let backboneDb: TestBackboneInstance;
let l4: TestDb;
let repos: ProgressRepositories;
let backbone: PostgresEventBackbone;
let progressApp: ProgressAppInstance;
let platform: TestOwner;
let planner: TestOwner;
let exams: TestOwner;
let analytics: TestOwner;
let rt: ReadApiRuntime;

beforeAll(async () => {
  progressDb = await createTestProgressDatabase();
  backboneDb = await createTestEventBackbone(); // the Progress relay's OWN backbone migration (pinned equal to the others)
  l4 = await createTestL4Database();
  repos = createPostgresProgressRepositories(progressDb.sql);
  backbone = new PostgresEventBackbone(backboneDb.sql);
  // A persistent live progress DB may hold unrelated pending rows from other runs: start from an empty queue.
  await progressDb.sql`UPDATE domain_outbox SET processed_at = NOW() WHERE processed_at IS NULL`;

  // The REAL Progress HTTP service; its Stage-1 registry knows exactly the read-api caller.
  progressApp = createProgressApp({
    config: {
      port: 0,
      environment: "test",
      serviceName: "kpss-progress-w4n-e2e",
      serviceAuthCallersJson: JSON.stringify({ "read-api": READ_API_TO_PROGRESS }),
    },
    verifier: new TestTokenVerifier(),
    repositories: repos,
  });
  const progressBase = `http://127.0.0.1:${(await progressApp.server.listen(0)).port}`;

  // Stand-ins OUTSIDE the review-item path: the Account / Preparation owner states every learner eligible.
  platform = await startTestOwner((req, res) => {
    const url = new URL(req.url ?? "/", "http://owner.invalid");
    const userId = (url.searchParams.get("userId") ?? "").toLowerCase();
    if (url.pathname === ACCOUNT_MATERIALIZATION_ELIGIBILITY_PATH) return json(res, 200, { userId, eligible: true });
    if (url.pathname === MIGRATED_BASELINE_PREPARATION_PATH) return json(res, 200, { userId, preparationId: PREP, origin: "migration_baseline" });
    return json(res, 500, {});
  });
  planner = await startTestOwner((_req, res) => json(res, 500, {})); // never reached on the review-item path
  exams = await startTestOwner((_req, res) => json(res, 500, {})); // never reached on the review-item path
  analytics = await startTestOwner((_req, res) => json(res, 500, {})); // never reached on the review-item path

  rt = composeReadApiRuntime({
    l4: l4.sql,
    backbone: backboneDb.sql,
    platform: { baseUrl: platform.baseUrl, credential: "synthetic-w4n-e2e-platform-credential", ...SOURCE_CONFIG },
    // review items are a route of the SAME Progress destination: one base URL, one credential
    progress: { baseUrl: progressBase, credential: READ_API_TO_PROGRESS, ...SOURCE_CONFIG },
    planner: { baseUrl: planner.baseUrl, credential: "synthetic-w4n-e2e-planner-credential", ...SOURCE_CONFIG },
    exams: { baseUrl: exams.baseUrl, credential: "synthetic-w4n-e2e-exams-credential", ...SOURCE_CONFIG },
    analytics: { baseUrl: analytics.baseUrl, credential: "synthetic-w4n-e2e-analytics-credential", ...SOURCE_CONFIG },
    batchSize: 100,
  });
});

afterAll(async () => {
  await Promise.allSettled([progressApp?.close(), platform?.close(), planner?.close(), exams?.close(), analytics?.close()]);
  await Promise.allSettled([progressDb?.close(), backboneDb?.close(), l4?.close()]);
});

/** Drain the progress outbox to the backbone until nothing is pending. Returns the number published. */
async function relayAll(): Promise<number> {
  let published = 0;
  // W7-P isolation (W4-A precedent): the review-item writes also commit `learner_learning_facts` rows (the Learning
  // facts, pinned in progress-api `learning-fact-producer.test.ts`); this file pins the review-item relay counts only.
  await progressDb.sql`DELETE FROM domain_outbox WHERE aggregate_type = 'learner_learning_facts'`;
  for (let i = 0; i < 50; i++) {
    const r = await relayDrainOnce(progressDb.sql, backbone, { batchSize: 200 });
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

async function reviewStream(userId: string): Promise<{ state: string; lastApplied: number } | null> {
  const rows = await l4.sql`
    SELECT stream_state, last_applied_sequence FROM projection_checkpoints
    WHERE projection_name = ${LEARNER_HOME_PROJECTION.name} AND projection_version = ${LEARNER_HOME_PROJECTION.version}
      AND source_name = ${PROGRESS_REVIEW_ITEMS_SOURCE_NAME} AND source_stream = ${userId}
  `;
  return rows[0] ? { state: String(rows[0].stream_state), lastApplied: Number(rows[0].last_applied_sequence) } : null;
}

async function gapBufferRows(userId: string): Promise<Array<{ sequence: number; size: number }>> {
  const rows = await l4.sql`
    SELECT sequence, pg_column_size((envelope::text)::jsonb) AS size FROM projection_gap_buffer
    WHERE projection_name = ${LEARNER_HOME_PROJECTION.name} AND source_name = ${PROGRESS_REVIEW_ITEMS_SOURCE_NAME} AND source_stream = ${userId}
    ORDER BY sequence
  `;
  return rows.map((r) => ({ sequence: Number(r.sequence), size: Number(r.size) }));
}

async function reviewEventsOnBackbone(userId: string): Promise<number> {
  const rows = await backboneDb.sql`
    SELECT count(*)::int AS n FROM event_backbone.messages WHERE aggregate_id = ${userId} AND event_type = 'review.item.changed'
  `;
  return Number(rows[0].n);
}

/** One normalized review item (identical shape for both stores, so source and projection compare field by field). */
interface Item {
  reviewItemId: string;
  refType: string;
  topicId: string | null;
  wrongAnswerId: string | null;
  currentStep: number;
  nextReviewDate: string;
  status: string;
  lapseCount: number;
}

function normalize(rows: ReadonlyArray<Record<string, unknown>>): Item[] {
  return rows.map((r) => ({
    reviewItemId: String(r.id),
    refType: String(r.ref_type),
    topicId: r.topic_id === null ? null : String(r.topic_id),
    wrongAnswerId: r.wa === null ? null : String(r.wa),
    currentStep: Number(r.current_step),
    nextReviewDate: String(r.d),
    status: String(r.status),
    lapseCount: Number(r.lapse_count),
  }));
}

/** The learner's authoritative review items, read RAW from the Progress DB, in snapshot order (independent of mappers). */
async function sourceState(userId: string): Promise<Item[]> {
  return normalize(
    await progressDb.sql.unsafe(
      `SELECT id::text AS id, ref_type, topic_id, wrong_answer_id::text AS wa, current_step,
              to_char(next_review_date, 'YYYY-MM-DD') AS d, status, lapse_count
       FROM sr_items WHERE user_id = $1::uuid ORDER BY next_review_date ASC, id ASC`,
      [userId],
    ),
  );
}

/** The learner's PROJECTED review items, read RAW from the read-api L4 table, in the same order. */
async function projectedState(userId: string): Promise<Item[]> {
  return normalize(
    await l4.sql.unsafe(
      `SELECT review_item_id::text AS id, ref_type, topic_id, wrong_answer_id::text AS wa, current_step,
              to_char(next_review_date, 'YYYY-MM-DD') AS d, status, lapse_count
       FROM learner_home_review_items WHERE projection_version = $1 AND user_id = $2::uuid
       ORDER BY next_review_date ASC, review_item_id ASC`,
      [LEARNER_HOME_PROJECTION.version, userId],
    ),
  );
}

describe("W4-N end to end — progress review-item write → outbox → relay → backbone → read-api → L4", () => {
  it("historical bootstrap through the real snapshot route, then live review-item events, keep L4 equal to the progress source", async () => {
    const userId = randomUUID();

    // 1. REAL progress writes, one review-item event each (each in its write's transaction): a konu item, a wrong answer
    //    (its yanlis item, due tomorrow) and a completed topic (its konu item, due tomorrow)
    const a = await repos.sr.createSrItem(userId, { refType: "konu", topicId: "problemler", nextReviewDate: "2026-09-10" });
    const { id: waId } = await repos.wrongAnswers.createWrongAnswer(userId, {
      subjectId: "matematik",
      topicId: "problemler",
      mistakeReason: "işlem hatası",
      correctReasoning: "önce parantez",
    });
    expect(await repos.progress.setTopicCompleted(userId, "sozcukte-anlam")).toMatchObject({ isCompleted: true, srItemCreated: true });
    expect(await readReviewItemStreamSequence(progressDb.sql, userId)).toBe(3);
    const [bRow] = await progressDb.sql`SELECT id::text AS id FROM sr_items WHERE user_id = ${userId}::uuid AND wrong_answer_id = ${waId}::uuid`;
    const [cRow] = await progressDb.sql`SELECT id::text AS id FROM sr_items WHERE user_id = ${userId}::uuid AND topic_id = 'sozcukte-anlam'`;
    const b = String(bRow.id);
    const c = String(cRow.id);
    expect(await relayAll()).toBe(3);
    expect(await reviewEventsOnBackbone(userId)).toBe(3);

    // 2. the read-api consumes them: the learner has no baseline yet, so all 3 are BUFFERED (WARMING), nothing projected
    const buffered = await consumeAll();
    expect(buffered.BUFFERED_WARMING).toBeGreaterThanOrEqual(3);
    expect(await reviewStream(userId)).toMatchObject({ state: "WARMING" });
    expect((await gapBufferRows(userId)).map((r) => r.sequence)).toEqual([1, 2, 3]);
    expect(await projectedState(userId)).toEqual([]);
    expect(await rt.listWarmingLearners(500, [], PROGRESS_REVIEW_ITEMS_SOURCE_NAME)).toContain(userId);

    // 3. another real write lands (a review of A: hatirladim 1 → 3, due +3 days → sequence 4) but is NOT relayed yet —
    //    the snapshot will include it
    await repos.sr.recordReview(userId, a.id, "hatirladim", "2026-09-10");
    expect(await readReviewItemStreamSequence(progressDb.sql, userId)).toBe(4);

    // 4. historical bootstrap: the read-api calls the REAL review-item snapshot route (Stage-1 caller read-api) and
    //    attaches the learner's live items at W = 4; the buffered 1..3 are covered by the baseline
    const result = await rt.reviewItemsOrchestrator.bootstrapLearner({ userId });
    expect(result).toMatchObject({ status: "attached", preparationId: PREP, watermark: { stream: userId, streamSequence: 4 }, itemCount: 3, streamState: "LIVE" });
    expect(await reviewStream(userId)).toEqual({ state: "LIVE", lastApplied: 4 });
    expect(await gapBufferRows(userId)).toEqual([]);
    const afterBootstrap = await projectedState(userId);
    expect(afterBootstrap).toEqual(await sourceState(userId));
    expect(afterBootstrap.map((x) => x.reviewItemId).sort()).toEqual([a.id, b, c].sort());
    // literal expectations, independent of every mapper: A is the earliest due (2026-09-13 precedes "tomorrow")
    expect(afterBootstrap[0]).toEqual({
      reviewItemId: a.id,
      refType: "konu",
      topicId: "problemler",
      wrongAnswerId: null,
      currentStep: 3,
      nextReviewDate: "2026-09-13",
      status: "aktif",
      lapseCount: 0,
    });
    expect(afterBootstrap.find((x) => x.reviewItemId === b)).toMatchObject({ refType: "yanlis", wrongAnswerId: waId, currentStep: 1, status: "aktif" });
    expect(afterBootstrap.find((x) => x.reviewItemId === c)).toMatchObject({ refType: "konu", topicId: "sozcukte-anlam", wrongAnswerId: null, currentStep: 1 });

    // 5. the late relay of event 4 is a duplicate of the baseline: consumed and acked, nothing changes
    expect(await relayAll()).toBe(1);
    await consumeAll();
    expect(await reviewStream(userId)).toEqual({ state: "LIVE", lastApplied: 4 });
    expect(await projectedState(userId)).toEqual(afterBootstrap);

    // 6. live: a lapse on A (5), the wrong answer deleted → its yanlis item B removed by ON DELETE CASCADE → tombstone (6),
    //    then an import of the learner's own export with A dropped, C changed and a new item D (tombstone A, live C and D
    //    → 3 events, 7..9; nothing unchanged is re-emitted)
    await repos.sr.recordReview(userId, a.id, "unuttum", "2026-09-13");
    await repos.wrongAnswers.deleteWrongAnswer(userId, waId);
    expect(await readReviewItemStreamSequence(progressDb.sql, userId)).toBe(6);
    expect(await progressDb.sql`SELECT 1 FROM sr_items WHERE id = ${b}::uuid`).toHaveLength(0);
    const backup = await repos.backup.exportBackup(userId);
    const d = randomUUID();
    const added: SrItemDto = {
      id: d,
      userId,
      refType: "konu",
      topicId: "paragraf",
      wrongAnswerId: null,
      currentStep: 14,
      nextReviewDate: "2026-09-20",
      status: "aktif",
      lapseCount: 3,
      createdAt: "2026-09-01T08:00:00.000Z",
    };
    await repos.backup.importBackup(userId, {
      userTopicProgress: backup.userTopicProgress,
      wrongAnswers: backup.wrongAnswers,
      srItems: [
        ...backup.srItems
          .filter((s) => s.id !== a.id)
          .map((s) => (s.id === c ? { ...s, currentStep: 7 as const, nextReviewDate: "2026-10-01", status: "kalici" as const } : s)),
        added,
      ],
      srReviews: backup.srReviews.filter((r) => r.srItemId !== a.id),
      studySessions: backup.studySessions,
    });
    const sequence = await readReviewItemStreamSequence(progressDb.sql, userId);
    expect(sequence).toBe(9);
    expect(await relayAll()).toBe(sequence - 4);
    const live = await consumeAll();
    // The events of ONE write share the outbox `created_at`, so the relay may publish them in either order: a later
    // sequence that arrives first is BUFFERED_GAP and applied when the missing one lands. Never quarantined.
    expect(Object.keys(live).every((outcome) => outcome === "APPLIED" || outcome === "BUFFERED_GAP"), JSON.stringify(live)).toBe(true);
    expect((live.APPLIED ?? 0) + (live.BUFFERED_GAP ?? 0)).toBe(sequence - 4);
    expect(await reviewStream(userId)).toEqual({ state: "LIVE", lastApplied: sequence });
    expect(await gapBufferRows(userId)).toEqual([]);
    const final = await projectedState(userId);
    expect(final).toEqual(await sourceState(userId));
    expect(final).toEqual([
      { reviewItemId: d, refType: "konu", topicId: "paragraf", wrongAnswerId: null, currentStep: 14, nextReviewDate: "2026-09-20", status: "aktif", lapseCount: 3 },
      { reviewItemId: c, refType: "konu", topicId: "sozcukte-anlam", wrongAnswerId: null, currentStep: 7, nextReviewDate: "2026-10-01", status: "kalici", lapseCount: 0 },
    ]);
    for (const gone of [a.id, b]) expect(final.some((x) => x.reviewItemId === gone)).toBe(false);
  });
});

/** A review item with every field at its contract extreme. */
function worstCaseItem(userId: string, idChar: string): ReviewItemLiveState {
  return {
    userId,
    reviewItemId: randomUUID(),
    deleted: false,
    refType: idChar.repeat(REVIEW_ITEM_TEXT_MAX_LENGTH),
    topicId: idChar.repeat(REVIEW_ITEM_TOPIC_ID_MAX_LENGTH),
    wrongAnswerId: randomUUID(),
    currentStep: 30,
    nextReviewDate: "9999-12-31",
    status: idChar.repeat(REVIEW_ITEM_TEXT_MAX_LENGTH),
    lapseCount: 32767,
  };
}

function worstCaseEvent(item: ReviewItemLiveState, sequence: number): ReviewItemChangedEvent {
  return materializeReviewItemChangedV1(
    { userId: item.userId, state: item, streamSequence: sequence, eventId: randomUUID(), occurredAt: "2026-12-31T23:59:59.999Z" },
    {
      correlationId: "c".repeat(64),
      causationId: "d".repeat(64),
      traceparent: `00-${"a".repeat(32)}-${"b".repeat(16)}-01`,
      tracestate: `vendor=${"v".repeat(505)}`, // 512 characters, the tracestate maximum
    },
  );
}

/** The uncompressed byte size the `pg_column_size(envelope)` CHECKs measure for this envelope. */
async function envelopeBytes(event: ReviewItemChangedEvent): Promise<number> {
  const [row] = await progressDb.sql`SELECT pg_column_size(${JSON.stringify(event)}::jsonb) AS size`;
  return Number(row.size);
}

describe("W4-N — a worst-case review item fits the Progress outbox (8 KiB) and the shared envelope bound end to end", () => {
  // Text characters by UTF-8 width: ASCII (1 byte), Turkish 'ğ' (2 bytes), an emoji (4 bytes, a surrogate pair).
  const WIDTHS: Array<[string, string]> = [
    ["1-byte (ASCII)", "s"],
    ["2-byte (Turkish)", "ğ"],
    ["4-byte (emoji)", "\u{1F4DA}"],
  ];

  it.each(WIDTHS)(
    "%s text: passes the contract validator and is admitted by the progress outbox, the backbone and the read-api gap buffer",
    async (_name, idChar) => {
      const userId = randomUUID();
      const item = worstCaseItem(userId, idChar);
      const event = worstCaseEvent(item, 1);
      expect(validateReviewItemChangedEvent(event)).toBe(true);
      expect(event.payload.deleted).toBe(false);
      if (event.payload.deleted) throw new Error("unreachable");
      expect(Array.from(event.payload.refType)).toHaveLength(24);
      expect(Array.from(event.payload.status)).toHaveLength(24);
      expect(Array.from(event.payload.topicId ?? "")).toHaveLength(128);
      expect(event.tracestate).toHaveLength(512);
      const bytes = await envelopeBytes(event);
      expect(bytes).toBeLessThanOrEqual(PROGRESS_OUTBOX_CAP);
      expect(bytes).toBeLessThanOrEqual(ENVELOPE_CAP);

      // progress outbox (its own 8 KiB CHECK), written the way every progress write path writes it
      await progressDb.sql.begin(async (tx) => {
        await insertProgressOutboxEvent(tx, event);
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

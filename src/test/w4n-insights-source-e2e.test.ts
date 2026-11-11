/**
 * W4-N — the Analytics insight projection source END TO END across the service boundary
 * (docs/architecture/W4N_REMAINING_TILE_SOURCES.md §2, §3, §5), over the REAL code of both services and three distinct
 * logical databases (embedded PGlite each under `npm test`, or the repository's live lanes when
 * `TEST_ANALYTICS_DATABASE_URL` / `EVENT_BACKBONE_DATABASE_URL` / `TEST_READ_API_DATABASE_URL` are set). Mirror of
 * `w4m-exams-source-e2e.test.ts`:
 *
 *   analytics write (PostgresInsightsRepository: reconcileInsights / markInsightRead / archiveInsight / importBackup)
 *     → analytics `domain_outbox` (same transaction) → analytics relay (`relayDrainOnce`, PostgresEventBackbone)
 *     → shared `event_backbone.messages` → read-api consume (the composed runtime) → L4 gap buffer while WARMING
 *     → historical bootstrap through the REAL insight snapshot route (HTTP, Stage-1 caller `read-api`)
 *     → L4 `learner_home_insights`, then live insight events.
 *
 * Only the Account / Preparation owner (eligibility + migrated baseline) and the unused Progress, Planner and Exams
 * destinations are local stand-ins — they are not part of the insight source path.
 *
 * Also proves the shared 262 144-byte envelope bound for this source: a worst-case insight (200-code-point title,
 * 2000-code-point body, 128-character keys of 1-, 2- and 4-byte characters, maximal trace context) passes the contract
 * validator and is admitted by the analytics outbox, the backbone and the read-api gap buffer.
 *
 * Expected values are read RAW from the Analytics `insights` table with SQL (never through either service's mapper) and
 * compared with the L4 table read RAW the same way. Placement: a root test (`src/test/`), because a service test must
 * not import another service (scope fences); test files are outside the runtime boundary audit. Synthetic learners and
 * credentials only.
 */

import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { TestTokenVerifier } from "@kpss/service-core";
import {
  INSIGHT_BODY_MAX_LENGTH,
  INSIGHT_KEY_MAX_LENGTH,
  INSIGHT_TITLE_MAX_LENGTH,
  validateInsightChangedEvent,
  type CreateInsightInput,
  type InsightChangedEvent,
  type InsightDto,
  type InsightLiveState,
  type InsightState,
} from "@kpss/contracts";
// --- Analytics (producer) ---
import { createTestAnalyticsDatabase, type TestAnalyticsPostgresInstance } from "../../services/analytics-api/src/__tests__/test-pg-helper.js";
import { createTestEventBackbone, type TestBackboneInstance } from "../../services/analytics-api/src/__tests__/test-backbone-helper.js";
import { PostgresInsightsRepository } from "../../services/analytics-api/src/adapters/postgres-insights-repository.js";
import { createAnalyticsApp, type AnalyticsAppInstance } from "../../services/analytics-api/src/app.js";
import { relayDrainOnce } from "../../services/analytics-api/src/events/outbox-relay.js";
import { PostgresEventBackbone } from "../../services/analytics-api/src/events/postgres-event-backbone.js";
import { readInsightStreamSequence } from "../../services/analytics-api/src/events/insight-stream.js";
import { buildInsightChangedV1 } from "../../services/analytics-api/src/events/materialize-insight-changed.js";
import { insertAnalyticsOutboxEvent } from "../../services/analytics-api/src/events/analytics-outbox-writer.js";
// --- Read API (consumer) ---
import { composeReadApiRuntime, type ReadApiRuntime } from "../../services/read-api/src/runtime/composition.js";
import { LEARNER_HOME_PROJECTION } from "../../services/read-api/src/projection/study-session-source.js";
import { ANALYTICS_INSIGHTS_SOURCE_NAME } from "../../services/read-api/src/projection/analytics-insights-source.js";
import { ACCOUNT_MATERIALIZATION_ELIGIBILITY_PATH } from "../../services/read-api/src/sources/account-materialization-client.js";
import { MIGRATED_BASELINE_PREPARATION_PATH } from "../../services/read-api/src/sources/preparation-baseline-client.js";
import { json, startTestOwner, type TestOwner } from "../../services/read-api/src/__tests__/source-test-server.js";
import { createTestL4Database, type TestDb } from "../../services/read-api/src/__tests__/test-db.js";

const PREP = "00000000-0000-4000-8000-0000000f0e5e";
const READ_API_TO_ANALYTICS = "synthetic-w4n-e2e-read-api-to-analytics-credential";

/** The live payload of an event (fails the test on a tombstone) — narrows the `insight.changed` union for field access. */
function livePayload(e: { payload: InsightState }): InsightLiveState {
  if (e.payload.deleted) throw new Error(`expected a live insight state, got a tombstone for ${e.payload.insightId}`);
  return e.payload;
}
const SOURCE_CONFIG = { timeoutMs: 5_000, maxAttempts: 1 };
const ENVELOPE_CAP = 262_144;

let analyticsDb: TestAnalyticsPostgresInstance;
let backboneDb: TestBackboneInstance;
let l4: TestDb;
let repo: PostgresInsightsRepository;
let backbone: PostgresEventBackbone;
let analyticsApp: AnalyticsAppInstance;
let platform: TestOwner;
let progress: TestOwner;
let planner: TestOwner;
let exams: TestOwner;
let rt: ReadApiRuntime;

beforeAll(async () => {
  analyticsDb = await createTestAnalyticsDatabase();
  backboneDb = await createTestEventBackbone(); // the Analytics relay's OWN backbone migration (pinned equal to the others)
  l4 = await createTestL4Database();
  repo = new PostgresInsightsRepository(analyticsDb.sql);
  backbone = new PostgresEventBackbone(backboneDb.sql);
  // A persistent live analytics DB may hold unrelated pending rows from other runs: start from an empty queue.
  await analyticsDb.sql`UPDATE domain_outbox SET processed_at = NOW() WHERE processed_at IS NULL`;

  // The REAL Analytics HTTP service; its Stage-1 registry knows exactly the read-api caller.
  analyticsApp = createAnalyticsApp({
    config: {
      port: 0,
      environment: "test",
      serviceName: "kpss-analytics-w4n-e2e",
      serviceAuthCallersJson: JSON.stringify({ "read-api": READ_API_TO_ANALYTICS }),
    },
    verifier: new TestTokenVerifier(),
    insightsRepository: repo,
  });
  const analyticsBase = `http://127.0.0.1:${(await analyticsApp.server.listen(0)).port}`;

  // Stand-ins OUTSIDE the insight path: the Account / Preparation owner states every learner eligible.
  platform = await startTestOwner((req, res) => {
    const url = new URL(req.url ?? "/", "http://owner.invalid");
    const userId = (url.searchParams.get("userId") ?? "").toLowerCase();
    if (url.pathname === ACCOUNT_MATERIALIZATION_ELIGIBILITY_PATH) return json(res, 200, { userId, eligible: true });
    if (url.pathname === MIGRATED_BASELINE_PREPARATION_PATH) return json(res, 200, { userId, preparationId: PREP, origin: "migration_baseline" });
    return json(res, 500, {});
  });
  progress = await startTestOwner((_req, res) => json(res, 500, {})); // never reached on the insight path
  planner = await startTestOwner((_req, res) => json(res, 500, {})); // never reached on the insight path
  exams = await startTestOwner((_req, res) => json(res, 500, {})); // never reached on the insight path

  rt = composeReadApiRuntime({
    l4: l4.sql,
    backbone: backboneDb.sql,
    platform: { baseUrl: platform.baseUrl, credential: "synthetic-w4n-e2e-platform-credential", ...SOURCE_CONFIG },
    progress: { baseUrl: progress.baseUrl, credential: "synthetic-w4n-e2e-progress-credential", ...SOURCE_CONFIG },
    planner: { baseUrl: planner.baseUrl, credential: "synthetic-w4n-e2e-planner-credential", ...SOURCE_CONFIG },
    exams: { baseUrl: exams.baseUrl, credential: "synthetic-w4n-e2e-exams-credential", ...SOURCE_CONFIG },
    analytics: { baseUrl: analyticsBase, credential: READ_API_TO_ANALYTICS, ...SOURCE_CONFIG },
    batchSize: 100,
  });
});

afterAll(async () => {
  await Promise.allSettled([analyticsApp?.close(), platform?.close(), progress?.close(), planner?.close(), exams?.close()]);
  await Promise.allSettled([analyticsDb?.close(), backboneDb?.close(), l4?.close()]);
});

/** Drain the analytics outbox to the backbone until nothing is pending. Returns the number published. */
async function relayAll(): Promise<number> {
  let published = 0;
  for (let i = 0; i < 50; i++) {
    const r = await relayDrainOnce(analyticsDb.sql, backbone, { batchSize: 200 });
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

async function insightStream(userId: string): Promise<{ state: string; lastApplied: number } | null> {
  const rows = await l4.sql`
    SELECT stream_state, last_applied_sequence FROM projection_checkpoints
    WHERE projection_name = ${LEARNER_HOME_PROJECTION.name} AND projection_version = ${LEARNER_HOME_PROJECTION.version}
      AND source_name = ${ANALYTICS_INSIGHTS_SOURCE_NAME} AND source_stream = ${userId}
  `;
  return rows[0] ? { state: String(rows[0].stream_state), lastApplied: Number(rows[0].last_applied_sequence) } : null;
}

async function gapBufferRows(userId: string): Promise<Array<{ sequence: number; size: number }>> {
  const rows = await l4.sql`
    SELECT sequence, pg_column_size((envelope::text)::jsonb) AS size FROM projection_gap_buffer
    WHERE projection_name = ${LEARNER_HOME_PROJECTION.name} AND source_name = ${ANALYTICS_INSIGHTS_SOURCE_NAME} AND source_stream = ${userId}
    ORDER BY sequence
  `;
  return rows.map((r) => ({ sequence: Number(r.sequence), size: Number(r.size) }));
}

/**
 * One normalized insight (identical shape for both stores, so source and projection compare field by field). The
 * timestamp is rendered by SQL to text (`to_char` in UTC with microseconds), never by a mapper.
 */
interface Insight {
  insightId: string;
  type: string;
  severity: string;
  status: string;
  title: string;
  body: string;
  subjectId: string | null;
  topicId: string | null;
  createdAt: string;
}

const UTC_MICROS = `YYYY-MM-DD"T"HH24:MI:SS.US"Z"`;

function normalize(rows: ReadonlyArray<Record<string, unknown>>): Insight[] {
  return rows.map((r) => ({
    insightId: String(r.id),
    type: String(r.t),
    severity: String(r.severity),
    status: String(r.status),
    title: String(r.title),
    body: String(r.body),
    subjectId: r.subject_id === null ? null : String(r.subject_id),
    topicId: r.topic_id === null ? null : String(r.topic_id),
    createdAt: String(r.c),
  }));
}

/** The learner's authoritative insights, read RAW from the Analytics DB, in snapshot order (independent of mappers). */
async function sourceState(userId: string): Promise<Insight[]> {
  return normalize(
    await analyticsDb.sql.unsafe(
      `SELECT id::text AS id, type AS t, severity, status, title, body, subject_id, topic_id,
              to_char(created_at AT TIME ZONE 'UTC', '${UTC_MICROS}') AS c
       FROM insights WHERE user_id = $1::uuid ORDER BY created_at DESC, id ASC`,
      [userId],
    ),
  );
}

/** The learner's PROJECTED insights, read RAW from the read-api L4 table, in the same order. */
async function projectedState(userId: string): Promise<Insight[]> {
  return normalize(
    await l4.sql.unsafe(
      `SELECT insight_id::text AS id, insight_type AS t, severity, status, title, body, subject_id, topic_id,
              to_char(insight_created_at AT TIME ZONE 'UTC', '${UTC_MICROS}') AS c
       FROM learner_home_insights WHERE projection_version = $1 AND user_id = $2::uuid
       ORDER BY insight_created_at DESC, insight_id ASC`,
      [LEARNER_HOME_PROJECTION.version, userId],
    ),
  );
}

/** A nightly-cron signal (R1, one topic). */
function signal(key: string): CreateInsightInput {
  return {
    type: "zayif_konu",
    severity: "uyari",
    title: `Zayıf konu: ${key}`,
    body: `${key} konusunda son denemelerde düşüş var.`,
    subjectId: "matematik",
    topicId: key,
    ruleKey: "R1",
    dedupeKey: `R1:${key}`,
  };
}

describe("W4-N end to end — analytics insight write → outbox → relay → backbone → read-api → L4", () => {
  it("historical bootstrap through the real snapshot route, then live insight events, keep L4 equal to the analytics source", async () => {
    const userId = randomUUID();
    const idOf = async (topicId: string): Promise<string> => {
      const [row] = await analyticsDb.sql`SELECT id::text AS id FROM insights WHERE user_id = ${userId}::uuid AND topic_id = ${topicId}`;
      return String(row.id);
    };

    // 1. a REAL nightly reconcile inserts three insights → three events in the analytics outbox (one transaction)
    expect(await repo.reconcileInsights(userId, { signals: [signal("x"), signal("y"), signal("z")], evaluatedTopicIds: ["x", "y", "z"] })).toEqual({
      created: 3,
      resolved: 0,
    });
    const [x, y, z] = [await idOf("x"), await idOf("y"), await idOf("z")];
    expect(await readInsightStreamSequence(analyticsDb.sql, userId)).toBe(3);
    expect(await relayAll()).toBe(3);
    const onBackbone = await backboneDb.sql`
      SELECT count(*)::int AS n FROM event_backbone.messages WHERE aggregate_id = ${userId} AND event_type = 'insight.changed'
    `;
    expect(Number(onBackbone[0].n)).toBe(3);

    // 2. the read-api consumes them: the learner has no baseline yet, so all 3 are BUFFERED (WARMING), nothing projected
    const buffered = await consumeAll();
    expect(buffered.BUFFERED_WARMING).toBeGreaterThanOrEqual(3);
    expect(await insightStream(userId)).toMatchObject({ state: "WARMING" });
    expect((await gapBufferRows(userId)).map((r) => r.sequence)).toEqual([1, 2, 3]);
    expect(await projectedState(userId)).toEqual([]);
    expect(await rt.listWarmingLearners(500, [], ANALYTICS_INSIGHTS_SOURCE_NAME)).toContain(userId);

    // 3. another real write lands (x marked read → sequence 4) but is NOT relayed yet — the snapshot will include it
    expect(await repo.markInsightRead(userId, x)).toBe(true);
    expect(await readInsightStreamSequence(analyticsDb.sql, userId)).toBe(4);

    // 4. historical bootstrap: the read-api calls the REAL insight snapshot route (Stage-1 caller read-api) and attaches
    //    the learner's insights at W = 4; the buffered 1..3 are covered by the baseline
    const result = await rt.insightsOrchestrator.bootstrapLearner({ userId });
    expect(result).toMatchObject({ status: "attached", preparationId: PREP, watermark: { stream: userId, streamSequence: 4 }, itemCount: 3, streamState: "LIVE" });
    expect(await insightStream(userId)).toEqual({ state: "LIVE", lastApplied: 4 });
    expect(await gapBufferRows(userId)).toEqual([]);
    const afterBootstrap = await projectedState(userId);
    expect(afterBootstrap).toEqual(await sourceState(userId));
    // literal expectations, independent of every mapper (one reconcile transaction: one createdAt, id breaks the tie)
    expect(afterBootstrap.map((i) => i.insightId)).toEqual([x, y, z].sort());
    const xState = afterBootstrap.find((i) => i.insightId === x);
    expect(xState).toMatchObject({
      type: "zayif_konu",
      severity: "uyari",
      status: "okundu",
      title: "Zayıf konu: x",
      body: "x konusunda son denemelerde düşüş var.",
      subjectId: "matematik",
      topicId: "x",
    });
    expect(xState?.createdAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/);

    // 5. the late relay of event 4 is a duplicate of the baseline: consumed and acked, nothing changes
    expect(await relayAll()).toBe(1);
    await consumeAll();
    expect(await insightStream(userId)).toEqual({ state: "LIVE", lastApplied: 4 });
    expect(await projectedState(userId)).toEqual(afterBootstrap);

    // 6. live: y archived (5); the next reconcile resolves the still-active z (6) and inserts w (7) — x (okundu) and y
    //    (arsiv) are not active, so they are left alone; then an import of the learner's own export with w marked read
    //    and a new insight v (8, 9; the insights written back unchanged emit nothing)
    expect(await repo.archiveInsight(userId, y)).toBe(true);
    expect(await repo.reconcileInsights(userId, { signals: [signal("w")], evaluatedTopicIds: ["w", "x", "y", "z"] })).toEqual({
      created: 1,
      resolved: 1,
    });
    const w = await idOf("w");
    expect(await readInsightStreamSequence(analyticsDb.sql, userId)).toBe(7);
    const backup = await repo.exportBackup(userId);
    const v: InsightDto = {
      id: randomUUID(),
      userId,
      type: "tekrar_birikimi",
      severity: "kritik",
      title: "Tekrar birikiyor",
      body: "Bekleyen tekrar sayısı arttı.",
      subjectId: null,
      topicId: null,
      status: "aktif",
      ruleKey: "R4",
      dedupeKey: "R4:w4n-e2e",
      createdAt: "2026-05-01T08:00:00.5Z",
      updatedAt: "2026-05-01T08:00:00.5Z",
    };
    await repo.importBackup(userId, { insights: [...backup.insights.map((i) => (i.id === w ? { ...i, status: "okundu" as const } : i)), v] });
    const sequence = await readInsightStreamSequence(analyticsDb.sql, userId);
    expect(sequence).toBe(9);
    expect(await relayAll()).toBe(sequence - 4);
    const live = await consumeAll();
    // The events of ONE write share the outbox `created_at`, so the relay may publish them in either order: a later
    // sequence that arrives first is BUFFERED_GAP and applied when the missing one lands. Never quarantined.
    expect(Object.keys(live).every((outcome) => outcome === "APPLIED" || outcome === "BUFFERED_GAP"), JSON.stringify(live)).toBe(true);
    expect((live.APPLIED ?? 0) + (live.BUFFERED_GAP ?? 0)).toBe(sequence - 4);
    expect(await insightStream(userId)).toEqual({ state: "LIVE", lastApplied: sequence });
    expect(await gapBufferRows(userId)).toEqual([]);
    const final = await projectedState(userId);
    expect(final).toEqual(await sourceState(userId));
    expect(final.map((i) => [i.insightId, i.status])).toEqual([
      // w was inserted by a later transaction than x / y / z, so its createdAt is the newest
      [w, "okundu"],
      ...[
        [x, "okundu"],
        [y, "arsiv"],
        [z, "cozuldu"],
      ].sort((p, q) => (p[0] < q[0] ? -1 : 1)),
      [v.id, "aktif"],
    ]);
    expect(final[final.length - 1]).toEqual({
      insightId: v.id,
      type: "tekrar_birikimi",
      severity: "kritik",
      status: "aktif",
      title: "Tekrar birikiyor",
      body: "Bekleyen tekrar sayısı arttı.",
      subjectId: null,
      topicId: null,
      createdAt: "2026-05-01T08:00:00.500000Z",
    });

    // 7. the insight TOMBSTONE (W4-N §6): an import that does NOT write z back deletes the owner row and publishes a
    //    tombstone for exactly that row (10) — `{ userId, insightId: z, deleted: true }`, never z's last state as `arsiv`.
    //    The projection deletes z, so source and projection match EXACTLY again.
    expect(final.find((i) => i.insightId === z)?.status).toBe("cozuldu");
    const kept = (await repo.exportBackup(userId)).insights.filter((i) => i.id !== z);
    await repo.importBackup(userId, { insights: kept });
    expect(await readInsightStreamSequence(analyticsDb.sql, userId)).toBe(10);
    expect(await relayAll()).toBe(1);
    const [tombstoneRow] = await backboneDb.sql`
      SELECT envelope FROM event_backbone.messages
      WHERE aggregate_id = ${userId} AND event_type = 'insight.changed' AND (envelope->>'aggregateVersion')::int = 10
    `;
    const tombstoneEvent = (typeof tombstoneRow.envelope === "string" ? JSON.parse(tombstoneRow.envelope) : tombstoneRow.envelope) as InsightChangedEvent;
    expect(validateInsightChangedEvent(tombstoneEvent)).toBe(true);
    expect(tombstoneEvent.payload).toEqual({ userId, insightId: z, deleted: true });
    expect(await consumeAll()).toEqual({ APPLIED: 1 });
    expect(await insightStream(userId)).toEqual({ state: "LIVE", lastApplied: 10 });
    const source = await sourceState(userId);
    expect(source.some((i) => i.insightId === z)).toBe(false);
    expect(await projectedState(userId)).toEqual(source);
    expect(source.map((i) => i.insightId)).toEqual(final.filter((i) => i.insightId !== z).map((i) => i.insightId));
  });
});

/** An insight with every field at its contract extreme. */
function worstCaseInsight(userId: string, ch: string): InsightLiveState {
  return {
    userId,
    insightId: randomUUID(),
    deleted: false,
    type: "devir_tikanmasi", // the longest insight type literal
    severity: "kritik",
    status: "cozuldu",
    title: ch.repeat(INSIGHT_TITLE_MAX_LENGTH),
    body: ch.repeat(INSIGHT_BODY_MAX_LENGTH),
    subjectId: ch.repeat(INSIGHT_KEY_MAX_LENGTH),
    topicId: ch.repeat(INSIGHT_KEY_MAX_LENGTH),
    createdAt: "9999-12-31T23:59:59.999999Z",
  };
}

function worstCaseEvent(insight: InsightLiveState, sequence: number): InsightChangedEvent {
  return buildInsightChangedV1(
    { userId: insight.userId, streamSequence: sequence, eventId: randomUUID(), occurredAt: "2026-12-31T23:59:59.999Z" },
    insight,
    {
      correlationId: "c".repeat(64),
      causationId: "d".repeat(64),
      traceparent: `00-${"a".repeat(32)}-${"b".repeat(16)}-01`,
      tracestate: `vendor=${"v".repeat(505)}`, // 512 characters, the tracestate maximum
    },
  );
}

/** The uncompressed byte size the `pg_column_size(envelope)` CHECKs measure for this envelope. */
async function envelopeBytes(event: InsightChangedEvent): Promise<number> {
  const [row] = await analyticsDb.sql`SELECT pg_column_size(${JSON.stringify(event)}::jsonb) AS size`;
  return Number(row.size);
}

describe("W4-N — a worst-case insight fits the shared 262 144-byte envelope bound end to end", () => {
  // Text characters by UTF-8 width: ASCII (1 byte), Turkish 'ğ' (2 bytes), an emoji (4 bytes, a surrogate pair).
  const WIDTHS: Array<[string, string, number]> = [
    ["1-byte (ASCII)", "s", 1],
    ["2-byte (Turkish)", "ğ", 2],
    ["4-byte (emoji)", "\u{1F4DA}", 4],
  ];

  it.each(WIDTHS)(
    "%s text: passes the contract validator and is admitted by the analytics outbox, the backbone and the read-api gap buffer",
    async (_name, ch, width) => {
      const userId = randomUUID();
      const event = worstCaseEvent(worstCaseInsight(userId, ch), 1);
      expect(validateInsightChangedEvent(event)).toBe(true);
      expect(Array.from(livePayload(event).title)).toHaveLength(200);
      expect(Array.from(livePayload(event).body)).toHaveLength(2000);
      expect(Array.from(livePayload(event).subjectId ?? "")).toHaveLength(128);
      expect(Array.from(livePayload(event).topicId ?? "")).toHaveLength(128);
      expect(event.tracestate).toHaveLength(512);
      const bytes = await envelopeBytes(event);
      // the display text alone is 2200 code points of `width` bytes: beyond 8 KiB for 4-byte text
      expect(bytes).toBeGreaterThan(2200 * width);
      if (width === 4) expect(bytes).toBeGreaterThan(8192);
      expect(bytes).toBeLessThanOrEqual(ENVELOPE_CAP);

      // analytics outbox (its own CHECK), written the way every analytics write path writes it
      await analyticsDb.sql.begin(async (tx) => {
        await insertAnalyticsOutboxEvent(tx, event);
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

/**
 * @fileoverview W4-N — the Analytics outbox RELAY to the shared event backbone
 * (docs/architecture/W4N_REMAINING_TILE_SOURCES.md §2; mirrors the Exams W4-M, Planner W4-L and Progress M9.3 relays).
 *
 * Two DISTINCT databases, exactly like production: the Analytics source DB (embedded PGlite or
 * `TEST_ANALYTICS_DATABASE_URL`) and the transport-only backbone DB (a second embedded PGlite or
 * `EVENT_BACKBONE_DATABASE_URL`). Proves publish-before-mark, at-least-once with `ALREADY_PRESENT` idempotency, the
 * source-authority allow-list (exactly `insight.changed` v1, metadata agreement), fail-closed id conflicts, retryable
 * failure accounting, the backbone's concrete v1 gate, the zero-fallback relay config, and that the backbone schema is
 * the SAME one the Progress, Planner and Exams relays create (including the shared 262 144-byte envelope bound).
 */

import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  validateInsightChangedEvent,
  type CreateInsightInput,
  type EnrichedEventEnvelope,
  type InsightChangedEvent,
  type InsightLiveState,
  type InsightState,
} from "@kpss/contracts";
import { createTestAnalyticsDatabase, type TestAnalyticsPostgresInstance } from "./test-pg-helper.js";
import { createTestEventBackbone, type TestBackboneInstance } from "./test-backbone-helper.js";
import { PostgresInsightsRepository } from "../adapters/postgres-insights-repository.js";
import { relayDrainOnce } from "../events/outbox-relay.js";
import { PostgresEventBackbone, assertPublishable } from "../events/postgres-event-backbone.js";
import type { EventBackbone, PublishResult } from "../events/event-backbone.js";
import { checkAnalyticsSourceRow, SOURCE_CONTRACTS } from "../events/analytics-source-contract.js";
import { resolveBackboneUrl, resolveRelayConfig } from "../events/relay-config.js";
import { getOutboxLag, type OutboxRow } from "../events/analytics-outbox-store.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));

let source: TestAnalyticsPostgresInstance;
let backboneDb: TestBackboneInstance;
let repo: PostgresInsightsRepository;
let backbone: PostgresEventBackbone;
let userId: string;
const insightIds: string[] = [];

function insight(n: number, overrides: Partial<CreateInsightInput> = {}): CreateInsightInput {
  return {
    type: "dusus_trendi",
    severity: "kritik",
    title: `Relay içgörüsü ${n}`,
    body: `Relay gövdesi ${n}`,
    subjectId: "turkce",
    topicId: null,
    ruleKey: "R2",
    dedupeKey: `R2:relay:${n}`,
    ...overrides,
  };
}

/** The live payload of an event (fails the test on a tombstone) — narrows the `insight.changed` union for field access. */
function livePayload(e: { payload: InsightState }): InsightLiveState {
  if (e.payload.deleted) throw new Error(`expected a live insight state, got a tombstone for ${e.payload.insightId}`);
  return e.payload;
}

beforeAll(async () => {
  source = await createTestAnalyticsDatabase();
  backboneDb = await createTestEventBackbone();
  repo = new PostgresInsightsRepository(source.sql);
  backbone = new PostgresEventBackbone(backboneDb.sql);
  // Start from an empty unprocessed queue (a persistent live test DB may hold rows from other runs).
  await source.sql`UPDATE domain_outbox SET processed_at = NOW() WHERE processed_at IS NULL`;
  userId = randomUUID();
  for (let i = 1; i <= 5; i++) insightIds.push((await repo.createInsight(userId, insight(i))).id);
  await repo.markInsightRead(userId, insightIds[4]);
});

afterAll(async () => {
  await source?.close();
  await backboneDb?.close();
});

async function drainAll(bb: EventBackbone = backbone) {
  const totals = { claimed: 0, published: 0, alreadyPresent: 0, failed: 0, rejected: 0 };
  for (let i = 0; i < 50; i++) {
    const r = await relayDrainOnce(source.sql, bb, { batchSize: 200 });
    totals.claimed += r.claimed;
    totals.published += r.published;
    totals.alreadyPresent += r.alreadyPresent;
    totals.failed += r.failed;
    totals.rejected += r.rejectedBySourceAuthority;
    if (r.claimed === 0 || r.failed > 0) break;
  }
  return totals;
}

function parse<T>(raw: unknown): T {
  return (typeof raw === "string" ? JSON.parse(raw) : raw) as T;
}

async function backboneEnvelopes(aggregateId: string): Promise<InsightChangedEvent[]> {
  const rows = await backboneDb.sql<{ envelope: unknown }[]>`
    SELECT envelope FROM event_backbone.messages WHERE aggregate_id = ${aggregateId}
  `;
  return rows.map((r) => parse<InsightChangedEvent>(r.envelope)).sort((a, b) => a.aggregateVersion - b.aggregateVersion);
}

async function outboxRow(eventId: string) {
  const [row] = await source.sql<{ processed_at: unknown; attempt_count: number; last_error: string | null }[]>`
    SELECT processed_at, attempt_count, last_error FROM domain_outbox WHERE event_id = ${eventId}::uuid
  `;
  return row;
}

interface RawRow {
  eventId: string;
  eventType: string;
  contractVersion: string;
  aggregateType: string;
  aggregateId: string;
  envelope: unknown;
}

async function insertRawOutbox(row: RawRow) {
  await source.sql`
    INSERT INTO domain_outbox (event_id, event_type, contract_version, aggregate_type, aggregate_id, envelope)
    VALUES (${row.eventId}::uuid, ${row.eventType}, ${row.contractVersion}, ${row.aggregateType}, ${row.aggregateId},
            ${JSON.stringify(row.envelope)}::jsonb)
  `;
}

describe("W4-N relay — drain to the backbone", () => {
  it("publishes every pending insight.changed row verbatim and marks it processed", async () => {
    expect((await getOutboxLag(source.sql)).pendingCount).toBe(6);

    const totals = await drainAll();
    expect(totals).toMatchObject({ claimed: 6, published: 6, alreadyPresent: 0, failed: 0 });
    expect((await getOutboxLag(source.sql)).pendingCount).toBe(0);

    const published = await backboneEnvelopes(userId);
    expect(published.map((e) => e.aggregateVersion)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(published.every((e) => validateInsightChangedEvent(e))).toBe(true);
    expect(published[5].payload).toMatchObject({ userId, insightId: insightIds[4], status: "okundu" });

    const sourceRows = await source.sql<{ envelope: unknown }[]>`SELECT envelope FROM domain_outbox WHERE aggregate_id = ${userId}`;
    const sourceEnvelopes = sourceRows.map((r) => parse<InsightChangedEvent>(r.envelope));
    expect(new Set(published.map((e) => JSON.stringify(e)))).toEqual(new Set(sourceEnvelopes.map((e) => JSON.stringify(e))));
  });

  it("an empty queue claims nothing; a later write is drained on the next pass", async () => {
    expect(await drainAll()).toMatchObject({ claimed: 0, published: 0 });
    await repo.archiveInsight(userId, insightIds[0]);
    expect(await drainAll()).toMatchObject({ claimed: 1, published: 1 });
    const last = (await backboneEnvelopes(userId)).at(-1)!;
    expect(last.aggregateVersion).toBe(7);
    expect(last.payload).toMatchObject({ insightId: insightIds[0], status: "arsiv" });
  });

  it("at-least-once: a published-but-unmarked row is re-delivered as ALREADY_PRESENT (no duplicate on the backbone)", async () => {
    const [{ event_id: eventId }] = await source.sql<{ event_id: string }[]>`
      SELECT event_id FROM domain_outbox WHERE aggregate_id = ${userId} ORDER BY created_at DESC LIMIT 1
    `;
    await source.sql`UPDATE domain_outbox SET processed_at = NULL WHERE event_id = ${eventId}::uuid`;
    expect(await drainAll()).toMatchObject({ claimed: 1, published: 0, alreadyPresent: 1, failed: 0 });
    expect((await outboxRow(eventId)).processed_at).not.toBeNull();
    const [{ n }] = await backboneDb.sql<{ n: number }[]>`
      SELECT count(*)::int AS n FROM event_backbone.messages WHERE event_id = ${eventId}::uuid
    `;
    expect(Number(n)).toBe(1);
  });

  it("publish-before-mark: a failing backbone leaves the row unprocessed (attempt++, sanitized error); a healthy pass delivers it", async () => {
    await repo.archiveInsight(userId, insightIds[3]);
    const [{ event_id: eventId }] = await source.sql<{ event_id: string }[]>`
      SELECT event_id FROM domain_outbox WHERE processed_at IS NULL
    `;
    const broken: EventBackbone = {
      publish: async (): Promise<PublishResult> => {
        throw new Error("backbone down postgres://user:pw@host/db");
      },
    };
    expect(await drainAll(broken)).toMatchObject({ claimed: 1, published: 0, failed: 1 });
    const failed = await outboxRow(eventId);
    expect(failed.processed_at).toBeNull();
    expect(Number(failed.attempt_count)).toBe(1);
    expect(failed.last_error).toContain("[redacted-db-url]");
    expect(failed.last_error).not.toContain("pw@");
    expect((await backboneEnvelopes(userId)).some((e) => e.eventId === eventId)).toBe(false);

    expect(await drainAll()).toMatchObject({ claimed: 1, published: 1, failed: 0 });
    expect((await outboxRow(eventId)).processed_at).not.toBeNull();
  });

  it("an id already on the backbone with DIFFERENT content fails closed (never overwritten) and stays retryable", async () => {
    await repo.archiveInsight(userId, insightIds[1]);
    const [row] = await source.sql<{ event_id: string; envelope: unknown }[]>`
      SELECT event_id, envelope FROM domain_outbox WHERE processed_at IS NULL
    `;
    const env = parse<InsightChangedEvent>(row.envelope);
    const tampered = { ...env, payload: { ...env.payload, title: "değiştirilmiş" } };
    expect(await backbone.publish(tampered as EnrichedEventEnvelope<unknown>)).toEqual({ outcome: "PUBLISHED", eventId: env.eventId });

    expect(await drainAll()).toMatchObject({ claimed: 1, published: 0, failed: 1 });
    const failed = await outboxRow(row.event_id);
    expect(failed.processed_at).toBeNull();
    expect(failed.last_error).toContain("DIFFERENT content");
    await source.sql`UPDATE domain_outbox SET processed_at = NOW() WHERE event_id = ${row.event_id}::uuid`;
  });
});

describe("W4-N relay — source-authority allow-list (exactly insight.changed v1)", () => {
  async function validSourceEnvelope(): Promise<InsightChangedEvent> {
    const [row] = await source.sql<{ envelope: unknown }[]>`
      SELECT envelope FROM domain_outbox WHERE aggregate_id = ${userId} ORDER BY created_at LIMIT 1
    `;
    return parse<InsightChangedEvent>(row.envelope);
  }

  it("the registry holds exactly insight.changed v1", () => {
    expect(SOURCE_CONTRACTS.map((c) => [c.eventType, c.approvedMajorLabel])).toEqual([["insight.changed", "v1"]]);
  });

  it("§6 — a well-formed TOMBSTONE (only userId, insightId, deleted: true) of the stream's learner passes the fence", async () => {
    const base = await validSourceEnvelope();
    const tomb = { ...base, eventId: randomUUID(), payload: { userId, insightId: base.payload.insightId, deleted: true } };
    expect(validateInsightChangedEvent(tomb)).toBe(true);
    const check = checkAnalyticsSourceRow({
      eventId: tomb.eventId,
      eventType: tomb.type,
      contractVersion: tomb.version,
      aggregateType: tomb.aggregateType,
      aggregateId: tomb.aggregateId,
      envelope: tomb,
      createdAt: new Date().toISOString(),
      attemptCount: 0,
    } as OutboxRow);
    expect(check.ok).toBe(true);
  });

  it("rejects an unsupported type, an unsupported major, metadata drift, aggregateId != payload.userId, a corrupt payload, an undeclared field and a wrong producer — none reaches the backbone", async () => {
    const base = await validSourceEnvelope();
    const fresh = (): InsightChangedEvent => ({ ...base, eventId: randomUUID() });
    const rowOf = (e: InsightChangedEvent): RawRow => ({
      eventId: e.eventId,
      eventType: e.type,
      contractVersion: e.version,
      aggregateType: e.aggregateType,
      aggregateId: e.aggregateId,
      envelope: e,
    });

    const otherUser = randomUUID();
    const cases: Array<{ name: string; row: RawRow }> = [];
    const examType = fresh();
    cases.push({ name: "unsupported type", row: { ...rowOf(examType), eventType: "assessment.exam.changed", envelope: { ...examType, type: "assessment.exam.changed" } } });
    const v2 = fresh();
    cases.push({ name: "unsupported major", row: { ...rowOf(v2), contractVersion: "2.0.0", envelope: { ...v2, version: "2.0.0" } } });
    const drift = fresh();
    cases.push({ name: "aggregate_id drift", row: { ...rowOf(drift), aggregateId: otherUser } });
    const crossKey = { ...fresh(), aggregateId: otherUser };
    cases.push({ name: "aggregateId != payload.userId", row: rowOf(crossKey) });
    const corrupt = fresh();
    cases.push({ name: "corrupt payload (title over 200 code points)", row: { ...rowOf(corrupt), envelope: { ...corrupt, payload: { ...corrupt.payload, title: "x".repeat(201) } } } });
    const leak = fresh();
    cases.push({ name: "undeclared field (dedupeKey)", row: { ...rowOf(leak), envelope: { ...leak, payload: { ...leak.payload, dedupeKey: "R2:relay:1" } } } });
    const tombstone = fresh();
    cases.push({ name: "a tombstone carrying a live field (status)", row: { ...rowOf(tombstone), envelope: { ...tombstone, payload: { userId, insightId: tombstone.payload.insightId, deleted: true, status: "arsiv" } } } });
    const foreignTombstone = fresh();
    cases.push({ name: "a tombstone of another learner (payload.userId != aggregateId)", row: { ...rowOf(foreignTombstone), envelope: { ...foreignTombstone, payload: { userId: otherUser, insightId: foreignTombstone.payload.insightId, deleted: true } } } });
    const wrongProducer = { ...fresh(), producer: "kpss-exams-api" };
    cases.push({ name: "wrong producer", row: rowOf(wrongProducer) });

    for (const c of cases) {
      const check = checkAnalyticsSourceRow({ ...c.row, createdAt: new Date().toISOString(), attemptCount: 0 } as OutboxRow);
      expect(check.ok, c.name).toBe(false);
      await insertRawOutbox(c.row);
    }

    const totals = await drainAll();
    expect(totals).toMatchObject({ claimed: cases.length, published: 0, failed: cases.length, rejected: cases.length });
    for (const c of cases) {
      const row = await outboxRow(c.row.eventId);
      expect(row.processed_at, c.name).toBeNull();
      expect(row.last_error, c.name).toMatch(/^source-authority: /);
      const [{ n }] = await backboneDb.sql<{ n: number }[]>`
        SELECT count(*)::int AS n FROM event_backbone.messages WHERE event_id = ${c.row.eventId}::uuid
      `;
      expect(Number(n), c.name).toBe(0);
    }
    await source.sql`UPDATE domain_outbox SET processed_at = NOW() WHERE processed_at IS NULL`;
  });

  it("the backbone itself runs the concrete insight.changed v1 gate on top of the generic strict envelope", async () => {
    const base = await validSourceEnvelope();
    expect(() => assertPublishable(base)).not.toThrow();
    expect(() => assertPublishable({ ...base, payload: { ...base.payload, body: "" } })).toThrow(/insight\.changed/);
    expect(() => assertPublishable({ ...base, correlationId: undefined })).toThrow(/strict EnrichedEventEnvelope/);
  });
});

describe("W4-N relay — configuration and shared backbone schema", () => {
  it("the backbone URL has ZERO fallback and must be a distinct logical DB", () => {
    expect(() => resolveBackboneUrl({ ANALYTICS_DATABASE_URL: "postgres://h/analytics" })).toThrow(/EVENT_BACKBONE_DATABASE_URL/);
    expect(() => resolveRelayConfig("postgres://h/analytics", {})).toThrow(/EVENT_BACKBONE_DATABASE_URL/);
    expect(() => resolveRelayConfig(undefined, { EVENT_BACKBONE_DATABASE_URL: "postgres://h/backbone" })).toThrow(/Analytics database URL/);
    expect(() => resolveRelayConfig("postgres://h/same", { EVENT_BACKBONE_DATABASE_URL: "postgres://h/same" })).toThrow(/DISTINCT/);
    expect(resolveRelayConfig("postgres://h/analytics", { EVENT_BACKBONE_DATABASE_URL: "postgres://h/backbone" })).toEqual({
      eventBackboneDatabaseUrl: "postgres://h/backbone",
      analyticsDatabaseUrl: "postgres://h/analytics",
    });
  });

  it("the Analytics relay creates the SAME transport-only backbone schema as the Progress, Planner AND Exams relays (drift fence)", async () => {
    const sqlOf = async (file: string) => {
      const text = await readFile(file, "utf8");
      const body = text.slice(text.indexOf("export async function runEventBackboneMigrations"));
      return [...body.matchAll(/tx`([\s\S]*?)`/g)].map((m) => m[1].replace(/\s+/g, " ").trim());
    };
    const services = path.join(HERE, "..", "..", "..");
    const analytics = await sqlOf(path.join(HERE, "..", "events", "backbone-migrate.ts"));
    const exams = await sqlOf(path.join(services, "exams-api", "src", "events", "backbone-migrate.ts"));
    const planner = await sqlOf(path.join(services, "planner-api", "src", "events", "backbone-migrate.ts"));
    const progress = await sqlOf(path.join(services, "progress-api", "src", "events", "backbone-migrate.ts"));
    expect(analytics.length).toBeGreaterThanOrEqual(4);
    expect(analytics).toEqual(exams);
    expect(analytics).toEqual(planner);
    expect(analytics).toEqual(progress);
    // the converging statement: the SAME constraint name and bound
    expect(analytics).toContain(
      "ALTER TABLE event_backbone.messages DROP CONSTRAINT IF EXISTS chk_backbone_envelope_size, ADD CONSTRAINT chk_backbone_envelope_size CHECK (pg_column_size(envelope) <= 262144);",
    );
  });

  it("a worst-case insight (200 + 2000 four-byte code points, two 128-code-point keys) travels end to end within the shared bound", async () => {
    const [{ def }] = await backboneDb.sql<{ def: string }[]>`
      SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE conname = 'chk_backbone_envelope_size'
    `;
    expect(def).toContain("262144");

    const worstUser = randomUUID();
    const fourByte = "\u{1D538}";
    // stored LONGER than the bounds (the owner columns are unbounded TEXT): the wire carries exactly the bounds
    await repo.createInsight(
      worstUser,
      insight(1, {
        title: fourByte.repeat(250),
        body: fourByte.repeat(2500),
        subjectId: fourByte.repeat(128),
        topicId: fourByte.repeat(128),
      }),
    );
    expect(await drainAll()).toMatchObject({ failed: 0, rejected: 0 });
    const [published] = await backboneEnvelopes(worstUser);
    expect(Array.from(livePayload(published).title)).toHaveLength(200);
    expect(Array.from(livePayload(published).body)).toHaveLength(2000);
    expect(Array.from(livePayload(published).subjectId ?? "")).toHaveLength(128);
    const [{ size }] = await backboneDb.sql<{ size: number }[]>`
      SELECT pg_column_size(envelope)::int AS size FROM event_backbone.messages WHERE aggregate_id = ${worstUser}
    `;
    expect(Number(size)).toBeGreaterThan(0);
    expect(Number(size)).toBeLessThan(262144);
    const [{ raw }] = await source.sql<{ raw: number }[]>`
      SELECT max(octet_length(envelope::text))::int AS raw FROM domain_outbox WHERE aggregate_id = ${worstUser}
    `;
    expect(Number(raw)).toBeGreaterThan(2200 * 4); // the four-byte text really is on the wire
    expect(Number(raw)).toBeLessThan(262144);
  });
});

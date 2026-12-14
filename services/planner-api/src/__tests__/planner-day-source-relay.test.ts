/**
 * @fileoverview W4-L — the Planner outbox RELAY to the shared event backbone
 * (docs/architecture/W4L_PLANNER_SOURCE.md §3; mirrors the Progress M9.3 relay).
 *
 * Two DISTINCT databases, exactly like production: the Planner source DB (embedded
 * PGlite or `TEST_PLANNER_DATABASE_URL`) and the transport-only backbone DB (a second
 * embedded PGlite or `EVENT_BACKBONE_DATABASE_URL`). Proves publish-before-mark,
 * at-least-once with `ALREADY_PRESENT` idempotency, the source-authority allow-list
 * (exactly `planner.day.changed` v1, metadata agreement), fail-closed id conflicts,
 * retryable failure accounting, the backbone's concrete v1 gate, the zero-fallback
 * relay config, and that the backbone schema is the SAME one the Progress relay uses.
 */

import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { validatePlannerDayChangedEvent, type EnrichedEventEnvelope, type PlannerDayChangedEvent } from "@kpss/contracts";
import { createTestPlannerDatabase, type TestPostgresInstance } from "./test-pg-helper.js";
import { createTestEventBackbone, type TestBackboneInstance } from "./test-backbone-helper.js";
import { PostgresPlannerRepository } from "../adapters/postgres-planner-repository.js";
import { CanonicalPlannerCurriculumProvider } from "../adapters/providers.js";
import { relayDrainOnce } from "../events/outbox-relay.js";
import { PostgresEventBackbone, assertPublishable } from "../events/postgres-event-backbone.js";
import type { EventBackbone, PublishResult } from "../events/event-backbone.js";
import { checkPlannerSourceRow, SOURCE_CONTRACTS } from "../events/planner-source-contract.js";
import { resolveBackboneUrl, resolveRelayConfig } from "../events/relay-config.js";
import { getOutboxLag, type OutboxRow } from "../events/planner-outbox-store.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));

let source: TestPostgresInstance;
let backboneDb: TestBackboneInstance;
let repo: PostgresPlannerRepository;
let backbone: PostgresEventBackbone;
let userId: string;

beforeAll(async () => {
  source = await createTestPlannerDatabase();
  backboneDb = await createTestEventBackbone();
  repo = new PostgresPlannerRepository(source.sql);
  backbone = new PostgresEventBackbone(backboneDb.sql);
  // Start from an empty unprocessed queue (a persistent live test DB may hold rows from other runs).
  await source.sql`UPDATE domain_outbox SET processed_at = NOW() WHERE processed_at IS NULL`;
  userId = randomUUID();
  await repo.ensureProvisioned(userId, "2026-07-15", new CanonicalPlannerCurriculumProvider());
  // W8-P isolation (delete form; the first `it` reads the pending count before its first drainAll).
  await source.sql`DELETE FROM domain_outbox WHERE aggregate_type = 'learner_planner_facts'`;
});

afterAll(async () => {
  await source?.close();
  await backboneDb?.close();
});

async function drainAll(bb: EventBackbone = backbone) {
  // W8-P isolation: the W8 planner facts share this outbox; this suite drains only planner.day.changed.
  await source.sql`DELETE FROM domain_outbox WHERE aggregate_type = 'learner_planner_facts'`;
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

async function backboneEnvelopes(aggregateId: string): Promise<PlannerDayChangedEvent[]> {
  const rows = await backboneDb.sql<{ envelope: unknown }[]>`
    SELECT envelope FROM event_backbone.messages WHERE aggregate_id = ${aggregateId}
  `;
  return rows
    .map((r) => (typeof r.envelope === "string" ? JSON.parse(r.envelope) : r.envelope) as PlannerDayChangedEvent)
    .sort((a, b) => a.aggregateVersion - b.aggregateVersion);
}

async function outboxRow(eventId: string) {
  const [row] = await source.sql<{ processed_at: unknown; attempt_count: number; last_error: string | null }[]>`
    SELECT processed_at, attempt_count, last_error FROM domain_outbox WHERE event_id = ${eventId}::uuid
  `;
  return row;
}

async function insertRawOutbox(row: {
  eventId: string;
  eventType: string;
  contractVersion: string;
  aggregateType: string;
  aggregateId: string;
  envelope: unknown;
}) {
  await source.sql`
    INSERT INTO domain_outbox (event_id, event_type, contract_version, aggregate_type, aggregate_id, envelope)
    VALUES (${row.eventId}::uuid, ${row.eventType}, ${row.contractVersion}, ${row.aggregateType}, ${row.aggregateId},
            ${JSON.stringify(row.envelope)}::jsonb)
  `;
}

describe("W4-L relay — drain to the backbone", () => {
  it("publishes every pending planner.day.changed row verbatim and marks it processed (82 provisioning events)", async () => {
    const lagBefore = await getOutboxLag(source.sql);
    expect(lagBefore.pendingCount).toBe(82);

    const totals = await drainAll();
    expect(totals).toMatchObject({ claimed: 82, published: 82, alreadyPresent: 0, failed: 0 });
    expect((await getOutboxLag(source.sql)).pendingCount).toBe(0);

    const published = await backboneEnvelopes(userId);
    expect(published.map((e) => e.aggregateVersion)).toEqual(Array.from({ length: 82 }, (_, i) => i + 1));
    expect(published.every((e) => validatePlannerDayChangedEvent(e))).toBe(true);

    const sourceRows = await source.sql<{ envelope: unknown }[]>`SELECT envelope FROM domain_outbox WHERE aggregate_id = ${userId} AND aggregate_type = 'learner_planner_days' /* W8-P isolation: only the W4-L planner.day.changed stream (facts share aggregate_id) */`;
    const sourceEnvelopes = sourceRows.map((r) => (typeof r.envelope === "string" ? JSON.parse(r.envelope) : r.envelope));
    expect(new Set(published.map((e) => JSON.stringify(e)))).toEqual(
      new Set((sourceEnvelopes as PlannerDayChangedEvent[]).sort((a, b) => a.aggregateVersion - b.aggregateVersion).map((e) => JSON.stringify(e))),
    );
  });

  it("an empty queue claims nothing; a later write is drained on the next pass", async () => {
    expect(await drainAll()).toMatchObject({ claimed: 0, published: 0 });
    const day = await repo.getProgramDay(userId, 30);
    await repo.sealDay(userId, day!.date);
    expect(await drainAll()).toMatchObject({ claimed: 1, published: 1 });
    const last = (await backboneEnvelopes(userId)).at(-1)!;
    expect(last.aggregateVersion).toBe(83);
    expect(last.payload).toMatchObject({ programDayId: day!.id, closed: true });
  });

  it("at-least-once: a published-but-unmarked row is re-delivered as ALREADY_PRESENT (no duplicate on the backbone)", async () => {
    const [{ event_id: eventId }] = await source.sql<{ event_id: string }[]>`
      SELECT event_id FROM domain_outbox WHERE aggregate_id = ${userId} AND aggregate_type = 'learner_planner_days' /* W8-P isolation: only the W4-L planner.day.changed stream (facts share aggregate_id) */ ORDER BY created_at DESC LIMIT 1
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
    const day = await repo.getProgramDay(userId, 31);
    await repo.sealDay(userId, day!.date);
    const [{ event_id: eventId }] = await source.sql<{ event_id: string }[]>`
      SELECT event_id FROM domain_outbox WHERE processed_at IS NULL AND aggregate_type = 'learner_planner_days' /* W8-P isolation: only the W4-L planner.day.changed stream (facts share aggregate_id) */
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
    const day = await repo.getProgramDay(userId, 32);
    await repo.sealDay(userId, day!.date);
    const [row] = await source.sql<{ event_id: string; envelope: unknown }[]>`
      SELECT event_id, envelope FROM domain_outbox WHERE processed_at IS NULL AND aggregate_type = 'learner_planner_days' /* W8-P isolation: only the W4-L planner.day.changed stream (facts share aggregate_id) */
    `;
    const env = (typeof row.envelope === "string" ? JSON.parse(row.envelope) : row.envelope) as PlannerDayChangedEvent;
    const tampered: PlannerDayChangedEvent = { ...env, payload: { ...env.payload, closed: false } };
    expect(await backbone.publish(tampered as EnrichedEventEnvelope<unknown>)).toEqual({ outcome: "PUBLISHED", eventId: env.eventId });

    expect(await drainAll()).toMatchObject({ claimed: 1, published: 0, failed: 1 });
    const failed = await outboxRow(row.event_id);
    expect(failed.processed_at).toBeNull();
    expect(failed.last_error).toContain("DIFFERENT content");
    await source.sql`UPDATE domain_outbox SET processed_at = NOW() WHERE event_id = ${row.event_id}::uuid`;
  });
});

describe("W4-L relay — source-authority allow-list (exactly planner.day.changed v1)", () => {
  async function validSourceEnvelope(): Promise<PlannerDayChangedEvent> {
    const [row] = await source.sql<{ envelope: unknown }[]>`
      SELECT envelope FROM domain_outbox WHERE aggregate_id = ${userId} AND aggregate_type = 'learner_planner_days' /* W8-P isolation: only the W4-L planner.day.changed stream (facts share aggregate_id) */ ORDER BY created_at LIMIT 1
    `;
    return (typeof row.envelope === "string" ? JSON.parse(row.envelope) : row.envelope) as PlannerDayChangedEvent;
  }

  it("the registry holds exactly planner.day.changed v1, planner.program-day.state.changed v1 and planner.task.state.changed v1 (W8-P)", () => {
    expect(SOURCE_CONTRACTS.map((c) => [c.eventType, c.approvedMajorLabel])).toEqual([
      ["planner.day.changed", "v1"],
      // W8-P: the two T4 Planner facts, in registration order
      ["planner.program-day.state.changed", "v1"],
      ["planner.task.state.changed", "v1"],
    ]);
  });

  it("rejects an unsupported type, an unsupported major, row/envelope metadata drift, an aggregateId != payload.userId and a corrupt envelope — none reaches the backbone", async () => {
    const base = await validSourceEnvelope();
    const fresh = (): PlannerDayChangedEvent => ({ ...base, eventId: randomUUID() });
    interface RawRow {
      eventId: string;
      eventType: string;
      contractVersion: string;
      aggregateType: string;
      aggregateId: string;
      envelope: unknown;
    }
    const rowOf = (e: PlannerDayChangedEvent): RawRow => ({
      eventId: e.eventId,
      eventType: e.type,
      contractVersion: e.version,
      aggregateType: e.aggregateType,
      aggregateId: e.aggregateId,
      envelope: e,
    });

    const otherUser = randomUUID();
    const cases: Array<{ name: string; row: RawRow }> = [];
    const studyType = fresh();
    cases.push({ name: "unsupported type", row: { ...rowOf(studyType), eventType: "study.session.changed", envelope: { ...studyType, type: "study.session.changed" } } });
    const v2 = fresh();
    cases.push({ name: "unsupported major", row: { ...rowOf(v2), contractVersion: "2.0.0", envelope: { ...v2, version: "2.0.0" } } });
    const drift = fresh();
    cases.push({ name: "aggregate_id drift", row: { ...rowOf(drift), aggregateId: otherUser } });
    const crossKey = { ...fresh(), aggregateId: otherUser };
    cases.push({ name: "aggregateId != payload.userId", row: rowOf(crossKey) });
    const corrupt = fresh();
    cases.push({ name: "corrupt payload", row: { ...rowOf(corrupt), envelope: { ...corrupt, payload: { ...corrupt.payload, note: "x" } } } });
    const wrongProducer = { ...fresh(), producer: "kpss-progress-api" };
    cases.push({ name: "wrong producer", row: rowOf(wrongProducer) });

    for (const c of cases) {
      const check = checkPlannerSourceRow({ ...c.row, createdAt: new Date().toISOString(), attemptCount: 0 } as OutboxRow);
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

  it("the backbone itself runs the concrete planner.day.changed v1 gate on top of the generic strict envelope", async () => {
    const base = await validSourceEnvelope();
    expect(() => assertPublishable(base)).not.toThrow();
    expect(() => assertPublishable({ ...base, payload: { ...base.payload, dayNumber: 0 } })).toThrow(/planner\.day\.changed/);
    expect(() => assertPublishable({ ...base, correlationId: undefined })).toThrow(/strict EnrichedEventEnvelope/);
  });
});

describe("W4-L relay — configuration and shared backbone schema", () => {
  it("the backbone URL has ZERO fallback and must be a distinct logical DB", () => {
    expect(() => resolveBackboneUrl({ PLANNER_DATABASE_URL: "postgres://h/planner" })).toThrow(/EVENT_BACKBONE_DATABASE_URL/);
    expect(() => resolveRelayConfig("postgres://h/planner", {})).toThrow(/EVENT_BACKBONE_DATABASE_URL/);
    expect(() => resolveRelayConfig(undefined, { EVENT_BACKBONE_DATABASE_URL: "postgres://h/backbone" })).toThrow(/Planner database URL/);
    expect(() => resolveRelayConfig("postgres://h/same", { EVENT_BACKBONE_DATABASE_URL: "postgres://h/same" })).toThrow(/DISTINCT/);
    expect(resolveRelayConfig("postgres://h/planner", { EVENT_BACKBONE_DATABASE_URL: "postgres://h/backbone" })).toEqual({
      eventBackboneDatabaseUrl: "postgres://h/backbone",
      plannerDatabaseUrl: "postgres://h/planner",
    });
  });

  it("the Planner relay creates the SAME transport-only backbone schema as the Progress relay (drift fence)", async () => {
    const sqlOf = async (file: string) => {
      const text = await readFile(file, "utf8");
      const body = text.slice(text.indexOf("export async function runEventBackboneMigrations"));
      return [...body.matchAll(/tx`([\s\S]*?)`/g)].map((m) => m[1].replace(/\s+/g, " ").trim());
    };
    const planner = await sqlOf(path.join(HERE, "..", "events", "backbone-migrate.ts"));
    const progress = await sqlOf(path.join(HERE, "..", "..", "..", "progress-api", "src", "events", "backbone-migrate.ts"));
    expect(planner.length).toBeGreaterThanOrEqual(4);
    expect(planner).toEqual(progress);
  });
});

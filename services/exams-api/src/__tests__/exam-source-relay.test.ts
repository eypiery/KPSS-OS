/**
 * @fileoverview W4-M — the Exams outbox RELAY to the shared event backbone (docs/architecture/W4M_ASSESSMENT_SOURCE.md
 * §3; mirrors the Planner W4-L relay and the Progress M9.3 relay).
 *
 * Two DISTINCT databases, exactly like production: the Exams source DB (embedded PGlite or `TEST_EXAMS_DATABASE_URL`)
 * and the transport-only backbone DB (a second embedded PGlite or `EVENT_BACKBONE_DATABASE_URL`). Proves
 * publish-before-mark, at-least-once with `ALREADY_PRESENT` idempotency, the source-authority allow-list (exactly
 * `assessment.exam.changed` v1, metadata agreement), fail-closed id conflicts, retryable failure accounting, the
 * backbone's concrete v1 gate, the zero-fallback relay config, and that the backbone schema is the SAME one the
 * Progress and Planner relays create (including the shared 262 144-byte envelope bound).
 */

import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  validateAssessmentExamChangedEvent,
  type AssessmentExamChangedEvent,
  type CreateExamRequest,
  type EnrichedEventEnvelope,
} from "@kpss/contracts";
import { createTestExamsDatabase, type TestPostgresInstance } from "./test-pg-helper.js";
import { createTestEventBackbone, type TestBackboneInstance } from "./test-backbone-helper.js";
import { PostgresExamsRepository } from "../adapters/postgres-exams-repository.js";
import { relayDrainOnce } from "../events/outbox-relay.js";
import { PostgresEventBackbone, assertPublishable } from "../events/postgres-event-backbone.js";
import type { EventBackbone, PublishResult } from "../events/event-backbone.js";
import { checkExamsSourceRow, SOURCE_CONTRACTS } from "../events/exams-source-contract.js";
import { resolveBackboneUrl, resolveRelayConfig } from "../events/relay-config.js";
import { getOutboxLag, type OutboxRow } from "../events/exams-outbox-store.js";
import { emitExamChanges } from "../events/exam-change-emitter.js";
import { createRootExamsEventContext } from "../events/event-write-context.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));

let source: TestPostgresInstance;
let backboneDb: TestBackboneInstance;
let repo: PostgresExamsRepository;
let backbone: PostgresEventBackbone;
let userId: string;
const examIds: string[] = [];

function exam(date: string): CreateExamRequest {
  return {
    date,
    name: "Relay denemesi",
    type: "genel_deneme",
    totalQuestions: 120,
    subjectResults: [
      { subjectId: "turkce", correct: 30, wrong: 4, blank: 6 },
      { subjectId: "matematik", correct: 20, wrong: 8, blank: 2 },
    ],
  };
}

beforeAll(async () => {
  source = await createTestExamsDatabase();
  backboneDb = await createTestEventBackbone();
  repo = new PostgresExamsRepository(source.sql);
  backbone = new PostgresEventBackbone(backboneDb.sql);
  // Start from an empty unprocessed queue (a persistent live test DB may hold rows from other runs).
  await source.sql`UPDATE domain_outbox SET processed_at = NOW() WHERE processed_at IS NULL`;
  userId = randomUUID();
  for (let i = 1; i <= 5; i++) examIds.push((await repo.createExam(userId, exam(`2026-03-0${i}`))).id);
  await repo.deleteExam(userId, examIds[4]);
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

async function backboneEnvelopes(aggregateId: string): Promise<AssessmentExamChangedEvent[]> {
  const rows = await backboneDb.sql<{ envelope: unknown }[]>`
    SELECT envelope FROM event_backbone.messages WHERE aggregate_id = ${aggregateId}
  `;
  return rows.map((r) => parse<AssessmentExamChangedEvent>(r.envelope)).sort((a, b) => a.aggregateVersion - b.aggregateVersion);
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

describe("W4-M relay — drain to the backbone", () => {
  it("publishes every pending assessment.exam.changed row verbatim (live states AND the tombstone) and marks it processed", async () => {
    expect((await getOutboxLag(source.sql)).pendingCount).toBe(6);

    const totals = await drainAll();
    expect(totals).toMatchObject({ claimed: 6, published: 6, alreadyPresent: 0, failed: 0 });
    expect((await getOutboxLag(source.sql)).pendingCount).toBe(0);

    const published = await backboneEnvelopes(userId);
    expect(published.map((e) => e.aggregateVersion)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(published.every((e) => validateAssessmentExamChangedEvent(e))).toBe(true);
    expect(published[5].payload).toEqual({ userId, examId: examIds[4], deleted: true });

    const sourceRows = await source.sql<{ envelope: unknown }[]>`SELECT envelope FROM domain_outbox WHERE aggregate_id = ${userId}`;
    const sourceEnvelopes = sourceRows.map((r) => parse<AssessmentExamChangedEvent>(r.envelope));
    expect(new Set(published.map((e) => JSON.stringify(e)))).toEqual(new Set(sourceEnvelopes.map((e) => JSON.stringify(e))));
  });

  it("an empty queue claims nothing; a later write is drained on the next pass", async () => {
    expect(await drainAll()).toMatchObject({ claimed: 0, published: 0 });
    await repo.updateExam(userId, examIds[0], { ...exam("2026-04-01"), totalQuestions: 60 });
    expect(await drainAll()).toMatchObject({ claimed: 1, published: 1 });
    const last = (await backboneEnvelopes(userId)).at(-1)!;
    expect(last.aggregateVersion).toBe(7);
    expect(last.payload).toMatchObject({ examId: examIds[0], deleted: false, totalQuestions: 60, date: "2026-04-01" });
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
    await repo.deleteExam(userId, examIds[3]);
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
    await repo.updateExam(userId, examIds[1], exam("2026-05-05"));
    const [row] = await source.sql<{ event_id: string; envelope: unknown }[]>`
      SELECT event_id, envelope FROM domain_outbox WHERE processed_at IS NULL
    `;
    const env = parse<AssessmentExamChangedEvent>(row.envelope);
    const tampered = { ...env, payload: { ...env.payload, totalQuestions: 1 } };
    expect(await backbone.publish(tampered as EnrichedEventEnvelope<unknown>)).toEqual({ outcome: "PUBLISHED", eventId: env.eventId });

    expect(await drainAll()).toMatchObject({ claimed: 1, published: 0, failed: 1 });
    const failed = await outboxRow(row.event_id);
    expect(failed.processed_at).toBeNull();
    expect(failed.last_error).toContain("DIFFERENT content");
    await source.sql`UPDATE domain_outbox SET processed_at = NOW() WHERE event_id = ${row.event_id}::uuid`;
  });
});

describe("W4-M relay — source-authority allow-list (exactly assessment.exam.changed v1)", () => {
  async function validSourceEnvelope(): Promise<AssessmentExamChangedEvent> {
    const [row] = await source.sql<{ envelope: unknown }[]>`
      SELECT envelope FROM domain_outbox WHERE aggregate_id = ${userId} ORDER BY created_at LIMIT 1
    `;
    return parse<AssessmentExamChangedEvent>(row.envelope);
  }

  it("the registry holds exactly assessment.exam.changed v1", () => {
    expect(SOURCE_CONTRACTS.map((c) => [c.eventType, c.approvedMajorLabel])).toEqual([["assessment.exam.changed", "v1"]]);
  });

  it("rejects an unsupported type, an unsupported major, metadata drift, aggregateId != payload.userId, a corrupt payload, a free-text leak and a wrong producer — none reaches the backbone", async () => {
    const base = await validSourceEnvelope();
    const fresh = (): AssessmentExamChangedEvent => ({ ...base, eventId: randomUUID() });
    const rowOf = (e: AssessmentExamChangedEvent): RawRow => ({
      eventId: e.eventId,
      eventType: e.type,
      contractVersion: e.version,
      aggregateType: e.aggregateType,
      aggregateId: e.aggregateId,
      envelope: e,
    });

    const otherUser = randomUUID();
    const cases: Array<{ name: string; row: RawRow }> = [];
    const plannerType = fresh();
    cases.push({ name: "unsupported type", row: { ...rowOf(plannerType), eventType: "planner.day.changed", envelope: { ...plannerType, type: "planner.day.changed" } } });
    const v2 = fresh();
    cases.push({ name: "unsupported major", row: { ...rowOf(v2), contractVersion: "2.0.0", envelope: { ...v2, version: "2.0.0" } } });
    const drift = fresh();
    cases.push({ name: "aggregate_id drift", row: { ...rowOf(drift), aggregateId: otherUser } });
    const crossKey = { ...fresh(), aggregateId: otherUser };
    cases.push({ name: "aggregateId != payload.userId", row: rowOf(crossKey) });
    const corrupt = fresh();
    cases.push({ name: "corrupt payload", row: { ...rowOf(corrupt), envelope: { ...corrupt, payload: { ...corrupt.payload, totalQuestions: 0 } } } });
    const leak = fresh();
    cases.push({ name: "free-text leak", row: { ...rowOf(leak), envelope: { ...leak, payload: { ...leak.payload, note: "x" } } } });
    const halfTombstone = fresh();
    cases.push({ name: "tombstone with live fields", row: { ...rowOf(halfTombstone), envelope: { ...halfTombstone, payload: { ...halfTombstone.payload, deleted: true } } } });
    const wrongProducer = { ...fresh(), producer: "kpss-planner-api" };
    cases.push({ name: "wrong producer", row: rowOf(wrongProducer) });

    for (const c of cases) {
      const check = checkExamsSourceRow({ ...c.row, createdAt: new Date().toISOString(), attemptCount: 0 } as OutboxRow);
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

  it("the backbone itself runs the concrete assessment.exam.changed v1 gate on top of the generic strict envelope", async () => {
    const base = await validSourceEnvelope();
    expect(() => assertPublishable(base)).not.toThrow();
    expect(() => assertPublishable({ ...base, payload: { ...base.payload, totalQuestions: 0 } })).toThrow(/assessment\.exam\.changed/);
    expect(() => assertPublishable({ ...base, correlationId: undefined })).toThrow(/strict EnrichedEventEnvelope/);
  });
});

describe("W4-M relay — configuration and shared backbone schema", () => {
  it("the backbone URL has ZERO fallback and must be a distinct logical DB", () => {
    expect(() => resolveBackboneUrl({ EXAMS_DATABASE_URL: "postgres://h/exams" })).toThrow(/EVENT_BACKBONE_DATABASE_URL/);
    expect(() => resolveRelayConfig("postgres://h/exams", {})).toThrow(/EVENT_BACKBONE_DATABASE_URL/);
    expect(() => resolveRelayConfig(undefined, { EVENT_BACKBONE_DATABASE_URL: "postgres://h/backbone" })).toThrow(/Exams database URL/);
    expect(() => resolveRelayConfig("postgres://h/same", { EVENT_BACKBONE_DATABASE_URL: "postgres://h/same" })).toThrow(/DISTINCT/);
    expect(resolveRelayConfig("postgres://h/exams", { EVENT_BACKBONE_DATABASE_URL: "postgres://h/backbone" })).toEqual({
      eventBackboneDatabaseUrl: "postgres://h/backbone",
      examsDatabaseUrl: "postgres://h/exams",
    });
  });

  it("the Exams relay creates the SAME transport-only backbone schema as the Progress AND Planner relays (drift fence)", async () => {
    const sqlOf = async (file: string) => {
      const text = await readFile(file, "utf8");
      const body = text.slice(text.indexOf("export async function runEventBackboneMigrations"));
      return [...body.matchAll(/tx`([\s\S]*?)`/g)].map((m) => m[1].replace(/\s+/g, " ").trim());
    };
    const services = path.join(HERE, "..", "..", "..");
    const exams = await sqlOf(path.join(HERE, "..", "events", "backbone-migrate.ts"));
    const planner = await sqlOf(path.join(services, "planner-api", "src", "events", "backbone-migrate.ts"));
    const progress = await sqlOf(path.join(services, "progress-api", "src", "events", "backbone-migrate.ts"));
    expect(exams.length).toBeGreaterThanOrEqual(4);
    expect(exams).toEqual(planner);
    expect(exams).toEqual(progress);
    // the converging statement: the SAME constraint name and bound
    expect(exams).toContain(
      "ALTER TABLE event_backbone.messages DROP CONSTRAINT IF EXISTS chk_backbone_envelope_size, ADD CONSTRAINT chk_backbone_envelope_size CHECK (pg_column_size(envelope) <= 262144);",
    );
  });

  it("a worst-case exam (64 subject results, 128 four-byte code points each, maximal counts) travels end to end within the shared bound", async () => {
    const [{ def }] = await backboneDb.sql<{ def: string }[]>`
      SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE conname = 'chk_backbone_envelope_size'
    `;
    expect(def).toContain("262144");

    const worstUser = randomUUID();
    const subjectResults = Array.from({ length: 64 }, (_, i) => ({
      // 127 x U+1D538 plus one distinct 4-byte code point: 128 code points, 512 UTF-8 bytes, unique per subject
      subjectId: "\u{1D538}".repeat(127) + String.fromCodePoint(0x1f600 + i),
      correct: 0,
      wrong: 0,
      blank: 0,
    }));
    // the repository itself does not bound the subject count (the route does: 20); 64 is the contract maximum
    const { id } = await repo.createExam(worstUser, { ...exam("2026-12-31"), totalQuestions: 32767, subjectResults });
    // maximal stored counts / net (NUMERIC(5,2) cannot hold a computed 32767 net, so set the extremes directly)
    await source.sql`UPDATE exam_subject_results SET correct = 32767, wrong = 32767, blank = 32767, net = -999.99 WHERE exam_id = ${id}::uuid`;
    await source.sql.begin((tx) =>
      emitExamChanges(tx, { userId: worstUser, upsertedExamIds: [id], context: createRootExamsEventContext() }),
    );
    expect(await drainAll()).toMatchObject({ failed: 0, rejected: 0 });
    const published = await backboneEnvelopes(worstUser);
    expect(published).toHaveLength(2);
    expect((published[1].payload as { subjectResults: unknown[] }).subjectResults).toHaveLength(64);
    const sizes = await backboneDb.sql<{ size: number }[]>`
      SELECT pg_column_size(envelope)::int AS size FROM event_backbone.messages WHERE aggregate_id = ${worstUser}
    `;
    for (const { size } of sizes) {
      expect(Number(size)).toBeGreaterThan(0);
      expect(Number(size)).toBeLessThan(262144);
    }
    const [{ raw }] = await source.sql<{ raw: number }[]>`
      SELECT max(octet_length(envelope::text))::int AS raw FROM domain_outbox WHERE aggregate_id = ${worstUser}
    `;
    expect(Number(raw)).toBeGreaterThan(64 * 512); // the four-byte ids really are on the wire
    expect(Number(raw)).toBeLessThan(262144);
  });
});

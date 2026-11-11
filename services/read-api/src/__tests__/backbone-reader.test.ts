/**
 * @fileoverview W4-B — the consumer-side adapter over the backbone TRANSPORT tables:
 * explicit subscription filter, retrieval order is NOT correctness, receipts are transport
 * acks only, no claim/lease, no retention, and the transport DDL the reader relies on is
 * pinned to the producer's own migration (read as TEXT — nothing is imported from progress-api).
 */

import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { BackboneReader, NoSubscriptionError } from "../index.js";
import { BACKBONE_TRANSPORT_DDL, createTestBackboneDatabase, type TestDb } from "./test-db.js";
import { hasReceipt, newOwner, publish, receiptCount, testEnvelope, uniqueConsumer, uniqueEventType } from "./test-support.js";

let bb: TestDb;

beforeAll(async () => {
  bb = await createTestBackboneDatabase();
});
afterAll(async () => {
  await bb?.close();
});

const sub = (eventType: string, contractMajor = 1) => ({ eventType, contractMajor });

describe("W4-B backbone reader — transport DDL pin", () => {
  it("the transport schema the reader depends on is byte-for-byte (modulo whitespace) EVERY producer's own migration", () => {
    const here = dirname(fileURLToPath(import.meta.url));
    const norm = (s: string) => s.replace(/\s+/g, " ").replace(/\s*;\s*$/, "").replace(/\( /g, "(").replace(/ \)/g, ")").trim();
    // the Progress, the Planner, (W4-M) the Exams and (W4-N) the Analytics relay migrate the SAME shared backbone (W4-L D1: all
    // converge on the 262 144-byte bound with the same constraint name and DROP / ADD statement)
    for (const producerFile of [
      "../../../progress-api/src/events/backbone-migrate.ts",
      "../../../planner-api/src/events/backbone-migrate.ts",
      "../../../exams-api/src/events/backbone-migrate.ts",
      "../../../analytics-api/src/events/backbone-migrate.ts",
    ]) {
      const producer = readFileSync(resolve(here, producerFile), "utf8");
      const statements = [...producer.matchAll(/await tx`\s*([\s\S]*?)\s*`;/g)].map((m) => norm(m[1]));
      expect(statements.length, producerFile).toBe(BACKBONE_TRANSPORT_DDL.length);
      expect(BACKBONE_TRANSPORT_DDL.map(norm), producerFile).toEqual(statements);
    }
    expect(BACKBONE_TRANSPORT_DDL.filter((ddl) => /pg_column_size\(envelope\) <= 262144/.test(ddl))).toHaveLength(2);
    expect(BACKBONE_TRANSPORT_DDL.join("\n")).not.toMatch(/8192/);
  });

  it("the reader never writes anything but a consumer receipt (no retention, no pruning, no message mutation)", () => {
    const here = dirname(fileURLToPath(import.meta.url));
    // CODE only: the header comments deliberately say "no claim / lease / retention"
    const src = readFileSync(resolve(here, "../backbone/backbone-reader.ts"), "utf8")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/^\s*\/\/.*$/gm, "");
    expect(src).not.toMatch(/\bDELETE\s+FROM\b|\bTRUNCATE\b|\bDROP\b|\bUPDATE\s+event_backbone/i);
    expect(src).not.toMatch(/INSERT\s+INTO\s+event_backbone\.messages/i);
    const writes = [...src.matchAll(/INSERT\s+INTO\s+([\w.]+)/gi)].map((m) => m[1]);
    expect(writes).toEqual(["event_backbone.consumer_receipts"]);
    // no claim / lease vocabulary
    expect(src).not.toMatch(/FOR UPDATE|SKIP LOCKED|lease|claim/i);
  });
});

describe("W4-B backbone reader — explicit subscription filter", () => {
  it("refuses to read without an explicit non-empty subscription", async () => {
    const reader = new BackboneReader(bb.sql, uniqueConsumer());
    await expect(reader.fetchBatch([], 10)).rejects.toBeInstanceOf(NoSubscriptionError);
    await expect(reader.backlog([])).rejects.toBeInstanceOf(NoSubscriptionError);
    await expect(reader.fetchBatch(undefined as never, 10)).rejects.toBeInstanceOf(NoSubscriptionError);
  });

  it("rejects malformed subscriptions", async () => {
    const reader = new BackboneReader(bb.sql, uniqueConsumer());
    for (const bad of [{ eventType: "", contractMajor: 1 }, { eventType: "x.y.z", contractMajor: -1 }, { eventType: "x.y.z", contractMajor: 1.5 }, { eventType: 5, contractMajor: 1 }] as never[]) {
      await expect(reader.fetchBatch([bad], 10)).rejects.toMatchObject({ code: "INVALID_PROJECTION_INPUT" });
    }
  });

  it("returns only subscribed event types and the subscribed contract MAJOR", async () => {
    const wanted = uniqueEventType();
    const other = uniqueEventType();
    const o = newOwner();
    const ok = await publish(bb.sql, testEnvelope(o, 1, { type: wanted }));
    await publish(bb.sql, testEnvelope(o, 2, { type: other }));
    await publish(bb.sql, testEnvelope(o, 3, { type: wanted, version: "2.0.0" })); // another major
    const reader = new BackboneReader(bb.sql, uniqueConsumer());
    const got = await reader.fetchBatch([sub(wanted, 1)], 50);
    expect(got.map((m) => m.eventId)).toEqual([ok]);
    // a 1.x minor is still the subscribed major
    const minor = await publish(bb.sql, testEnvelope(o, 4, { type: wanted, version: "1.7.2" }));
    expect((await reader.fetchBatch([sub(wanted, 1)], 50)).map((m) => m.eventId).sort()).toEqual([ok, minor].sort());
    // a major of 1 must not match "10.x" or "11.x"
    await publish(bb.sql, testEnvelope(o, 5, { type: wanted, version: "10.0.0" }));
    await publish(bb.sql, testEnvelope(o, 6, { type: wanted, version: "11.0.0" }));
    expect((await reader.fetchBatch([sub(wanted, 1)], 50))).toHaveLength(2);
  });

  it("de-duplicates repeated subscriptions and supports several (type, major) pairs", async () => {
    const a = uniqueEventType();
    const b = uniqueEventType();
    const o = newOwner();
    await publish(bb.sql, testEnvelope(o, 1, { type: a }));
    await publish(bb.sql, testEnvelope(o, 2, { type: b }));
    const reader = new BackboneReader(bb.sql, uniqueConsumer());
    expect(await reader.fetchBatch([sub(a), sub(a), sub(b)], 50)).toHaveLength(2);
  });
});

describe("W4-B backbone reader — receipts are transport acks, not authority", () => {
  it("fetch returns only messages THIS consumer has not yet acknowledged; ack is idempotent", async () => {
    const type = uniqueEventType();
    const o = newOwner();
    const ids = [await publish(bb.sql, testEnvelope(o, 1, { type })), await publish(bb.sql, testEnvelope(o, 2, { type }))];
    const consumer = uniqueConsumer();
    const reader = new BackboneReader(bb.sql, consumer);
    expect(await reader.fetchBatch([sub(type)], 10)).toHaveLength(2);
    await reader.ack(ids[0]);
    await reader.ack(ids[0]); // idempotent
    expect(await receiptCount(bb.sql, consumer)).toBe(1);
    expect((await reader.fetchBatch([sub(type)], 10)).map((m) => m.eventId)).toEqual([ids[1]]);
  });

  it("two readers of the SAME consumer fetching the same event stay safe: both see it (no lease), both acks are harmless", async () => {
    const type = uniqueEventType();
    const o = newOwner();
    const id = await publish(bb.sql, testEnvelope(o, 1, { type }));
    const consumer = uniqueConsumer();
    const a = new BackboneReader(bb.sql, consumer);
    const b = new BackboneReader(bb.sql, consumer);
    const [fa, fb] = await Promise.all([a.fetchBatch([sub(type)], 10), b.fetchBatch([sub(type)], 10)]);
    expect(fa.map((m) => m.eventId)).toEqual([id]);
    expect(fb.map((m) => m.eventId)).toEqual([id]); // no claim: correctness lives in L4, not in the reader
    await Promise.all([a.ack(id), b.ack(id)]);
    expect(await receiptCount(bb.sql, consumer)).toBe(1);
    expect(await a.fetchBatch([sub(type)], 10)).toHaveLength(0);
  });

  it("receipts are per consumer: another consumer still receives every message", async () => {
    const type = uniqueEventType();
    const o = newOwner();
    const id = await publish(bb.sql, testEnvelope(o, 1, { type }));
    const a = new BackboneReader(bb.sql, uniqueConsumer());
    const b = new BackboneReader(bb.sql, uniqueConsumer());
    await a.ack(id);
    expect(await a.fetchBatch([sub(type)], 10)).toHaveLength(0);
    expect(await b.fetchBatch([sub(type)], 10)).toHaveLength(1);
  });

  it("the batch size is bounded (min 1, hard max) — never an unbounded read", async () => {
    const type = uniqueEventType();
    const o = newOwner();
    for (let i = 1; i <= 5; i++) await publish(bb.sql, testEnvelope(o, i, { type }));
    const reader = new BackboneReader(bb.sql, uniqueConsumer());
    expect(await reader.fetchBatch([sub(type)], 2)).toHaveLength(2);
    expect(await reader.fetchBatch([sub(type)], 0)).toHaveLength(1);
    expect(await reader.fetchBatch([sub(type)], -5)).toHaveLength(1);
    expect(await reader.fetchBatch([sub(type)], Number.NaN)).toHaveLength(1);
    expect(await reader.fetchBatch([sub(type)], 1_000_000)).toHaveLength(5);
  });

  it("validates the consumer name and the acked event id", async () => {
    for (const bad of ["", "Bad Name", "UPPER", "x".repeat(65), "1abc"]) expect(() => new BackboneReader(bb.sql, bad), bad).toThrow();
    const reader = new BackboneReader(bb.sql, uniqueConsumer());
    await expect(reader.ack("not-a-uuid")).rejects.toMatchObject({ code: "INVALID_PROJECTION_INPUT" });
  });

  it("acking never mutates the message log (no retention, no pruning)", async () => {
    const type = uniqueEventType();
    const o = newOwner();
    const id = await publish(bb.sql, testEnvelope(o, 1, { type }));
    const reader = new BackboneReader(bb.sql, uniqueConsumer());
    await reader.ack(id);
    const rows = await bb.sql`SELECT 1 FROM event_backbone.messages WHERE event_id = ${id}::uuid`;
    expect(rows).toHaveLength(1);
  });
});

describe("W4-B backbone reader — retrieval order is a scan order only", () => {
  it("a late-committing earlier-published row is still returned (no cursor can skip it)", async () => {
    const type = uniqueEventType();
    const o = newOwner();
    const reader = new BackboneReader(bb.sql, uniqueConsumer());
    const later = await publish(bb.sql, testEnvelope(o, 2, { type }), "2026-09-08T10:00:00Z");
    const first = await reader.fetchBatch([sub(type)], 10);
    expect(first.map((m) => m.eventId)).toEqual([later]);
    // a row with an EARLIER published_at becomes visible AFTER the first fetch (late commit)
    const earlier = await publish(bb.sql, testEnvelope(o, 1, { type }), "2026-09-08T09:00:00Z");
    const second = await reader.fetchBatch([sub(type)], 10);
    expect(second.map((m) => m.eventId)).toEqual([earlier, later]); // returned, in scan order — nothing was skipped
  });

  it("scan order is published_at then event_id (retrieval only) and says nothing about sequences", async () => {
    const type = uniqueEventType();
    const o = newOwner();
    const reader = new BackboneReader(bb.sql, uniqueConsumer());
    const e3 = await publish(bb.sql, testEnvelope(o, 3, { type }), "2026-09-08T09:00:00Z");
    const e1 = await publish(bb.sql, testEnvelope(o, 1, { type }), "2026-09-08T09:00:01Z");
    expect((await reader.fetchBatch([sub(type)], 10)).map((m) => m.eventId)).toEqual([e3, e1]);
  });

  it("the reader exposes no cursor / offset / position API", () => {
    const reader = new BackboneReader(bb.sql, uniqueConsumer()) as unknown as Record<string, unknown>;
    for (const name of ["cursor", "offset", "position", "seek", "setCursor", "lastPublishedAt", "checkpoint"]) {
      expect(reader[name], name).toBeUndefined();
    }
  });
});

describe("W4-B backbone reader — envelope handling", () => {
  it("a JSON-string-encoded envelope (double-encoded jsonb) is parsed tolerantly", async () => {
    const type = uniqueEventType();
    const o = newOwner();
    const env = testEnvelope(o, 1, { type });
    const id = String(env.eventId);
    await bb.sql`
      INSERT INTO event_backbone.messages (event_id, event_type, contract_version, producer, aggregate_type, aggregate_id, envelope, envelope_hash)
      VALUES (${id}::uuid, ${type}, '1.0.0', 'w4b-test-producer', 'w4b_test_stream', ${o.stream}, to_jsonb(${JSON.stringify(env)}::text), ${"hash-" + id})
    `;
    const [m] = await new BackboneReader(bb.sql, uniqueConsumer()).fetchBatch([sub(type)], 5);
    expect(m.envelope).toMatchObject({ eventId: id, type });
  });

  it("an unparseable string envelope surfaces as null (the consumer quarantines it by id)", async () => {
    const type = uniqueEventType();
    const id = randomUUID();
    await bb.sql`
      INSERT INTO event_backbone.messages (event_id, event_type, contract_version, producer, envelope, envelope_hash)
      VALUES (${id}::uuid, ${type}, '1.0.0', 'w4b-test-producer', to_jsonb(${"{not json"}::text), ${"hash-" + id})
    `;
    const [m] = await new BackboneReader(bb.sql, uniqueConsumer()).fetchBatch([sub(type)], 5);
    expect(m.envelope).toBeNull();
  });
});

describe("W4-B backbone reader — consumer backlog (transport side)", () => {
  it("reports pending count and the oldest pending age; empty backlog has a null age", async () => {
    const type = uniqueEventType();
    const o = newOwner();
    const consumer = uniqueConsumer();
    const reader = new BackboneReader(bb.sql, consumer);
    expect(await reader.backlog([sub(type)])).toEqual({ pendingCount: 0, oldestPendingAgeSeconds: null });
    const a = await publish(bb.sql, testEnvelope(o, 1, { type }), "2026-09-08T09:00:00Z");
    await publish(bb.sql, testEnvelope(o, 2, { type }));
    const b = await reader.backlog([sub(type)]);
    expect(b.pendingCount).toBe(2);
    expect(b.oldestPendingAgeSeconds).toBeGreaterThan(0);
    await reader.ack(a);
    expect((await reader.backlog([sub(type)])).pendingCount).toBe(1);
    expect(await hasReceipt(bb.sql, consumer, a)).toBe(true);
  });
});

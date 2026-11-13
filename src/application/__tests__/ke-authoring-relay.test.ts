/**
 * W5-E — the Core KE authoring-fact relay (src/application/ke-authoring-relay.ts), on embedded PGlite:
 *   Core    = a PGlite with migration 0054 (`ke_authoring_stream` + `ke_authoring_fact`) applied verbatim;
 *   backbone = a second PGlite with the `platform_event_backbone` DDL the Spring foundation provisions.
 * Facts are inserted from the W5-C golden vector (contracts/conformance/knowledge-engine.legacy-mutation-recorded.v1
 * .golden.json) with fresh event ids and sequences, exactly as the producer stores them.
 *
 * Proven here: sequence-order publication with one backbone transaction per fact (append_xid order = sequence order),
 * processed marking, idempotent re-publish (ALREADY_PRESENT, no duplicate row), fail-closed halt on an envelope-hash
 * conflict / envelope-bytes mismatch / identity mismatch / invalid payload (the failing fact gets attempt_count and
 * last_error, no later fact is published), the jsonb round trip of the W2-1 byte measure, multi-pass drain. The
 * cross-connection cases (SKIP LOCKED head-of-line, concurrent relays) need real PostgreSQL: see
 * ke-authoring-relay.integration.test.ts.
 */

import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { keCanonicalJson, keUtf8ByteLength, type KeLegacyMutationRecordedEvent } from "@kpss/contracts";
import {
  KeBackbonePublishConflictError,
  KeRelayFactRejectedError,
  drainKeAuthoringFacts,
  publishKeFactToPlatformBackbone,
  relayKeAuthoringFactsOnce,
  verifyKeAuthoringFact,
  type KeSqlRunner,
} from "../ke-authoring-relay";

const ROOT = path.resolve(__dirname, "../../..");
const MIGRATION_0054 = path.join(ROOT, "src/db/migrations/0054_ke_authoring_fact.sql");
const GOLDEN = JSON.parse(
  fs.readFileSync(path.join(ROOT, "contracts/conformance/knowledge-engine.legacy-mutation-recorded.v1.golden.json"), "utf-8"),
) as { vectors: { name: string; event: KeLegacyMutationRecordedEvent }[] };
const BASE_EVENT = GOLDEN.vectors[0].event;

function runner(db: PGlite | { query: PGlite["query"] }, root?: PGlite): KeSqlRunner {
  return {
    async query<T extends Record<string, unknown>>(text: string, params: readonly unknown[] = []): Promise<T[]> {
      return (await db.query<T>(text, [...params])).rows;
    },
    async transaction<R>(fn: (tx: KeSqlRunner) => Promise<R>): Promise<R> {
      const owner = root ?? (db as PGlite);
      return owner.transaction(async (tx) => fn(runner(tx, owner)));
    },
  };
}

let core: PGlite;
let backbone: PGlite;
let coreRunner: KeSqlRunner;
let backboneRunner: KeSqlRunner;

beforeAll(async () => {
  core = new PGlite();
  await core.exec(`
    DO $$ BEGIN CREATE ROLE anon; EXCEPTION WHEN OTHERS THEN NULL; END $$;
    DO $$ BEGIN CREATE ROLE authenticated; EXCEPTION WHEN OTHERS THEN NULL; END $$;`);
  for (const statement of fs.readFileSync(MIGRATION_0054, "utf-8").split("--> statement-breakpoint")) {
    if (statement.trim()) await core.exec(statement.trim());
  }
  backbone = new PGlite();
  await backbone.exec(`
    CREATE TABLE platform_event_backbone (
      event_id UUID PRIMARY KEY, event_type TEXT NOT NULL, canonical_envelope TEXT NOT NULL, envelope JSONB NOT NULL,
      published_at TIMESTAMPTZ NOT NULL DEFAULT now());
    ALTER TABLE platform_event_backbone ADD COLUMN append_xid xid8 NOT NULL DEFAULT pg_current_xact_id();`);
  coreRunner = runner(core);
  backboneRunner = runner(backbone);
}, 120_000);

afterAll(async () => {
  await core?.close();
  await backbone?.close();
});

beforeEach(async () => {
  await core.exec("DELETE FROM ke_authoring_fact; UPDATE ke_authoring_stream SET last_sequence = 0;");
  await backbone.exec("DELETE FROM platform_event_backbone");
});

interface FactOptions {
  /** Mutates the envelope before it is stored. */
  readonly mutate?: (event: KeLegacyMutationRecordedEvent & Record<string, unknown>) => void;
  /** Overrides the stored envelope_bytes. */
  readonly bytesDelta?: number;
  /** Overrides the stored event_id column. */
  readonly columnEventId?: string;
}

/** Appends one fact the way the producer does (next stream sequence, envelope + its exact byte measure). */
async function appendFact(options: FactOptions = {}): Promise<{ sequence: number; eventId: string; envelope: KeLegacyMutationRecordedEvent }> {
  const [{ last_sequence }] = (
    await core.query<{ last_sequence: string }>("UPDATE ke_authoring_stream SET last_sequence = last_sequence + 1 RETURNING last_sequence::text AS last_sequence")
  ).rows;
  const sequence = Number(last_sequence);
  const eventId = randomUUID();
  const envelope = structuredClone(BASE_EVENT) as KeLegacyMutationRecordedEvent & Record<string, unknown>;
  envelope.eventId = eventId;
  envelope.aggregateVersion = sequence;
  options.mutate?.(envelope);
  const text = JSON.stringify(envelope);
  await core.query(
    `INSERT INTO ke_authoring_fact (event_type, aggregate_type, aggregate_id, payload, sequence, event_id, envelope, envelope_bytes)
     VALUES ('knowledge_engine.legacy.mutation_recorded', 'knowledge_engine_authoring', 'global', $1::jsonb, $2, $3, $4::jsonb, $5)`,
    [JSON.stringify(envelope.payload), sequence, options.columnEventId ?? eventId, text, keUtf8ByteLength(text) + (options.bytesDelta ?? 0)],
  );
  return { sequence, eventId, envelope };
}

async function backboneRows(): Promise<{ event_id: string; canonical_envelope: string; envelope: string; seq: number }[]> {
  return (
    await backbone.query<{ event_id: string; canonical_envelope: string; envelope: string; seq: number }>(
      `SELECT event_id::text AS event_id, canonical_envelope, envelope::text AS envelope, (envelope->>'aggregateVersion')::int AS seq
       FROM platform_event_backbone ORDER BY append_xid, event_id`,
    )
  ).rows;
}

async function factState(sequence: number): Promise<{ processed: boolean; attempt_count: number; last_error: string | null }> {
  const [row] = (
    await core.query<{ processed: boolean; attempt_count: number; last_error: string | null }>(
      "SELECT processed_at IS NOT NULL AS processed, attempt_count, last_error FROM ke_authoring_fact WHERE sequence = $1",
      [sequence],
    )
  ).rows;
  return row;
}

describe("W5-E relay — publication", () => {
  it("publishes every fact in sequence order, one backbone transaction per fact, and marks it processed", async () => {
    const facts = [];
    for (let i = 0; i < 5; i++) facts.push(await appendFact());
    const result = await relayKeAuthoringFactsOnce(coreRunner, backboneRunner);
    expect(result).toEqual({ claimed: 5, published: 5, alreadyPresent: 0, failed: 0, busy: false, busyReason: null, lastProcessedSequence: 5, halt: null });
    const rows = await backboneRows();
    // ordered by (append_xid, event_id) — the consumer's keyset — the stream comes back in sequence order
    expect(rows.map((r) => r.seq)).toEqual([1, 2, 3, 4, 5]);
    expect(rows.map((r) => r.event_id)).toEqual(facts.map((f) => f.eventId));
    const xids = (await backbone.query<{ x: string }>("SELECT append_xid::text AS x FROM platform_event_backbone")).rows.map((r) => r.x);
    expect(new Set(xids).size).toBe(5);
    for (const [i, row] of rows.entries()) {
      expect(row.canonical_envelope).toBe(keCanonicalJson(facts[i].envelope));
      expect(JSON.parse(row.envelope)).toEqual(facts[i].envelope);
    }
    for (const f of facts) expect((await factState(f.sequence)).processed).toBe(true);
    // nothing left
    expect((await relayKeAuthoringFactsOnce(coreRunner, backboneRunner)).claimed).toBe(0);
  });

  it("is idempotent: a re-relayed fact is ALREADY_PRESENT and never duplicated", async () => {
    await appendFact();
    await appendFact();
    await relayKeAuthoringFactsOnce(coreRunner, backboneRunner);
    await core.exec("UPDATE ke_authoring_fact SET processed_at = NULL"); // e.g. a crash after publish, before the Core commit
    const again = await relayKeAuthoringFactsOnce(coreRunner, backboneRunner);
    expect(again).toMatchObject({ claimed: 2, published: 0, alreadyPresent: 2, failed: 0 });
    expect(await backboneRows()).toHaveLength(2);
  });

  it("drains in several bounded passes", async () => {
    for (let i = 0; i < 5; i++) await appendFact();
    const drained = await drainKeAuthoringFacts(coreRunner, backboneRunner, { batchSize: 2 });
    expect(drained).toEqual({ passes: 4, published: 5, alreadyPresent: 0, busy: false, busyReason: null, lastProcessedSequence: 5, halt: null });
    expect((await backboneRows()).map((r) => r.seq)).toEqual([1, 2, 3, 4, 5]);
  });

  // Regression (review W5-E high): the claim selects `sequence::text AS sequence`; ordering by the bare name bound to that
  // TEXT alias ("10" < "2", "100" < "98") and the head-of-line check stalled the stream at every digit-length boundary.
  it.each([
    ["9 -> 10", 7, 12, undefined],
    ["99 -> 100", 95, 12, undefined],
    ["99 -> 100 in bounded passes", 96, 7, 2],
    ["999 -> 1000", 997, 5, 3],
  ] as [string, number, number, number | undefined][])(
    "publishes facts crossing a digit boundary (%s) in strict numeric order",
    async (_label, lastSequence, count, batchSize) => {
      await core.query("UPDATE ke_authoring_stream SET last_sequence = $1", [lastSequence]);
      const facts = [];
      for (let i = 0; i < count; i++) facts.push(await appendFact());
      const expected = facts.map((f) => f.sequence);
      expect(expected).toEqual(Array.from({ length: count }, (_, i) => lastSequence + 1 + i));
      const drained = await drainKeAuthoringFacts(coreRunner, backboneRunner, { batchSize });
      expect(drained).toMatchObject({ published: count, busy: false, busyReason: null, halt: null, lastProcessedSequence: lastSequence + count });
      expect((await backboneRows()).map((r) => r.seq)).toEqual(expected);
      for (const f of facts) expect((await factState(f.sequence)).processed).toBe(true);
    },
  );

  it("a single pass claims the whole numeric prefix across 99 -> 100 (no text-order truncation)", async () => {
    await core.query("UPDATE ke_authoring_stream SET last_sequence = 97");
    for (let i = 0; i < 6; i++) await appendFact(); // 98..103
    const pass = await relayKeAuthoringFactsOnce(coreRunner, backboneRunner, { batchSize: 3 });
    expect(pass).toMatchObject({ claimed: 3, published: 3, busy: false, lastProcessedSequence: 100 });
    expect((await backboneRows()).map((r) => r.seq)).toEqual([98, 99, 100]);
  });

  it("keeps the W2-1 byte measure across the jsonb round trip (exponent numbers, escapes, non-ASCII)", async () => {
    const fact = await appendFact({
      mutate: (e) => {
        (e.payload.input as Record<string, unknown>).probe = { big: 1e300, tiny: 5e-324, neg: -0.5, text: 'İl "çeşme"\n\u0001 😀 </script>' };
      },
    });
    // jsonb renders 1e300 as 301 digits, so envelope::text is NOT the producer's measure — the relay must not use it
    const [{ len }] = (await core.query<{ len: number }>("SELECT octet_length(envelope::text) AS len FROM ke_authoring_fact")).rows;
    expect(len).toBeGreaterThan(keUtf8ByteLength(JSON.stringify(fact.envelope)) + 290);
    const result = await relayKeAuthoringFactsOnce(coreRunner, backboneRunner);
    expect(result).toMatchObject({ published: 1, failed: 0 });
    const [row] = await backboneRows();
    expect(row.canonical_envelope).toBe(keCanonicalJson(fact.envelope));
  });
});

describe("W5-E relay — fail closed, head of line", () => {
  it("an envelope-hash conflict on the backbone halts the stream at that fact; later facts stay unpublished", async () => {
    const first = await appendFact();
    const poisoned = await appendFact();
    const later = await appendFact();
    await backbone.query(
      "INSERT INTO platform_event_backbone (event_id, event_type, canonical_envelope, envelope) VALUES ($1::uuid, $2, $3, $4::jsonb)",
      [poisoned.eventId, poisoned.envelope.type, '{"tampered":true}', '{"tampered":true}'],
    );
    const result = await relayKeAuthoringFactsOnce(coreRunner, backboneRunner);
    expect(result).toMatchObject({ claimed: 3, published: 1, failed: 1, lastProcessedSequence: first.sequence });
    expect(result.halt?.sequence).toBe(poisoned.sequence);
    expect(result.halt?.error).toContain("KeBackbonePublishConflictError");
    expect(await factState(first.sequence)).toMatchObject({ processed: true, attempt_count: 0 });
    expect(await factState(poisoned.sequence)).toMatchObject({ processed: false, attempt_count: 1 });
    expect((await factState(poisoned.sequence)).last_error).toContain("different envelope");
    expect(await factState(later.sequence)).toMatchObject({ processed: false, attempt_count: 0, last_error: null });
    expect((await backboneRows()).map((r) => r.event_id).sort()).toEqual([first.eventId, poisoned.eventId].sort()); // tampered row untouched
    // a retry fails the same way (never overwritten, never skipped)
    const retry = await drainKeAuthoringFacts(coreRunner, backboneRunner);
    expect(retry.halt?.sequence).toBe(poisoned.sequence);
    expect((await factState(poisoned.sequence)).attempt_count).toBe(2);
    expect((await factState(later.sequence)).processed).toBe(false);
  });

  it.each([
    ["ENVELOPE_BYTES_MISMATCH", { bytesDelta: 1 }],
    ["EVENT_ID_MISMATCH", { columnEventId: "00000000-0000-4000-8000-0000000eeeee" }],
    ["SEQUENCE_MISMATCH", { mutate: (e: KeLegacyMutationRecordedEvent & Record<string, unknown>) => void (e.aggregateVersion = 99) }],
    ["INVALID_PAYLOAD", { mutate: (e: KeLegacyMutationRecordedEvent & Record<string, unknown>) => void ((e.payload as unknown as Record<string, unknown>).effects = []) }],
    ["INVALID_ENVELOPE", { mutate: (e: KeLegacyMutationRecordedEvent & Record<string, unknown>) => void (e.version = "2.0.0") }],
  ] as [string, FactOptions][])("refuses a stored fact with %s and halts there", async (code, options) => {
    const ok = await appendFact();
    const bad = await appendFact(options);
    await appendFact();
    const result = await relayKeAuthoringFactsOnce(coreRunner, backboneRunner);
    expect(result).toMatchObject({ published: 1, failed: 1, lastProcessedSequence: ok.sequence });
    expect(result.halt).toEqual({ sequence: bad.sequence, error: `KeRelayFactRejectedError: ke_authoring_fact sequence ${bad.sequence} is not publishable: ${code}` });
    expect((await backboneRows()).map((r) => r.seq)).toEqual([ok.sequence]);
  });

  it("verifyKeAuthoringFact refuses oversize and non-JSON envelopes", () => {
    const envelope = structuredClone(BASE_EVENT) as KeLegacyMutationRecordedEvent & Record<string, unknown>;
    envelope.aggregateVersion = 1;
    (envelope.payload.input as Record<string, unknown>).blob = "x".repeat(262_144);
    const text = JSON.stringify(envelope);
    const verify = (envelopeText: string, envelopeBytes: number) => () =>
      verifyKeAuthoringFact({ sequence: 1, eventId: envelope.eventId, envelopeText, envelopeBytes });
    expect(verify(text, keUtf8ByteLength(text))).toThrow(new KeRelayFactRejectedError("ENVELOPE_OVERSIZE", 1));
    expect(verify('{"a":1,"a":2}', 13)).toThrow(new KeRelayFactRejectedError("NON_CANONICAL_JSON", 1));
  });

  it("publishKeFactToPlatformBackbone reports both canonical hashes on a conflict", async () => {
    const event = { ...structuredClone(BASE_EVENT), eventId: randomUUID(), aggregateVersion: 1 };
    const fact = { envelope: event, canonical: keCanonicalJson(event) };
    await backbone.query(
      "INSERT INTO platform_event_backbone (event_id, event_type, canonical_envelope, envelope) VALUES ($1::uuid, 'x', '{}', '{}')",
      [event.eventId],
    );
    const error = await publishKeFactToPlatformBackbone(backboneRunner, fact).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(KeBackbonePublishConflictError);
    expect((error as KeBackbonePublishConflictError).storedHash).toBe("44136fa355b3678a1146ad16f7e8649e94fb4fc21fe77e8310c060f61caaff8a"); // sha256("{}")
    expect((error as KeBackbonePublishConflictError).expectedHash).toMatch(/^[0-9a-f]{64}$/);
  });
});

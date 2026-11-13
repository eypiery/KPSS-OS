/**
 * W5-E — the Core KE authoring-fact relay against REAL PostgreSQL 17 (never PGlite): Core = a PRIVATE throwaway
 * database on the KE test server (TEST_DATABASE_URL), provisioned for this file with every Core migration + the
 * validation registry seed (`ke-private-core-db.ts`); backbone = a throwaway database on the same server, created per
 * run with the exact `PostgresEventBackbone.ensureSchema()` DDL of the Spring foundation. Both are dropped afterwards.
 * Facts come from REAL KE ops (`conceptService.create` → `runKeAuthoringOp` → one fact each).
 *
 * Proven here (brief §4 W5-E "relay IT against a local backbone: dedup, conflict, order"):
 *   - order: every fact reaches the backbone in sequence order, one backbone transaction per fact, read back with the
 *     Spring consumer's own `(append_xid, event_id)` keyset poll; each envelope validates against the compiled neutral
 *     JSON Schema (Ajv) and equals the stored Core envelope;
 *   - dedup: a re-relayed fact is ALREADY_PRESENT, never a second backbone row;
 *   - conflict: a different envelope under the same event id halts the stream at that fact (fail closed) until resolved;
 *   - W2-1: a stored `envelope_bytes` that does not match the envelope halts the stream;
 *   - head of line: a lower fact locked by another session (SKIP LOCKED) makes the pass `busy` — nothing later is
 *     published ahead of it (`busyReason: HEAD_NOT_CLAIMABLE`); concurrent drains publish every fact exactly once and
 *     in order;
 *   - digit boundaries (review W5-E high regression): in a THROWAWAY Core database (migration 0054 verbatim, its own
 *     stream seeded just below 10 / 100 / 1000 — independent of the shared test database's history and of its gapless
 *     global stream), a drain whose unprocessed facts span 9→10, 99→100 and 999→1000 publishes them all in numeric
 *     order, sequentially and with concurrent drains.
 * Isolation: no other integration file writes to this file's Core or backbone databases, so the head-of-line, dedup and
 * order assertions see only this file's facts. The one server-wide dependency left is the Spring keyset's visibility
 * horizon (`append_xid < pg_snapshot_xmin(...)`): xids are cluster-wide, so a writer transaction in ANY database on
 * the server holds it back. `pollAll` therefore waits (bounded) until every committed KE row is below the horizon and
 * fails with the blocking sessions named, instead of polling an incomplete stream. Without a reachable database every
 * test is SKIPPED, never passed.
 */

import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import postgres from "postgres";
import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { keCanonicalJson, keParseStrictJson, keUtf8ByteLength, type KeLegacyMutationRecordedEvent } from "@kpss/contracts";
import { UserId } from "@/domain/knowledge-engine/shared/ids";
import { sharedKeDatabaseUrl, sharedKeDbReachable, usePrivateKeCoreDb, withDatabase } from "@/lib/knowledge-engine/__tests__/ke-private-core-db";
import { kePostgresJsRunner, type KeSqlRunner } from "@/lib/knowledge-engine/authoring-snapshot";
import { drainKeAuthoringFacts, relayKeAuthoringFactsOnce } from "../ke-authoring-relay";
import { loadRegistry } from "../../../contracts/codegen/registry.mjs";

// NOTE: nothing imported statically may load `@/db/client` / `@/lib/env` — the shared pool must be built AFTER
// `DATABASE_URL` points at this file's private Core database (see beforeAll).
const dbReachable = await sharedKeDbReachable();
const dbIt = it.skipIf(!dbReachable);
/** Tests that poll the backbone may wait up to XMIN_WAIT_MS for the server-wide visibility horizon. */
const XMIN_WAIT_MS = 30_000;
const POLLING_TEST_TIMEOUT_MS = 45_000 + XMIN_WAIT_MS;
const LEGACY_EVENT_SCHEMA_ID = "https://contracts.kpss-os.dev/schema/events/knowledge-engine-legacy-mutation-recorded.v1.json";
const KE_EVENT_TYPE = "knowledge_engine.legacy.mutation_recorded";
const ROOT = path.resolve(__dirname, "../../..");
const MIGRATION_0054 = path.join(ROOT, "src/db/migrations/0054_ke_authoring_fact.sql");
const GOLDEN_EVENT = (
  JSON.parse(fs.readFileSync(path.join(ROOT, "contracts/conformance/knowledge-engine.legacy-mutation-recorded.v1.golden.json"), "utf-8")) as {
    vectors: { event: KeLegacyMutationRecordedEvent }[];
  }
).vectors[0].event;

/** `RegistrationBackboneReader.poll` (Spring platform-account) with the KE event type — the W5-H consumer's keyset. */
const SPRING_POLL = `
  SELECT event_id::text AS event_id, envelope::text AS envelope_json, append_xid::text AS append_xid
  FROM platform_event_backbone
  WHERE event_type = $1
    AND (append_xid, event_id) > ($2::xid8, $3::uuid)
    AND append_xid < pg_snapshot_xmin(pg_current_snapshot())
  ORDER BY append_xid, event_id
  LIMIT $4`;

type Wiring = ReturnType<typeof import("@/services/knowledge-engine/drizzle/__tests__/wiring").createTestWiring>;
let wiring: Wiring;
let privateCore: Awaited<ReturnType<typeof usePrivateKeCoreDb>> | undefined;
let closeSharedPools: (() => Promise<void>) | undefined;
/** The shared KE test database URL (admin connection for CREATE / DROP DATABASE; captured before the swap). */
let serverUrl = "";
type Validate = ((value: unknown) => boolean) & { errors?: unknown };
let validateWithAjv: Validate;
let coreSql: postgres.Sql;
let backboneSql: postgres.Sql;
let adminSql: postgres.Sql;
let core: KeSqlRunner;
let backbone: KeSqlRunner;
let backboneDbName = "";
let boundaryCoreDbName = "";
let boundaryCoreSql: postgres.Sql | undefined;
let boundaryBackboneDbName = "";
let boundaryBackboneSql: postgres.Sql | undefined;
let boundaryBackbone: KeSqlRunner;
const extraClients: postgres.Sql[] = [];

/** This file's private Core database. */
function databaseUrl(): string {
  if (!privateCore) throw new Error("the private Core database is not provisioned");
  return privateCore.url;
}

/** PostgresEventBackbone.ensureSchema() (Spring platform-foundation), verbatim. */
async function ensureBackboneSchema(sql: postgres.Sql): Promise<void> {
  await sql.unsafe(`
    CREATE TABLE IF NOT EXISTS platform_event_backbone (
      event_id           UUID PRIMARY KEY,
      event_type         TEXT NOT NULL,
      canonical_envelope TEXT NOT NULL,
      envelope           JSONB NOT NULL,
      published_at       TIMESTAMPTZ NOT NULL DEFAULT now()
    )`);
  await sql.unsafe("ALTER TABLE platform_event_backbone ADD COLUMN IF NOT EXISTS append_xid xid8");
  await sql.unsafe("UPDATE platform_event_backbone SET append_xid = pg_current_xact_id() WHERE append_xid IS NULL");
  await sql.unsafe("ALTER TABLE platform_event_backbone ALTER COLUMN append_xid SET DEFAULT pg_current_xact_id()");
  await sql.unsafe("ALTER TABLE platform_event_backbone ALTER COLUMN append_xid SET NOT NULL");
  await sql.unsafe("CREATE INDEX IF NOT EXISTS idx_platform_event_backbone_type_append_xid ON platform_event_backbone (event_type, append_xid)");
  await sql.unsafe(
    "CREATE INDEX IF NOT EXISTS idx_platform_event_backbone_type_append_xid_event_id ON platform_event_backbone (event_type, append_xid, event_id)",
  );
}

beforeAll(async () => {
  if (!dbReachable) return;
  const reg = (await loadRegistry()) as { modules: { doc: object }[] };
  const ajv = new Ajv2020({ strict: false, allErrors: true });
  addFormats(ajv);
  for (const mod of reg.modules) ajv.addSchema(mod.doc);
  validateWithAjv = ajv.getSchema(`${LEGACY_EVENT_SCHEMA_ID}#/$defs/KeLegacyMutationRecordedEvent`) as Validate;

  serverUrl = sharedKeDatabaseUrl()!;
  privateCore = await usePrivateKeCoreDb("relay_core");
  // DATABASE_URL now names the private Core: the shared pool (and so the services' repositories) is built against it
  const [{ createTestWiring }, { db }, { pgClient }, { sql: drizzleSql }] = await Promise.all([
    import("@/services/knowledge-engine/drizzle/__tests__/wiring"),
    import("@/db/client"),
    import("@/db/pg-client"),
    import("drizzle-orm"),
  ]);
  closeSharedPools = () => pgClient.end({ timeout: 1 });
  const [{ current_database: servicesDb }] = (await db.execute(drizzleSql`select current_database()`)) as unknown as { current_database: string }[];
  if (servicesDb !== privateCore.name) throw new Error(`the KE services write to ${servicesDb}, not to this file's private Core database`);
  wiring = createTestWiring();

  coreSql = postgres(privateCore.url, { max: 2, prepare: false, onnotice: () => undefined });
  core = kePostgresJsRunner(coreSql);
  adminSql = postgres(serverUrl, { max: 1, prepare: false, onnotice: () => undefined });
  backboneDbName = `w5e_relay_bb_${randomUUID().replace(/-/g, "").slice(0, 12)}`;
  await adminSql.unsafe(`CREATE DATABASE ${backboneDbName}`);
  backboneSql = postgres(withDatabase(serverUrl, backboneDbName), { max: 1, prepare: false, onnotice: () => undefined });
  await ensureBackboneSchema(backboneSql);
  backbone = kePostgresJsRunner(backboneSql);
  const [{ n: initialFacts }] = await coreSql.unsafe<{ n: string }[]>("SELECT count(*)::text AS n FROM ke_authoring_fact");
  if (initialFacts !== "0") throw new Error(`the private Core stream is not empty: ${initialFacts} facts`);
}, 120_000);

afterAll(async () => {
  for (const client of extraClients) await client.end({ timeout: 1 });
  await coreSql?.end({ timeout: 1 });
  await backboneSql?.end({ timeout: 1 });
  await boundaryCoreSql?.end({ timeout: 1 });
  await boundaryBackboneSql?.end({ timeout: 1 });
  if (adminSql && boundaryBackboneDbName) await adminSql.unsafe(`DROP DATABASE IF EXISTS ${boundaryBackboneDbName} WITH (FORCE)`);
  if (adminSql && backboneDbName) await adminSql.unsafe(`DROP DATABASE IF EXISTS ${backboneDbName} WITH (FORCE)`);
  if (adminSql && boundaryCoreDbName) await adminSql.unsafe(`DROP DATABASE IF EXISTS ${boundaryCoreDbName} WITH (FORCE)`);
  await adminSql?.end({ timeout: 1 });
  await privateCore?.release(closeSharedPools);
});

/** Runs `n` real `concept.create` ops and returns their facts' (sequence, event id). */
async function createConceptFacts(n: number): Promise<{ sequence: number; eventId: string; conceptId: string }[]> {
  const out: { sequence: number; eventId: string; conceptId: string }[] = [];
  for (let i = 0; i < n; i++) {
    const concept = await wiring.services.conceptService.create(
      {
        canonicalName: `W5E Röle ${randomUUID()}`,
        shortDefinition: "Test.",
        subject: "vatandaslik" as const,
        unitOwnerId: UserId(randomUUID()),
        domainOwnerId: UserId(randomUUID()),
      },
      "domain_owner",
    );
    const [fact] = await coreSql.unsafe<{ sequence: string; event_id: string }[]>(
      "SELECT sequence::text AS sequence, event_id::text AS event_id FROM ke_authoring_fact WHERE payload::text LIKE $1",
      [`%${concept.id}%`],
    );
    out.push({ sequence: Number(fact.sequence), eventId: fact.event_id, conceptId: concept.id });
  }
  return out;
}

/**
 * The Spring keyset only returns rows below the cluster-wide snapshot xmin. xids are server-wide, so a writer
 * transaction of ANY session on the server — another test file in another database included — can hold that horizon
 * back for a moment, and a poll right after a drain would then see committed rows as not yet visible. Wait (bounded)
 * until every committed KE row of this backbone is below the horizon, then poll exactly as the consumer does. On
 * timeout this FAILS and names the sessions holding the horizon (never a silent poll of an incomplete stream).
 */
async function waitForXminHorizon(bbSql: postgres.Sql, timeoutMs = XMIN_WAIT_MS): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const [row] = await bbSql.unsafe<{ n: string; horizon: string }[]>(
      `SELECT count(*)::text AS n, pg_snapshot_xmin(pg_current_snapshot())::text AS horizon
       FROM platform_event_backbone WHERE event_type = $1 AND append_xid >= pg_snapshot_xmin(pg_current_snapshot())`,
      [KE_EVENT_TYPE],
    );
    if (row.n === "0") return;
    if (Date.now() > deadline) {
      const holders = await bbSql.unsafe<Record<string, string>[]>(
        `SELECT pid::text, datname, state, backend_xid::text, (now() - xact_start)::text AS xact_age, left(query, 120) AS query
         FROM pg_stat_activity WHERE backend_xid IS NOT NULL ORDER BY xact_start`,
      );
      throw new Error(
        `${row.n} committed backbone rows stayed at/above the xmin horizon ${row.horizon} for ${timeoutMs} ms; writer sessions: ${JSON.stringify(holders)}`,
      );
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}

async function pollAll(bbSql: postgres.Sql = backboneSql): Promise<{ eventId: string; envelope: KeLegacyMutationRecordedEvent }[]> {
  await waitForXminHorizon(bbSql);
  const out: { eventId: string; envelope: KeLegacyMutationRecordedEvent }[] = [];
  let cursor = { xid: "0", eventId: "00000000-0000-0000-0000-000000000000" };
  for (;;) {
    const page = await bbSql.unsafe<{ event_id: string; envelope_json: string; append_xid: string }[]>(SPRING_POLL, [
      KE_EVENT_TYPE,
      cursor.xid,
      cursor.eventId,
      200,
    ]);
    if (page.length === 0) return out;
    for (const row of page) out.push({ eventId: row.event_id, envelope: JSON.parse(row.envelope_json) as KeLegacyMutationRecordedEvent });
    cursor = { xid: page.at(-1)!.append_xid, eventId: page.at(-1)!.event_id };
  }
}

async function factState(sequence: number) {
  const [row] = await coreSql.unsafe<{ processed: boolean; attempt_count: number; last_error: string | null }[]>(
    "SELECT processed_at IS NOT NULL AS processed, attempt_count, last_error FROM ke_authoring_fact WHERE sequence = $1",
    [sequence],
  );
  return row;
}

async function onBackbone(eventId: string, bbSql: postgres.Sql = backboneSql): Promise<number> {
  const [row] = await bbSql.unsafe<{ n: string }[]>("SELECT count(*)::text AS n FROM platform_event_backbone WHERE event_id = $1::uuid", [eventId]);
  return Number(row.n);
}

function expectStrictlyIncreasingSequences(stream: { envelope: KeLegacyMutationRecordedEvent }[]): void {
  for (let i = 1; i < stream.length; i++) {
    expect(stream[i].envelope.aggregateVersion, `backbone position ${i}`).toBeGreaterThan(stream[i - 1].envelope.aggregateVersion);
  }
}

describe("W5-E relay — real PG17 Core → platform_event_backbone", () => {
  dbIt("order: real facts reach the backbone in sequence order, schema-valid and byte-faithful", async () => {
    const facts = await createConceptFacts(6);
    const drained = await drainKeAuthoringFacts(core, backbone, { batchSize: 4 });
    expect(drained.halt).toBeNull();
    const stream = await pollAll();
    expectStrictlyIncreasingSequences(stream);
    // the private Core holds only this file's facts: the backbone stream is exactly them, in sequence order
    expect(stream.map((s) => s.eventId)).toEqual(facts.map((f) => f.eventId));
    const byEventId = new Map(stream.map((s) => [s.eventId, s.envelope]));
    for (const fact of facts) {
      const published = byEventId.get(fact.eventId);
      expect(published, `fact ${fact.sequence}`).toBeDefined();
      expect(validateWithAjv(published), JSON.stringify(validateWithAjv.errors)).toBe(true);
      expect(published!.aggregateVersion).toBe(fact.sequence);
      const [stored] = await coreSql.unsafe<{ envelope: string }[]>("SELECT envelope::text AS envelope FROM ke_authoring_fact WHERE sequence = $1", [fact.sequence]);
      expect(published).toEqual(keParseStrictJson(stored.envelope));
      const [bb] = await backboneSql.unsafe<{ canonical_envelope: string }[]>(
        "SELECT canonical_envelope FROM platform_event_backbone WHERE event_id = $1::uuid",
        [fact.eventId],
      );
      expect(bb.canonical_envelope).toBe(keCanonicalJson(published));
      expect((await factState(fact.sequence)).processed).toBe(true);
    }
  }, POLLING_TEST_TIMEOUT_MS);

  dbIt("dedup: re-relaying already published facts yields ALREADY_PRESENT and no second row", async () => {
    const facts = await createConceptFacts(3);
    expect((await drainKeAuthoringFacts(core, backbone)).halt).toBeNull();
    await coreSql.unsafe("UPDATE ke_authoring_fact SET processed_at = NULL WHERE sequence = ANY($1::bigint[])", [facts.map((f) => f.sequence)]);
    const again = await drainKeAuthoringFacts(core, backbone);
    expect(again.halt).toBeNull();
    expect(again.alreadyPresent).toBe(3);
    for (const fact of facts) {
      expect(await onBackbone(fact.eventId)).toBe(1);
      expect((await factState(fact.sequence)).processed).toBe(true);
    }
    expectStrictlyIncreasingSequences(await pollAll());
  }, POLLING_TEST_TIMEOUT_MS);

  dbIt("conflict: a different envelope under the same event id halts the stream at that fact until resolved", async () => {
    const [before, poisoned, after] = await createConceptFacts(3);
    await backboneSql.unsafe(
      "INSERT INTO platform_event_backbone (event_id, event_type, canonical_envelope, envelope) VALUES ($1::uuid, $2, $3, $4::jsonb)",
      [poisoned.eventId, KE_EVENT_TYPE, '{"tampered":true}', '{"tampered":true}'],
    );
    try {
      const halted = await drainKeAuthoringFacts(core, backbone);
      expect(halted.halt?.sequence).toBe(poisoned.sequence);
      expect(halted.halt?.error).toContain("KeBackbonePublishConflictError");
      expect(await factState(before.sequence)).toMatchObject({ processed: true });
      expect(await factState(poisoned.sequence)).toMatchObject({ processed: false, attempt_count: 1 });
      expect(await factState(after.sequence)).toMatchObject({ processed: false });
      expect(await onBackbone(after.eventId)).toBe(0);
    } finally {
      await backboneSql.unsafe("DELETE FROM platform_event_backbone WHERE event_id = $1::uuid AND canonical_envelope = '{\"tampered\":true}'", [poisoned.eventId]);
    }
    const resumed = await drainKeAuthoringFacts(core, backbone);
    expect(resumed.halt).toBeNull();
    expect(await onBackbone(poisoned.eventId)).toBe(1);
    expect(await onBackbone(after.eventId)).toBe(1);
    expectStrictlyIncreasingSequences(await pollAll());
  }, POLLING_TEST_TIMEOUT_MS);

  dbIt("W2-1: a stored envelope_bytes that does not match the envelope halts the stream (fail closed)", async () => {
    const [fact] = await createConceptFacts(1);
    await coreSql.unsafe("UPDATE ke_authoring_fact SET envelope_bytes = envelope_bytes + 1 WHERE sequence = $1", [fact.sequence]);
    try {
      const halted = await drainKeAuthoringFacts(core, backbone);
      expect(halted.halt?.sequence).toBe(fact.sequence);
      expect(halted.halt?.error).toContain("ENVELOPE_BYTES_MISMATCH");
      expect(await onBackbone(fact.eventId)).toBe(0);
    } finally {
      await coreSql.unsafe("UPDATE ke_authoring_fact SET envelope_bytes = envelope_bytes - 1 WHERE sequence = $1", [fact.sequence]);
    }
    expect((await drainKeAuthoringFacts(core, backbone)).halt).toBeNull();
    expect(await onBackbone(fact.eventId)).toBe(1);
  });

  dbIt("head of line: a lower fact locked by another session makes the pass busy; nothing overtakes it", async () => {
    const [locked, later] = await createConceptFacts(2);
    const holder = postgres(databaseUrl(), { max: 1, prepare: false, onnotice: () => undefined });
    extraClients.push(holder);
    let release!: () => void;
    const released = new Promise<void>((resolve) => (release = resolve));
    let lockTaken!: () => void;
    const taken = new Promise<void>((resolve) => (lockTaken = resolve));
    const holding = holder.begin(async (tx) => {
      await tx.unsafe("SELECT 1 FROM ke_authoring_fact WHERE sequence = $1 FOR UPDATE", [locked.sequence]);
      lockTaken();
      await released;
    });
    await taken;
    try {
      const pass = await relayKeAuthoringFactsOnce(core, backbone);
      expect(pass).toMatchObject({ claimed: 0, published: 0, busy: true, busyReason: "HEAD_NOT_CLAIMABLE" });
      expect(await onBackbone(later.eventId)).toBe(0);
      expect(await onBackbone(locked.eventId)).toBe(0);
    } finally {
      release();
      await holding;
    }
    expect((await drainKeAuthoringFacts(core, backbone)).halt).toBeNull();
    const stream = await pollAll();
    const positions = [locked.eventId, later.eventId].map((id) => stream.findIndex((s) => s.eventId === id));
    expect(positions[0]).toBeGreaterThanOrEqual(0);
    expect(positions[1]).toBeGreaterThan(positions[0]);
  }, POLLING_TEST_TIMEOUT_MS);

  dbIt("concurrent drains publish every fact exactly once, in order (single-flight)", async () => {
    const facts = await createConceptFacts(12);
    const clients = [0, 1, 2].map(() => postgres(databaseUrl(), { max: 1, prepare: false, onnotice: () => undefined }));
    extraClients.push(...clients);
    const results = await Promise.all(clients.map((c) => drainKeAuthoringFacts(kePostgresJsRunner(c), backbone, { batchSize: 3 })));
    for (const r of results) expect(r.halt).toBeNull();
    // whoever held the lock drained to the end: a final pass finds none of this file's facts left
    const leftover = await coreSql.unsafe<{ n: string }[]>(
      "SELECT count(*)::text AS n FROM ke_authoring_fact WHERE processed_at IS NULL AND sequence = ANY($1::bigint[])",
      [facts.map((f) => f.sequence)],
    );
    expect(Number(leftover[0].n)).toBe(0);
    for (const fact of facts) expect(await onBackbone(fact.eventId)).toBe(1);
    expectStrictlyIncreasingSequences(await pollAll());
  }, POLLING_TEST_TIMEOUT_MS);
});

describe("W5-E relay — digit-boundary order on real PG17 (throwaway Core stream)", () => {
  /**
   * Creates (once) a fresh Core database with migration 0054 applied verbatim, plus its OWN backbone database (these
   * streams restart below 10 / 100 / 1000, so they must not share the main backbone's global order invariant).
   */
  async function boundaryCore(): Promise<postgres.Sql> {
    if (boundaryCoreSql) return boundaryCoreSql;
    boundaryCoreDbName = `w5e_relay_core_${randomUUID().replace(/-/g, "").slice(0, 12)}`;
    await adminSql.unsafe(`CREATE DATABASE ${boundaryCoreDbName}`);
    boundaryCoreSql = postgres(withDatabase(databaseUrl(), boundaryCoreDbName), { max: 1, prepare: false, onnotice: () => undefined });
    await boundaryCoreSql.unsafe(`
      DO $$ BEGIN CREATE ROLE anon; EXCEPTION WHEN OTHERS THEN NULL; END $$;
      DO $$ BEGIN CREATE ROLE authenticated; EXCEPTION WHEN OTHERS THEN NULL; END $$;`);
    for (const statement of fs.readFileSync(MIGRATION_0054, "utf-8").split("--> statement-breakpoint")) {
      if (statement.trim()) await boundaryCoreSql.unsafe(statement.trim());
    }
    boundaryBackboneDbName = `w5e_relay_bb2_${randomUUID().replace(/-/g, "").slice(0, 12)}`;
    await adminSql.unsafe(`CREATE DATABASE ${boundaryBackboneDbName}`);
    boundaryBackboneSql = postgres(withDatabase(databaseUrl(), boundaryBackboneDbName), { max: 1, prepare: false, onnotice: () => undefined });
    await ensureBackboneSchema(boundaryBackboneSql);
    boundaryBackbone = kePostgresJsRunner(boundaryBackboneSql);
    return boundaryCoreSql;
  }

  /** Seeds the stream at `lastSequence` and appends `count` facts exactly as the producer stores them. */
  async function seedFacts(sql: postgres.Sql, lastSequence: number, count: number): Promise<{ sequence: number; eventId: string }[]> {
    await sql.unsafe("DELETE FROM ke_authoring_fact");
    await boundaryBackboneSql!.unsafe("DELETE FROM platform_event_backbone");
    await sql.unsafe("UPDATE ke_authoring_stream SET last_sequence = $1 WHERE stream = 'global'", [lastSequence]);
    const out: { sequence: number; eventId: string }[] = [];
    for (let i = 0; i < count; i++) {
      const [row] = await sql.unsafe<{ s: string }[]>(
        "UPDATE ke_authoring_stream SET last_sequence = last_sequence + 1 WHERE stream = 'global' RETURNING last_sequence::text AS s",
      );
      const sequence = Number(row.s);
      const eventId = randomUUID();
      const envelope = { ...structuredClone(GOLDEN_EVENT), eventId, aggregateVersion: sequence };
      const text = JSON.stringify(envelope);
      await sql.unsafe(
        `INSERT INTO ke_authoring_fact (event_type, aggregate_type, aggregate_id, payload, sequence, event_id, envelope, envelope_bytes)
         VALUES ($1, 'knowledge_engine_authoring', 'global', $2::text::jsonb, $3, $4::uuid, $5::text::jsonb, $6)`,
        [KE_EVENT_TYPE, JSON.stringify(envelope.payload), sequence, eventId, text, keUtf8ByteLength(text)],
      );
      out.push({ sequence, eventId });
    }
    return out;
  }

  async function positionsOf(eventIds: readonly string[]): Promise<number[]> {
    const stream = await pollAll(boundaryBackboneSql!);
    expectStrictlyIncreasingSequences(stream);
    expect(stream).toHaveLength(eventIds.length);
    return eventIds.map((id) => stream.findIndex((s) => s.eventId === id));
  }

  it.skipIf(!dbReachable).each([
    ["9 -> 10", 6, 8, 100],
    ["99 -> 100", 95, 12, 100],
    ["99 -> 100, bounded passes", 97, 6, 2],
    ["999 -> 1000", 996, 7, 3],
  ] as [string, number, number, number][])("a drain spanning %s publishes every fact in numeric order", async (_label, lastSequence, count, batchSize) => {
    const sql = await boundaryCore();
    const facts = await seedFacts(sql, lastSequence, count);
    const drained = await drainKeAuthoringFacts(kePostgresJsRunner(sql), boundaryBackbone, { batchSize });
    expect(drained).toMatchObject({ published: count, busy: false, busyReason: null, halt: null, lastProcessedSequence: lastSequence + count });
    const positions = await positionsOf(facts.map((f) => f.eventId));
    for (let i = 0; i < positions.length; i++) {
      expect(positions[i], `fact ${facts[i].sequence}`).toBeGreaterThanOrEqual(0);
      if (i > 0) expect(positions[i], `fact ${facts[i].sequence}`).toBeGreaterThan(positions[i - 1]);
    }
    const [left] = await sql.unsafe<{ n: string }[]>("SELECT count(*)::text AS n FROM ke_authoring_fact WHERE processed_at IS NULL");
    expect(Number(left.n)).toBe(0);
  }, POLLING_TEST_TIMEOUT_MS);

  dbIt("concurrent drains across 99 -> 100 publish every fact exactly once, in order", async () => {
    await boundaryCore();
    const facts = await seedFacts(boundaryCoreSql!, 94, 14);
    const clients = [0, 1, 2].map(() => postgres(withDatabase(databaseUrl(), boundaryCoreDbName), { max: 1, prepare: false, onnotice: () => undefined }));
    extraClients.push(...clients);
    const results = await Promise.all(clients.map((c) => drainKeAuthoringFacts(kePostgresJsRunner(c), boundaryBackbone, { batchSize: 3 })));
    for (const r of results) {
      expect(r.halt).toBeNull();
      // a drain either finished the stream or yielded to the single-flight lock holder — never a stalled head
      expect(r.busyReason === null || r.busyReason === "LOCK_HELD").toBe(true);
    }
    for (const fact of facts) expect(await onBackbone(fact.eventId, boundaryBackboneSql!)).toBe(1);
    const positions = await positionsOf(facts.map((f) => f.eventId));
    for (let i = 1; i < positions.length; i++) expect(positions[i]).toBeGreaterThan(positions[i - 1]);
  }, POLLING_TEST_TIMEOUT_MS);
});

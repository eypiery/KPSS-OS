/**
 * W5-E — the KE authoring snapshot exporter against REAL PostgreSQL 17 (a PRIVATE throwaway Core database on the KE
 * test server, provisioned for this file with every Core migration + the validation registry seed by
 * `ke-private-core-db.ts`, dropped afterwards). Proven here (brief §4 W5-E "snapshot under concurrent writes: W fixed, stale cursor
 * rejected; byte-reproducible for a fixed DB", §7 W3-6 layout):
 *   - every one of the 32 tables is emitted in the golden FK order, pages are valid `KeGetAuthoringSnapshotResponse`s,
 *     rows ascend by their key columns (uuid / text under COLLATE "C" = UTF-8 byte order, integers numerically), and
 *     `nextCursor` is null only on the last page;
 *   - the ROW ENCODING is the producer's: a row's hash in the export equals the `postStateHash` its fact recorded, and
 *     the W5-C golden rows inserted verbatim come back byte-identical with the golden row hashes;
 *   - W stays fixed while concurrent KE ops commit during the export (their rows and facts are not in it);
 *   - the stateless page API rejects a continuation once the database moved past W (`SNAPSHOT_STALE`) and a cursor
 *     issued for another watermark (`INVALID_CURSOR`), and reproduces the export page for page when quiet;
 *   - two exports at the same W write byte-identical `page-NNNNNN.json` directories; the T4 number census is clean.
 * Isolation: no other integration file writes to this file's database, so the database is quiet between this file's own
 * ops and every "same W" comparison is asserted directly (no retry): two reads with no op in between MUST see the same
 * W. Without a reachable database every test is SKIPPED, never passed.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import postgres from "postgres";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  KE_AUTHORING_TABLE_KEY_COLUMNS,
  KE_AUTHORING_TABLES,
  isKeGetAuthoringSnapshotResponse,
  keParseStrictJson,
  type KeAuthoringTable,
  type KeGetAuthoringSnapshotResponse,
  type KeLegacyMutationRecordedEvent,
} from "@kpss/contracts";
import { UserId } from "@/domain/knowledge-engine/shared/ids";
import { keAuthoringRowHash } from "@/lib/knowledge-engine/content-hash";
import { sharedKeDbReachable, usePrivateKeCoreDb } from "./ke-private-core-db";
import {
  KeAuthoringSnapshotError,
  exportKeAuthoringSnapshot,
  kePostgresJsRunner,
  readKeAuthoringSnapshotPage,
  type KeAuthoringSnapshotExport,
  type KeSqlRunner,
} from "../authoring-snapshot";
import { exportKeAuthoringSnapshotToDirectory, keSnapshotPageFileName } from "../../../../scripts/ke/export-authoring-snapshot";

// NOTE: nothing imported statically may load `@/db/client` / `@/lib/env` — the shared pool must be built AFTER
// `DATABASE_URL` points at this file's private Core database (see beforeAll).
const dbReachable = await sharedKeDbReachable();
const dbIt = it.skipIf(!dbReachable);
const GOLDEN = JSON.parse(
  fs.readFileSync(path.resolve(__dirname, "../../../../contracts/conformance/knowledge-engine.get-authoring-snapshot.v1.golden.json"), "utf-8"),
) as { pages: { name: string; page: KeGetAuthoringSnapshotResponse; rowHashes: string[] }[] };

type Wiring = ReturnType<typeof import("@/services/knowledge-engine/drizzle/__tests__/wiring").createTestWiring>;
type Db = typeof import("@/db/client").db;
let wiring: Wiring;
let db: Db;
let privateCore: Awaited<ReturnType<typeof usePrivateKeCoreDb>> | undefined;
let closeSharedPools: (() => Promise<void>) | undefined;
let client: postgres.Sql;
let runner: KeSqlRunner;
const tempDirs: string[] = [];

beforeAll(async () => {
  if (!dbReachable) return;
  privateCore = await usePrivateKeCoreDb("snapshot_core");
  // DATABASE_URL now names the private Core: the shared pool (and so the services' repositories) is built against it
  const [{ createTestWiring }, client_, { pgClient }] = await Promise.all([
    import("@/services/knowledge-engine/drizzle/__tests__/wiring"),
    import("@/db/client"),
    import("@/db/pg-client"),
  ]);
  db = client_.db;
  closeSharedPools = () => pgClient.end({ timeout: 1 });
  const [{ current_database: servicesDb }] = (await db.execute(sql`select current_database()`)) as unknown as { current_database: string }[];
  if (servicesDb !== privateCore.name) throw new Error(`the KE services write to ${servicesDb}, not to this file's private Core database`);
  wiring = createTestWiring();
  client = postgres(privateCore.url, { max: 2, prepare: false, onnotice: () => undefined });
  runner = kePostgresJsRunner(client);
}, 120_000);

afterAll(async () => {
  for (const dir of tempDirs) fs.rmSync(dir, { recursive: true, force: true });
  await client?.end({ timeout: 1 });
  await privateCore?.release(closeSharedPools);
});

async function createConcept(): Promise<string> {
  const concept = await wiring.services.conceptService.create(
    {
      canonicalName: `W5E Kesit ${randomUUID()}`,
      shortDefinition: "Test.",
      subject: "tarih" as const,
      unitOwnerId: UserId(randomUUID()),
      domainOwnerId: UserId(randomUUID()),
    },
    "domain_owner",
  );
  return concept.id;
}

async function exportToMemory(pageSize: number, onPage?: (page: KeGetAuthoringSnapshotResponse, index: number) => Promise<void>) {
  const pages: KeGetAuthoringSnapshotResponse[] = [];
  const summary = await exportKeAuthoringSnapshot(runner, {
    pageSize,
    onPage: async (page, index) => {
      pages.push(page);
      await onPage?.(page, index);
    },
  });
  return { summary, pages };
}

async function lastSequence(): Promise<number> {
  const [row] = await client.unsafe<{ s: string }[]>("SELECT last_sequence::text AS s FROM ke_authoring_stream WHERE stream = 'global'");
  return Number(row.s);
}

function compareKeyValue(a: unknown, b: unknown): number {
  if (typeof a === "number" && typeof b === "number") return a - b;
  return Buffer.compare(Buffer.from(String(a), "utf8"), Buffer.from(String(b), "utf8"));
}

function compareRows(table: KeAuthoringTable, a: Record<string, unknown>, b: Record<string, unknown>): number {
  for (const column of KE_AUTHORING_TABLE_KEY_COLUMNS[table]) {
    const c = compareKeyValue(a[column], b[column]);
    if (c !== 0) return c;
  }
  return 0;
}

function rowsOf(pages: KeGetAuthoringSnapshotResponse[], table: KeAuthoringTable): Record<string, unknown>[] {
  return pages.filter((p) => p.table === table).flatMap((p) => p.rows as Record<string, unknown>[]);
}

describe("W5-E snapshot exporter — real PG17", () => {
  dbIt("emits all 32 tables in FK order, valid pages in key order, nextCursor null only on the last page, a clean T4 census", async () => {
    await createConcept();
    const { summary, pages } = await exportToMemory(25);
    expect(summary.pageCount).toBe(pages.length);
    expect([...new Set(pages.map((p) => p.table))]).toEqual(KE_AUTHORING_TABLES);
    for (let i = 0; i < pages.length; i++) {
      const page = pages[i];
      expect(isKeGetAuthoringSnapshotResponse(page), `${page.table}@${page.tableRowOffset}`).toBe(true);
      expect(page.watermark).toBe(summary.watermark);
      expect(page.nextCursor === null).toBe(i === pages.length - 1);
      if (i > 0) expect(KE_AUTHORING_TABLES.indexOf(page.table)).toBeGreaterThanOrEqual(KE_AUTHORING_TABLES.indexOf(pages[i - 1].table));
    }
    for (const table of KE_AUTHORING_TABLES) {
      const rows = rowsOf(pages, table);
      expect(rows.length).toBe(summary.rowCounts[table]);
      for (let i = 1; i < rows.length; i++) expect(compareRows(table, rows[i - 1], rows[i]), `${table} row ${i}`).toBeLessThan(0);
    }
    expect(summary.rowCounts.concept).toBeGreaterThan(0);
    expect(summary.rowCounts.validation_rule).toBeGreaterThanOrEqual(91); // the seeded registry
    expect(summary.census.total.lossy).toBe(0);
    expect(summary.census.total.numbers).toBe(Object.values(summary.census.byTable).reduce((n, c) => n + c.numbers, 0));
  });

  dbIt("the row encoding is the producer's: an exported row hashes to the postStateHash its fact recorded", async () => {
    const conceptId = await createConcept();
    const [fact] = await client.unsafe<{ envelope: string }[]>("SELECT envelope::text AS envelope FROM ke_authoring_fact WHERE payload::text LIKE $1", [
      `%${conceptId}%`,
    ]);
    const envelope = keParseStrictJson(fact.envelope) as KeLegacyMutationRecordedEvent;
    const { pages } = await exportToMemory(1000);
    const exported = rowsOf(pages, "concept").find((r) => r.id === conceptId)!;
    expect(exported).toBeDefined();
    const effect = envelope.payload.effects.find((e) => e.table === "concept" && JSON.parse(e.key).id === conceptId)!;
    expect(keAuthoringRowHash(exported)).toBe(effect.postStateHash);
    expect(exported.created_at).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/);
  });

  dbIt("the W5-C golden rows inserted verbatim come back byte-identical with the golden row hashes", async () => {
    const concepts = GOLDEN.pages.find((p) => p.name === "first-page-concept")!;
    const aliases = GOLDEN.pages.find((p) => p.name === "composite-key-table")!;
    const ids = concepts.page.rows.map((r) => String(r.id));
    try {
      for (const row of concepts.page.rows) {
        await db.execute(sql`
          insert into concept (id, unit_owner_id, domain_owner_id, created_at, updated_at, canonical_name, short_definition, subject, lifecycle_status)
          values (${row.id}, ${row.unit_owner_id}, ${row.domain_owner_id}, ${row.created_at}::timestamptz, ${row.updated_at}::timestamptz,
                  ${row.canonical_name}, ${row.short_definition}, ${row.subject}::ke_subject, ${row.lifecycle_status}::ke_status)
          on conflict (id) do nothing`);
      }
      for (const row of aliases.page.rows) {
        await db.execute(sql`insert into concept_alias (concept_id, alias) values (${row.concept_id}, ${row.alias}) on conflict do nothing`);
      }
      const { pages } = await exportToMemory(1000);
      const exportedConcepts = rowsOf(pages, "concept").filter((r) => ids.includes(String(r.id)));
      expect(exportedConcepts).toEqual(concepts.page.rows);
      expect(exportedConcepts.map((r) => keAuthoringRowHash(r))).toEqual(concepts.rowHashes);
      const exportedAliases = rowsOf(pages, "concept_alias").filter((r) => ids.includes(String(r.concept_id)));
      expect(exportedAliases).toEqual(aliases.page.rows); // COLLATE "C": "AYM" < "Anayasa mahkemesi" < "anayasa mahkemesi"
      expect(exportedAliases.map((r) => keAuthoringRowHash(r))).toEqual(aliases.rowHashes);
    } finally {
      await db.execute(sql`delete from concept_alias where concept_id in (${sql.join(ids.map((id) => sql`${id}::uuid`), sql`, `)})`);
      await db.execute(sql`delete from concept where id in (${sql.join(ids.map((id) => sql`${id}::uuid`), sql`, `)})`);
    }
  });

  dbIt("the role mirror carries {user_id, role} for every profile with a KE role", async () => {
    const userId = randomUUID();
    try {
      await db.execute(sql`insert into auth.users (id, email) values (${userId}, ${`${userId}@w5e.test`})`); // handle_new_user() makes the profile
      await db.execute(sql`update profiles set ke_role = 'reviewer' where user_id = ${userId}`);
      const { pages } = await exportToMemory(1000);
      expect(rowsOf(pages, "profile_role_assignment")).toContainEqual({ user_id: userId, role: "reviewer" });
      expect(pages.at(-1)!.table).toBe("profile_role_assignment");
    } finally {
      await db.execute(sql`delete from profiles where user_id = ${userId}`);
      await db.execute(sql`delete from auth.users where id = ${userId}`);
    }
  });

  dbIt("W is fixed under concurrent writes: an op committed during the export is not in it", async () => {
    let concurrentId = "";
    const { summary, pages } = await exportToMemory(10, async (_page, index) => {
      if (index === 0) concurrentId = await createConcept(); // commits on another connection mid-export
    });
    expect(concurrentId).not.toBe("");
    const [fact] = await client.unsafe<{ sequence: string }[]>("SELECT sequence::text AS sequence FROM ke_authoring_fact WHERE payload::text LIKE $1", [
      `%${concurrentId}%`,
    ]);
    expect(Number(fact.sequence)).toBeGreaterThan(summary.watermark);
    expect(await lastSequence()).toBeGreaterThan(summary.watermark);
    expect(new Set(pages.map((p) => p.watermark))).toEqual(new Set([summary.watermark]));
    expect(rowsOf(pages, "concept").some((r) => r.id === concurrentId)).toBe(false);
  });

  dbIt("the page API rejects a stale continuation and a cursor issued for another watermark", async () => {
    const first = await readKeAuthoringSnapshotPage(runner, { limit: 1 });
    expect(first.table).toBe("concept");
    expect(first.nextCursor).not.toBeNull();
    await createConcept(); // the database moves past W
    const stale = await readKeAuthoringSnapshotPage(runner, { watermark: first.watermark, cursor: first.nextCursor!, limit: 1 }).catch((e: unknown) => e);
    expect(stale).toBeInstanceOf(KeAuthoringSnapshotError);
    expect((stale as KeAuthoringSnapshotError).code).toBe("SNAPSHOT_STALE");
    const current = await lastSequence();
    const foreign = await readKeAuthoringSnapshotPage(runner, { watermark: current, cursor: first.nextCursor!, limit: 1 }).catch((e: unknown) => e);
    expect((foreign as KeAuthoringSnapshotError).code).toBe("INVALID_CURSOR");
  });

  dbIt("the stateless page API reproduces the operator export page for page while the database is quiet", async () => {
    await createConcept(); // a non-empty stream, then no op until both reads are done (the private database is quiet)
    const { summary, pages: exported } = await exportToMemory(40);
    const walked: KeGetAuthoringSnapshotResponse[] = [];
    let page = await readKeAuthoringSnapshotPage(runner, { limit: 40 });
    walked.push(page);
    while (page.nextCursor !== null) {
      page = await readKeAuthoringSnapshotPage(runner, { watermark: page.watermark, cursor: page.nextCursor, limit: 40 });
      walked.push(page);
    }
    expect(walked[0].watermark).toBe(summary.watermark);
    expect(exported.length).toBeGreaterThan(1); // a real multi-page walk, cursors included
    expect(walked).toEqual(exported);
  });

  dbIt("byte-reproducible: two exports at the same W write identical page-NNNNNN.json directories (W3-6 layout)", async () => {
    const parent = fs.mkdtempSync(path.join(os.tmpdir(), "w5e-snap-"));
    tempDirs.push(parent);
    const a = { dir: path.join(parent, "a"), summary: undefined as unknown as KeAuthoringSnapshotExport };
    const b = { dir: path.join(parent, "b"), summary: undefined as unknown as KeAuthoringSnapshotExport };
    a.summary = await exportKeAuthoringSnapshotToDirectory(runner, a.dir, { pageSize: 30 });
    b.summary = await exportKeAuthoringSnapshotToDirectory(runner, b.dir, { pageSize: 30 });
    expect(b.summary.watermark).toBe(a.summary.watermark); // no op in between on the private database
    const filesA = fs.readdirSync(a.dir).sort();
    expect(filesA).toEqual(fs.readdirSync(b.dir).sort());
    expect(filesA).toEqual(Array.from({ length: a.summary.pageCount }, (_, i) => keSnapshotPageFileName(i)));
    const watermarks = new Set<number>();
    for (const [i, name] of filesA.entries()) {
      const bytesA = fs.readFileSync(path.join(a.dir, name));
      expect(bytesA.equals(fs.readFileSync(path.join(b.dir, name))), name).toBe(true);
      const page = keParseStrictJson(bytesA.toString("utf-8")) as KeGetAuthoringSnapshotResponse;
      expect(isKeGetAuthoringSnapshotResponse(page)).toBe(true);
      expect(page.nextCursor === null).toBe(i === filesA.length - 1);
      watermarks.add(page.watermark);
    }
    expect([...watermarks]).toEqual([a.summary.watermark]);
    expect(fs.readdirSync(parent).filter((n) => n.includes(".partial-"))).toEqual([]);
  });
});

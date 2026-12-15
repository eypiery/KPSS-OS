/**
 * W13-DK (`WAVE13_EXECUTION_BRIEF.md` §4 W13-DK) — Live PostgreSQL 17 tests (1–5) for
 * `drop-plan.ts`, `identity-map-archive.ts`, and `scratch-guard.ts`.
 *
 *   W13_LIVE_PG_REQUIRED=1 W13_LIVE_PG_URL=postgres://postgres:postgres@127.0.0.1:54371/postgres \
 *     npx vitest run src/test/w13-dry-run-tools.live-pg.test.ts
 *
 * Fixture DDL in test 5 copies `knowledge_engine.legacy_ke_artifact_map` columns from:
 *   services/spring-platform/platform-foundation/src/main/resources/db/migration/V016__provision_knowledge_engine.sql (L487-512)
 */

import { createHash } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DropPlanCycleError } from "../../scripts/w13/drop-plan-render";
import { generateDropPlanFromScratch } from "../../scripts/w13/drop-plan";
import {
  exportIdentityMapArchive,
  MapAbsentError,
} from "../../scripts/w13/identity-map-archive";
import { runWithReadOnlyScratch } from "../../scripts/w13/scratch-guard";
import {
  W13_LIVE_PG_REQUIRED,
  W13LivePg,
  type W13ScratchDatabase,
} from "./w13-support/w13-live-pg";

let pg: W13LivePg | undefined;
let scratchDb: W13ScratchDatabase | undefined;

async function schemaFingerprint(db: W13ScratchDatabase, schemaName: string): Promise<{
  catalogSha256: string;
  rowCounts: Record<string, number>;
}> {
  const classRows = await db.sql`
    SELECT c.relname, c.relkind::text AS relkind
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = ${schemaName}
    ORDER BY c.relname ASC
  `;
  const constraintRows = await db.sql`
    SELECT con.conname, con.contype::text AS contype
    FROM pg_constraint con
    JOIN pg_namespace n ON n.oid = con.connamespace
    WHERE n.nspname = ${schemaName}
    ORDER BY con.conname ASC
  `;
  const catalogSha256 = createHash("sha256")
    .update(JSON.stringify({ classRows, constraintRows }), "utf-8")
    .digest("hex");

  const rowCounts: Record<string, number> = {};
  for (const row of classRows) {
    if (row.relkind === "r") {
      const tableName = String(row.relname);
      const [countRow] = await db.sql<{ n: number }[]>`
        SELECT count(*)::int AS n FROM ${db.sql(`${schemaName}.${tableName}`)}
      `;
      rowCounts[tableName] = Number(countRow.n);
    }
  }
  return { catalogSha256, rowCounts };
}

describe.skipIf(!W13_LIVE_PG_REQUIRED)("W13-DK dry-run tools (live PG17)", () => {
  beforeAll(async () => {
    pg = await W13LivePg.open();
    scratchDb = await pg.create("dk");

    // Test 1 schema: A <- B <- C (FKs), view on B, trigger on C
    await scratchDb.sql.unsafe(`
      CREATE SCHEMA s_order;
      CREATE TABLE s_order.a (id int PRIMARY KEY);
      CREATE TABLE s_order.b (id int PRIMARY KEY, a_id int NOT NULL REFERENCES s_order.a(id));
      CREATE TABLE s_order.c (id int PRIMARY KEY, b_id int NOT NULL REFERENCES s_order.b(id));
      CREATE VIEW s_order.v_b AS SELECT id, a_id FROM s_order.b;
      CREATE OR REPLACE FUNCTION s_order.noop_trg() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RETURN NEW; END;
      $$;
      CREATE TRIGGER trg_c_audit AFTER INSERT ON s_order.c FOR EACH ROW EXECUTE FUNCTION s_order.noop_trg();
      INSERT INTO s_order.a (id) VALUES (1);
      INSERT INTO s_order.b (id, a_id) VALUES (10, 1);
      INSERT INTO s_order.c (id, b_id) VALUES (100, 10);

      -- Test 2 schema: FK cycle x <-> y
      CREATE SCHEMA s_cycle;
      CREATE TABLE s_cycle.x (id int PRIMARY KEY, y_id int);
      CREATE TABLE s_cycle.y (id int PRIMARY KEY, x_id int REFERENCES s_cycle.x(id));
      ALTER TABLE s_cycle.x ADD CONSTRAINT fk_x_y FOREIGN KEY (y_id) REFERENCES s_cycle.y(id);

      -- Test 5 schema: legacy_ke_artifact_map (V016__provision_knowledge_engine.sql L487-512)
      CREATE SCHEMA knowledge_engine;
      CREATE TABLE knowledge_engine.legacy_ke_artifact_map (
        legacy_ref          TEXT PRIMARY KEY,
        artifact_kind       TEXT NOT NULL,
        artifact_id         UUID NOT NULL,
        legacy_semver       TEXT,
        legacy_status       TEXT NOT NULL,
        content_version_id  UUID,
        disposition         TEXT NOT NULL,
        reason              TEXT,
        recorded_at         TIMESTAMPTZ NOT NULL,
        CONSTRAINT chk_legacy_ke_artifact_map_ref CHECK (char_length(legacy_ref) > 0),
        CONSTRAINT chk_legacy_ke_artifact_map_kind CHECK (artifact_kind IN ('concept', 'fact_node', 'block', 'page')),
        CONSTRAINT chk_legacy_ke_artifact_map_semver CHECK (legacy_semver IS NULL OR legacy_semver ~ '^[0-9]+\\.[0-9]+\\.[0-9]+$'),
        CONSTRAINT chk_legacy_ke_artifact_map_status CHECK (legacy_status IN ('draft', 'review', 'approved', 'published', 'deprecated', 'archived')),
        CONSTRAINT chk_legacy_ke_artifact_map_disposition CHECK (disposition IN ('CONTENT_VERSION', 'NO_CONTENT_VERSION', 'UNPUBLISHED')),
        CONSTRAINT chk_legacy_ke_artifact_map_link CHECK ((disposition = 'CONTENT_VERSION') = (content_version_id IS NOT NULL)),
        CONSTRAINT chk_legacy_ke_artifact_map_reason CHECK (disposition <> 'NO_CONTENT_VERSION' OR (reason IS NOT NULL AND char_length(reason) > 0))
      );
      INSERT INTO knowledge_engine.legacy_ke_artifact_map
        (legacy_ref, artifact_kind, artifact_id, legacy_semver, legacy_status, content_version_id, disposition, reason, recorded_at)
      VALUES
        ('block:00000000-0000-4000-8000-000000000001@1.0.0', 'block', '00000000-0000-4000-8000-000000000001', '1.0.0', 'published', '10000000-0000-4000-8000-000000000001', 'CONTENT_VERSION', NULL, '2026-11-01T00:00:00Z'),
        ('concept:00000000-0000-4000-8000-000000000002', 'concept', '00000000-0000-4000-8000-000000000002', NULL, 'deprecated', NULL, 'NO_CONTENT_VERSION', 'deprecated in Core', '2026-11-01T00:01:00Z'),
        ('page:00000000-0000-4000-8000-000000000003', 'page', '00000000-0000-4000-8000-000000000003', NULL, 'draft', NULL, 'UNPUBLISHED', NULL, '2026-11-01T00:02:00Z');
    `);
  });

  afterAll(async () => {
    await pg?.dropAll();
  });

  it("1. computes topological drop order C, view(B), B, A with level-0 table before view and trigger listed on C", async () => {
    const plan = await generateDropPlanFromScratch({
      tables: ["s_order.a", "s_order.b", "s_order.c"],
      adminUrl: scratchDb!.url,
    });

    expect(plan.order).toEqual(["s_order.c", "s_order.v_b", "s_order.b", "s_order.a"]);
    expect(plan.levels[0].map((step) => `${step.kind}:${step.qualifiedName}`)).toEqual([
      "table:s_order.c",
      "view:s_order.v_b",
    ]);
    expect(plan.levels[1].map((step) => step.qualifiedName)).toEqual(["s_order.b"]);
    expect(plan.levels[2].map((step) => step.qualifiedName)).toEqual(["s_order.a"]);

    const cStep = plan.steps.find((s) => s.qualifiedName === "s_order.c");
    expect(cStep?.triggers).toEqual(["trg_c_audit"]);
    expect(cStep?.sql).toContain("trg_c_audit");
  });

  it("2. exits 3 CYCLE when foreign keys form a cycle", async () => {
    try {
      await generateDropPlanFromScratch({
        tables: ["s_cycle.x", "s_cycle.y"],
        adminUrl: scratchDb!.url,
      });
      throw new Error("Expected DropPlanCycleError");
    } catch (err) {
      expect(err).toBeInstanceOf(DropPlanCycleError);
      expect((err as DropPlanCycleError).exitCode).toBe(3);
      expect((err as DropPlanCycleError).code).toBe("CYCLE");
    }
  });

  it("3. leaves catalog fingerprint and per-table row counts unchanged after running tools", async () => {
    const before = await schemaFingerprint(scratchDb!, "s_order");

    await generateDropPlanFromScratch({
      tables: ["s_order.a", "s_order.b", "s_order.c"],
      adminUrl: scratchDb!.url,
    });
    await exportIdentityMapArchive({
      table: "s_order.c",
      clock: "2026-11-20T00:00:00.000Z",
      adminUrl: scratchDb!.url,
    });

    const after = await schemaFingerprint(scratchDb!, "s_order");
    expect(after).toEqual(before);
  });

  it("4. refuses an INSERT issued inside the tool's own read-only transaction", async () => {
    await expect(
      runWithReadOnlyScratch({ adminUrl: scratchDb!.url }, async (tx) => {
        await tx`INSERT INTO s_order.a (id) VALUES (999)`;
      }),
    ).rejects.toThrow(/read-only transaction/i);
  });

  it("5. archives 3 rows of legacy_ke_artifact_map to sorted NDJSON with stable sha256, leaving table unchanged; missing map exits 4 MAP_ABSENT", async () => {
    const fixedClock = "2026-11-20T12:00:00.000Z";
    const first = await exportIdentityMapArchive({
      table: "knowledge_engine.legacy_ke_artifact_map",
      clock: fixedClock,
      adminUrl: scratchDb!.url,
    });
    const second = await exportIdentityMapArchive({
      table: "knowledge_engine.legacy_ke_artifact_map",
      clock: fixedClock,
      adminUrl: scratchDb!.url,
    });

    expect(first.lines).toHaveLength(3);
    expect(first.manifest).toEqual({
      table: "knowledge_engine.legacy_ke_artifact_map",
      rowCount: 3,
      sha256: second.manifest.sha256,
      exportedAt: fixedClock,
    });
    expect(first.ndjson).toBe(second.ndjson);

    const [{ count }] = await scratchDb!.sql<{ count: number }[]>`
      SELECT count(*)::int AS count FROM knowledge_engine.legacy_ke_artifact_map
    `;
    expect(count).toBe(3);

    try {
      await exportIdentityMapArchive({
        table: "knowledge_engine.missing_map",
        clock: fixedClock,
        adminUrl: scratchDb!.url,
      });
      throw new Error("Expected MapAbsentError");
    } catch (err) {
      expect(err).toBeInstanceOf(MapAbsentError);
      expect((err as MapAbsentError).exitCode).toBe(4);
      expect((err as MapAbsentError).code).toBe("MAP_ABSENT");
    }
  });
});

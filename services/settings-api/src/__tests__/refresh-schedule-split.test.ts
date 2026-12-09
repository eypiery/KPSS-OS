/**
 * W11-P — Preferences scheduler-state split (WAVE11_EXECUTION_BRIEF §4 "W11-P", tests (1) and (3); D-W11-1).
 *
 * (1) The 4 internal refresh routes (refresh-candidates / refresh-attempt / refresh-success / refresh-markers) return
 *     byte-identical status codes and bodies before and after the split. `INTERNAL_ROUTE_GOLDEN` was captured from the
 *     UNMODIFIED routes at slice start (HEAD dba206a) by running `runGoldenScenario` (support/w11p-golden-scenario.ts)
 *     over both adapters; the in-memory and the PostgreSQL (PGlite engine in the default lane) captures were identical.
 * (3) The old `settings.last_refresh_*` columns are neither read nor written: a source scan of `services/settings-api/src`
 *     (excluding `db/migrate.ts` and `__tests__/`) finds `last_refresh_` only in `*refresh-schedule*` files, and on a
 *     Postgres engine the old columns stay NULL under every runtime write and junk written into them changes no read.
 * Plus: the Settings aggregate carries no markers, an orphaned schedule row never leaks into a newly provisioned user,
 * unprovisioned writes create nothing, and the dead `temporary-core-settings-repository.ts` adapter is gone.
 */

import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { InMemorySettingsRepository } from "../adapters/in-memory-settings-repository.js";
import { PostgresSettingsRepository } from "../adapters/postgres-settings-repository.js";
import { createTestSettingsDatabase, type TestSettingsPostgresInstance } from "./test-pg-helper.js";
import { runGoldenScenario, startGoldenApp, type GoldenStep, U1, U2, UX } from "./support/w11p-golden-scenario.js";

const SRC_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/** Captured at slice start from the unmodified routes (HEAD dba206a). Do not regenerate. */
const INTERNAL_ROUTE_GOLDEN: readonly GoldenStep[] = [
  ["markers U1", 200, "{\"lastRefreshDate\":\"2026-08-20\",\"lastRefreshAttemptAt\":\"2026-08-20T03:00:00.000Z\"}"],
  ["markers U2", 200, "{\"lastRefreshDate\":null,\"lastRefreshAttemptAt\":null}"],
  ["markers unknown", 200, "{\"lastRefreshDate\":null,\"lastRefreshAttemptAt\":null}"],
  ["candidates p=[U3] pl=1 tl=10 today=08-27", 200, "{\"userIds\":[\"a3a3a3a3-0000-4000-8000-000000000003\",\"a2a2a2a2-0000-4000-8000-000000000002\",\"a4a4a4a4-0000-4000-8000-000000000004\",\"a1a1a1a1-0000-4000-8000-000000000001\"]}"],
  ["candidates p=[] pl=0 tl=2 today=08-28", 200, "{\"userIds\":[\"a2a2a2a2-0000-4000-8000-000000000002\",\"a4a4a4a4-0000-4000-8000-000000000004\"]}"],
  ["success U2 08-27", 200, "{\"ok\":true}"],
  ["markers U2 after success", 200, "{\"lastRefreshDate\":\"2026-08-27\",\"lastRefreshAttemptAt\":null}"],
  ["candidates p=[] pl=0 tl=10 today=08-27", 200, "{\"userIds\":[\"a4a4a4a4-0000-4000-8000-000000000004\",\"a1a1a1a1-0000-4000-8000-000000000001\"]}"],
  ["attempt U3", 200, "{\"ok\":true}"],
  ["candidates p=[U1,U3] pl=5 tl=10 today=08-28", 200, "{\"userIds\":[\"a1a1a1a1-0000-4000-8000-000000000001\",\"a3a3a3a3-0000-4000-8000-000000000003\",\"a2a2a2a2-0000-4000-8000-000000000002\",\"a4a4a4a4-0000-4000-8000-000000000004\"]}"],
  ["candidates p=[U3,U3] pl=1 tl=3 today=08-28", 200, "{\"userIds\":[\"a3a3a3a3-0000-4000-8000-000000000003\",\"a2a2a2a2-0000-4000-8000-000000000002\",\"a4a4a4a4-0000-4000-8000-000000000004\"]}"],
  ["attempt unknown", 200, "{\"ok\":true}"],
  ["success unknown", 200, "{\"ok\":true}"],
  ["markers unknown after writes", 200, "{\"lastRefreshDate\":null,\"lastRefreshAttemptAt\":null}"],
  ["markers U4 default", 200, "{\"lastRefreshDate\":null,\"lastRefreshAttemptAt\":null}"],
  ["success U4 08-28", 200, "{\"ok\":true}"],
  ["markers U4 after success", 200, "{\"lastRefreshDate\":\"2026-08-28\",\"lastRefreshAttemptAt\":null}"],
];

async function wipe(db: TestSettingsPostgresInstance): Promise<void> {
  await db.sql`DELETE FROM settings_refresh_schedule`;
  await db.sql`DELETE FROM settings`;
}

describe("W11-P (1) internal refresh routes are byte-identical to the pre-split golden", () => {
  let db: TestSettingsPostgresInstance;
  const closers: Array<() => Promise<void>> = [];

  beforeAll(async () => {
    db = await createTestSettingsDatabase();
  });

  afterAll(async () => {
    for (const close of closers) await close();
    if (db) await db.close();
  });

  it("in-memory adapter reproduces the golden", async () => {
    const { app, base } = await startGoldenApp(new InMemorySettingsRepository());
    closers.push(() => app.close());
    const { internal } = await runGoldenScenario(base);
    expect(internal).toEqual(INTERNAL_ROUTE_GOLDEN);
  });

  it("PostgreSQL adapter (settings_refresh_schedule) reproduces the golden", async () => {
    await wipe(db);
    const { app, base } = await startGoldenApp(new PostgresSettingsRepository(db.sql));
    closers.push(() => app.close());
    const { internal } = await runGoldenScenario(base);
    expect(internal).toEqual(INTERNAL_ROUTE_GOLDEN);
    // The markers live in the schedule table: U1/U2/U3 restored, U3 attempted, U4 stamped by refresh-success.
    const [{ count }] = await db.sql<{ count: number }[]>`
      SELECT count(*)::int AS count FROM settings_refresh_schedule
    `;
    expect(Number(count)).toBe(4);
  });
});

function listRuntimeFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "__tests__") continue;
      out.push(...listRuntimeFiles(full));
    } else if (/\.tsx?$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

function stripComments(code: string): string {
  return code.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
}

/** The test-(3) rule: a runtime file may name a marker column only if it is a `*refresh-schedule*` file. */
function violatesScanRule(fileName: string, code: string): boolean {
  return code.includes("last_refresh_") && !/refresh-schedule/.test(fileName);
}

describe("W11-P (3) the old settings.last_refresh_* columns are neither read nor written", () => {
  it("source scan: last_refresh_ appears only in *refresh-schedule* files (db/migrate.ts excluded)", () => {
    const files = listRuntimeFiles(SRC_ROOT)
      .map((f) => path.relative(SRC_ROOT, f).replace(/\\/g, "/"))
      .filter((rel) => rel !== "db/migrate.ts");
    expect(files.length).toBeGreaterThan(10);
    const offenders = files.filter((rel) => violatesScanRule(path.basename(rel), readFileSync(path.join(SRC_ROOT, rel), "utf-8")));
    expect(offenders).toEqual([]);

    // Inside the schedule adapters, code never qualifies a marker column with the settings table.
    const scheduleFiles = files.filter((rel) => /refresh-schedule/.test(path.basename(rel))).sort();
    expect(scheduleFiles).toEqual([
      "adapters/in-memory-refresh-schedule-repository.ts",
      "adapters/postgres-refresh-schedule-repository.ts",
    ]);
    for (const rel of scheduleFiles) {
      const code = stripComments(readFileSync(path.join(SRC_ROOT, rel), "utf-8"));
      expect(code, rel).not.toMatch(/\b(?:s|settings)\.last_refresh_/);
    }
  });

  it("bite case: the scan rule flags a non-schedule file that names a marker column", () => {
    expect(violatesScanRule("postgres-settings-repository.ts", "SELECT last_refresh_date FROM settings")).toBe(true);
    expect(violatesScanRule("postgres-refresh-schedule-repository.ts", "SELECT r.last_refresh_date")).toBe(false);
    expect(violatesScanRule("internal.ts", "lastRefreshDate")).toBe(false);
  });

  describe("on a Postgres engine", () => {
    let db: TestSettingsPostgresInstance;
    let repo: PostgresSettingsRepository;

    beforeAll(async () => {
      db = await createTestSettingsDatabase();
      repo = new PostgresSettingsRepository(db.sql);
    });

    afterAll(async () => {
      if (db) await db.close();
    });

    beforeEach(async () => {
      await wipe(db);
    });

    it("runtime writes leave the old columns NULL", async () => {
      await repo.createDefaultSettings(U1);
      await repo.markRefreshAttempt(U1);
      await repo.markRefreshSuccess(U1, "2026-08-28");
      await repo.importSettings(U2, {
        examDate: "2026-10-04",
        targetNetTotal: 90,
        targetNets: {},
        dailyReviewCap: 40,
        srDebtThreshold: 15,
        theme: "dark",
        lastRefreshDate: "2026-08-20",
        lastRefreshAttemptAt: "2026-08-20T03:00:00.000Z",
      });
      const old = await db.sql<{ d: unknown; a: unknown }[]>`
        SELECT last_refresh_date AS d, last_refresh_attempt_at AS a FROM settings ORDER BY user_id
      `;
      expect(old).toHaveLength(2);
      for (const row of old) {
        expect(row.d).toBeNull();
        expect(row.a).toBeNull();
      }
      expect((await repo.getRefreshMarkers(U1))?.lastRefreshDate).toBe("2026-08-28");
      expect((await repo.getRefreshMarkers(U2))?.lastRefreshAttemptAt).toBe("2026-08-20T03:00:00.000Z");
    });

    it("junk in the old columns changes no read (markers, export, candidates)", async () => {
      await repo.createDefaultSettings(U1);
      await repo.createDefaultSettings(U2);
      await repo.markRefreshSuccess(U2, "2026-08-28");
      const beforeMarkers = [await repo.getRefreshMarkers(U1), await repo.getRefreshMarkers(U2)];
      const beforeExport = await repo.exportSettings(U2);
      const req = { today: "2026-08-28", priorityUserIds: [], priorityLimit: 0, totalLimit: 10 };
      const beforeCandidates = await repo.getRefreshCandidates(req);
      expect(beforeCandidates).toEqual([U1]);

      await db.sql`
        UPDATE settings SET last_refresh_date = '1999-01-01', last_refresh_attempt_at = '1999-01-01T00:00:00Z'
      `;

      expect([await repo.getRefreshMarkers(U1), await repo.getRefreshMarkers(U2)]).toEqual(beforeMarkers);
      expect(await repo.exportSettings(U2)).toEqual(beforeExport);
      expect(await repo.getRefreshCandidates(req)).toEqual(beforeCandidates);
    });

    it("a newly provisioned settings row discards an orphaned schedule row (no marker leak)", async () => {
      await repo.createDefaultSettings(U1);
      await repo.markRefreshSuccess(U1, "2026-08-27");
      await db.sql`DELETE FROM settings WHERE user_id = ${U1}::uuid`; // leaves an orphaned schedule row
      expect(await repo.getRefreshMarkers(U1)).toBeNull();
      expect(
        await repo.getRefreshCandidates({ today: "2026-08-28", priorityUserIds: [U1], priorityLimit: 1, totalLimit: 5 }),
      ).toEqual([]);

      await repo.createDefaultSettings(U1);
      expect(await repo.getRefreshMarkers(U1)).toEqual({ lastRefreshDate: null, lastRefreshAttemptAt: null });
      // createDefaultSettings for an existing user keeps its markers.
      await repo.markRefreshSuccess(U1, "2026-08-28");
      await repo.createDefaultSettings(U1);
      expect((await repo.getRefreshMarkers(U1))?.lastRefreshDate).toBe("2026-08-28");
    });

    it("writes for an unprovisioned user create no schedule row", async () => {
      await repo.markRefreshAttempt(UX);
      await repo.markRefreshSuccess(UX, "2026-08-28");
      const [{ count }] = await db.sql<{ count: number }[]>`
        SELECT count(*)::int AS count FROM settings_refresh_schedule
      `;
      expect(Number(count)).toBe(0);
    });

    it("the scheduler table lives in public next to settings (Q-P1: covered by the pg_dump --schema=public backup)", async () => {
      const rows = await db.sql<{ table_schema: string; table_name: string }[]>`
        SELECT table_schema, table_name FROM information_schema.tables
        WHERE table_type = 'BASE TABLE' AND table_schema NOT IN ('pg_catalog', 'information_schema')
        ORDER BY table_schema, table_name
      `;
      expect(rows.map((r) => `${r.table_schema}.${r.table_name}`)).toEqual([
        "public.settings",
        "public.settings_refresh_schedule",
      ]);
      const [{ count }] = await db.sql<{ count: number }[]>`
        SELECT count(*)::int AS count FROM information_schema.schemata WHERE schema_name = 'settings_scheduler'
      `;
      expect(Number(count)).toBe(0);
    });
  });
});

describe("W11-P aggregate split", () => {
  it("the Settings aggregate carries no scheduler markers; the schedule is a separate store", async () => {
    const repo = new InMemorySettingsRepository();
    const dto = await repo.createDefaultSettings(U1);
    await repo.refreshSchedule.markRefreshSuccess(U1, "2026-08-28");
    expect(dto).not.toHaveProperty("lastRefreshDate");
    expect(await repo.getSettings(U1)).not.toHaveProperty("lastRefreshDate");
    expect(await repo.getSettings(U1)).not.toHaveProperty("lastRefreshAttemptAt");
    expect(await repo.refreshSchedule.getRefreshMarkers(U1)).toEqual({ lastRefreshDate: "2026-08-28", lastRefreshAttemptAt: null });
    // The class-level marker methods are compatibility delegates to the same store.
    expect(await repo.getRefreshMarkers(U1)).toEqual(await repo.refreshSchedule.getRefreshMarkers(U1));
  });

  it("the dead temporary-core-settings-repository adapter is deleted and nothing imports it", () => {
    expect(existsSync(path.join(SRC_ROOT, "adapters", "temporary-core-settings-repository.ts"))).toBe(false);
    const importers = listRuntimeFiles(SRC_ROOT).filter((f) => readFileSync(f, "utf-8").includes("temporary-core-settings"));
    expect(importers).toEqual([]);
  });
});

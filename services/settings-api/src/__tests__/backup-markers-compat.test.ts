/**
 * W11-P — backup envelope compatibility (WAVE11_EXECUTION_BRIEF §4 "W11-P", test (2); D-W11-1, D-W11-16).
 *
 * Export → import round trip restores the scheduler markers through
 * `settings_refresh_schedule` with byte-identical response bodies. The goldens below were captured
 * from the UNMODIFIED routes at slice start (HEAD dba206a) by running `runGoldenScenario`
 * (support/w11p-golden-scenario.ts); each adapter has its own golden because the two adapters already serialised the
 * backup slice in different (stable) key orders before the split. The only normalisation is `maskServerClock`
 * (the aggregate's `createdAt` / `updatedAt` come from `now()`); every scheduler marker is compared verbatim.
 *
 * The import still accepts the markers from the user-scoped body: C7 is recorded, not fixed (`W11-HUM-C7`).
 */

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { InMemorySettingsRepository } from "../adapters/in-memory-settings-repository.js";
import { PostgresSettingsRepository } from "../adapters/postgres-settings-repository.js";
import { createTestSettingsDatabase, type TestSettingsPostgresInstance } from "./test-pg-helper.js";
import { runGoldenScenario, startGoldenApp, type GoldenStep, U1, U2 } from "./support/w11p-golden-scenario.js";

/** In-memory adapter, captured at slice start (HEAD dba206a). Do not regenerate. */
const BACKUP_GOLDEN_IN_MEMORY: readonly GoldenStep[] = [
  ["export U1", 200, "{\"userId\":\"a1a1a1a1-0000-4000-8000-000000000001\",\"examDate\":\"2026-10-04\",\"targetNetTotal\":90,\"targetNets\":{\"matematik\":20.5,\"turkce\":25},\"dailyReviewCap\":40,\"srDebtThreshold\":15,\"theme\":\"dark\",\"lastRefreshDate\":\"2026-08-20\",\"lastRefreshAttemptAt\":\"2026-08-20T03:00:00.000Z\",\"createdAt\":\"<server-clock>\",\"updatedAt\":\"<server-clock>\"}"],
  ["import U1 from export", 200, "{\"userId\":\"a1a1a1a1-0000-4000-8000-000000000001\",\"examDate\":\"2026-10-04\",\"targetNetTotal\":90,\"targetNets\":{\"matematik\":20.5,\"turkce\":25},\"dailyReviewCap\":40,\"srDebtThreshold\":15,\"theme\":\"dark\",\"lastRefreshDate\":\"2026-08-20\",\"lastRefreshAttemptAt\":\"2026-08-20T03:00:00.000Z\",\"createdAt\":\"<server-clock>\",\"updatedAt\":\"<server-clock>\"}"],
  ["export U1 after import", 200, "{\"userId\":\"a1a1a1a1-0000-4000-8000-000000000001\",\"examDate\":\"2026-10-04\",\"targetNetTotal\":90,\"targetNets\":{\"matematik\":20.5,\"turkce\":25},\"dailyReviewCap\":40,\"srDebtThreshold\":15,\"theme\":\"dark\",\"lastRefreshDate\":\"2026-08-20\",\"lastRefreshAttemptAt\":\"2026-08-20T03:00:00.000Z\",\"createdAt\":\"<server-clock>\",\"updatedAt\":\"<server-clock>\"}"],
  ["markers U1 after import", 200, "{\"lastRefreshDate\":\"2026-08-20\",\"lastRefreshAttemptAt\":\"2026-08-20T03:00:00.000Z\"}"],
  ["export U2", 200, "{\"userId\":\"a2a2a2a2-0000-4000-8000-000000000002\",\"examDate\":\"2026-10-04\",\"targetNetTotal\":90,\"targetNets\":{\"matematik\":20.5,\"turkce\":25},\"dailyReviewCap\":40,\"srDebtThreshold\":15,\"theme\":\"light\",\"lastRefreshDate\":\"2026-08-27\",\"lastRefreshAttemptAt\":null,\"createdAt\":\"<server-clock>\",\"updatedAt\":\"<server-clock>\"}"],
  ["import U2 from export", 200, "{\"userId\":\"a2a2a2a2-0000-4000-8000-000000000002\",\"examDate\":\"2026-10-04\",\"targetNetTotal\":90,\"targetNets\":{\"matematik\":20.5,\"turkce\":25},\"dailyReviewCap\":40,\"srDebtThreshold\":15,\"theme\":\"light\",\"lastRefreshDate\":\"2026-08-27\",\"lastRefreshAttemptAt\":null,\"createdAt\":\"<server-clock>\",\"updatedAt\":\"<server-clock>\"}"],
  ["markers U2 after import", 200, "{\"lastRefreshDate\":\"2026-08-27\",\"lastRefreshAttemptAt\":null}"],
];

/** PostgreSQL adapter (PGlite engine), captured at slice start (HEAD dba206a). Do not regenerate. */
const BACKUP_GOLDEN_POSTGRES: readonly GoldenStep[] = [
  ["export U1", 200, "{\"userId\":\"a1a1a1a1-0000-4000-8000-000000000001\",\"examDate\":\"2026-10-04\",\"targetNetTotal\":90,\"targetNets\":{\"turkce\":25,\"matematik\":20.5},\"dailyReviewCap\":40,\"srDebtThreshold\":15,\"theme\":\"dark\",\"createdAt\":\"<server-clock>\",\"updatedAt\":\"<server-clock>\",\"lastRefreshDate\":\"2026-08-20\",\"lastRefreshAttemptAt\":\"2026-08-20T03:00:00.000Z\"}"],
  ["import U1 from export", 200, "{\"userId\":\"a1a1a1a1-0000-4000-8000-000000000001\",\"examDate\":\"2026-10-04\",\"targetNetTotal\":90,\"targetNets\":{\"turkce\":25,\"matematik\":20.5},\"dailyReviewCap\":40,\"srDebtThreshold\":15,\"theme\":\"dark\",\"createdAt\":\"<server-clock>\",\"updatedAt\":\"<server-clock>\",\"lastRefreshDate\":\"2026-08-20\",\"lastRefreshAttemptAt\":\"2026-08-20T03:00:00.000Z\"}"],
  ["export U1 after import", 200, "{\"userId\":\"a1a1a1a1-0000-4000-8000-000000000001\",\"examDate\":\"2026-10-04\",\"targetNetTotal\":90,\"targetNets\":{\"turkce\":25,\"matematik\":20.5},\"dailyReviewCap\":40,\"srDebtThreshold\":15,\"theme\":\"dark\",\"createdAt\":\"<server-clock>\",\"updatedAt\":\"<server-clock>\",\"lastRefreshDate\":\"2026-08-20\",\"lastRefreshAttemptAt\":\"2026-08-20T03:00:00.000Z\"}"],
  ["markers U1 after import", 200, "{\"lastRefreshDate\":\"2026-08-20\",\"lastRefreshAttemptAt\":\"2026-08-20T03:00:00.000Z\"}"],
  ["export U2", 200, "{\"userId\":\"a2a2a2a2-0000-4000-8000-000000000002\",\"examDate\":\"2026-10-04\",\"targetNetTotal\":90,\"targetNets\":{\"turkce\":25,\"matematik\":20.5},\"dailyReviewCap\":40,\"srDebtThreshold\":15,\"theme\":\"light\",\"createdAt\":\"<server-clock>\",\"updatedAt\":\"<server-clock>\",\"lastRefreshDate\":\"2026-08-27\",\"lastRefreshAttemptAt\":null}"],
  ["import U2 from export", 200, "{\"userId\":\"a2a2a2a2-0000-4000-8000-000000000002\",\"examDate\":\"2026-10-04\",\"targetNetTotal\":90,\"targetNets\":{\"turkce\":25,\"matematik\":20.5},\"dailyReviewCap\":40,\"srDebtThreshold\":15,\"theme\":\"light\",\"createdAt\":\"<server-clock>\",\"updatedAt\":\"<server-clock>\",\"lastRefreshDate\":\"2026-08-27\",\"lastRefreshAttemptAt\":null}"],
  ["markers U2 after import", 200, "{\"lastRefreshDate\":\"2026-08-27\",\"lastRefreshAttemptAt\":null}"],
];

describe("W11-P (2) export → import round trip is byte-identical to the pre-split golden", () => {
  let db: TestSettingsPostgresInstance;
  const closers: Array<() => Promise<void>> = [];

  beforeAll(async () => {
    db = await createTestSettingsDatabase();
    await db.sql`DELETE FROM settings_refresh_schedule`;
    await db.sql`DELETE FROM settings`;
  });

  afterAll(async () => {
    for (const close of closers) await close();
    if (db) await db.close();
  });

  it("in-memory adapter reproduces the golden", async () => {
    const repo = new InMemorySettingsRepository();
    const { app, base } = await startGoldenApp(repo);
    closers.push(() => app.close());
    const { backup } = await runGoldenScenario(base);
    expect(backup).toEqual(BACKUP_GOLDEN_IN_MEMORY);
    expect(await repo.refreshSchedule.getRefreshMarkers(U1)).toEqual({
      lastRefreshDate: "2026-08-20",
      lastRefreshAttemptAt: "2026-08-20T03:00:00.000Z",
    });
  });

  it("PostgreSQL adapter reproduces the golden, with the markers stored in settings_refresh_schedule", async () => {
    const { app, base } = await startGoldenApp(new PostgresSettingsRepository(db.sql));
    closers.push(() => app.close());
    const { backup } = await runGoldenScenario(base);
    expect(backup).toEqual(BACKUP_GOLDEN_POSTGRES);

    const rows = await db.sql<{ user_id: string; d: string | null; a: string | null }[]>`
      SELECT user_id::text, last_refresh_date::text AS d,
             to_char(last_refresh_attempt_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS a
      FROM settings_refresh_schedule
      WHERE user_id IN (${U1}::uuid, ${U2}::uuid)
      ORDER BY user_id
    `;
    expect(rows).toEqual([
      { user_id: U1, d: "2026-08-20", a: "2026-08-20T03:00:00.000Z" },
      { user_id: U2, d: "2026-08-27", a: null },
    ]);
    // ...and not in the old aggregate columns.
    const old = await db.sql<{ n: number }[]>`
      SELECT count(*)::int AS n FROM settings WHERE last_refresh_date IS NOT NULL OR last_refresh_attempt_at IS NOT NULL
    `;
    expect(Number(old[0].n)).toBe(0);
  });
});

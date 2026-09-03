/**
 * @fileoverview Validation tests for Wave 0 Backup/Restore Validation Harness (W0-G6).
 *
 * Verifies that:
 * 1. Database inventory accurately covers all 9 current logical databases.
 * 2. Production targets are strictly rejected (fail-closed).
 * 3. Missing explicit scratch opt-in is rejected.
 * 4. Source/target equality is rejected.
 * 5. Credentials are never logged raw in connection URLs.
 * 6. Red Team C-01 auth/storage exclusion checks operate correctly.
 * 7. End-to-end scratch restore executes cleanly with PGlite and produces deterministic results.
 */

import { describe, expect, it } from "vitest";
import {
  CURRENT_LOGICAL_DATABASES,
  checkSqlDumpSecurity,
  getLogicalDatabaseById,
  redactConnectionUrl,
  RestoreSafetyViolationError,
  runFullRestoreValidationHarness,
  validateDatabaseRestore,
  validateRestoreConfig,
} from "./restore";

describe("W0-G6: Database Inventory Integrity", () => {
  it("inventories all 9 current logical databases", () => {
    expect(CURRENT_LOGICAL_DATABASES.length).toBe(9);

    const ids = CURRENT_LOGICAL_DATABASES.map((db) => db.id);
    expect(ids).toContain("core-db");
    expect(ids).toContain("planner-db");
    expect(ids).toContain("progress-db");
    expect(ids).toContain("analytics-db");
    expect(ids).toContain("settings-db");
    expect(ids).toContain("exams-db");
    expect(ids).toContain("social-db");
    expect(ids).toContain("game-db");
    expect(ids).toContain("ai-db");
  });

  it("every database defines non-empty critical tables and environment bindings", () => {
    for (const db of CURRENT_LOGICAL_DATABASES) {
      expect(db.criticalTables.length).toBeGreaterThan(0);
      expect(db.productionEnvVar).toMatch(/(^|_)DATABASE_URL$/);
      expect(db.testEnvVar).toMatch(/^TEST_/);
      expect(db.displayName.length).toBeGreaterThan(5);
      expect(db.owningService.length).toBeGreaterThan(3);
    }
  });

  it("inventory descriptors contain no secrets or credentials", () => {
    const rawJson = JSON.stringify(CURRENT_LOGICAL_DATABASES);
    expect(rawJson).not.toMatch(/postgres:\/\/.*:.*@/);
    expect(rawJson).not.toMatch(/password/i);
  });
});

describe("W0-G6: Hard Safety Guards & Production Protection", () => {
  it("redacts credentials from connection URLs", () => {
    const raw = "postgres://admin_user:SuperSecretPassword123@ep-cool-pool.eu-central-1.aws.neon.tech:5432/test_db";
    const redacted = redactConnectionUrl(raw);

    expect(redacted).not.toContain("SuperSecretPassword123");
    expect(redacted).toContain("postgres://admin_user:***@ep-cool-pool.eu-central-1.aws.neon.tech:5432/test_db");
  });

  it("rejects known production project references", () => {
    const prodTarget = "postgres://postgres:pass@db.kqovzwfxnwrjhzqddpoc.supabase.co:5432/postgres";

    expect(() => {
      validateRestoreConfig({
        destinationKind: "scratch_postgres",
        connectionUrl: prodTarget,
        confirmScratchOptIn: true,
      });
    }).toThrowError(RestoreSafetyViolationError);

    expect(() => {
      validateRestoreConfig({
        destinationKind: "scratch_postgres",
        connectionUrl: prodTarget,
        confirmScratchOptIn: true,
      });
    }).toThrow(/known production project reference/i);
  });

  it("rejects source and target equality (self-restoration)", () => {
    const testUrl = "postgres://test_user:pass@localhost:5432/scratch_db";

    expect(() => {
      validateRestoreConfig(
        {
          destinationKind: "scratch_postgres",
          connectionUrl: testUrl,
          confirmScratchOptIn: true,
        },
        testUrl, // identical source and target
      );
    }).toThrowError(RestoreSafetyViolationError);

    expect(() => {
      validateRestoreConfig(
        {
          destinationKind: "scratch_postgres",
          connectionUrl: testUrl,
          confirmScratchOptIn: true,
        },
        testUrl,
      );
    }).toThrow(/identical/i);
  });

  it("rejects execution when explicit scratch confirmation is missing", () => {
    // Both confirmScratchOptIn and env are false
    const originalEnv = process.env.KPSS_SCRATCH_RESTORE_CONFIRM;
    delete process.env.KPSS_SCRATCH_RESTORE_CONFIRM;

    try {
      expect(() => {
        validateRestoreConfig({
          destinationKind: "pglite_memory",
          confirmScratchOptIn: false,
        });
      }).toThrowError(RestoreSafetyViolationError);

      expect(() => {
        validateRestoreConfig({
          destinationKind: "pglite_memory",
          confirmScratchOptIn: false,
        });
      }).toThrow(/explicit scratch restore confirmation missing/i);
    } finally {
      if (originalEnv !== undefined) {
        process.env.KPSS_SCRATCH_RESTORE_CONFIRM = originalEnv;
      }
    }
  });

  it("rejects non-scratch external targets lacking scratch/test indicators", () => {
    const nonScratchUrl = "postgres://user:pass@production-replica.somecompany.com:5432/live_database";

    expect(() => {
      validateRestoreConfig({
        destinationKind: "scratch_postgres",
        connectionUrl: nonScratchUrl,
        confirmScratchOptIn: true,
      });
    }).toThrowError(RestoreSafetyViolationError);

    expect(() => {
      validateRestoreConfig({
        destinationKind: "scratch_postgres",
        connectionUrl: nonScratchUrl,
        confirmScratchOptIn: true,
      });
    }).toThrow(/lack explicit scratch\/test markers/i);
  });
});

describe("W0-G6: SQL Dump Security (Red Team C-01 Guarantee)", () => {
  it("detects and flags forbidden auth session tables in dump", () => {
    const badDump = `
      CREATE TABLE public.tasks (id text);
      CREATE TABLE auth.users (id uuid, email text);
    `;
    const check = checkSqlDumpSecurity(badDump);
    expect(check.noAuthSessionTablesFound).toBe(false);
  });

  it("detects and flags forbidden storage session tables in dump", () => {
    const badDump = `
      CREATE TABLE public.tasks (id text);
      CREATE TABLE storage.objects (id text);
    `;
    const check = checkSqlDumpSecurity(badDump);
    expect(check.noStorageSessionTablesFound).toBe(false);
  });

  it("accepts clean public schema dump", () => {
    const cleanDump = `
      CREATE TABLE public.tasks (id text);
      CREATE TABLE public.profiles (id text);
    `;
    const check = checkSqlDumpSecurity(cleanDump);
    expect(check.noAuthSessionTablesFound).toBe(true);
    expect(check.noStorageSessionTablesFound).toBe(true);
  });
});

describe("W0-G6: Bounded In-Memory Scratch Restore Execution", () => {
  it("restores Core application database into PGlite scratch and verifies critical tables", async () => {
    const coreDb = getLogicalDatabaseById("core-db")!;
    expect(coreDb).toBeDefined();

    const result = await validateDatabaseRestore(coreDb, {
      destinationKind: "pglite_memory",
      confirmScratchOptIn: true,
    });

    expect(result.status).toBe("PASS");
    expect(result.databaseId).toBe("core-db");
    expect(result.destinationKind).toBe("pglite_memory");
    expect(result.verifiedTables.length).toBe(coreDb.criticalTables.length);
    expect(result.verifiedTables.every((t) => t.exists)).toBe(true);
    expect(result.verifiedTables.every((t) => t.rowCount > 0)).toBe(true);
    expect(result.securityChecks.noAuthSessionTablesFound).toBe(true);
    expect(result.securityChecks.noStorageSessionTablesFound).toBe(true);
    expect(result.securityChecks.credentialsRedacted).toBe(true);
  });

  it("runs full restore validation harness across all 9 logical databases", async () => {
    const fullReport = await runFullRestoreValidationHarness({
      destinationKind: "pglite_memory",
      confirmScratchOptIn: true,
    });

    expect(fullReport.status).toBe("PASS");
    expect(fullReport.totalDatabasesAudited).toBe(9);
    expect(fullReport.successfulRestores).toBe(9);
    expect(fullReport.failedRestores).toBe(0);
    expect(fullReport.safetyRejections).toBe(0);
    expect(fullReport.results.length).toBe(9);

    for (const res of fullReport.results) {
      expect(res.status).toBe("PASS");
      expect(res.verifiedTables.length).toBeGreaterThan(0);
      expect(res.verifiedTables.every((t) => t.exists)).toBe(true);
    }
  }, 60_000);

  it("fails closed when dump contains forbidden tables without crashing", async () => {
    const plannerDb = getLogicalDatabaseById("planner-db")!;
    const taintedDump = `
      CREATE TABLE public.tasks (id text);
      CREATE TABLE auth.sessions (id text);
    `;

    const result = await validateDatabaseRestore(
      plannerDb,
      {
        destinationKind: "pglite_memory",
        confirmScratchOptIn: true,
      },
      taintedDump,
    );

    expect(result.status).toBe("FAIL");
    expect(result.securityChecks.noAuthSessionTablesFound).toBe(false);
    expect(result.error).toMatch(/violates C-01/i);
  });
});

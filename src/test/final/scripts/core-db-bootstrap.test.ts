import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  DEFAULT_MIGRATIONS_DIR,
  DEFAULT_SHIM_PATH,
  applyCoreShimAndMigrations,
  assertSafeCoreBootstrapTarget,
  listOrderedMigrationFiles,
} from "../../../../scripts/final/core-db-bootstrap.mjs";

function stripSqlComments(sql: string): string {
  return sql
    .replace(/--[^\r\n]*/g, "")
    .replace(/\/\*[\s\S]*?\*\//g, "");
}

describe("FP-A2: Core DB shim and bootstrap", () => {
  it("creates every auth.* and storage.* object referenced in src/db/migrations/*.sql", () => {
    const shimSql = fs.readFileSync(DEFAULT_SHIM_PATH, "utf8");
    const migrationFiles = listOrderedMigrationFiles(DEFAULT_MIGRATIONS_DIR);
    expect(migrationFiles.length).toBeGreaterThanOrEqual(55);

    const referencedAuthObjects = new Set<string>();
    const referencedStorageObjects = new Set<string>();

    for (const file of migrationFiles) {
      const content = stripSqlComments(
        fs.readFileSync(path.join(DEFAULT_MIGRATIONS_DIR, file), "utf8"),
      );
      for (const match of content.matchAll(/"?(auth|storage)"?\s*\.\s*"?([a-z_][a-z0-9_]*)"?/gi)) {
        const schema = match[1].toLowerCase();
        const name = match[2].toLowerCase();
        if (schema === "auth") referencedAuthObjects.add(name);
        if (schema === "storage") referencedStorageObjects.add(name);
      }
    }

    expect(referencedAuthObjects.size).toBeGreaterThan(0);
    expect(referencedStorageObjects.size).toBeGreaterThan(0);

    for (const obj of referencedAuthObjects) {
      const createdRe = new RegExp(
        `CREATE\\s+(?:TABLE|OR\\s+REPLACE\\s+FUNCTION)\\s+(?:IF\\s+NOT\\s+EXISTS\\s+)?auth\\.${obj}\\b`,
        "i",
      );
      expect(createdRe.test(shimSql), `shim missing auth.${obj}`).toBe(true);
    }

    for (const obj of referencedStorageObjects) {
      const createdRe = new RegExp(
        `CREATE\\s+(?:TABLE|OR\\s+REPLACE\\s+FUNCTION)\\s+(?:IF\\s+NOT\\s+EXISTS\\s+)?storage\\.${obj}\\b`,
        "i",
      );
      expect(createdRe.test(shimSql), `shim missing storage.${obj}`).toBe(true);
    }

    // Roles required by migrations & rls-client
    for (const role of ["anon", "authenticated", "service_role"]) {
      expect(shimSql).toMatch(new RegExp(`CREATE ROLE ${role}\\b`, "i"));
    }
  });

  it("applies every migration file exactly once, in sorted name order", async () => {
    const orderedFiles = listOrderedMigrationFiles(DEFAULT_MIGRATIONS_DIR);
    const appliedRecords = new Map<string, string>();
    const executedStatements: string[] = [];

    const mockExecutor = {
      async exec(statement: string) {
        executedStatements.push(statement);
      },
      async begin(fn: (tx: { exec: (s: string) => Promise<void>; query: (t: string, p?: unknown[]) => Promise<unknown[]> }) => Promise<void>) {
        await fn({
          async exec(statement: string) {
            executedStatements.push(statement);
          },
          async query(text: string, params: unknown[] = []) {
            if (text.includes("INSERT INTO public.__final_core_migrations")) {
              const [filename, sha] = params as [string, string];
              expect(appliedRecords.has(filename)).toBe(false);
              appliedRecords.set(filename, sha);
            }
            return [];
          },
        });
      },
      async query(text: string) {
        if (text.includes("FROM public.__final_core_migrations")) {
          return [...appliedRecords.entries()].map(([filename, sha256]) => ({ filename, sha256 }));
        }
        return [];
      },
      async close() {},
    };

    const firstPass = await applyCoreShimAndMigrations({
      dbUrl: "postgresql://postgres:pw@127.0.0.1:43110/kpss_core_db",
      executor: mockExecutor,
    });

    expect(firstPass.totalMigrations).toBe(orderedFiles.length);
    expect(firstPass.applied).toEqual(orderedFiles);
    expect(firstPass.skipped).toEqual([]);
    // Shim executed first before any migration SQL
    expect(executedStatements[0]).toContain("CREATE SCHEMA IF NOT EXISTS auth");

    // Second run is idempotent and applies 0 migrations
    const secondPass = await applyCoreShimAndMigrations({
      dbUrl: "postgresql://postgres:pw@127.0.0.1:43110/kpss_core_db",
      executor: mockExecutor,
    });

    expect(secondPass.applied).toEqual([]);
    expect(secondPass.skipped).toEqual(orderedFiles);
  });

  it("refuses non-loopback targets and refuses port 54371", async () => {
    expect(() =>
      assertSafeCoreBootstrapTarget("postgresql://postgres:pw@db.kqovzwfxnwrjhzqddpoc.supabase.co:5432/postgres"),
    ).toThrow(/FINAL_STACK_NON_LOOPBACK/);

    expect(() =>
      assertSafeCoreBootstrapTarget("postgresql://postgres:pw@127.0.0.1:54371/kpss_core_db"),
    ).toThrow(/CORE_DB_BOOTSTRAP_FORBIDDEN_PORT/);

    await expect(
      applyCoreShimAndMigrations({
        dbUrl: "postgresql://postgres:pw@127.0.0.1:54371/kpss_core_db",
      }),
    ).rejects.toThrow(/CORE_DB_BOOTSTRAP_FORBIDDEN_PORT/);

    await expect(
      applyCoreShimAndMigrations({
        dbUrl: "postgresql://postgres:pw@10.0.0.5:43110/kpss_core_db",
      }),
    ).rejects.toThrow(/FINAL_STACK_NON_LOOPBACK/);
  });
});

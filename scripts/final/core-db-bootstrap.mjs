#!/usr/bin/env node
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import postgres from "postgres";
import { FINAL_PORT_BLOCK, REPO_ROOT, assertLoopbackUrl } from "./stack-topology.mjs";

const FORBIDDEN_MIRROR_PG_PORT = 54371;

export const DEFAULT_SHIM_PATH = path.join(REPO_ROOT, "scripts", "final", "core-db-shim.sql");
export const DEFAULT_MIGRATIONS_DIR = path.join(REPO_ROOT, "src", "db", "migrations");

/**
 * Validates that the target Core DB URL is loopback and NEVER targets the mirror
 * live-PG cluster port 54371.
 */
export function assertSafeCoreBootstrapTarget(rawUrl) {
  const validated = assertLoopbackUrl(rawUrl, "core-db bootstrap target");
  const parsed = new URL(validated);
  const effectivePort = parsed.port ? Number.parseInt(parsed.port, 10) : 5432;
  if (effectivePort === FORBIDDEN_MIRROR_PG_PORT) {
    throw new Error(
      `CORE_DB_BOOTSTRAP_FORBIDDEN_PORT: refusing mirror live-PG port ${FORBIDDEN_MIRROR_PG_PORT}`,
    );
  }
  return validated;
}

/**
 * Lists all `*.sql` migration files in deterministic lexical name order.
 */
export function listOrderedMigrationFiles(migrationsDir = DEFAULT_MIGRATIONS_DIR) {
  return fs
    .readdirSync(migrationsDir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith(".sql"))
    .map((entry) => entry.name)
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

/**
 * Splits a Drizzle/raw SQL migration on `--> statement-breakpoint` markers.
 */
export function splitMigrationStatements(sqlText) {
  return sqlText
    .split(/-->\s*statement-breakpoint/g)
    .map((chunk) => chunk.trim())
    .filter((chunk) => chunk.length > 0);
}

export function sha256Hex(content) {
  return createHash("sha256").update(content, "utf8").digest("hex");
}

function createPostgresExecutor(dbUrl) {
  const sql = postgres(dbUrl, { max: 1, prepare: false, onnotice: () => {} });
  return {
    async exec(statement) {
      await sql.unsafe(statement);
    },
    async begin(fn) {
      return sql.begin(async (tx) =>
        fn({
          exec: async (statement) => {
            await tx.unsafe(statement);
          },
          query: async (text, params = []) => tx.unsafe(text, params),
        }),
      );
    },
    async query(text, params = []) {
      return sql.unsafe(text, params);
    },
    async close() {
      await sql.end({ timeout: 3 });
    },
  };
}

/**
 * Applies `core-db-shim.sql`, then applies every migration file in `migrationsDir`
 * in sorted name order, recording each in `public.__final_core_migrations` so
 * every migration executes exactly once.
 *
 * @param {{ dbUrl?: string, shimPath?: string, migrationsDir?: string, executor?: { exec: (s: string) => Promise<void>, begin: (fn: (tx: any) => Promise<void>) => Promise<void>, query: (t: string, p?: any[]) => Promise<any[]>, close?: () => Promise<void> } }} [options]
 */
export async function applyCoreShimAndMigrations(options = {}) {
  const {
    dbUrl,
    shimPath = DEFAULT_SHIM_PATH,
    migrationsDir = DEFAULT_MIGRATIONS_DIR,
    executor,
  } = options;
  const safeUrl = assertSafeCoreBootstrapTarget(dbUrl);
  const ownedExecutor = !executor;
  const db = executor ?? createPostgresExecutor(safeUrl);

  try {
    const shimSql = fs.readFileSync(shimPath, "utf8");
    await db.exec(shimSql);

    await db.exec(`
      CREATE TABLE IF NOT EXISTS public.__final_core_migrations (
        filename text PRIMARY KEY,
        sha256 text NOT NULL,
        applied_at timestamptz NOT NULL DEFAULT now()
      );
    `);

    const appliedRows = await db.query(
      "SELECT filename, sha256 FROM public.__final_core_migrations ORDER BY filename ASC",
    );
    const appliedByName = new Map(appliedRows.map((row) => [row.filename, row.sha256]));

    const orderedFiles = listOrderedMigrationFiles(migrationsDir);
    const newlyApplied = [];
    const skipped = [];

    for (const filename of orderedFiles) {
      const fullPath = path.join(migrationsDir, filename);
      const rawSql = fs.readFileSync(fullPath, "utf8");
      const hash = sha256Hex(rawSql);
      const existingHash = appliedByName.get(filename);

      if (existingHash !== undefined) {
        if (existingHash !== hash) {
          throw new Error(
            `CORE_DB_MIGRATION_CHECKSUM_MISMATCH: ${filename} changed since bootstrap (${existingHash} != ${hash})`,
          );
        }
        skipped.push(filename);
        continue;
      }

      const statements = splitMigrationStatements(rawSql);
      await db.begin(async (tx) => {
        for (const stmt of statements) {
          await tx.exec(stmt);
        }
        await tx.query(
          "INSERT INTO public.__final_core_migrations (filename, sha256) VALUES ($1, $2)",
          [filename, hash],
        );
      });
      newlyApplied.push(filename);
    }

    return {
      dbUrl: safeUrl,
      totalMigrations: orderedFiles.length,
      applied: newlyApplied,
      skipped,
    };
  } finally {
    if (ownedExecutor && typeof db.close === "function") {
      await db.close();
    }
  }
}

async function main() {
  const args = new Set(process.argv.slice(2));
  const dbUrlArg = process.argv.find((a) => a.startsWith("--db-url="))?.slice("--db-url=".length);
  const dbUrl =
    dbUrlArg ??
    process.env.KPSS_FINAL_CORE_DB_URL ??
    `postgresql://postgres:kpss_final_core_password@127.0.0.1:${FINAL_PORT_BLOCK.coreDb}/kpss_core_db`;

  const result = await applyCoreShimAndMigrations({ dbUrl });
  process.stdout.write(
    `[core-db-bootstrap] shim applied; migrations total=${result.totalMigrations} applied=${result.applied.length} skipped=${result.skipped.length}\n`,
  );

  if (args.has("--seed")) {
    const { seedFinalEnvironment } = await import("./seed-final.mjs");
    await seedFinalEnvironment({ coreDbUrl: result.dbUrl });
  }
}

const isEntrypoint =
  typeof process !== "undefined" &&
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isEntrypoint) {
  main().catch((err) => {
    process.stderr.write(`[core-db-bootstrap] FAILED: ${err instanceof Error ? err.message : String(err)}\n`);
    process.exit(1);
  });
}

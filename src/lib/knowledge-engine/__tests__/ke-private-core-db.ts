/**
 * W5-E integration-test isolation — a PRIVATE, throwaway Core database per test file, on the same PostgreSQL server
 * as the shared KE test database (`DATABASE_URL`, filled from `TEST_DATABASE_URL` by the integration setup).
 *
 * Why: `vitest.integration.config.ts` runs files in parallel against ONE shared Core database, so a test that asserts
 * on the global authoring stream (relay head-of-line, page-for-page snapshot equality) races every other file that
 * writes KE rows. A private database makes those assertions independent of concurrent writers.
 *
 * Provisioning is the same one the cross-runtime drivers use (`src/test/__tests__/cross-runtime/core-db.ts`): the
 * Supabase stubs, every Core migration file on disk (src/db/migrations) in order, then the validation registry seed (the KE test database's
 * reference data). The database is dropped (`WITH (FORCE)`) by `drop()`.
 *
 * This module never imports `@/db/client` / `@/lib/env`: callers point `process.env.DATABASE_URL` at the private
 * database BEFORE dynamically importing anything that builds the shared pool (see `usePrivateKeCoreDb`).
 */

import { randomUUID } from "node:crypto";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { applyCoreMigrations, localOnly, supabaseStubs } from "@/test/__tests__/cross-runtime/core-db";
import { seedValidationRegistry } from "@/db/seed/knowledge-engine/validation-registry.seed";

const CLIENT_OPTIONS = { max: 1, prepare: false, connect_timeout: 20, onnotice: () => undefined } as const;

export interface PrivateKeCoreDb {
  /** The private database's name (`w5e_<prefix>_<12 hex>`). */
  readonly name: string;
  /** Connection URL of the private database (same server and credentials as the shared one). */
  readonly url: string;
  /** Drops the private database, terminating any connection still open to it. Idempotent. */
  drop(): Promise<void>;
}

export function withDatabase(url: string, name: string): string {
  const parsed = new URL(url);
  parsed.pathname = `/${name}`;
  return parsed.toString();
}

/** The shared test database URL the integration setup derived from `TEST_DATABASE_URL` (undefined when absent). */
export function sharedKeDatabaseUrl(): string | undefined {
  const url = process.env.DATABASE_URL;
  return url && !url.includes("placeholder") ? url : undefined;
}

/**
 * `keDbAvailable()` without importing `@/db/client`: the shared KE test database is reachable and migrated (the
 * `concept` table exists). False → the caller SKIPS its tests, never passes them.
 */
export async function sharedKeDbReachable(): Promise<boolean> {
  const url = sharedKeDatabaseUrl();
  if (!url) return false;
  const sql = postgres(url, CLIENT_OPTIONS);
  try {
    await sql`select 1 from concept limit 1`;
    return true;
  } catch {
    return false;
  } finally {
    await sql.end({ timeout: 1 });
  }
}

/** Creates and fully provisions a private Core database next to the shared one. Throws if it cannot. */
export async function createPrivateKeCoreDb(prefix: string): Promise<PrivateKeCoreDb> {
  if (!/^[a-z][a-z0-9_]{0,30}$/.test(prefix)) throw new Error(`invalid private database prefix: ${prefix}`);
  const shared = sharedKeDatabaseUrl();
  if (!shared) throw new Error("DATABASE_URL is not set by the integration setup");
  // CREATE/DROP DATABASE only ever against a local test server.
  const base = localOnly(shared);
  const name = `w5e_${prefix}_${randomUUID().replace(/-/g, "").slice(0, 12)}`;
  const url = withDatabase(base, name);
  const admin = postgres(base, CLIENT_OPTIONS);
  let dropped = false;
  const drop = async (): Promise<void> => {
    if (dropped) return;
    dropped = true;
    const sql = postgres(base, CLIENT_OPTIONS);
    try {
      await sql.unsafe(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
    } finally {
      await sql.end({ timeout: 1 });
    }
  };
  try {
    await admin.unsafe(`CREATE DATABASE ${name}`);
  } finally {
    await admin.end({ timeout: 1 });
  }
  const sql = postgres(url, CLIENT_OPTIONS);
  try {
    await supabaseStubs(sql);
    await applyCoreMigrations(sql);
    await seedValidationRegistry(drizzle(sql));
  } catch (error) {
    await sql.end({ timeout: 1 });
    await drop();
    throw error;
  }
  await sql.end({ timeout: 1 });
  return { name, url, drop };
}

/**
 * Provisions a private Core database, points `process.env.DATABASE_URL` at it (so `@/db/client`, imported
 * dynamically AFTER this call, builds its pool against it) and returns a `release()` that restores the variable and
 * drops the database. `closePools` runs first (e.g. ending `@/db/pg-client`'s pool) so no client is mid-query when
 * the database is dropped.
 */
export async function usePrivateKeCoreDb(prefix: string): Promise<PrivateKeCoreDb & { release(closePools?: () => Promise<void>): Promise<void> }> {
  const previous = process.env.DATABASE_URL;
  const db = await createPrivateKeCoreDb(prefix);
  process.env.DATABASE_URL = db.url;
  return {
    ...db,
    async release(closePools?: () => Promise<void>): Promise<void> {
      try {
        await closePools?.();
      } finally {
        process.env.DATABASE_URL = previous;
        await db.drop();
      }
    },
  };
}

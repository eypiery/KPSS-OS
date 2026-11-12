/**
 * Shared helpers of the cross-runtime drivers (`w2-registration-producer-driver.ts`, `w3-n6-node-driver.ts`): a LOCAL
 * Core database on the Spring suite's PostgreSQL 17 container, provisioned with the Supabase stubs and EVERY committed
 * Core migration (the same stubs and statement split the PGlite suites use), plus the stdin / stdout protocol.
 *
 * Local hosts only: a non-local URL is refused before a connection is opened.
 */

import fs from "node:fs";
import path from "node:path";
import postgres from "postgres";

export const REPO_ROOT = path.resolve(__dirname, "../../../..");
const MIGRATIONS = path.join(REPO_ROOT, "src/db/migrations");

export function localOnly(url: string): string {
  const host = new URL(url).hostname;
  if (!["localhost", "127.0.0.1", "::1", "[::1]"].includes(host) && !host.endsWith(".localhost")) {
    throw new Error("refusing a non-local database host");
  }
  return url;
}

export function connect(url: string): postgres.Sql {
  return postgres(localOnly(url), { max: 1, onnotice: () => undefined });
}

/** The Supabase objects the Core migrations reference (the same stubs the PGlite producer / exporter suites install). */
export async function supabaseStubs(sql: postgres.Sql): Promise<void> {
  await sql.unsafe(`
    DO $$ BEGIN CREATE ROLE authenticated; EXCEPTION WHEN OTHERS THEN NULL; END $$;
    DO $$ BEGIN CREATE ROLE anon; EXCEPTION WHEN OTHERS THEN NULL; END $$;
    DO $$ BEGIN CREATE ROLE service_role; EXCEPTION WHEN OTHERS THEN NULL; END $$;
    CREATE SCHEMA IF NOT EXISTS auth;
    CREATE TABLE IF NOT EXISTS auth.users (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), email text, created_at timestamptz DEFAULT now());
    CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid AS $fn$ SELECT '00000000-0000-0000-0000-000000000000'::uuid; $fn$ LANGUAGE sql STABLE;
    CREATE SCHEMA IF NOT EXISTS storage;
    CREATE TABLE IF NOT EXISTS storage.buckets (id text PRIMARY KEY, name text NOT NULL, public boolean DEFAULT false,
      file_size_limit bigint, allowed_mime_types text[], created_at timestamptz DEFAULT now(), updated_at timestamptz DEFAULT now());
    CREATE OR REPLACE FUNCTION storage.foldername(name text) RETURNS text[] AS $fn$ SELECT string_to_array(name, '/'); $fn$ LANGUAGE sql IMMUTABLE;
    CREATE TABLE IF NOT EXISTS storage.objects (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), bucket_id text REFERENCES storage.buckets(id),
      name text NOT NULL, owner uuid, created_at timestamptz DEFAULT now(), updated_at timestamptz DEFAULT now(),
      last_accessed_at timestamptz DEFAULT now(), metadata jsonb);
  `);
}

/** Every committed Core migration, in order, split on drizzle's statement breakpoints. Returns the file count. */
export async function applyCoreMigrations(sql: postgres.Sql): Promise<number> {
  const files = fs.readdirSync(MIGRATIONS).filter((f) => f.endsWith(".sql")).sort();
  for (const file of files) {
    for (const statement of fs.readFileSync(path.join(MIGRATIONS, file), "utf-8").split("--> statement-breakpoint")) {
      if (statement.trim()) await sql.unsafe(statement.trim());
    }
  }
  return files.length;
}

/** Reads the one JSON object the Java side writes to stdin. */
export async function readStdinJson(): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : chunk);
  const text = Buffer.concat(chunks).toString("utf-8").trim();
  const parsed: unknown = text ? JSON.parse(text) : {};
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("stdin must be one JSON object");
  return parsed as Record<string, unknown>;
}

export function emitResult(result: unknown): void {
  process.stdout.write(`XRT-RESULT ${JSON.stringify(result)}\n`);
}

export function emitReady(info: unknown): void {
  process.stdout.write(`XRT-READY ${JSON.stringify(info)}\n`);
}

export function fail(err: unknown): never {
  process.stderr.write(`${err instanceof Error ? `${err.name}: ${err.message}` : String(err)}\n`);
  process.exit(1);
}

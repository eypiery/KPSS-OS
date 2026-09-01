import { describe, it, expect } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import fs from "node:fs";
import path from "node:path";

describe("Migration 0052: Write rate limits table", () => {
  it("applies 0000..0051 and then 0052 cleanly and verifies write_rate_limits table and index", async () => {
    const db = new PGlite();

    // Setup auth, storage, and Supabase roles stubs
    await db.exec(`
      DO $$ BEGIN
        CREATE ROLE authenticated;
      EXCEPTION WHEN OTHERS THEN NULL; END $$;
      DO $$ BEGIN
        CREATE ROLE anon;
      EXCEPTION WHEN OTHERS THEN NULL; END $$;
      DO $$ BEGIN
        CREATE ROLE service_role;
      EXCEPTION WHEN OTHERS THEN NULL; END $$;

      CREATE SCHEMA IF NOT EXISTS auth;
      CREATE TABLE IF NOT EXISTS auth.users (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        email text,
        created_at timestamptz DEFAULT now()
      );
      CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid AS $$
        SELECT '00000000-0000-0000-0000-000000000000'::uuid;
      $$ LANGUAGE sql STABLE;

      CREATE SCHEMA IF NOT EXISTS storage;
      CREATE TABLE IF NOT EXISTS storage.buckets (
        id text PRIMARY KEY,
        name text NOT NULL,
        public boolean DEFAULT false,
        file_size_limit bigint,
        allowed_mime_types text[],
        created_at timestamptz DEFAULT now(),
        updated_at timestamptz DEFAULT now()
      );
      CREATE OR REPLACE FUNCTION storage.foldername(name text) RETURNS text[] AS $$
        SELECT string_to_array(name, '/');
      $$ LANGUAGE sql IMMUTABLE;
      CREATE TABLE IF NOT EXISTS storage.objects (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        bucket_id text REFERENCES storage.buckets(id),
        name text NOT NULL,
        owner uuid,
        created_at timestamptz DEFAULT now(),
        updated_at timestamptz DEFAULT now(),
        last_accessed_at timestamptz DEFAULT now(),
        metadata jsonb
      );
    `);

    const migrationsDir = path.resolve(process.cwd(), "src/db/migrations");
    const files = fs
      .readdirSync(migrationsDir)
      .filter((f) => f.endsWith(".sql"))
      .sort();

    // Apply all historical migrations 0000..0052
    for (const file of files) {
      const sql = fs.readFileSync(path.join(migrationsDir, file), "utf-8");
      const statements = sql.split("--> statement-breakpoint");
      for (const stmt of statements) {
        const trimmed = stmt.trim();
        if (trimmed) {
          await db.exec(trimmed);
        }
      }
    }

    const res = await db.query<{ tablename: string }>(
      "SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename = 'write_rate_limits';"
    );
    expect(res.rows.length).toBe(1);

    // Verify columns of write_rate_limits
    const colsRes = await db.query<{ column_name: string; data_type: string }>(
      "SELECT column_name, data_type FROM information_schema.columns WHERE table_name = 'write_rate_limits' ORDER BY column_name;"
    );
    const colNames = colsRes.rows.map((r) => r.column_name);
    expect(colNames).toContain("id");
    expect(colNames).toContain("limiter_key");
    expect(colNames).toContain("window_start");
    expect(colNames).toContain("request_count");
    expect(colNames).toContain("created_at");
    expect(colNames).toContain("updated_at");

    // Test upsert behavior
    await db.exec(`
      INSERT INTO write_rate_limits (limiter_key, window_start, request_count)
      VALUES ('user:123:test', '2026-08-31 12:00:00+00', 1)
      ON CONFLICT (limiter_key, window_start)
      DO UPDATE SET request_count = write_rate_limits.request_count + 1;
    `);

    await db.exec(`
      INSERT INTO write_rate_limits (limiter_key, window_start, request_count)
      VALUES ('user:123:test', '2026-08-31 12:00:00+00', 1)
      ON CONFLICT (limiter_key, window_start)
      DO UPDATE SET request_count = write_rate_limits.request_count + 1;
    `);

    const countRes = await db.query<{ request_count: number }>(
      "SELECT request_count FROM write_rate_limits WHERE limiter_key = 'user:123:test';"
    );
    expect(countRes.rows[0].request_count).toBe(2);

    await db.close();
  });
});

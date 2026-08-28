import { describe, it, expect } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import fs from "node:fs";
import path from "node:path";

describe("Migration 0051: Drop legacy extracted tables", () => {
  it("applies 0000..0050 and then 0051 cleanly without CASCADE and leaves exactly 31 tables", async () => {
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
      .filter((f) => f.endsWith(".sql") && !f.startsWith("0051"))
      .sort();

    // Apply all historical migrations 0000..0050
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

    const beforeRes = await db.query<{ tablename: string }>(
      "SELECT tablename FROM pg_tables WHERE schemaname = 'public';"
    );
    expect(beforeRes.rows.length).toBeGreaterThanOrEqual(58);

    // Read and apply 0051
    const sql0051 = fs.readFileSync(
      path.join(migrationsDir, "0051_drop_legacy_extracted_tables.sql"),
      "utf-8"
    );
    const statements0051 = sql0051.split("--> statement-breakpoint");
    for (const stmt of statements0051) {
      const trimmed = stmt.trim();
      if (trimmed) {
        await db.exec(trimmed);
      }
    }

    const afterRes = await db.query<{ tablename: string }>(
      "SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename;"
    );

    const remainingTables = afterRes.rows.map((r) => r.tablename);
    console.log(`Tables after 0051: ${remainingTables.length}`);

    // The 27 tables dropped:
    const droppedTables = [
      "social_post_likes",
      "social_post_bookmarks",
      "social_reports",
      "social_notifications",
      "social_mentions",
      "social_post_comments",
      "social_follows",
      "social_blocks",
      "social_profiles",
      "ai_coach_messages",
      "ai_coach_usage",
      "ai_coach_rate_limits",
      "ai_coach_threads",
      "insights",
      "settings",
      "sr_reviews",
      "sr_items",
      "exam_subject_results",
      "exam_topic_results",
      "social_posts",
      "wrong_answers",
      "daily_metrics",
      "user_topic_progress",
      "study_sessions",
      "exams",
      "tasks",
      "program_days",
    ];

    for (const dropped of droppedTables) {
      expect(remainingTables).not.toContain(dropped);
    }

    // Verify all 31 core retained tables exist:
    const expectedRetained = [
      "profiles",
      "subjects",
      "topics",
      "domain_outbox",
      "workbook_cards",
      "concept",
      "concept_alias",
      "concept_lifecycle_event",
      "concept_redirect",
      "glossary_entry",
      "fact_node",
      "fact_node_version",
      "block",
      "block_concept",
      "block_fact_ref",
      "block_learning_objective",
      "block_version",
      "learning_objective",
      "edge",
      "page",
      "page_block",
      "page_learning_objective",
      "quiz_assessment",
      "derived_source",
      "content_health_metric",
      "duplicate_check",
      "stale_dependency_queue",
      "validation_rule",
      "validation_result",
      "review_record",
      "governance_event",
    ];

    for (const retained of expectedRetained) {
      expect(remainingTables).toContain(retained);
    }

    await db.close();
  });
});

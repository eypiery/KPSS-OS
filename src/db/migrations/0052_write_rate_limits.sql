-- Migration 0052: Write rate limits table for public and authenticated write protection
-- PUBLIC-WRITE-RATE-LIMIT-A

CREATE TABLE IF NOT EXISTS "write_rate_limits" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"limiter_key" varchar(255) NOT NULL,
	"window_start" timestamp with time zone NOT NULL,
	"request_count" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "write_rate_limits_key_window_key" UNIQUE("limiter_key","window_start")
);
--> statement-breakpoint
ALTER TABLE "public"."write_rate_limits" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
-- The limiter itself runs on the service-role pooled connection (bypasses RLS);
-- this policy is defense-in-depth so an RLS-scoped client can only ever see its
-- own `user:<uid>:*` counters. Anonymous `anon:<hash>:*` rows are service-role
-- only by design (no policy grants them to `anon`/`authenticated`).
CREATE POLICY "write_rate_limits_owner" ON "public"."write_rate_limits"
  FOR ALL
  TO authenticated
  USING ("limiter_key" LIKE 'user:' || auth.uid()::text || ':%')
  WITH CHECK ("limiter_key" LIKE 'user:' || auth.uid()::text || ':%');

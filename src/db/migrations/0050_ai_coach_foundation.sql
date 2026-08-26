CREATE TABLE "ai_coach_threads" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid DEFAULT auth.uid() NOT NULL,
	"title" text DEFAULT 'Yeni konuşma' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ai_coach_threads_title_length_check" CHECK (char_length("title") between 1 and 100)
);
--> statement-breakpoint
ALTER TABLE "ai_coach_threads" ADD CONSTRAINT "ai_coach_threads_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "ai_coach_threads_user_updated_idx" ON "ai_coach_threads" USING btree ("user_id","updated_at" DESC,"id" DESC);
--> statement-breakpoint

CREATE TABLE "ai_coach_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"thread_id" uuid NOT NULL,
	"user_id" uuid DEFAULT auth.uid() NOT NULL,
	"role" text NOT NULL,
	"content" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ai_coach_messages_role_check" CHECK ("role" in ('user', 'assistant')),
	CONSTRAINT "ai_coach_messages_content_length_check" CHECK (char_length("content") between 1 and 5000)
);
--> statement-breakpoint
ALTER TABLE "ai_coach_messages" ADD CONSTRAINT "ai_coach_messages_thread_id_ai_coach_threads_id_fk" FOREIGN KEY ("thread_id") REFERENCES "public"."ai_coach_threads"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "ai_coach_messages" ADD CONSTRAINT "ai_coach_messages_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "ai_coach_messages_thread_created_idx" ON "ai_coach_messages" USING btree ("thread_id","created_at" ASC,"id" ASC);
--> statement-breakpoint
CREATE INDEX "ai_coach_messages_thread_created_desc_idx" ON "ai_coach_messages" USING btree ("thread_id","created_at" DESC,"id" DESC);
--> statement-breakpoint
CREATE INDEX "ai_coach_messages_user_idx" ON "ai_coach_messages" USING btree ("user_id");
--> statement-breakpoint

CREATE TABLE "ai_coach_usage" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"thread_id" uuid,
	"provider" text NOT NULL,
	"model" text NOT NULL,
	"requested_at" timestamp with time zone DEFAULT now() NOT NULL,
	"latency_ms" integer NOT NULL,
	"status" text NOT NULL,
	"input_tokens" integer,
	"output_tokens" integer,
	"total_tokens" integer,
	"error_message" text,
	CONSTRAINT "ai_coach_usage_status_check" CHECK ("status" in ('success', 'provider_error', 'timeout', 'rate_limited', 'invalid_response'))
);
--> statement-breakpoint
ALTER TABLE "ai_coach_usage" ADD CONSTRAINT "ai_coach_usage_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "ai_coach_usage" ADD CONSTRAINT "ai_coach_usage_thread_id_ai_coach_threads_id_fk" FOREIGN KEY ("thread_id") REFERENCES "public"."ai_coach_threads"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "ai_coach_usage_user_requested_idx" ON "ai_coach_usage" USING btree ("user_id","requested_at" DESC);
--> statement-breakpoint
CREATE INDEX "ai_coach_usage_requested_idx" ON "ai_coach_usage" USING btree ("requested_at" DESC);
--> statement-breakpoint

CREATE TABLE "ai_coach_rate_limits" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"window_type" text NOT NULL,
	"window_start" timestamp with time zone NOT NULL,
	"request_count" integer DEFAULT 1 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ai_coach_rate_limits_window_type_check" CHECK ("window_type" in ('minute', 'hour')),
	CONSTRAINT "ai_coach_rate_limits_user_window_key" UNIQUE("user_id","window_type","window_start")
);
--> statement-breakpoint
ALTER TABLE "ai_coach_rate_limits" ADD CONSTRAINT "ai_coach_rate_limits_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "ai_coach_rate_limits_user_idx" ON "ai_coach_rate_limits" USING btree ("user_id","window_type","window_start" DESC);
--> statement-breakpoint

-- RLS Enablement
ALTER TABLE "public"."ai_coach_threads" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "public"."ai_coach_messages" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "public"."ai_coach_usage" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "public"."ai_coach_rate_limits" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint

-- RLS Policies: ai_coach_threads
CREATE POLICY "ai_coach_threads_select" ON "public"."ai_coach_threads"
  FOR SELECT TO authenticated USING (user_id = auth.uid());
--> statement-breakpoint
CREATE POLICY "ai_coach_threads_insert" ON "public"."ai_coach_threads"
  FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());
--> statement-breakpoint
CREATE POLICY "ai_coach_threads_update" ON "public"."ai_coach_threads"
  FOR UPDATE TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
--> statement-breakpoint
CREATE POLICY "ai_coach_threads_delete" ON "public"."ai_coach_threads"
  FOR DELETE TO authenticated USING (user_id = auth.uid());
--> statement-breakpoint

-- RLS Policies: ai_coach_messages
-- Kullanıcı kendi mesajlarını okur
CREATE POLICY "ai_coach_messages_select" ON "public"."ai_coach_messages"
  FOR SELECT TO authenticated USING (user_id = auth.uid());
--> statement-breakpoint
-- Doğrudan Data API insert yalnızca 'user' rolü ekleyebilir ve kendi thread'ine olmalıdır
CREATE POLICY "ai_coach_messages_insert" ON "public"."ai_coach_messages"
  FOR INSERT TO authenticated WITH CHECK (
    user_id = auth.uid()
    AND role = 'user'
    AND EXISTS (
      SELECT 1 FROM "public"."ai_coach_threads" act
      WHERE act.id = thread_id AND act.user_id = auth.uid()
    )
  );
--> statement-breakpoint
-- Mesajlar değişmez (update engellendi)
REVOKE UPDATE ON TABLE "public"."ai_coach_messages" FROM "authenticated";
--> statement-breakpoint
-- Kullanıcı kendi mesajlarını silebilir
CREATE POLICY "ai_coach_messages_delete" ON "public"."ai_coach_messages"
  FOR DELETE TO authenticated USING (user_id = auth.uid());
--> statement-breakpoint

-- RLS Policies: ai_coach_usage
-- Kullanıcı kendi kullanım günlüğünü görebilir
CREATE POLICY "ai_coach_usage_select" ON "public"."ai_coach_usage"
  FOR SELECT TO authenticated USING (user_id = auth.uid());
--> statement-breakpoint
-- Client Data API kullanım günlüğü ekleyemez, güncelleyemez veya silemez (service-role/server authoritative)
REVOKE INSERT, UPDATE, DELETE ON TABLE "public"."ai_coach_usage" FROM "authenticated";
--> statement-breakpoint

-- RLS Policies: ai_coach_rate_limits
CREATE POLICY "ai_coach_rate_limits_owner" ON "public"."ai_coach_rate_limits"
  FOR ALL TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

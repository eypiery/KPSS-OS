-- P1-B adım 1-2 (Phase1_Multiuser_Migration_Plan.md §6, Migration A) —
-- yeni `user_topic_progress` tablosu: mevcut davranışı BOZMAZ (additive).
-- `topics`/`subjects` bu migration'da HENÜZ değişmiyor.
CREATE TABLE "user_topic_progress" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid DEFAULT auth.uid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"topic_id" uuid NOT NULL,
	"is_completed" boolean DEFAULT false NOT NULL,
	"mastery_score" smallint DEFAULT 0 NOT NULL,
	"mastery_components" jsonb,
	CONSTRAINT "user_topic_progress_user_id_topic_id_key" UNIQUE("user_id","topic_id"),
	CONSTRAINT "user_topic_progress_mastery_score_check" CHECK ("user_topic_progress"."mastery_score" between 0 and 100)
);
--> statement-breakpoint
ALTER TABLE "user_topic_progress" ADD CONSTRAINT "user_topic_progress_topic_id_topics_id_fk" FOREIGN KEY ("topic_id") REFERENCES "public"."topics"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
-- RLS: mevcut owner_all şablonuyla birebir (Bölüm 12) — kullanıcı yalnızca
-- kendi progress satırını görebilir/değiştirebilir.
alter table "user_topic_progress" enable row level security;
--> statement-breakpoint
create policy "owner_all" on "user_topic_progress"
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

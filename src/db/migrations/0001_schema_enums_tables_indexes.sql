CREATE TYPE "public"."difficulty" AS ENUM('kolay', 'orta', 'zor');--> statement-breakpoint
CREATE TYPE "public"."exam_type" AS ENUM('genel_deneme', 'gy_brans', 'gk_brans', 'konu_denemesi');--> statement-breakpoint
CREATE TYPE "public"."insight_severity" AS ENUM('bilgi', 'uyari', 'kritik');--> statement-breakpoint
CREATE TYPE "public"."insight_status" AS ENUM('aktif', 'okundu', 'cozuldu', 'arsiv');--> statement-breakpoint
CREATE TYPE "public"."program_phase" AS ENUM('temel', 'gelisim', 'deneme', 'taper', 'sinav');--> statement-breakpoint
CREATE TYPE "public"."review_result" AS ENUM('unuttum', 'kismen', 'hatirladim');--> statement-breakpoint
CREATE TYPE "public"."sr_ref_type" AS ENUM('konu', 'yanlis');--> statement-breakpoint
CREATE TYPE "public"."sr_status" AS ENUM('aktif', 'kalici', 'donduruldu');--> statement-breakpoint
CREATE TYPE "public"."subject_category" AS ENUM('gy', 'gk');--> statement-breakpoint
CREATE TYPE "public"."task_status" AS ENUM('bekliyor', 'tamamlandi', 'devredildi', 'iptal');--> statement-breakpoint
CREATE TYPE "public"."task_type" AS ENUM('konu_calisma', 'soru_cozumu', 'tekrar', 'deneme', 'deneme_analizi', 'yanlis_analizi');--> statement-breakpoint
CREATE TYPE "public"."wa_status" AS ENUM('acik', 'cozuldu');--> statement-breakpoint
CREATE TABLE "settings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid DEFAULT auth.uid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"exam_date" date DEFAULT '2026-10-04' NOT NULL,
	"target_net_total" numeric(5, 2) NOT NULL,
	"target_nets" jsonb NOT NULL,
	"daily_review_cap" smallint DEFAULT 40 NOT NULL,
	"sr_debt_threshold" smallint DEFAULT 15 NOT NULL,
	"theme" text DEFAULT 'dark' NOT NULL,
	CONSTRAINT "settings_user_id_key" UNIQUE("user_id"),
	CONSTRAINT "settings_daily_review_cap_check" CHECK ("settings"."daily_review_cap" between 10 and 100),
	CONSTRAINT "settings_sr_debt_threshold_check" CHECK ("settings"."sr_debt_threshold" >= 0)
);
--> statement-breakpoint
CREATE TABLE "subjects" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid DEFAULT auth.uid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"name" text NOT NULL,
	"category" "subject_category" NOT NULL,
	"exam_question_count" smallint NOT NULL,
	"color" text NOT NULL,
	"sort_order" smallint NOT NULL,
	CONSTRAINT "subjects_user_id_name_key" UNIQUE("user_id","name"),
	CONSTRAINT "subjects_exam_question_count_check" CHECK ("subjects"."exam_question_count" > 0)
);
--> statement-breakpoint
CREATE TABLE "topics" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid DEFAULT auth.uid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"subject_id" uuid NOT NULL,
	"name" text NOT NULL,
	"sort_order" smallint NOT NULL,
	"is_completed" boolean DEFAULT false NOT NULL,
	"mastery_score" smallint DEFAULT 0 NOT NULL,
	"mastery_components" jsonb,
	CONSTRAINT "topics_subject_id_name_key" UNIQUE("subject_id","name"),
	CONSTRAINT "topics_mastery_score_check" CHECK ("topics"."mastery_score" between 0 and 100)
);
--> statement-breakpoint
CREATE TABLE "program_days" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid DEFAULT auth.uid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"date" date DEFAULT app_today() NOT NULL,
	"day_number" smallint NOT NULL,
	"phase" "program_phase" NOT NULL,
	"is_buffer" boolean DEFAULT false NOT NULL,
	"is_exam_day" boolean DEFAULT false NOT NULL,
	"is_rest_day" boolean DEFAULT false NOT NULL,
	"note" text,
	"edited_at" timestamp with time zone,
	"edit_note" text,
	"closed_at" timestamp with time zone,
	CONSTRAINT "program_days_user_id_date_key" UNIQUE("user_id","date"),
	CONSTRAINT "program_days_day_number_check" CHECK ("program_days"."day_number" between 1 and 82)
);
--> statement-breakpoint
CREATE TABLE "tasks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid DEFAULT auth.uid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"program_day_id" uuid NOT NULL,
	"subject_id" uuid,
	"topic_id" uuid,
	"type" "task_type" NOT NULL,
	"title" text NOT NULL,
	"target_questions" smallint,
	"status" "task_status" DEFAULT 'bekliyor' NOT NULL,
	"carried_from_task_id" uuid,
	"carry_count" smallint DEFAULT 0 NOT NULL,
	"sort_order" smallint NOT NULL,
	"completed_at" timestamp with time zone,
	"cancel_note" text,
	CONSTRAINT "tasks_target_questions_check" CHECK ("tasks"."target_questions" >= 0),
	CONSTRAINT "tasks_carry_count_check" CHECK ("tasks"."carry_count" <= 2),
	CONSTRAINT "tasks_cancel_note_required_check" CHECK (("tasks"."status" <> 'iptal') OR ("tasks"."cancel_note" is not null))
);
--> statement-breakpoint
CREATE TABLE "study_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid DEFAULT auth.uid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"date" date DEFAULT app_today() NOT NULL,
	"subject_id" uuid NOT NULL,
	"topic_id" uuid,
	"task_id" uuid,
	"question_count" smallint NOT NULL,
	"correct" smallint DEFAULT 0 NOT NULL,
	"wrong" smallint DEFAULT 0 NOT NULL,
	"blank" smallint DEFAULT 0 NOT NULL,
	"duration_min" smallint,
	"source" text,
	"note" text,
	CONSTRAINT "study_sessions_question_count_check" CHECK ("study_sessions"."question_count" >= 0),
	CONSTRAINT "study_sessions_correct_check" CHECK ("study_sessions"."correct" >= 0),
	CONSTRAINT "study_sessions_wrong_check" CHECK ("study_sessions"."wrong" >= 0),
	CONSTRAINT "study_sessions_blank_check" CHECK ("study_sessions"."blank" >= 0),
	CONSTRAINT "study_sessions_duration_min_check" CHECK ("study_sessions"."duration_min" >= 0),
	CONSTRAINT "study_sessions_sum_check" CHECK ("study_sessions"."correct" + "study_sessions"."wrong" + "study_sessions"."blank" = "study_sessions"."question_count")
);
--> statement-breakpoint
CREATE TABLE "wrong_answers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid DEFAULT auth.uid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"subject_id" uuid NOT NULL,
	"topic_id" uuid NOT NULL,
	"photo_path" text,
	"source" text,
	"difficulty" "difficulty" DEFAULT 'orta' NOT NULL,
	"mistake_reason" text NOT NULL,
	"correct_reasoning" text NOT NULL,
	"tags" text[] DEFAULT '{}'::text[] NOT NULL,
	"status" "wa_status" DEFAULT 'acik' NOT NULL,
	"consecutive_correct" smallint DEFAULT 0 NOT NULL,
	"exam_id" uuid,
	CONSTRAINT "wrong_answers_mistake_reason_check" CHECK (mistake_reason in ('bilgi_eksigi', 'dikkat_hatasi', 'yorum_hatasi', 'islem_hatasi', 'sure_baskisi', 'isaretleme_hatasi'))
);
--> statement-breakpoint
CREATE TABLE "sr_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid DEFAULT auth.uid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ref_type" "sr_ref_type" NOT NULL,
	"topic_id" uuid,
	"wrong_answer_id" uuid,
	"current_step" smallint DEFAULT 1 NOT NULL,
	"next_review_date" date NOT NULL,
	"status" "sr_status" DEFAULT 'aktif' NOT NULL,
	"lapse_count" smallint DEFAULT 0 NOT NULL,
	CONSTRAINT "sr_items_wrong_answer_id_unique" UNIQUE("wrong_answer_id"),
	CONSTRAINT "sr_items_current_step_check" CHECK ("sr_items"."current_step" in (1, 3, 7, 14, 30)),
	CONSTRAINT "sr_items_ref_xor_check" CHECK (("sr_items"."ref_type" = 'konu' AND "sr_items"."topic_id" is not null AND "sr_items"."wrong_answer_id" is null)
          OR ("sr_items"."ref_type" = 'yanlis' AND "sr_items"."wrong_answer_id" is not null AND "sr_items"."topic_id" is null))
);
--> statement-breakpoint
CREATE TABLE "sr_reviews" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid DEFAULT auth.uid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"sr_item_id" uuid NOT NULL,
	"reviewed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"result" "review_result" NOT NULL,
	"step_before" smallint NOT NULL,
	"step_after" smallint NOT NULL
);
--> statement-breakpoint
CREATE TABLE "exams" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid DEFAULT auth.uid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"date" date DEFAULT app_today() NOT NULL,
	"name" text NOT NULL,
	"publisher" text,
	"type" "exam_type" NOT NULL,
	"duration_min" smallint,
	"total_questions" smallint NOT NULL,
	"note" text,
	CONSTRAINT "exams_duration_min_check" CHECK ("exams"."duration_min" > 0)
);
--> statement-breakpoint
CREATE TABLE "exam_subject_results" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid DEFAULT auth.uid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"exam_id" uuid NOT NULL,
	"subject_id" uuid NOT NULL,
	"correct" smallint NOT NULL,
	"wrong" smallint NOT NULL,
	"blank" smallint NOT NULL,
	"net" numeric(5, 2) GENERATED ALWAYS AS ((correct - (wrong / 4.0))) STORED,
	CONSTRAINT "exam_subject_results_exam_id_subject_id_key" UNIQUE("exam_id","subject_id"),
	CONSTRAINT "exam_subject_results_correct_check" CHECK ("exam_subject_results"."correct" >= 0),
	CONSTRAINT "exam_subject_results_wrong_check" CHECK ("exam_subject_results"."wrong" >= 0),
	CONSTRAINT "exam_subject_results_blank_check" CHECK ("exam_subject_results"."blank" >= 0)
);
--> statement-breakpoint
CREATE TABLE "exam_topic_results" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid DEFAULT auth.uid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"exam_id" uuid NOT NULL,
	"topic_id" uuid NOT NULL,
	"correct_count" smallint DEFAULT 0 NOT NULL,
	"wrong_count" smallint DEFAULT 0 NOT NULL,
	"blank_count" smallint DEFAULT 0 NOT NULL,
	CONSTRAINT "exam_topic_results_exam_id_topic_id_key" UNIQUE("exam_id","topic_id"),
	CONSTRAINT "exam_topic_results_correct_count_check" CHECK ("exam_topic_results"."correct_count" >= 0),
	CONSTRAINT "exam_topic_results_wrong_count_check" CHECK ("exam_topic_results"."wrong_count" >= 0),
	CONSTRAINT "exam_topic_results_blank_count_check" CHECK ("exam_topic_results"."blank_count" >= 0)
);
--> statement-breakpoint
CREATE TABLE "insights" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid DEFAULT auth.uid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"type" text NOT NULL,
	"severity" "insight_severity" NOT NULL,
	"title" text NOT NULL,
	"body" text NOT NULL,
	"subject_id" uuid,
	"topic_id" uuid,
	"status" "insight_status" DEFAULT 'aktif' NOT NULL,
	"rule_key" text NOT NULL,
	"dedupe_key" text NOT NULL,
	CONSTRAINT "insights_user_id_dedupe_key_key" UNIQUE("user_id","dedupe_key"),
	CONSTRAINT "insights_type_check" CHECK (type in ('zayif_konu', 'dusus_trendi', 'yukselis_trendi', 'tekrar_birikimi', 'davranissal', 'sure_yonetimi', 'agirlik_sapmasi', 'devir_tikanmasi'))
);
--> statement-breakpoint
CREATE TABLE "daily_metrics" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid DEFAULT auth.uid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"date" date NOT NULL,
	"total_questions" smallint DEFAULT 0 NOT NULL,
	"total_correct" smallint DEFAULT 0 NOT NULL,
	"total_wrong" smallint DEFAULT 0 NOT NULL,
	"total_blank" smallint DEFAULT 0 NOT NULL,
	"per_subject" jsonb NOT NULL,
	"study_minutes" smallint DEFAULT 0 NOT NULL,
	"tasks_total" smallint DEFAULT 0 NOT NULL,
	"tasks_completed" smallint DEFAULT 0 NOT NULL,
	"tasks_carried" smallint DEFAULT 0 NOT NULL,
	"reviews_due" smallint DEFAULT 0 NOT NULL,
	"reviews_done" smallint DEFAULT 0 NOT NULL,
	"is_neutral_day" boolean DEFAULT false NOT NULL,
	"discipline_score" smallint,
	"streak" smallint NOT NULL,
	CONSTRAINT "daily_metrics_user_id_date_key" UNIQUE("user_id","date"),
	CONSTRAINT "daily_metrics_discipline_score_check" CHECK ("daily_metrics"."discipline_score" between 0 and 100)
);
--> statement-breakpoint
ALTER TABLE "topics" ADD CONSTRAINT "topics_subject_id_subjects_id_fk" FOREIGN KEY ("subject_id") REFERENCES "public"."subjects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_program_day_id_program_days_id_fk" FOREIGN KEY ("program_day_id") REFERENCES "public"."program_days"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_subject_id_subjects_id_fk" FOREIGN KEY ("subject_id") REFERENCES "public"."subjects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_topic_id_topics_id_fk" FOREIGN KEY ("topic_id") REFERENCES "public"."topics"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_carried_from_task_id_tasks_id_fk" FOREIGN KEY ("carried_from_task_id") REFERENCES "public"."tasks"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "study_sessions" ADD CONSTRAINT "study_sessions_subject_id_subjects_id_fk" FOREIGN KEY ("subject_id") REFERENCES "public"."subjects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "study_sessions" ADD CONSTRAINT "study_sessions_topic_id_topics_id_fk" FOREIGN KEY ("topic_id") REFERENCES "public"."topics"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "study_sessions" ADD CONSTRAINT "study_sessions_task_id_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "public"."tasks"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wrong_answers" ADD CONSTRAINT "wrong_answers_subject_id_subjects_id_fk" FOREIGN KEY ("subject_id") REFERENCES "public"."subjects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wrong_answers" ADD CONSTRAINT "wrong_answers_topic_id_topics_id_fk" FOREIGN KEY ("topic_id") REFERENCES "public"."topics"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wrong_answers" ADD CONSTRAINT "wrong_answers_exam_id_exams_id_fk" FOREIGN KEY ("exam_id") REFERENCES "public"."exams"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sr_items" ADD CONSTRAINT "sr_items_topic_id_topics_id_fk" FOREIGN KEY ("topic_id") REFERENCES "public"."topics"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sr_items" ADD CONSTRAINT "sr_items_wrong_answer_id_wrong_answers_id_fk" FOREIGN KEY ("wrong_answer_id") REFERENCES "public"."wrong_answers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sr_reviews" ADD CONSTRAINT "sr_reviews_sr_item_id_sr_items_id_fk" FOREIGN KEY ("sr_item_id") REFERENCES "public"."sr_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exam_subject_results" ADD CONSTRAINT "exam_subject_results_exam_id_exams_id_fk" FOREIGN KEY ("exam_id") REFERENCES "public"."exams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exam_subject_results" ADD CONSTRAINT "exam_subject_results_subject_id_subjects_id_fk" FOREIGN KEY ("subject_id") REFERENCES "public"."subjects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exam_topic_results" ADD CONSTRAINT "exam_topic_results_exam_id_exams_id_fk" FOREIGN KEY ("exam_id") REFERENCES "public"."exams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exam_topic_results" ADD CONSTRAINT "exam_topic_results_topic_id_topics_id_fk" FOREIGN KEY ("topic_id") REFERENCES "public"."topics"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "insights" ADD CONSTRAINT "insights_subject_id_subjects_id_fk" FOREIGN KEY ("subject_id") REFERENCES "public"."subjects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "insights" ADD CONSTRAINT "insights_topic_id_topics_id_fk" FOREIGN KEY ("topic_id") REFERENCES "public"."topics"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "tasks_carry_uniqueness" ON "tasks" USING btree ("user_id","carried_from_task_id","program_day_id") WHERE "tasks"."carried_from_task_id" is not null;--> statement-breakpoint
CREATE INDEX "tasks_program_day_status_idx" ON "tasks" USING btree ("program_day_id","status");--> statement-breakpoint
CREATE INDEX "study_sessions_user_date_idx" ON "study_sessions" USING btree ("user_id","date");--> statement-breakpoint
CREATE INDEX "study_sessions_subject_date_idx" ON "study_sessions" USING btree ("subject_id","date");--> statement-breakpoint
CREATE INDEX "study_sessions_task_id_idx" ON "study_sessions" USING btree ("task_id");--> statement-breakpoint
CREATE INDEX "wrong_answers_user_status_idx" ON "wrong_answers" USING btree ("user_id","status") WHERE "wrong_answers"."status" = 'acik';--> statement-breakpoint
CREATE UNIQUE INDEX "sr_items_active_topic_uniqueness" ON "sr_items" USING btree ("user_id","topic_id") WHERE "sr_items"."ref_type" = 'konu' AND "sr_items"."status" = 'aktif';--> statement-breakpoint
CREATE INDEX "sr_items_user_next_review_idx" ON "sr_items" USING btree ("user_id","next_review_date") WHERE "sr_items"."status" = 'aktif';--> statement-breakpoint
CREATE INDEX "exams_user_date_idx" ON "exams" USING btree ("user_id","date");--> statement-breakpoint
CREATE INDEX "insights_user_status_created_idx" ON "insights" USING btree ("user_id","status","created_at" DESC NULLS LAST);
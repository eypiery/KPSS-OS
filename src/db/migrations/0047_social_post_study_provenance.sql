ALTER TABLE "social_posts" ADD COLUMN "subject_id" uuid;--> statement-breakpoint
ALTER TABLE "social_posts" ADD COLUMN "topic_id" uuid;--> statement-breakpoint
ALTER TABLE "social_posts" ADD CONSTRAINT "social_posts_subject_id_subjects_id_fk" FOREIGN KEY ("subject_id") REFERENCES "public"."subjects"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "social_posts" ADD CONSTRAINT "social_posts_topic_id_topics_id_fk" FOREIGN KEY ("topic_id") REFERENCES "public"."topics"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "social_posts_subject_created_idx" ON "social_posts" USING btree ("subject_id","created_at","id") WHERE "social_posts"."subject_id" is not null;--> statement-breakpoint
CREATE INDEX "social_posts_topic_created_idx" ON "social_posts" USING btree ("topic_id","created_at","id") WHERE "social_posts"."topic_id" is not null;--> statement-breakpoint
ALTER TABLE "social_posts" ADD CONSTRAINT "social_posts_subject_topic_projection_check" CHECK (
        case post_type
          when 'manual' then subject_id is null and topic_id is null
          when 'exam_result' then subject_id is null and topic_id is null
          when 'streak' then subject_id is null and topic_id is null
          else true
        end
      );
--> statement-breakpoint

-- SOCIAL-S11A §5 — güvenli backfill. YALNIZCA hâlâ mevcut/kanıtlanabilir
-- ilişkisel kaynak (`study_session_id`/`topic_progress_id`, sahiplik-FK'li,
-- SOCIAL-S2 migration 0039) üzerinden JOIN edilir — `verified_snapshot`
-- JSONB'si HİÇ decode EDİLMEZ (§5 "do not decode verified_snapshot JSONB to
-- determine relational provenance if the source relationship exists"). Bir
-- kaynak satırı SONRADAN silinmişse (`ON DELETE SET NULL` ile `study_session_id`/
-- `topic_progress_id` zaten NULL'a düşmüştür), bu JOIN'ler doğal olarak HİÇ
-- eşleşmez ve o satır NULL kalır — "rows that cannot be proven: leave NULL"
-- (§5) ekstra bir WHERE/guard GEREKMEDEN, salt JOIN semantiğiyle sağlanır.
-- `manual`/`exam_result`/`streak` post'ları için backfill YOK (§1 audit:
-- kanıtlanmış bir ilişkisel kaynak yok, zaten NULL default'ta kalırlar).
update "public"."social_posts" sp
set subject_id = ss.subject_id, topic_id = ss.topic_id
from "public"."study_sessions" ss
where sp.post_type = 'study_session'
  and sp.study_session_id = ss.id
  and sp.user_id = ss.user_id;
--> statement-breakpoint

update "public"."social_posts" sp
set subject_id = t.subject_id, topic_id = utp.topic_id
from "public"."user_topic_progress" utp
join "public"."topics" t on t.id = utp.topic_id
where sp.post_type = 'topic_completed'
  and sp.topic_progress_id = utp.id
  and sp.user_id = utp.user_id;
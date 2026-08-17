-- P1-G Exit Gate #1 — "Account Deletion & Referential Integrity Hardening"
-- (kayıt: memory/project_p1-exit-gate-referential-integrity.md). 3 turluk
-- read-only audit'in (ownership graph, live orphan/mismatch precheck, test
-- fixture hardening — commit dcfb679, canlı orphan cleanup) sonucu.
--
-- İKİ bağımsız sertleştirme, aynı migration'da:
--
-- 1) 11 ROOT user-owned tabloya doğrudan `user_id → auth.users(id) ON
--    DELETE CASCADE`. `exam_subject_results`/`exam_topic_results`/
--    `sr_reviews` BİLEREK doğrudan FK almıyor — zaten canlı CASCADE
--    zincirleriyle (→exams / →sr_items) miras yoluyla temizlenecekler
--    (duplicate FK gereksiz). `profiles` zaten migration 0022'de bu FK'ye
--    sahip, burada tekrarlanmıyor.
--
-- 2) 8 parent-child ilişkisi tek-kolonlu FK'den composite ownership FK'ye
--    (`(child_id, user_id) → parent(id, user_id)`) geçiyor — audit'te
--    kanıtlanan gerçek gedik: RLS yalnızca YAZILAN satırın kendi user_id'sini
--    kontrol eder, REFERANS EDİLEN satırın sahibini değil; en az bir üretim
--    yolu (createStudySessionCore → taskId) bunu doğrulamadan yazıyordu. Bu
--    artık DB seviyesinde yapısal olarak imkânsız. ON DELETE davranışları
--    (NO ACTION kalan 5, CASCADE kalan 3) BİREBİR korunuyor — yalnızca
--    ownership eşleşmesi eklendi, domain lifecycle semantiği değişmedi.
--
-- Statement sırası KASITLI ve dependency-safe: composite FK'ler
-- referans ettiği UNIQUE(id, user_id) kısıtından SONRA eklenmek zorunda
-- (Postgres, referans edilen kolon kümesinde unique/PK kısıtı olmadan
-- composite FK oluşturmayı reddeder) — drizzle-kit'in ürettiği ham sıra bunu
-- ihlal ediyordu (composite FK ADD'leri UNIQUE ADD'lerden ÖNCE geliyordu);
-- burada elle yeniden sıralandı: DROP → UNIQUE → doğrudan auth FK →
-- composite FK.

-- 1) Eski tek-kolonlu FK'leri kaldır (composite'e geçecek 8 ilişki).
ALTER TABLE "tasks" DROP CONSTRAINT "tasks_program_day_id_program_days_id_fk";
--> statement-breakpoint
ALTER TABLE "tasks" DROP CONSTRAINT "tasks_carried_from_task_id_tasks_id_fk";
--> statement-breakpoint
ALTER TABLE "study_sessions" DROP CONSTRAINT "study_sessions_task_id_tasks_id_fk";
--> statement-breakpoint
ALTER TABLE "wrong_answers" DROP CONSTRAINT "wrong_answers_exam_id_exams_id_fk";
--> statement-breakpoint
ALTER TABLE "sr_items" DROP CONSTRAINT "sr_items_wrong_answer_id_wrong_answers_id_fk";
--> statement-breakpoint
ALTER TABLE "sr_reviews" DROP CONSTRAINT "sr_reviews_sr_item_id_sr_items_id_fk";
--> statement-breakpoint
ALTER TABLE "exam_subject_results" DROP CONSTRAINT "exam_subject_results_exam_id_exams_id_fk";
--> statement-breakpoint
ALTER TABLE "exam_topic_results" DROP CONSTRAINT "exam_topic_results_exam_id_exams_id_fk";
--> statement-breakpoint

-- 2) Composite ownership FK hedefleri için UNIQUE(id, user_id) — bir sonraki
-- bloktaki composite FK'lerden ÖNCE gelmek ZORUNDA (bkz. dosya başı notu).
ALTER TABLE "program_days" ADD CONSTRAINT "program_days_id_user_id_key" UNIQUE("id","user_id");
--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_id_user_id_key" UNIQUE("id","user_id");
--> statement-breakpoint
ALTER TABLE "wrong_answers" ADD CONSTRAINT "wrong_answers_id_user_id_key" UNIQUE("id","user_id");
--> statement-breakpoint
ALTER TABLE "sr_items" ADD CONSTRAINT "sr_items_id_user_id_key" UNIQUE("id","user_id");
--> statement-breakpoint
ALTER TABLE "exams" ADD CONSTRAINT "exams_id_user_id_key" UNIQUE("id","user_id");
--> statement-breakpoint

-- 3) 11 ROOT tabloya doğrudan auth.users(id) ON DELETE CASCADE.
ALTER TABLE "settings" ADD CONSTRAINT "settings_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "user_topic_progress" ADD CONSTRAINT "user_topic_progress_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "program_days" ADD CONSTRAINT "program_days_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "study_sessions" ADD CONSTRAINT "study_sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "wrong_answers" ADD CONSTRAINT "wrong_answers_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "sr_items" ADD CONSTRAINT "sr_items_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "exams" ADD CONSTRAINT "exams_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "insights" ADD CONSTRAINT "insights_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "daily_metrics" ADD CONSTRAINT "daily_metrics_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "workbook_cards" ADD CONSTRAINT "workbook_cards_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint

-- 4) Composite ownership FK'ler — ON DELETE davranışı 1. bloktaki (drop
-- edilen) eski FK'lerle BİREBİR aynı (NO ACTION kalan 5, CASCADE kalan 3).
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_program_day_id_user_id_fk" FOREIGN KEY ("program_day_id","user_id") REFERENCES "public"."program_days"("id","user_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_carried_from_task_id_user_id_fk" FOREIGN KEY ("carried_from_task_id","user_id") REFERENCES "public"."tasks"("id","user_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "study_sessions" ADD CONSTRAINT "study_sessions_task_id_user_id_fk" FOREIGN KEY ("task_id","user_id") REFERENCES "public"."tasks"("id","user_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "wrong_answers" ADD CONSTRAINT "wrong_answers_exam_id_user_id_fk" FOREIGN KEY ("exam_id","user_id") REFERENCES "public"."exams"("id","user_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "sr_items" ADD CONSTRAINT "sr_items_wrong_answer_id_user_id_fk" FOREIGN KEY ("wrong_answer_id","user_id") REFERENCES "public"."wrong_answers"("id","user_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "sr_reviews" ADD CONSTRAINT "sr_reviews_sr_item_id_user_id_fk" FOREIGN KEY ("sr_item_id","user_id") REFERENCES "public"."sr_items"("id","user_id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "exam_subject_results" ADD CONSTRAINT "exam_subject_results_exam_id_user_id_fk" FOREIGN KEY ("exam_id","user_id") REFERENCES "public"."exams"("id","user_id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "exam_topic_results" ADD CONSTRAINT "exam_topic_results_exam_id_user_id_fk" FOREIGN KEY ("exam_id","user_id") REFERENCES "public"."exams"("id","user_id") ON DELETE cascade ON UPDATE no action;

-- P1-G Exit Gate #3 — "Refresh Fan-Out Scaling". İki turluk read-only
-- design/correction audit'in sonucu (bkz. memory). Nightly cron'un
-- `refreshUserState` fan-out'u bugüne kadar backlog'tan bağımsız, `settings`
-- tablosundaki TÜM kullanıcılar üzerinde sınırsız/sırasız (`SELECT DISTINCT
-- user_id FROM settings`, WHERE/LIMIT/ORDER BY yok) dönüyordu — N arttıkça
-- `maxDuration=60`'ı aşma riski, Phase1_Multiuser_Migration_Plan.md Risk
-- Register R3'te zaten "Orta, gecikme — veri kaybı değil" olarak kabul
-- edilmiş bir riskti. Bu migration, o riski bounded/fair/idempotent bir
-- Postgres-native scheduler'a çeviren state + index'leri ekler (kod
-- değişikliği ayrı commit'te, `application/cron.ts`).
--
-- 0025-0029'a DOKUNULMADI. Backfill YOK — mevcut kullanıcılar bilerek
-- last_refresh_date=NULL/last_refresh_attempt_at=NULL kalır (final audit
-- "Backfill" — sahte geçmiş scheduler state üretme, "hiç servis edilmemiş"
-- olarak adil rotasyona doğal şekilde girsinler).
ALTER TABLE "settings" ADD COLUMN "last_refresh_date" date;--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "last_refresh_attempt_at" timestamp with time zone;--> statement-breakpoint

-- mastery dirty — GLOBAL aggregate discovery için partial index (final audit
-- "Mastery Cheap Eligibility" karar revizyonu: sorgu şekli correlated
-- EXISTS'ten BAĞIMSIZ `SELECT DISTINCT ... WHERE mastery_calculated_at IS
-- NULL`'e döndüğünden artık gerekli — mevcut (user_id, topic_id) unique
-- index bu şekle uymuyordu).
CREATE INDEX "user_topic_progress_dirty_idx" ON "user_topic_progress" USING btree ("user_id") WHERE "user_topic_progress"."mastery_calculated_at" is null;--> statement-breakpoint

-- SR due — GLOBAL aggregate discovery için next_review_date-leading partial
-- index (final audit "SR Global Index Shape" — B-tree leading-column
-- semantiğinden kanıtlandı, canlı tek-kullanıcı EXPLAIN scale proof olarak
-- KULLANILMADI). Mevcut sr_items_user_next_review_idx (user_id leading)
-- correlated per-user sorgular (stepSrDebtBuffer/R4) için KORUNUYOR, İKİSİ
-- de gerekli.
CREATE INDEX "sr_items_due_date_idx" ON "sr_items" USING btree ("next_review_date","user_id") WHERE "sr_items"."status" = 'aktif';--> statement-breakpoint

-- Scheduler fairness — settings. Bu index Drizzle'ın `index()` builder'ıyla
-- İFADE EDİLEMEZ (bu drizzle-orm sürümünde IndexConfig ne `INCLUDE` ne
-- per-column `NULLS FIRST` destekler — node_modules/drizzle-orm/pg-core/
-- indexes.d.ts'te doğrulandı) — bu yüzden `schema/settings.ts`'te
-- TEMSİL EDİLMEZ, yalnızca bu migration'da var (0028'in trigger/fonksiyon
-- DDL'leri için zaten kurulu aynı, önceden kabul edilmiş desen). Leading
-- kolon BİLEREK last_refresh_attempt_at (last_refresh_date DEĞİL): hem
-- `priority_selected` (yalnız ORDER BY last_refresh_attempt_at) hem
-- `remaining` (WHERE last_refresh_date + AYNI ORDER BY last_refresh_
-- attempt_at) seçim CTE'lerinin ikisi de last_refresh_attempt_at'te
-- İÇİNDE-SIRALI bir taramaya ihtiyaç duyuyor — last_refresh_date leading
-- olsaydı (final audit'in ÖNCEKİ, YANLIŞ önerisi) o kolon bir ARALIK
-- filtresi olduğundan ikinci kolon aralık İÇİNDE global sıralı olmazdı, ayrı
-- bir sort adımı gerekirdi. last_refresh_date INCLUDE kolonu olarak eklenir
-- — `remaining` CTE'nin WHERE filtresi heap fetch OLMADAN index-only
-- değerlendirilir, LIMIT K-P'ye ulaşınca tarama erken durur.
CREATE INDEX "settings_refresh_fairness_idx" ON "settings"
  USING btree ("last_refresh_attempt_at" ASC NULLS FIRST, "user_id" ASC)
  INCLUDE ("last_refresh_date");
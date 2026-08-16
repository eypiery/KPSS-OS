-- P1-B adım 7 (Phase1_Multiuser_Migration_Plan.md §6, Migration B) —
-- DESTRUCTIVE. Yalnızca 0016-0018 uygulanıp application katmanı
-- user_topic_progress'e geçtikten SONRA çalıştırılmalıdır (bkz. P1-B
-- raporu "Migration" bölümü — bu sprintte hepsi aynı koordineli oturumda
-- uygulanmıştır, gerçek prod trafiği henüz yok).
-- RLS politikası ÖNCE düşürülmeli — `owner_all`, `user_id` kolonuna
-- bağımlı (`using (user_id = auth.uid())`); kolon politikadan önce
-- düşürülürse Postgres "other objects depend on it" hatası verir.
drop policy "owner_all" on "topics";
--> statement-breakpoint
alter table "topics" drop constraint "topics_mastery_score_check";
--> statement-breakpoint
alter table "topics" drop column "user_id";
--> statement-breakpoint
alter table "topics" drop column "is_completed";
--> statement-breakpoint
alter table "topics" drop column "mastery_score";
--> statement-breakpoint
alter table "topics" drop column "mastery_components";
--> statement-breakpoint
-- RLS: owner_all → herkese-açık-okuma. Yazma (INSERT/UPDATE/DELETE) için
-- HİÇBİR politika tanımlanmaz — RLS etkinken politikasız işlem varsayılan
-- olarak reddedilir; yalnızca service-role (migration/seed, RLS bypass)
-- global katalogu değiştirebilir (Phase1 plan §7).
create policy "read_all_authenticated" on "topics"
  for select to authenticated using (true);

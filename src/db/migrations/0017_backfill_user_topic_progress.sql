-- P1-B adım 3 (Phase1_Multiuser_Migration_Plan.md §6, Migration A backfill) —
-- `topics`'in henüz DEĞİŞMEMİŞ user-specific kolonlarından (user_id,
-- is_completed, mastery_score, mastery_components) `user_topic_progress`'e
-- kopyalama. `topics` satırları henüz SİLİNMEDİ — bu migration saf ekleme.
insert into "user_topic_progress" (user_id, topic_id, is_completed, mastery_score, mastery_components, created_at, updated_at)
select user_id, id, is_completed, mastery_score, mastery_components, created_at, updated_at
from "topics";
--> statement-breakpoint
-- Doğrulama (P1-B §9 "Backfill Verification") — sayı/veri uyuşmazlığında
-- migration'ın kendi transaction'ı geri alınır (drizzle-orm migrator her
-- dosyayı kendi transaction'ında uygular).
do $$
declare
  topics_count int;
  progress_count int;
  mismatched_completed int;
  mismatched_mastery int;
  orphan_count int;
begin
  select count(*) into topics_count from "topics";
  select count(*) into progress_count from "user_topic_progress";
  if topics_count <> progress_count then
    raise exception 'Backfill doğrulama hatası: topics satır sayısı (%) != user_topic_progress satır sayısı (%)', topics_count, progress_count;
  end if;

  select count(*) into mismatched_completed
  from "topics" t
  join "user_topic_progress" utp on utp.topic_id = t.id and utp.user_id = t.user_id
  where t.is_completed is distinct from utp.is_completed;
  if mismatched_completed > 0 then
    raise exception 'Backfill doğrulama hatası: % satırda is_completed uyuşmuyor', mismatched_completed;
  end if;

  select count(*) into mismatched_mastery
  from "topics" t
  join "user_topic_progress" utp on utp.topic_id = t.id and utp.user_id = t.user_id
  where t.mastery_score is distinct from utp.mastery_score;
  if mismatched_mastery > 0 then
    raise exception 'Backfill doğrulama hatası: % satırda mastery_score uyuşmuyor', mismatched_mastery;
  end if;

  select count(*) into orphan_count
  from "user_topic_progress" utp
  left join "topics" t on t.id = utp.topic_id
  where t.id is null;
  if orphan_count > 0 then
    raise exception 'Backfill doğrulama hatası: % orphan user_topic_progress satırı (topics''te karşılığı yok)', orphan_count;
  end if;

  raise notice 'Backfill doğrulandı: % satır, sayı/completion/mastery/orphan kontrolü geçti.', progress_count;
end $$;

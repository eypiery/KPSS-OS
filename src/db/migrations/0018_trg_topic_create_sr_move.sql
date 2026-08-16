-- P1-B adım 4 (Phase1_Multiuser_Migration_Plan.md §6, Bölüm 5 F11) —
-- `trg_topic_create_sr` artık global `topics` değil, kullanıcıya özel
-- `user_topic_progress` üzerinde çalışır. Invariant korunur: bir
-- kullanıcının `is_completed` false→true geçişi YALNIZCA o kullanıcı için
-- bir SR maddesi açar; global `topics` satırına dokunulmaz; aynı
-- (user_id, topic_id) için aktif madde zaten varsa tekrar oluşturmaz
-- (idempotent — orijinal 0005 migration'ıyla birebir aynı NOT EXISTS deseni).
--
-- ÖNEMLİ FARK (0005'ten): `user_topic_progress` satırları LAZY CREATE
-- edilir (Phase1 plan §14 — yeni kullanıcı için 104 satır önceden
-- oluşturulmaz). Bu yüzden bir konunun İLK tamamlanması çoğu zaman bir
-- INSERT'tir (var olmayan satır `is_completed=true` ile doğrudan eklenir),
-- var olan bir satının tekrar tamamlanması ise bir UPDATE'tir. Trigger her
-- iki durumu da kapsamalıdır — yalnızca `after update` yeterli DEĞİLDİR
-- (bir INSERT hiçbir zaman UPDATE trigger'ını tetiklemez).
drop trigger "trg_topic_create_sr" on "topics";
--> statement-breakpoint
create or replace function trg_topic_create_sr()
returns trigger
language plpgsql
as $$
begin
  if new.is_completed = true and (tg_op = 'INSERT' or old.is_completed = false) then
    insert into "sr_items" (user_id, ref_type, topic_id, current_step, next_review_date, status)
    select new.user_id, 'konu', new.topic_id, 1, app_today() + 1, 'aktif'
    where not exists (
      select 1 from "sr_items"
      where user_id = new.user_id
        and topic_id = new.topic_id
        and ref_type = 'konu'
        and status = 'aktif'
    );
  end if;
  return new;
end;
$$;
--> statement-breakpoint
create trigger trg_topic_create_sr after insert or update on "user_topic_progress"
  for each row execute function trg_topic_create_sr();

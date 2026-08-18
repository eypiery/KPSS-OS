-- P1-G Exit Gate #2 — forward-fix. Checkpoint audit'i kanıtladı: `study_
-- sessions.user_id`/`sr_items.user_id` DB seviyesinde immutable DEĞİL
-- (hiçbir trigger/check constraint bunu engellemiyor — yalnızca RLS,
-- yalnızca `authenticated` rolü için, service-role/import yolları için
-- DEĞİL). 0028'in UPDATE trigger'ları `new.user_id`'nin `old.user_id` ile
-- AYNI olduğunu VARSAYIYORDU (yalnızca `topic_id` karşılaştırıyordu) — bu
-- bir DB correctness invariant'ı için yetersiz bir varsayım, application
-- convention'a güvenilmez. Bu migration YALNIZCA iki mevcut fonksiyonun
-- gövdesini düzeltir — trigger attachment'ları zaten var, DROP/CREATE
-- edilmiyor. Owner (postgres), SECURITY DEFINER, boş search_path ve ACL
-- (0028'in REVOKE'u) CREATE OR REPLACE ile korunuyor.
--
-- 0025/0026/0027/0028'e DOKUNULMADI.

CREATE OR REPLACE FUNCTION public.trg_ss_invalidate_mastery_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
begin
  perform public.invalidate_topic_mastery(old.user_id, old.topic_id);
  if old.user_id is distinct from new.user_id or old.topic_id is distinct from new.topic_id then
    perform public.invalidate_topic_mastery(new.user_id, new.topic_id);
  end if;
  return new;
end;
$$;
--> statement-breakpoint

CREATE OR REPLACE FUNCTION public.trg_sr_items_invalidate_mastery_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
begin
  if old.ref_type = 'konu' then
    perform public.invalidate_topic_mastery(old.user_id, old.topic_id);
  end if;
  if new.ref_type = 'konu' and (
    old.ref_type <> 'konu'
    or old.user_id is distinct from new.user_id
    or old.topic_id is distinct from new.topic_id
  ) then
    perform public.invalidate_topic_mastery(new.user_id, new.topic_id);
  end if;
  return new;
end;
$$;

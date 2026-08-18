-- P1-G Exit Gate #2 — "Cron Concurrency Hardening", mastery/snapshot/SR-debt
-- correctness kısmı. 4 turluk read-only tasarım audit'inin sonucu (bkz.
-- memory). Üç bağımsız düzeltme, aynı migration'da:
--
-- 1) `mastery_input_version` — `mastery_calculated_at` (yalnızca NULL/NOT-
--    NULL "dirty" bayrağı + metadata) TEK BAŞINA optimistic-concurrency
--    versiyonu olarak YETERSİZ (NULL→NULL: iki AYRI invalidation olayı ayırt
--    edilemez). Bu monoton sayaç yalnızca INPUT mutasyonları tarafından
--    artırılır (mastery writer ASLA artırmaz) — stale mastery yazımını
--    `WHERE mastery_input_version = <okunan değer>` ile reddeder.
--
-- 2) `invalidate_topic_mastery(user_id, topic_id)` — TEK reusable, SECURITY
--    DEFINER helper. `study_sessions`/`sr_items(ref_type='konu')` INSERT/
--    UPDATE/DELETE trigger'larının HEPSİ bunu çağırır (aynı guard/upsert
--    mantığını 6 yerde tekrarlamak yerine). Account-delete cascade guard
--    (`IF NOT EXISTS(auth.users WHERE id=p_user_id) THEN RETURN`) canlıda
--    disposable kullanıcıyla kanıtlandı: guard'sız versiyon
--    `user_topic_progress_user_id_users_id_fk` ihlaliyle cascade'i BOZUYORDU;
--    guard'lı versiyon hem cascade sırasında güvenli atlıyor HEM DE normal
--    (silinmeyen kullanıcı) akışta doğru çalışıyor — iki yönde de doğrulandı.
--    `is_completed`'e hiç dokunmuyor (INSERT'i default `false` bırakıyor,
--    UPDATE'i SET listesine hiç almıyor) — `trg_topic_create_sr`'nin gerçek
--    gövdesi (`new.is_completed=true and (tg_op='INSERT' or old.is_completed
--    =false)`) okunarak yan-etkisiz olduğu kanıtlandı.
--
-- 3) `study_sessions`/`sr_items` üzerine kapsamlı invalidation trigger'ları
--    (INSERT/UPDATE/DELETE, `sr_items` yalnız `ref_type='konu'` için) —
--    önceki tek trigger (0025/0027, yalnız DELETE) INSERT/UPDATE'i hiç
--    kapsamıyordu; dirty-detection bunun yerine kırılgan bir timestamp
--    karşılaştırmasına (`study_sessions.updated_at > mastery_calculated_at`)
--    dayanıyordu. `trg_ss_invalidate_mastery` (0027, SECURITY DEFINER)
--    korunuyor, gövdesi ortak helper'ı çağıracak şekilde güncelleniyor.
--
-- Rollout: canlı preflight ölçümü (2026-08-18) — eski algoritmaya göre
-- dirty ama backfill'de kaybolacak topic SAYISI = 0; input var ama progress
-- row yok olan user/topic SAYISI = 0 (mevcut tek gerçek hesapta 104/104 satır
-- zaten `mastery_calculated_at IS NULL`). Backfill'in altta yatan UPDATE'i
-- bu DB'de 0 satır etkiler ama GELECEKTEKİ herhangi bir DB durumu için
-- güvenlik amacıyla korunur.
--
-- 0025/0026/0027'ye DOKUNULMADI.

-- 1) Yeni kolon (schema diff).
ALTER TABLE "user_topic_progress" ADD COLUMN "mastery_input_version" bigint DEFAULT 0 NOT NULL;
--> statement-breakpoint

-- 2) Rollout backfill — mevcut satırları yeni "NULL = dirty, timestamp
-- karşılaştırması YOK" semantiğiyle uyumlu hale getirir (bu DB'de 0 satır
-- etkiler, preflight'ta doğrulandı; genel güvenlik için korunur).
UPDATE "user_topic_progress" SET "mastery_calculated_at" = NULL WHERE "mastery_calculated_at" IS NOT NULL;
--> statement-breakpoint

-- 3) Ortak invalidation helper'ı.
CREATE OR REPLACE FUNCTION public.invalidate_topic_mastery(p_user_id uuid, p_topic_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
begin
  if p_topic_id is null then
    return;
  end if;

  if not exists (select 1 from auth.users where id = p_user_id) then
    return;
  end if;

  insert into public.user_topic_progress (user_id, topic_id, mastery_calculated_at, mastery_input_version)
  values (p_user_id, p_topic_id, null, 1)
  on conflict (user_id, topic_id) do update set
    mastery_calculated_at = null,
    mastery_input_version = public.user_topic_progress.mastery_input_version + 1;
end;
$$;
--> statement-breakpoint

REVOKE EXECUTE ON FUNCTION public.invalidate_topic_mastery(uuid, uuid) FROM PUBLIC, anon, authenticated;
--> statement-breakpoint

-- 4) study_sessions — DELETE (mevcut trigger/fonksiyon adı korunur, 0027'nin
-- SECURITY DEFINER + boş search_path'i CREATE OR REPLACE ile yeniden
-- belirtilir; ACL/REVOKE zaten kalıcıdır, OID değişmez).
CREATE OR REPLACE FUNCTION public.trg_ss_invalidate_mastery()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
begin
  perform public.invalidate_topic_mastery(old.user_id, old.topic_id);
  return old;
end;
$$;
--> statement-breakpoint

-- 5) study_sessions — INSERT (yeni).
CREATE OR REPLACE FUNCTION public.trg_ss_invalidate_mastery_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
begin
  perform public.invalidate_topic_mastery(new.user_id, new.topic_id);
  return new;
end;
$$;
--> statement-breakpoint

REVOKE EXECUTE ON FUNCTION public.trg_ss_invalidate_mastery_insert() FROM PUBLIC, anon, authenticated;
--> statement-breakpoint

CREATE TRIGGER trg_ss_invalidate_mastery_insert AFTER INSERT ON "public"."study_sessions"
  FOR EACH ROW EXECUTE FUNCTION public.trg_ss_invalidate_mastery_insert();
--> statement-breakpoint

-- 6) study_sessions — UPDATE (yeni). Muhafazakâr: HERHANGİ bir UPDATE eski
-- konuyu geçersiz kılar; yeni konu eskisinden FARKLIYSA onu da geçersiz
-- kılar (aynıysa tek artış — çift-increment YOK).
CREATE OR REPLACE FUNCTION public.trg_ss_invalidate_mastery_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
begin
  perform public.invalidate_topic_mastery(new.user_id, old.topic_id);
  if new.topic_id is distinct from old.topic_id then
    perform public.invalidate_topic_mastery(new.user_id, new.topic_id);
  end if;
  return new;
end;
$$;
--> statement-breakpoint

REVOKE EXECUTE ON FUNCTION public.trg_ss_invalidate_mastery_update() FROM PUBLIC, anon, authenticated;
--> statement-breakpoint

CREATE TRIGGER trg_ss_invalidate_mastery_update AFTER UPDATE ON "public"."study_sessions"
  FOR EACH ROW EXECUTE FUNCTION public.trg_ss_invalidate_mastery_update();
--> statement-breakpoint

-- 7) sr_items — yalnızca ref_type='konu' konu-mastery input'u sayılır
-- ('yanlis' stepMastery'de hiç okunmaz). INSERT (yeni).
CREATE OR REPLACE FUNCTION public.trg_sr_items_invalidate_mastery_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
begin
  if new.ref_type = 'konu' then
    perform public.invalidate_topic_mastery(new.user_id, new.topic_id);
  end if;
  return new;
end;
$$;
--> statement-breakpoint

REVOKE EXECUTE ON FUNCTION public.trg_sr_items_invalidate_mastery_insert() FROM PUBLIC, anon, authenticated;
--> statement-breakpoint

CREATE TRIGGER trg_sr_items_invalidate_mastery_insert AFTER INSERT ON "public"."sr_items"
  FOR EACH ROW EXECUTE FUNCTION public.trg_sr_items_invalidate_mastery_insert();
--> statement-breakpoint

-- 8) sr_items — DELETE (yeni).
CREATE OR REPLACE FUNCTION public.trg_sr_items_invalidate_mastery_delete()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
begin
  if old.ref_type = 'konu' then
    perform public.invalidate_topic_mastery(old.user_id, old.topic_id);
  end if;
  return old;
end;
$$;
--> statement-breakpoint

REVOKE EXECUTE ON FUNCTION public.trg_sr_items_invalidate_mastery_delete() FROM PUBLIC, anon, authenticated;
--> statement-breakpoint

CREATE TRIGGER trg_sr_items_invalidate_mastery_delete AFTER DELETE ON "public"."sr_items"
  FOR EACH ROW EXECUTE FUNCTION public.trg_sr_items_invalidate_mastery_delete();
--> statement-breakpoint

-- 9) sr_items — UPDATE (yeni). Kapsanan geçişler: konu(A)→konu(A) (tek
-- artış), konu(A)→konu(B) (A ve B), konu→yanlis (yalnız eski konu — XOR
-- check constraint'i gereği bu geçişte NEW.topic_id zaten NULL olur, OLD.
-- topic_id kullanılır), yanlis→konu (yalnız yeni konu).
CREATE OR REPLACE FUNCTION public.trg_sr_items_invalidate_mastery_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
begin
  if old.ref_type = 'konu' then
    perform public.invalidate_topic_mastery(new.user_id, old.topic_id);
  end if;
  if new.ref_type = 'konu' and (old.ref_type <> 'konu' or new.topic_id is distinct from old.topic_id) then
    perform public.invalidate_topic_mastery(new.user_id, new.topic_id);
  end if;
  return new;
end;
$$;
--> statement-breakpoint

REVOKE EXECUTE ON FUNCTION public.trg_sr_items_invalidate_mastery_update() FROM PUBLIC, anon, authenticated;
--> statement-breakpoint

CREATE TRIGGER trg_sr_items_invalidate_mastery_update AFTER UPDATE ON "public"."sr_items"
  FOR EACH ROW EXECUTE FUNCTION public.trg_sr_items_invalidate_mastery_update();

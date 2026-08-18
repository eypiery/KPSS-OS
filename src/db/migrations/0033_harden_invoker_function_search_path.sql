-- Red Team Wave 2 — C-12. SECURITY INVOKER fonksiyonlarında mutable
-- `search_path` sertleştirmesi (Supabase advisor: `function_search_path_mutable`).
--
-- KAPSAM: canlıda `pg_proc.proconfig IS NULL` olan 6 fonksiyon (ölçülerek
-- belirlendi, migration dosyalarına göre DEĞİL — 0025/0027/0028/0029'un
-- ürettiği SECURITY DEFINER fonksiyonların hepsinde zaten `search_path=''`
-- var ve bu migration onlara DOKUNMAZ).
--
-- SEVİYE: bu fonksiyonların hepsi SECURITY INVOKER'dır, yani search_path
-- hijack'i ancak saldırgan aramaya öncelikli bir şemaya sahte nesne
-- koyabilirse işe yarar — Supabase'de `authenticated` rolü CREATE SCHEMA
-- yetkisine sahip DEĞİLDİR. Bu yüzden gerçek istismar edilebilirlik düşüktür
-- (Red Team P3); yine de `SET search_path = ''` + tam şema nitelemesi,
-- projenin SECURITY DEFINER fonksiyonlarında zaten uyguladığı desenle
-- tutarlılık sağlar ve advisor uyarısını kapatır.
--
-- GÖVDELER CANLIDAN OKUNARAK (`pg_get_functiondef`) birebir korunmuştur —
-- tek değişiklik: `SET search_path = ''` + gövde içindeki TÜM nesne/tip
-- referanslarının şema-nitelikli hale getirilmesi. Boş search_path ile
-- `pg_catalog` yine örtük olarak erişilebilir kalır (bu yüzden `now()`
-- niteleme gerektirmez); `public` ise ERİŞİLEMEZ olur — bu nedenle
-- `sr_items`/`wrong_answers`/`app_today()`/`sr_ref_type` referanslarının
-- niteleneceği YER BURASIDIR, aksi halde trigger'lar çalışma zamanında
-- "relation does not exist" ile patlardı.

-- 1) app_today() — nesne referansı yok (`now()` pg_catalog).
CREATE OR REPLACE FUNCTION public.app_today()
RETURNS date
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  select (now() at time zone 'Europe/Istanbul')::date;
$$;--> statement-breakpoint

-- 2) trg_set_updated_at() — nesne referansı yok.
CREATE OR REPLACE FUNCTION public.trg_set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
begin
  new.updated_at = now();
  return new;
end;
$$;--> statement-breakpoint

-- 3) trg_task_completed_at() — nesne referansı yok. Enum literal
-- karşılaştırmaları NEW.status'un KOLON tipinden çözülür (search_path'ten
-- değil), bu yüzden niteleme gerekmez.
CREATE OR REPLACE FUNCTION public.trg_task_completed_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
begin
  if new.status = 'tamamlandi' and old.status <> 'tamamlandi' then
    new.completed_at = now();
  elsif new.status <> 'tamamlandi' and old.status = 'tamamlandi' then
    new.completed_at = null;
  end if;
  return new;
end;
$$;--> statement-breakpoint

-- 4) trg_topic_create_sr() — public.sr_items (×2) + public.app_today().
CREATE OR REPLACE FUNCTION public.trg_topic_create_sr()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
begin
  if new.is_completed = true and (tg_op = 'INSERT' or old.is_completed = false) then
    insert into public.sr_items (user_id, ref_type, topic_id, current_step, next_review_date, status)
    select new.user_id, 'konu', new.topic_id, 1, public.app_today() + 1, 'aktif'
    where not exists (
      select 1 from public.sr_items
      where user_id = new.user_id
        and topic_id = new.topic_id
        and ref_type = 'konu'
        and status = 'aktif'
    );
  end if;
  return new;
end;
$$;--> statement-breakpoint

-- 5) trg_wa_create_sr() — public.sr_items + public.app_today().
CREATE OR REPLACE FUNCTION public.trg_wa_create_sr()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
begin
  insert into public.sr_items (user_id, ref_type, wrong_answer_id, current_step, next_review_date, status)
  values (new.user_id, 'yanlis', new.id, 1, public.app_today() + 1, 'aktif');
  return new;
end;
$$;--> statement-breakpoint

-- 6) trg_wa_resolve() — public.sr_items + public.wrong_answers (×2) +
-- public.sr_ref_type (DECLARE'daki tip adı da search_path'e tabidir).
CREATE OR REPLACE FUNCTION public.trg_wa_resolve()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
declare
  v_wrong_answer_id uuid;
  v_ref_type public.sr_ref_type;
begin
  select ref_type, wrong_answer_id into v_ref_type, v_wrong_answer_id
  from public.sr_items where id = new.sr_item_id;

  if v_ref_type = 'yanlis' then
    if new.result = 'hatirladim' then
      update public.wrong_answers
        set consecutive_correct = consecutive_correct + 1,
            status = case when consecutive_correct + 1 >= 2 then 'cozuldu' else status end
        where id = v_wrong_answer_id;
    else
      update public.wrong_answers
        set consecutive_correct = 0,
            status = case when new.result = 'unuttum' then 'acik' else status end
        where id = v_wrong_answer_id;
    end if;
  end if;

  return new;
end;
$$;--> statement-breakpoint

-- 7) Gereksiz RPC yüzeyi — TRIGGER fonksiyonlarından PUBLIC/anon/authenticated
-- EXECUTE'u kaldır (0022/0027'de kurulmuş, canlıda doğrulanmış desen).
-- İki bağımsız gerekçe: (a) `RETURNS trigger` fonksiyonlar zaten doğrudan
-- çağrılamaz ("trigger functions can only be called as triggers"), (b) bir
-- trigger'ın ATEŞLENMESİ, DML'i yapan rolün trigger fonksiyonu üzerinde
-- EXECUTE yetkisine sahip olmasını GEREKTİRMEZ. Bu yüzden revoke davranışı
-- değiştirmez, yalnızca PostgREST şema önbelleğinden gereksiz yüzeyi kaldırır.
REVOKE EXECUTE ON FUNCTION public.trg_set_updated_at() FROM PUBLIC, anon, authenticated;--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION public.trg_task_completed_at() FROM PUBLIC, anon, authenticated;--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION public.trg_topic_create_sr() FROM PUBLIC, anon, authenticated;--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION public.trg_wa_create_sr() FROM PUBLIC, anon, authenticated;--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION public.trg_wa_resolve() FROM PUBLIC, anon, authenticated;--> statement-breakpoint

-- 8) `app_today()` EXECUTE'u BİLEREK DOKUNULMADAN bırakılır.
-- Ölçülen gerekçe (`information_schema.columns`): `exams.date`,
-- `program_days.date` ve `study_sessions.date` kolonlarının DEFAULT'u
-- `app_today()`tir. Kolon DEFAULT'ları INSERT'i YAPAN rolün bağlamında
-- değerlendirilir — `authenticated`ten EXECUTE alınırsa `withRlsDb`
-- üzerinden yapılan HER çalışma-kaydı/deneme INSERT'i "permission denied
-- for function app_today" ile kırılırdı. Fonksiyon yalnızca bugünün
-- tarihini döndürür (hassas veri yok), bu yüzden mevcut grant korunur.
SELECT 1;

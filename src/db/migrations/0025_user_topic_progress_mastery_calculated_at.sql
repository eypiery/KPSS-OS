-- P1-G (R9 — dirty-topic mastery) — cron artık her gece TÜM katalog (104
-- konu) için hakimiyet yeniden hesaplamıyor; yalnızca gerçekten "dirty"
-- (son hesaplamadan sonra girdisi değişmiş) konuları işliyor. Bu kolon o
-- "son hesaplandığı an" watermark'ıdır — mevcut `updated_at` bu amaç için
-- KULLANILAMAZ, çünkü setTopicCompletedCore gibi mastery'yle ilgisiz
-- yazımlar da onu bump ediyor (application/topics.ts). DEFAULT YOK,
-- BACKFILL YOK: mevcut satırlarda NULL kalır — "hiç hesaplanmadı" anlamına
-- gelir, ilk P1-G cron koşusunda dirty sayılıp bir kez yeniden hesaplanır
-- (kendiliğinden ısınma, bugünkü ölçekte önemsiz tek seferlik maliyet).
ALTER TABLE "user_topic_progress" ADD COLUMN "mastery_calculated_at" timestamp with time zone;
--> statement-breakpoint
-- Silme boşluğu (P1-G correctness audit): `study_sessions` bir satırı
-- silindiğinde (deleteStudySessionCore, application/study-sessions.ts —
-- gerçek, sık kullanılan kullanıcı akışı) o satırın `updated_at`'ı da
-- onunla birlikte yok olur; watermark karşılaştırması ("var olan daha
-- yeni bir girdi") bu yüzden hiçbir şey görmez ve etkilenen konu
-- yanlışlıkla "temiz" sayılır. Bu trigger, DB seviyesinde bu boşluğu
-- yapısal olarak kapatır: silinen satırın konusuna ait progress'i
-- "hesaplanmamış" (mastery_calculated_at = null) işaretler — bir sonraki
-- refreshUserState çalıştığında o konu otomatik dirty görünür.
--
-- SECURITY INVOKER (varsayılan) yeterli: bu fonksiyon her zaman DELETE'i
-- yapan rolün kendi bağlamında çalışır — normal kullanıcı akışında bu,
-- withRlsDb altında RLS'e tabi authenticated kullanıcının KENDİ satırını
-- silmesidir (study_sessions RLS zaten owner_all), dolayısıyla hedef
-- user_topic_progress satırı da AYNI kullanıcıya ait olur ve
-- "user_topic_progress" tablosundaki "owner_all" RLS politikasını
-- (auth.uid() = user_id) karşılar; cron/service-role bağlamında zaten RLS
-- bypass edilir. Elevated (SECURITY DEFINER) hiçbir gerekçe yok. `set
-- search_path = ''` + tam şema-nitelikli tek nesne referansı (0022'deki
-- aynı desen) search_path hijack'ini INVOKER bağlamında da ek bir savunma
-- katmanı olarak kapatır.
create or replace function public.trg_ss_invalidate_mastery()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if old.topic_id is not null then
    update public.user_topic_progress
    set mastery_calculated_at = null
    where user_id = old.user_id
      and topic_id = old.topic_id;
  end if;
  return old;
end;
$$;
--> statement-breakpoint
create trigger trg_ss_invalidate_mastery after delete on "public"."study_sessions"
  for each row execute function public.trg_ss_invalidate_mastery();
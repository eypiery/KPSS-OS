-- SOCIAL-S2.1 — Block Privacy Helper Hardening.
--
-- Sorun: migration 0039'un `public.social_has_block(user_a uuid, user_b uuid)`
-- fonksiyonu İKİ keyfi UUID parametresi alıyordu. SECURITY DEFINER olduğu ve
-- `authenticated`in EXECUTE yetkisi olduğu için, herhangi bir authenticated
-- kullanıcı doğrudan RPC ile ("/rest/v1/rpc/social_has_block") KENDİSİYLE
-- HİÇ İLGİSİ OLMAYAN iki kullanıcı arasında ("userB ↔ userC?") engelleme
-- ilişkisi sorgulayabiliyordu — yön bilgisi sızdırmasa bile bu, üçüncü taraf
-- sosyal-graf/engelleme metadata'sının ifşasıdır (Supabase security advisor
-- bunu `authenticated_security_definer_function_executable` ile işaretledi;
-- bu migration'dan önce bu bulgu KABUL EDİLMEMİŞTİ, "her SECURITY DEFINER
-- fonksiyon için jenerik uyarı" olarak yanlış sınıflandırılmıştı).
--
-- Çözüm — caller-bound fonksiyon: `other_user` DIŞINDA hiçbir parametre
-- almaz; "kendisi" HER ZAMAN `auth.uid()`den (fonksiyonun İÇİNDE, çağıranın
-- iddia edebileceği bir parametre DEĞİL) türetilir. Bu, doğrudan RPC ile en
-- fazla "ben ve X arasında bir engelleme var mı" sorusunu sorabilmeyi
-- yapısal olarak garanti eder — "X ve Y arasında" sorusu artık İFADE
-- EDİLEMEZ (fonksiyon imzasında böyle bir soru sormanın YOLU yok).
--
-- `auth.uid()` NULL ise (ör. beklenmeyen bir bağlamda çağrılırsa) `true`
-- döner — bu fonksiyon yalnızca `select_visible` politikasında `not ...`
-- konumunda kullanıldığından, "true" burada EN GÜVENLİ (fail-closed) sonuçtur:
-- kimliği belirsiz bir çağıran için içerik GÖRÜNMEZ sayılır, YANLIŞLIKLA
-- görünür kılınmaz.

-- 1) Eski policy'yi kaldır — fonksiyonu (pg_depend üzerinden) hâlâ referans
-- ettiğinden, önce bu adım olmadan aşağıdaki DROP FUNCTION başarısız olurdu.
drop policy "select_visible" on "public"."social_posts";
--> statement-breakpoint

-- 2) Yeni, caller-bound fonksiyon.
create or replace function public.social_has_block_with_current_user(other_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when auth.uid() is null then true
    else exists (
      select 1 from public.social_blocks b
      where (b.blocker_user_id = auth.uid() and b.blocked_user_id = other_user)
         or (b.blocker_user_id = other_user and b.blocked_user_id = auth.uid())
    )
  end;
$$;
--> statement-breakpoint
-- `public`/`anon`i AÇIKÇA revoke et (yalnızca `public`u revoke etmek 0039'un
-- ilk turunda YETERSİZ kalmıştı — Supabase `anon`e ayrıca doğrudan bir grant
-- veriyor, bkz. 0039'un aynı bulgusu). `authenticated` BİLEREK EXECUTE alır:
-- fonksiyon artık yalnızca ÇAĞIRANIN KENDİSİYLE ilgili bir soruya cevap
-- verebildiğinden, doğrudan RPC ile çağrılabilir olması ek bir bilgi sızıntısı
-- YARATMAZ (bkz. dosya-üstü not).
revoke all on function public.social_has_block_with_current_user(uuid) from public;
--> statement-breakpoint
revoke all on function public.social_has_block_with_current_user(uuid) from anon;
--> statement-breakpoint
grant execute on function public.social_has_block_with_current_user(uuid) to authenticated;
--> statement-breakpoint

-- 3) `select_visible` politikasını yeni fonksiyonla yeniden oluştur — geri
-- kalan mantık (S2'nin dosya-üstü yorumundaki AYNI gerekçe) DEĞİŞMEDİ.
create policy "select_visible" on "public"."social_posts"
  for select to authenticated using (
    user_id = auth.uid()
    or (
      not public.social_has_block_with_current_user("public"."social_posts".user_id)
      and visibility <> 'private'
      and (
        (
          visibility = 'public'
          and exists (
            select 1 from "public"."social_profiles" sp
            where sp.user_id = "public"."social_posts".user_id and sp.account_visibility = 'public'
          )
        )
        or exists (
          select 1 from "public"."social_follows" sf
          where sf.follower_user_id = auth.uid()
            and sf.following_user_id = "public"."social_posts".user_id
            and sf.status = 'accepted'
        )
      )
    )
  );
--> statement-breakpoint

-- 4) Artık hiçbir yerden referans edilmeyen keyfi-çift helper'ı kaldır.
revoke all on function public.social_has_block(uuid, uuid) from public;
--> statement-breakpoint
revoke all on function public.social_has_block(uuid, uuid) from anon, authenticated;
--> statement-breakpoint
drop function public.social_has_block(uuid, uuid);

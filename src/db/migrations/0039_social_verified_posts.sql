-- SOCIAL-S2 — Verified Study Posts + Social Event Model.
--
-- `social_posts` (drizzle-kit üretti, DEĞİŞTİRİLMEDİ) + 3 mevcut kaynak
-- tabloya (`study_sessions`, `user_topic_progress`, `daily_metrics`) composite
-- ownership FK hedefi için `unique(id, user_id)` eklenmesi (`exams` bunu zaten
-- 0026'da almıştı — burada tekrarlanmıyor).
--
-- SIRALAMA NOTU (0026'nın aynı uyarısı): composite FK'ler referans ettiği
-- UNIQUE(id, user_id) kısıtından SONRA eklenmek ZORUNDA. drizzle-kit'in ham
-- çıktısı bunu ihlal ediyordu (UNIQUE ADD'ler dosyanın SONUNDA, FK ADD'ler
-- daha ÖNCE geliyordu) — burada elle yeniden sıralandı: TYPE → TABLE →
-- UNIQUE(id,user_id) → FK'ler → INDEX. Bu dosyanın geri kalanı (RLS, grant
-- sertleştirmesi) elle eklenmiştir.

CREATE TYPE "public"."post_visibility" AS ENUM('public', 'followers', 'private');--> statement-breakpoint
CREATE TYPE "public"."social_post_type" AS ENUM('manual', 'study_session', 'topic_completed', 'exam_result', 'streak');--> statement-breakpoint
CREATE TABLE "social_posts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid DEFAULT auth.uid() NOT NULL,
	"post_type" "social_post_type" NOT NULL,
	"caption" text,
	"visibility" "post_visibility" DEFAULT 'public' NOT NULL,
	"study_session_id" uuid,
	"topic_progress_id" uuid,
	"exam_id" uuid,
	"daily_metrics_id" uuid,
	"verified_snapshot" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "social_posts_study_session_id_key" UNIQUE("study_session_id"),
	CONSTRAINT "social_posts_topic_progress_id_key" UNIQUE("topic_progress_id"),
	CONSTRAINT "social_posts_exam_id_key" UNIQUE("exam_id"),
	CONSTRAINT "social_posts_daily_metrics_id_key" UNIQUE("daily_metrics_id"),
	CONSTRAINT "social_posts_caption_length_check" CHECK ("social_posts"."caption" is null or char_length("social_posts"."caption") between 1 and 500),
	CONSTRAINT "social_posts_type_payload_consistency_check" CHECK (
        case post_type
          when 'manual' then
            study_session_id is null and topic_progress_id is null
            and exam_id is null and daily_metrics_id is null
            and verified_snapshot is null
          when 'study_session' then
            topic_progress_id is null and exam_id is null and daily_metrics_id is null
            and verified_snapshot is not null
          when 'topic_completed' then
            study_session_id is null and exam_id is null and daily_metrics_id is null
            and verified_snapshot is not null
          when 'exam_result' then
            study_session_id is null and topic_progress_id is null and daily_metrics_id is null
            and verified_snapshot is not null
          when 'streak' then
            study_session_id is null and topic_progress_id is null and exam_id is null
            and verified_snapshot is not null
        end
      )
);
--> statement-breakpoint

-- Composite-FK hedefleri için UNIQUE(id, user_id) — FK ADD'lerden ÖNCE (bkz. dosya-üstü not).
ALTER TABLE "user_topic_progress" ADD CONSTRAINT "user_topic_progress_id_user_id_key" UNIQUE("id","user_id");--> statement-breakpoint
ALTER TABLE "study_sessions" ADD CONSTRAINT "study_sessions_id_user_id_key" UNIQUE("id","user_id");--> statement-breakpoint
ALTER TABLE "daily_metrics" ADD CONSTRAINT "daily_metrics_id_user_id_key" UNIQUE("id","user_id");--> statement-breakpoint

ALTER TABLE "social_posts" ADD CONSTRAINT "social_posts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "social_posts" ADD CONSTRAINT "social_posts_study_session_id_user_id_fk" FOREIGN KEY ("study_session_id","user_id") REFERENCES "public"."study_sessions"("id","user_id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "social_posts" ADD CONSTRAINT "social_posts_topic_progress_id_user_id_fk" FOREIGN KEY ("topic_progress_id","user_id") REFERENCES "public"."user_topic_progress"("id","user_id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "social_posts" ADD CONSTRAINT "social_posts_exam_id_user_id_fk" FOREIGN KEY ("exam_id","user_id") REFERENCES "public"."exams"("id","user_id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "social_posts" ADD CONSTRAINT "social_posts_daily_metrics_id_user_id_fk" FOREIGN KEY ("daily_metrics_id","user_id") REFERENCES "public"."daily_metrics"("id","user_id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "social_posts_user_created_idx" ON "social_posts" USING btree ("user_id","created_at","id");--> statement-breakpoint

alter table "public"."social_posts" enable row level security;
--> statement-breakpoint

-- `social_has_block` — `select_visible` politikasının engelleme kontrolü
-- BİLEREK doğrudan bir `social_blocks` EXISTS alt sorgusu OLARAK YAZILAMAZ:
-- `social_blocks`in KENDİ SELECT politikası (migration 0038) yalnızca
-- `blocker_user_id = auth.uid()`e izin verir — yani engellenen taraf
-- kendisine karşı kurulmuş satırı normal RLS bağlamında hiç GÖREMEZ (bkz.
-- `db/schema/social/block.ts` dosya-üstü yorumu, bu KASITLI bir gizlilik
-- kararı). Politika alt sorgusu bu KISITLI görünürlük altında çalışsaydı,
-- engellenen tarafın kendisi sorguyu çalıştırdığında `exists(...)` HER ZAMAN
-- false dönerdi ve engelleme onun AÇISINDAN hiç uygulanmazdı (ampirik olarak
-- doğrulandı — ilk taslak tam bu şekilde başarısız oldu). Çözüm, guard
-- trigger'ıyla (aşağısı) AYNI ilke: SECURITY DEFINER bir fonksiyon `social_
-- blocks`ı RLS'in dışında okur ve yalnızca bir BOOLEAN döner — hangi yönde
-- kim kimi engellemiş bilgisini SIZDIRMAZ, yalnızca "aralarında (ne yönde
-- olursa olsun) bir engelleme var mı" sorusunu cevaplar. `authenticated`e
-- EXECUTE verilir çünkü trigger'lardan FARKLI olarak bir RLS politika
-- ifadesi, onu çalıştıran rolün (authenticated) kendi sorgusunun bir
-- parçası olarak değerlendirilir — fonksiyonu doğrudan çağırma yetkisi
-- gerekir (trigger'ların aksine, bkz. handle_new_user()/trg_social_follows_
-- block_guard()'ın dosya-üstü REVOKE gerekçesiyle karşılaştırın).
create or replace function public.social_has_block(user_a uuid, user_b uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.social_blocks b
    where (b.blocker_user_id = user_a and b.blocked_user_id = user_b)
       or (b.blocker_user_id = user_b and b.blocked_user_id = user_a)
  );
$$;
--> statement-breakpoint
-- `revoke ... from public` PUBLIC pseudo-rolünü kapsar ama Supabase'in proje-
-- seviyesi ALTER DEFAULT PRIVILEGES kurulumu `anon`e AYRICA doğrudan bir grant
-- veriyor (0022'nin handle_new_user() için belgelediği AYNI bulgu) — bu
-- yüzden `anon` burada AYRICA açıkça revoke edilir (yalnızca `public`u revoke
-- etmek yetersiz kalıyordu, Supabase security advisor'ı ile ampirik olarak
-- doğrulandı: `anon_security_definer_function_executable` WARN'ı). `authenticated`
-- BİLEREK EXECUTE alır — `select_visible` politikası onu doğrudan çağırır
-- (trigger'lardan FARKLI olarak bir RLS policy ifadesi, onu çalıştıran rolün
-- kendi sorgusunun parçasıdır — EXECUTE gerekir). Advisor'ın `authenticated_
-- security_definer_function_executable` WARN'ı bu yüzden KABUL EDİLMİŞTİR:
-- fonksiyon yalnızca "aralarında engelleme var mı" (boolean, yön bilgisi
-- YOK) döner — doğrudan RPC ile çağrılsa bile mevcut RLS görünürlüğünden
-- daha fazla bilgi sızdırmaz.
revoke all on function public.social_has_block(uuid, uuid) from public;
--> statement-breakpoint
revoke all on function public.social_has_block(uuid, uuid) from anon;
--> statement-breakpoint
grant execute on function public.social_has_block(uuid, uuid) to authenticated;
--> statement-breakpoint

-- SELECT — sahip her zaman kendi gönderisini görür. Başkası için: karşılıklı
-- engelleme YOKSA VE (a) gönderi public + yazarın hesabı public İSE, YA DA
-- (b) görüntüleyenin yazara accepted bir takibi VARSA (bu ikinci dal hem
-- "followers" görünürlüğünü HEM DE "public gönderi ama gizli hesap" muhafazakâr
-- davranışını (§9 "private account + public post → still restricted to
-- accepted followers") TEK bir koşulda karşılar — "followers" zaten her
-- zaman bu dalı gerektirir, "public + private hesap" de public/public
-- dalından geçemediği için aynı dala düşer). `private` gönderi sahibi
-- DIŞINDA KİMSEYE görünmez (üçüncü bir dal YOK, iki dal da onu kapsamaz).
create policy "select_visible" on "public"."social_posts"
  for select to authenticated using (
    user_id = auth.uid()
    or (
      not public.social_has_block(auth.uid(), "public"."social_posts".user_id)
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

-- DELETE — yalnızca sahip (§14/§19). UPDATE policy'si BİLEREK yok (§15,
-- immutability — "no post UPDATE operation at all"). INSERT policy'si de
-- BİLEREK yok: doğrulanmış (`verified_snapshot`/provenance) alanları
-- `authenticated` bağlamından asla YAZILAMAZ — tek yazma yolu, actor kimliği
-- server oturumundan gelen ve kaynağı KENDİSİ yeniden sorgulayıp doğrulayan
-- service-role application kodu (`application/social/posts.ts`, `cron.ts`nin
-- kullandığı AYNI `db.transaction()` deseni, bkz. o dosyanın dosya-üstü
-- yorumu). Bu, "istemci verified_type/verified_payload/source_id'yi
-- keyfi değerlerle INSERT edemez" gereksinimini (§14 "This is critical")
-- bir allowlist/CHECK ile değil, o yolu HİÇ AÇMAYARAK karşılar.
create policy "delete_own" on "public"."social_posts"
  for delete to authenticated using (user_id = auth.uid());
--> statement-breakpoint

-- Grant sertleştirmesi — Supabase'in proje-seviyesi ALTER DEFAULT PRIVILEGES'i
-- yeni tablolara otomatik `authenticated`e tablo-seviyeli INSERT/UPDATE de
-- verir (S1/0031/0032'nin aynı bulgusu). Burada policy'siz bırakmak zaten
-- RLS ile reddi garanti eder, ama §14'ün açık vurgusu nedeniyle (bu tablodaki
-- tek en kritik güvenlik yüzeyi) ikinci, grant-seviyeli bir kilit de eklenir.
revoke insert on table "public"."social_posts" from "authenticated";
--> statement-breakpoint
revoke update on table "public"."social_posts" from "authenticated";

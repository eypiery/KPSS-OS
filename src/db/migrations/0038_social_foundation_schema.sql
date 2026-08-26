-- SOCIAL-S1 — Social Foundation + Profile + Follow Core.
--
-- Üç yeni tablo (drizzle-kit'in ürettiği kısım, DEĞİŞTİRİLMEDİ):
--   social_profiles — PUBLIC/sosyal kimlik. `profiles` (ke_role/governance,
--     migration 0022) tablosundan BİLEREK AYRI: bu tablo hiçbir hassas kolon
--     TAŞIMAZ, "social okuması email/internal sızdırmaz" gereksinimini bir
--     allowlist değil, YAPISAL ayrımla karşılar (bkz. schema/social/profile.ts).
--   social_follows — tek tablo + durum modeli (pending/accepted).
--   social_blocks — blocker'ın tek taraflı kontrol ettiği engelleme grafiği.
--
-- Bu dosyanın geri kalanı (RLS, trigger'lar, handle_new_user() genişletmesi,
-- backfill, grant sertleştirmesi) elle eklenmiştir — drizzle-kit bunları
-- üretmez (0022/0026/0032'nin aynı elle-genişletme deseni).

CREATE TYPE "public"."account_visibility" AS ENUM('public', 'private');--> statement-breakpoint
CREATE TYPE "public"."follow_status" AS ENUM('pending', 'accepted');--> statement-breakpoint
CREATE TABLE "social_profiles" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"username" text,
	"display_name" text,
	"bio" text,
	"avatar_url" text,
	"account_visibility" "account_visibility" DEFAULT 'public' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "social_profiles_username_key" UNIQUE("username"),
	CONSTRAINT "social_profiles_username_format_check" CHECK ("social_profiles"."username" is null or "social_profiles"."username" ~ '^[a-z0-9_.]{3,30}$'),
	CONSTRAINT "social_profiles_display_name_length_check" CHECK ("social_profiles"."display_name" is null or char_length("social_profiles"."display_name") between 1 and 50),
	CONSTRAINT "social_profiles_bio_length_check" CHECK ("social_profiles"."bio" is null or char_length("social_profiles"."bio") <= 160)
);
--> statement-breakpoint
CREATE TABLE "social_follows" (
	"follower_user_id" uuid NOT NULL,
	"following_user_id" uuid NOT NULL,
	"status" "follow_status" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "social_follows_follower_user_id_following_user_id_pk" PRIMARY KEY("follower_user_id","following_user_id"),
	CONSTRAINT "social_follows_no_self_follow_check" CHECK ("social_follows"."follower_user_id" <> "social_follows"."following_user_id")
);
--> statement-breakpoint
CREATE TABLE "social_blocks" (
	"blocker_user_id" uuid NOT NULL,
	"blocked_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "social_blocks_blocker_user_id_blocked_user_id_pk" PRIMARY KEY("blocker_user_id","blocked_user_id"),
	CONSTRAINT "social_blocks_no_self_block_check" CHECK ("social_blocks"."blocker_user_id" <> "social_blocks"."blocked_user_id")
);
--> statement-breakpoint
ALTER TABLE "social_profiles" ADD CONSTRAINT "social_profiles_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "social_follows" ADD CONSTRAINT "social_follows_follower_user_id_users_id_fk" FOREIGN KEY ("follower_user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "social_follows" ADD CONSTRAINT "social_follows_following_user_id_users_id_fk" FOREIGN KEY ("following_user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "social_blocks" ADD CONSTRAINT "social_blocks_blocker_user_id_users_id_fk" FOREIGN KEY ("blocker_user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "social_blocks" ADD CONSTRAINT "social_blocks_blocked_user_id_users_id_fk" FOREIGN KEY ("blocked_user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "social_follows_following_idx" ON "social_follows" USING btree ("following_user_id","status","created_at");--> statement-breakpoint
CREATE INDEX "social_follows_follower_idx" ON "social_follows" USING btree ("follower_user_id","status","created_at");--> statement-breakpoint
CREATE INDEX "social_blocks_blocked_idx" ON "social_blocks" USING btree ("blocked_user_id");--> statement-breakpoint

-- updated_at trigger'ları (social_blocks'un updated_at'i yok — hiç güncellenmeyen bir grafik).
create trigger trg_set_updated_at before update on "public"."social_profiles"
  for each row execute function public.trg_set_updated_at();
--> statement-breakpoint
create trigger trg_set_updated_at before update on "public"."social_follows"
  for each row execute function public.trg_set_updated_at();
--> statement-breakpoint

-- Engelleme guard'ı — S1 §10 "blocked users must not be able to follow/
-- request" için DB-seviyeli yapısal garanti (app katmanı da aynı kontrolü
-- YAPAR — bu, RLS'in ikinci savunma hattı olma ilkesiyle tutarlı bir üçüncü
-- kanattır). SECURITY DEFINER + boş search_path: `social_blocks` üzerindeki
-- SELECT politikası yalnızca blocker'a izin verdiğinden (aşağıya bkz.), bu
-- fonksiyon RLS'i bypass ETMEZSE engellenen tarafın kendi takip girişimi
-- sırasında "beni kim engelledi" satırını GÖREMEDİĞİ için guard hiç
-- eşleşmezdi — SECURITY DEFINER bu görünürlük asimetrisini kapatır.
create or replace function public.trg_social_follows_block_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (
    select 1 from public.social_blocks b
    where (b.blocker_user_id = new.follower_user_id and b.blocked_user_id = new.following_user_id)
       or (b.blocker_user_id = new.following_user_id and b.blocked_user_id = new.follower_user_id)
  ) then
    raise exception 'social_follows: taraflar arasında bir engelleme mevcut, takip/istek oluşturulamaz.';
  end if;
  return new;
end;
$$;
--> statement-breakpoint
-- handle_new_user() ile aynı hardening: trigger fonksiyonu RETURNS TRIGGER
-- olduğundan zaten doğrudan RPC ile çağrılamaz; REVOKE ikinci savunma katmanı.
revoke all on function public.trg_social_follows_block_guard() from public;
--> statement-breakpoint
revoke all on function public.trg_social_follows_block_guard() from anon, authenticated;
--> statement-breakpoint
create trigger trg_social_follows_block_guard before insert on "public"."social_follows"
  for each row execute function public.trg_social_follows_block_guard();
--> statement-breakpoint

alter table "public"."social_profiles" enable row level security;
--> statement-breakpoint
alter table "public"."social_follows" enable row level security;
--> statement-breakpoint
alter table "public"."social_blocks" enable row level security;
--> statement-breakpoint

-- social_profiles — her kolon zaten PUBLIC-güvenli tasarlandığı için (bkz.
-- schema/social/profile.ts dosya-üstü yorumu) SELECT her authenticated
-- kullanıcıya açıktır; "hangi alanların görünür olduğu" sorusu bir RLS/
-- projection kararı değil, bu tablonun hiç hassas kolon TAŞIMAMASıyla
-- yapısal olarak çözülmüştür. `account_visibility` yalnızca aşağıdaki takip
-- akışını etkiler — S1'de gizlenecek bir "posts/feed" henüz yok.
create policy "select_all_authenticated" on "public"."social_profiles"
  for select to authenticated using (true);
--> statement-breakpoint
create policy "update_own" on "public"."social_profiles"
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
--> statement-breakpoint
-- INSERT/DELETE policy'si BİLEREK yok — `profiles` ile birebir aynı desen:
-- satır yalnızca handle_new_user() (SECURITY DEFINER) tarafından yaratılır,
-- yalnızca auth.users cascade'i ile silinir.

-- social_follows SELECT — üç ayrı meşru görünürlük dalı:
--   1) kendi giden ilişkilerim (durumu ne olursa olsun — "giden isteklerim").
--   2) kendime gelen ilişkiler (durumu ne olursa olsun — "takipçilerim" +
--      "gelen bekleyen istekler").
--   3) BAŞKA bir çiftin ilişkisi, YALNIZCA hedef hesap public VE ilişki
--      accepted ise (herkese açık hesapların takipçi/takip listesi gerçekten
--      herkese açık olsun — gizli hesaplarda bu dal hiç eşleşmez, S1 §9).
create policy "select_own_or_public_accepted" on "public"."social_follows"
  for select to authenticated using (
    follower_user_id = auth.uid()
    or following_user_id = auth.uid()
    or (
      status = 'accepted'
      and exists (
        select 1 from "public"."social_profiles" sp
        where sp.user_id = "public"."social_follows".following_user_id
          and sp.account_visibility = 'public'
      )
    )
  );
--> statement-breakpoint
create policy "insert_own_outgoing" on "public"."social_follows"
  for insert to authenticated with check (follower_user_id = auth.uid());
--> statement-breakpoint
-- Yalnızca hedef (following_user_id) UPDATE edebilir — bir takipçinin KENDİ
-- pending isteğini accepted'a çevirmesi (S1 §9 "A cannot manufacture accepted
-- relationship") bu yüzden DB seviyesinde yapısal olarak imkânsızdır. Hangi
-- durumdan hangisine geçişin GEÇERLİ olduğu (yalnızca pending → accepted)
-- application katmanında zorlanır (`acceptFollowRequestCore`, WHERE status
-- = 'pending') — RLS burada yalnızca AKTÖRÜ yetkilendirir, durum geçişini değil.
create policy "update_by_target" on "public"."social_follows"
  for update to authenticated using (following_user_id = auth.uid()) with check (following_user_id = auth.uid());
--> statement-breakpoint
-- DELETE iki tarafa da açık: follower kendi giden ilişkisini (unfollow/
-- cancel) her zaman silebilir; following/target tarafı da kendine gelen bir
-- ilişkiyi silebilir (reddetme = pending satırı silme, VEYA blockUser'ın
-- atomik temizliğinin bir parçası olarak mevcut bir takipçiyi kaldırma —
-- S1 §10 "on block: remove follow in both directions").
create policy "delete_participant" on "public"."social_follows"
  for delete to authenticated using (follower_user_id = auth.uid() or following_user_id = auth.uid());
--> statement-breakpoint

-- social_blocks — YALNIZCA blocker kendi satırlarını görür/yönetir (S1 §13
-- "blocker controls their own block rows"). Engellenen taraf kendisine karşı
-- kurulmuş bir satırı RLS üzerinden hiç GÖREMEZ/SİLEMEZ (S1 §20 test 25 "B
-- cannot remove A's block" bunu doğrudan sınar) — guard trigger'ın SECURITY
-- DEFINER olmasının gerekçesi tam olarak bu görünürlük kısıtıdır.
create policy "select_own_blocks" on "public"."social_blocks"
  for select to authenticated using (blocker_user_id = auth.uid());
--> statement-breakpoint
create policy "insert_own_block" on "public"."social_blocks"
  for insert to authenticated with check (blocker_user_id = auth.uid());
--> statement-breakpoint
create policy "delete_own_block" on "public"."social_blocks"
  for delete to authenticated using (blocker_user_id = auth.uid());
--> statement-breakpoint

-- Grant sertleştirmesi — Supabase'in proje-seviyesi ALTER DEFAULT PRIVILEGES'i
-- yeni tablolara otomatik olarak `authenticated`e tablo-seviyeli UPDATE de
-- verir (0031/0032'nin aynı bulgusu, canlıda doğrulanmış); RLS tek başına
-- yeterli olsa da bu proje UPDATE'i her zaman application'ın FİİLEN yazdığı
-- kolonlarla sınırlıyor (least privilege, aynı desen tekrar uygulanıyor).
revoke update on table "public"."social_profiles" from "authenticated";
--> statement-breakpoint
grant update (username, display_name, bio, avatar_url, account_visibility) on table "public"."social_profiles" to "authenticated";
--> statement-breakpoint
revoke update on table "public"."social_follows" from "authenticated";
--> statement-breakpoint
grant update (status) on table "public"."social_follows" to "authenticated";
--> statement-breakpoint
-- social_blocks hiçbir zaman UPDATE edilmez (yalnızca INSERT/DELETE) — 0032'nin
-- sütun-seviyeli deseninden farklı olarak burada meşru hiçbir UPDATE senaryosu
-- yok, bu yüzden tablo-seviyeli UPDATE geri verilmeden tamamen kaldırılıyor.
revoke update on table "public"."social_blocks" from "authenticated";
--> statement-breakpoint

-- handle_new_user() genişletmesi — auth.users INSERT artık İKİ satır üretir:
-- profiles (migration 0022) + social_profiles (bu migration), AYNI trigger/
-- transaction'da (tek lifecycle-owner ilkesi, P1-Ea ile aynı). Trigger'ın
-- kendisi (`on_auth_user_created`) DEĞİŞMİYOR — yalnızca çağırdığı
-- fonksiyonun gövdesi CREATE OR REPLACE ile genişliyor; mevcut REVOKE'lar
-- (0022) fonksiyonun OID'sine bağlı kaldığından burada tekrarlanmaz.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (user_id)
  values (new.id)
  on conflict (user_id) do nothing;

  insert into public.social_profiles (user_id)
  values (new.id)
  on conflict (user_id) do nothing;

  return new;
end;
$$;
--> statement-breakpoint

-- Backfill — trigger genişletilmeden ÖNCE var olan auth.users satırları için
-- social_profiles satırı henüz oluşmamıştır (0022'nin aynı deseni).
insert into "public"."social_profiles" (user_id)
select au.id
from auth.users au
left join "public"."social_profiles" sp on sp.user_id = au.id
where sp.user_id is null;
--> statement-breakpoint
-- Doğrulama (0022'nin backfill-verification deseniyle aynı).
do $$
declare
  missing_count int;
  duplicate_count int;
begin
  select count(*) into missing_count
  from auth.users au
  left join "public"."social_profiles" sp on sp.user_id = au.id
  where sp.user_id is null;
  if missing_count > 0 then
    raise exception 'Backfill doğrulama hatası: % auth.users satırının social_profiles karşılığı yok', missing_count;
  end if;

  select count(*) into duplicate_count
  from (select user_id, count(*) c from "public"."social_profiles" group by user_id having count(*) > 1) d;
  if duplicate_count > 0 then
    raise exception 'Backfill doğrulama hatası: % user_id birden fazla social_profiles satırına sahip', duplicate_count;
  end if;

  raise notice 'social_profiles backfill doğrulandı: eksik=0, duplicate=0.';
end $$;

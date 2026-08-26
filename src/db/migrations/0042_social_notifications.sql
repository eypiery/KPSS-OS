-- SOCIAL-S5 — Durable Notifications + Transactional Event Delivery.
--
-- `social_notifications` (drizzle-kit üretti, DEĞİŞTİRİLMEDİ). Bu dosyanın
-- geri kalanı (RLS, olay trigger'ları, grant sertleştirmesi) elle
-- eklenmiştir — 0038-0041'in aynı elle-genişletme deseni.
--
-- §2 ÇEKİRDEK İLKE: bildirim satırı YALNIZCA kaynak mutasyonla (follow/like/
-- comment INSERT/UPDATE/DELETE) AYNI transaction'da, trigger'lar aracılığıyla
-- doğar. Server Action / doğrudan Data API farkı YOKTUR — trigger, DML'i
-- yapan yolun türünden bağımsız olarak ateşlenir (§27).

CREATE TYPE "public"."social_notification_type" AS ENUM('follow', 'follow_request', 'follow_accepted', 'post_liked', 'post_commented');--> statement-breakpoint
CREATE TABLE "social_notifications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"recipient_user_id" uuid NOT NULL,
	"actor_user_id" uuid NOT NULL,
	"notification_type" "social_notification_type" NOT NULL,
	"post_id" uuid,
	"comment_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"read_at" timestamp with time zone,
	CONSTRAINT "social_notifications_source_consistency_check" CHECK (
        case notification_type
          when 'post_liked' then post_id is not null and comment_id is null
          when 'post_commented' then post_id is not null and comment_id is not null
          when 'follow' then post_id is null and comment_id is null
          when 'follow_request' then post_id is null and comment_id is null
          when 'follow_accepted' then post_id is null and comment_id is null
        end
      )
);
--> statement-breakpoint
ALTER TABLE "social_notifications" ADD CONSTRAINT "social_notifications_recipient_user_id_users_id_fk" FOREIGN KEY ("recipient_user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "social_notifications" ADD CONSTRAINT "social_notifications_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "social_notifications" ADD CONSTRAINT "social_notifications_post_id_social_posts_id_fk" FOREIGN KEY ("post_id") REFERENCES "public"."social_posts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "social_notifications" ADD CONSTRAINT "social_notifications_comment_id_social_post_comments_id_fk" FOREIGN KEY ("comment_id") REFERENCES "public"."social_post_comments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "social_notifications_recipient_created_idx" ON "social_notifications" USING btree ("recipient_user_id","created_at","id");--> statement-breakpoint
CREATE INDEX "social_notifications_recipient_unread_idx" ON "social_notifications" USING btree ("recipient_user_id") WHERE "social_notifications"."read_at" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "social_notifications_post_liked_dedupe_idx" ON "social_notifications" USING btree ("actor_user_id","post_id") WHERE "social_notifications"."notification_type" = 'post_liked';--> statement-breakpoint
CREATE UNIQUE INDEX "social_notifications_post_commented_dedupe_idx" ON "social_notifications" USING btree ("comment_id") WHERE "social_notifications"."notification_type" = 'post_commented';--> statement-breakpoint
CREATE UNIQUE INDEX "social_notifications_follow_dedupe_idx" ON "social_notifications" USING btree ("notification_type","actor_user_id","recipient_user_id") WHERE "social_notifications"."notification_type" in ('follow', 'follow_request', 'follow_accepted');--> statement-breakpoint

alter table "public"."social_notifications" enable row level security;
--> statement-breakpoint

-- =====================================================================
-- FOLLOW OLAYLARI (social_follows)
-- =====================================================================

-- INSERT — durum zaten INSERT anında bellidir (pending/accepted, §9'un
-- S1 follow modeli): accepted → 'follow', pending → 'follow_request'.
create or replace function public.trg_social_follows_notify_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'accepted' then
    insert into public.social_notifications (recipient_user_id, actor_user_id, notification_type)
    values (new.following_user_id, new.follower_user_id, 'follow')
    on conflict (notification_type, actor_user_id, recipient_user_id)
      where notification_type in ('follow', 'follow_request', 'follow_accepted')
      do nothing;
  elsif new.status = 'pending' then
    insert into public.social_notifications (recipient_user_id, actor_user_id, notification_type)
    values (new.following_user_id, new.follower_user_id, 'follow_request')
    on conflict (notification_type, actor_user_id, recipient_user_id)
      where notification_type in ('follow', 'follow_request', 'follow_accepted')
      do nothing;
  end if;
  return new;
end;
$$;
--> statement-breakpoint
revoke all on function public.trg_social_follows_notify_insert() from public;
--> statement-breakpoint
revoke all on function public.trg_social_follows_notify_insert() from anon, authenticated;
--> statement-breakpoint
create trigger trg_social_follows_notify_insert
  after insert on "public"."social_follows"
  for each row execute function public.trg_social_follows_notify_insert();
--> statement-breakpoint

-- UPDATE (yalnızca pending → accepted geçişinde, `WHEN` koşuluyla) — §11/§25
-- "isteği tüket + accepted bildirimi üret", TEK trigger çağrısında atomik.
-- `follow_accepted`in actor/recipient'ı §5 gereği TERS çevrilmiştir: actor =
-- kabul eden (following_user_id), recipient = orijinal istekçi (follower_user_id).
create or replace function public.trg_social_follows_notify_accept()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.social_notifications
    where notification_type = 'follow_request'
      and actor_user_id = new.follower_user_id
      and recipient_user_id = new.following_user_id;

  insert into public.social_notifications (recipient_user_id, actor_user_id, notification_type)
  values (new.follower_user_id, new.following_user_id, 'follow_accepted')
  on conflict (notification_type, actor_user_id, recipient_user_id)
    where notification_type in ('follow', 'follow_request', 'follow_accepted')
    do nothing;
  return new;
end;
$$;
--> statement-breakpoint
revoke all on function public.trg_social_follows_notify_accept() from public;
--> statement-breakpoint
revoke all on function public.trg_social_follows_notify_accept() from anon, authenticated;
--> statement-breakpoint
create trigger trg_social_follows_notify_accept
  after update on "public"."social_follows"
  for each row
  when (old.status = 'pending' and new.status = 'accepted')
  execute function public.trg_social_follows_notify_accept();
--> statement-breakpoint

-- DELETE — §11/§12 "cancel/reject/unfollow eski bildirimi siler". `follow_
-- accepted` BİLİNÇLİ OLARAK silinmez: o, "isteğin kabul EDİLDİĞİ" geçmiş bir
-- olayı temsil eder ve sonraki bir unfollow bu geçmiş gerçeği YALANLAMAZ —
-- yalnızca 'follow'/'follow_request' GÜNCEL ilişki durumunu iddia eder ve bu
-- yüzden ilişki bittiğinde bayatlar (§12 "keeps notification truth aligned
-- with current relationship" yalnızca bu ikisi için geçerlidir).
create or replace function public.trg_social_follows_notify_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.status = 'pending' then
    delete from public.social_notifications
      where notification_type = 'follow_request'
        and actor_user_id = old.follower_user_id
        and recipient_user_id = old.following_user_id;
  elsif old.status = 'accepted' then
    delete from public.social_notifications
      where notification_type = 'follow'
        and actor_user_id = old.follower_user_id
        and recipient_user_id = old.following_user_id;
  end if;
  return old;
end;
$$;
--> statement-breakpoint
revoke all on function public.trg_social_follows_notify_delete() from public;
--> statement-breakpoint
revoke all on function public.trg_social_follows_notify_delete() from anon, authenticated;
--> statement-breakpoint
create trigger trg_social_follows_notify_delete
  after delete on "public"."social_follows"
  for each row execute function public.trg_social_follows_notify_delete();
--> statement-breakpoint

-- =====================================================================
-- BEĞENİ OLAYLARI (social_post_likes)
-- =====================================================================

-- §6 "kendi gönderini beğenmek bildirim ÜRETMEZ" — `post_owner <> new.user_id`
-- kontrolü BURADA (follow'un aksine) gerekli: kendi gönderini beğenmek S4'te
-- açıkça İZİN VERİLEN bir eylemdir, yalnızca bildirim üretmez.
create or replace function public.trg_social_post_likes_notify_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  post_owner uuid;
begin
  select user_id into post_owner from public.social_posts where id = new.post_id;
  if post_owner is not null and post_owner <> new.user_id then
    insert into public.social_notifications (recipient_user_id, actor_user_id, notification_type, post_id)
    values (post_owner, new.user_id, 'post_liked', new.post_id)
    on conflict (actor_user_id, post_id) where notification_type = 'post_liked' do nothing;
  end if;
  return new;
end;
$$;
--> statement-breakpoint
revoke all on function public.trg_social_post_likes_notify_insert() from public;
--> statement-breakpoint
revoke all on function public.trg_social_post_likes_notify_insert() from anon, authenticated;
--> statement-breakpoint
create trigger trg_social_post_likes_notify_insert
  after insert on "public"."social_post_likes"
  for each row execute function public.trg_social_post_likes_notify_insert();
--> statement-breakpoint

-- §9 "unlike, karşılık gelen post_liked bildirimini siler" — sonraki bir
-- yeniden-beğenme, dedupe index sil-sonra-ekle sırasıyla ÇAKIŞMADAN taze bir
-- bildirim üretebilir (§9 "then a later re-like can create a fresh valid
-- notification").
create or replace function public.trg_social_post_likes_notify_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.social_notifications
    where notification_type = 'post_liked'
      and actor_user_id = old.user_id
      and post_id = old.post_id;
  return old;
end;
$$;
--> statement-breakpoint
revoke all on function public.trg_social_post_likes_notify_delete() from public;
--> statement-breakpoint
revoke all on function public.trg_social_post_likes_notify_delete() from anon, authenticated;
--> statement-breakpoint
create trigger trg_social_post_likes_notify_delete
  after delete on "public"."social_post_likes"
  for each row execute function public.trg_social_post_likes_notify_delete();
--> statement-breakpoint

-- =====================================================================
-- YORUM OLAYLARI (social_post_comments)
-- =====================================================================

-- Yalnızca INSERT — DELETE için AYRI bir trigger YOK: `social_notifications.
-- comment_id`nin `ON DELETE CASCADE`si (yukarısı) yorum silindiğinde
-- bildirimi zaten otomatik kaldırır (§10 "do not add separate application
-- cleanup unless proven necessary" — burada GEREKMİYOR, ampirik olarak da
-- entegrasyon testinde doğrulanmıştır).
create or replace function public.trg_social_post_comments_notify_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  post_owner uuid;
begin
  select user_id into post_owner from public.social_posts where id = new.post_id;
  if post_owner is not null and post_owner <> new.user_id then
    insert into public.social_notifications (recipient_user_id, actor_user_id, notification_type, post_id, comment_id)
    values (post_owner, new.user_id, 'post_commented', new.post_id, new.id)
    on conflict (comment_id) where notification_type = 'post_commented' do nothing;
  end if;
  return new;
end;
$$;
--> statement-breakpoint
revoke all on function public.trg_social_post_comments_notify_insert() from public;
--> statement-breakpoint
revoke all on function public.trg_social_post_comments_notify_insert() from anon, authenticated;
--> statement-breakpoint
create trigger trg_social_post_comments_notify_insert
  after insert on "public"."social_post_comments"
  for each row execute function public.trg_social_post_comments_notify_insert();
--> statement-breakpoint

-- =====================================================================
-- RLS (§14/§15/§16/§17)
-- =====================================================================

-- SELECT — yalnızca alıcı, VE engelleme YOKSA (S2.1'in caller-bound
-- yardımcısı, arbitrary-pair probing riski olmadan yeniden kullanılır).
create policy "select_own_visible" on "public"."social_notifications"
  for select to authenticated using (
    recipient_user_id = auth.uid()
    and not public.social_has_block_with_current_user(actor_user_id)
  );
--> statement-breakpoint

-- UPDATE — yalnızca alıcı, yalnızca `read_at` (kolon-kapsamlı GRANT
-- aşağıda). INSERT/DELETE policy'si BİLEREK yok — §14 "bu kritik": istemci
-- doğrudan bir bildirim sahteleyemez çünkü o yazma yolu hiç yok.
create policy "update_own_read_state" on "public"."social_notifications"
  for update to authenticated using (recipient_user_id = auth.uid()) with check (recipient_user_id = auth.uid());
--> statement-breakpoint

-- Grant sertleştirmesi — S2/S4'ün aynı "meşru olmayan geniş grant'ı tamamen
-- kaldır" deseni. INSERT/DELETE'i AÇIKÇA revoke etmek (policy zaten reddediyor
-- olsa da) §14'ün vurgusuna uygun ikinci bir kilit katmanıdır.
revoke insert on table "public"."social_notifications" from "authenticated";
--> statement-breakpoint
revoke delete on table "public"."social_notifications" from "authenticated";
--> statement-breakpoint
revoke update on table "public"."social_notifications" from "authenticated";
--> statement-breakpoint
grant update (read_at) on table "public"."social_notifications" to "authenticated";

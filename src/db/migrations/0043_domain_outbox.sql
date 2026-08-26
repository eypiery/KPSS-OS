CREATE TYPE "public"."domain_outbox_event_type" AS ENUM('social.post.created', 'social.post.deleted', 'social.like.created', 'social.like.deleted', 'social.comment.created', 'social.comment.deleted', 'social.follow.changed', 'study.session.completed');--> statement-breakpoint
CREATE TABLE "domain_outbox" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"event_type" "domain_outbox_event_type" NOT NULL,
	"aggregate_type" text NOT NULL,
	"aggregate_id" text NOT NULL,
	"actor_user_id" uuid,
	"payload" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"processed_at" timestamp with time zone,
	"attempt_count" integer DEFAULT 0 NOT NULL,
	"last_error" text,
	CONSTRAINT "domain_outbox_attempt_count_check" CHECK ("domain_outbox"."attempt_count" >= 0)
);
--> statement-breakpoint
CREATE INDEX "domain_outbox_unprocessed_idx" ON "domain_outbox" USING btree ("created_at","id") WHERE "domain_outbox"."processed_at" is null;
--> statement-breakpoint

-- DB-SCALE-B §12 — outbox TAMAMEN dahili altyapıdır. RLS enable + HİÇBİR
-- politika (default-deny) + tablo-seviyeli grant'ların açıkça revoke
-- edilmesi (RLS'in kendisiyle ÇİFT katman — `select_all_authenticated`
-- gibi bir politika hiç YOK, bu yüzden `authenticated`/`anon` için SELECT/
-- INSERT/UPDATE/DELETE'in HİÇBİRİ mümkün değildir). Service-role (`db/
-- client.ts`) RLS'i zaten bypass eder — claim/process fonksiyonları BUNU
-- kullanır, aşağıdaki kısıtlamalardan etkilenmez.
alter table "public"."domain_outbox" enable row level security;
--> statement-breakpoint
revoke all on table "public"."domain_outbox" from public;
--> statement-breakpoint
revoke all on table "public"."domain_outbox" from anon, authenticated;
--> statement-breakpoint

-- ============================================================
-- DB-SCALE-B §4 — same-transaction outbox trigger'ları.
--
-- Tümü `security definer` + `set search_path = ''` + `public`/`anon`/
-- `authenticated`den `revoke all` (S5'in AYNI deseni, migration 0042) —
-- trigger çağrımı hiçbir zaman EXECUTE grant'ı GEREKTİRMEZ, yalnızca
-- kaynak tabloya INSERT/UPDATE/DELETE yetkisi (zaten var olan RLS/grant)
-- gerektirir. `domain_outbox`e INSERT eden KOD BU FONKSİYONLARDIR —
-- `authenticated`in outbox'a doğrudan bir INSERT yolu YOKTUR (yukarıdaki
-- revoke), bu yüzden kaynak satır ile outbox satırı ASLA ayrışamaz (§1/§4
-- "source mutation and outbox row cannot diverge").
--
-- `actor_user_id`in `auth.users`e FK'si BİLİNÇLİ OLARAK YOK (bkz. `db/
-- schema/outbox.ts` dosya-üstü yorumu) — bir kullanıcı silindiğinde CASCADE
-- onun social_posts/likes/comments/follows/study_sessions satırlarını siler,
-- bu da AŞAĞIDAKİ delete trigger'larını tetikler; onlar `old.user_id`yi
-- (AYNI transaction'da silinmekte olan kullanıcı) referans veren YENİ bir
-- outbox satırı INSERT eder — bir FK burada bu YENİ INSERT'i ihlal ederdi.
-- ============================================================

-- social_posts — INSERT (§3 social.post.created). `authenticated`in bu
-- tabloya HİÇ INSERT policy'si yok (S2) — bugün yalnızca service-role
-- yazar; trigger yine de burada durur (savunma derinliği + tek, tutarlı
-- mekanizma — S6 §11'in "mevcut olanı tercih et" ilkesiyle aynı ruh).
create or replace function public.trg_social_posts_outbox_insert() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.domain_outbox (event_type, aggregate_type, aggregate_id, actor_user_id, payload)
  values (
    'social.post.created',
    'social_post',
    new.id::text,
    new.user_id,
    jsonb_build_object('postId', new.id, 'userId', new.user_id, 'postType', new.post_type, 'visibility', new.visibility)
  );
  return new;
end;
$$;
--> statement-breakpoint
revoke all on function public.trg_social_posts_outbox_insert() from public;
--> statement-breakpoint
revoke all on function public.trg_social_posts_outbox_insert() from anon, authenticated;
--> statement-breakpoint
create trigger trg_social_posts_outbox_insert
  after insert on "public"."social_posts"
  for each row execute function public.trg_social_posts_outbox_insert();
--> statement-breakpoint

-- social_posts — DELETE (§3 social.post.deleted). `deletePostCore` (S2)
-- `withRlsDb` kullanır (RLS-authenticated yol) — bu yüzden trigger BURADA
-- (§4 "preferred: DB triggers for tables mutated through valid Data API /
-- RLS paths") zorunludur, uygulama-transaction'ı YETERLİ olmazdı.
create or replace function public.trg_social_posts_outbox_delete() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.domain_outbox (event_type, aggregate_type, aggregate_id, actor_user_id, payload)
  values (
    'social.post.deleted',
    'social_post',
    old.id::text,
    old.user_id,
    jsonb_build_object('postId', old.id, 'userId', old.user_id)
  );
  return old;
end;
$$;
--> statement-breakpoint
revoke all on function public.trg_social_posts_outbox_delete() from public;
--> statement-breakpoint
revoke all on function public.trg_social_posts_outbox_delete() from anon, authenticated;
--> statement-breakpoint
create trigger trg_social_posts_outbox_delete
  after delete on "public"."social_posts"
  for each row execute function public.trg_social_posts_outbox_delete();
--> statement-breakpoint

-- social_post_likes — INSERT/DELETE (§3 social.like.created/deleted).
-- Composite PK (post_id, user_id) — `aggregate_id` "post_id:user_id" metni
-- (bkz. `db/schema/outbox.ts` dosya-üstü yorumu).
create or replace function public.trg_social_post_likes_outbox_insert() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.domain_outbox (event_type, aggregate_type, aggregate_id, actor_user_id, payload)
  values (
    'social.like.created',
    'social_post_like',
    new.post_id::text || ':' || new.user_id::text,
    new.user_id,
    jsonb_build_object('postId', new.post_id, 'userId', new.user_id)
  );
  return new;
end;
$$;
--> statement-breakpoint
revoke all on function public.trg_social_post_likes_outbox_insert() from public;
--> statement-breakpoint
revoke all on function public.trg_social_post_likes_outbox_insert() from anon, authenticated;
--> statement-breakpoint
create trigger trg_social_post_likes_outbox_insert
  after insert on "public"."social_post_likes"
  for each row execute function public.trg_social_post_likes_outbox_insert();
--> statement-breakpoint

create or replace function public.trg_social_post_likes_outbox_delete() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.domain_outbox (event_type, aggregate_type, aggregate_id, actor_user_id, payload)
  values (
    'social.like.deleted',
    'social_post_like',
    old.post_id::text || ':' || old.user_id::text,
    old.user_id,
    jsonb_build_object('postId', old.post_id, 'userId', old.user_id)
  );
  return old;
end;
$$;
--> statement-breakpoint
revoke all on function public.trg_social_post_likes_outbox_delete() from public;
--> statement-breakpoint
revoke all on function public.trg_social_post_likes_outbox_delete() from anon, authenticated;
--> statement-breakpoint
create trigger trg_social_post_likes_outbox_delete
  after delete on "public"."social_post_likes"
  for each row execute function public.trg_social_post_likes_outbox_delete();
--> statement-breakpoint

-- social_post_comments — INSERT/DELETE (§3 social.comment.created/deleted).
-- Tek `id` PK'sı var — `aggregate_id` doğrudan `id::text`. `actor_user_id`
-- her zaman YORUMUN KENDİ yazarıdır (`old.user_id`/`new.user_id`) — DELETE
-- için bu, "kim sildi" DEĞİL "kimin yorumu silindi" anlamına gelir (RLS
-- `delete_own_or_post_owner` politikası gereği silen taraf yorum sahibi
-- VEYA gönderi sahibi olabilir, bkz. `application/social/comments.ts`);
-- outbox burada bir "kim tetikledi" denetim izi DEĞİL, "kimin içeriği
-- etkilendi" kararlı bir referans sağlar — payload zaten postId/commentId
-- taşıdığından downstream tüketici tam bağlamı KAYBETMEZ.
create or replace function public.trg_social_post_comments_outbox_insert() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.domain_outbox (event_type, aggregate_type, aggregate_id, actor_user_id, payload)
  values (
    'social.comment.created',
    'social_post_comment',
    new.id::text,
    new.user_id,
    jsonb_build_object('commentId', new.id, 'postId', new.post_id, 'userId', new.user_id)
  );
  return new;
end;
$$;
--> statement-breakpoint
revoke all on function public.trg_social_post_comments_outbox_insert() from public;
--> statement-breakpoint
revoke all on function public.trg_social_post_comments_outbox_insert() from anon, authenticated;
--> statement-breakpoint
create trigger trg_social_post_comments_outbox_insert
  after insert on "public"."social_post_comments"
  for each row execute function public.trg_social_post_comments_outbox_insert();
--> statement-breakpoint

create or replace function public.trg_social_post_comments_outbox_delete() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.domain_outbox (event_type, aggregate_type, aggregate_id, actor_user_id, payload)
  values (
    'social.comment.deleted',
    'social_post_comment',
    old.id::text,
    old.user_id,
    jsonb_build_object('commentId', old.id, 'postId', old.post_id, 'userId', old.user_id)
  );
  return old;
end;
$$;
--> statement-breakpoint
revoke all on function public.trg_social_post_comments_outbox_delete() from public;
--> statement-breakpoint
revoke all on function public.trg_social_post_comments_outbox_delete() from anon, authenticated;
--> statement-breakpoint
create trigger trg_social_post_comments_outbox_delete
  after delete on "public"."social_post_comments"
  for each row execute function public.trg_social_post_comments_outbox_delete();
--> statement-breakpoint

-- social_follows — INSERT/UPDATE/DELETE, TEK birleşik olay türü (§3
-- "social.follow.changed") — ayrım `payload.action` alanındadır
-- ('created'|'updated'|'removed'), YENİ enum değerleri DEĞİL (dosya-üstü
-- yorum). `actor_user_id` = `coalesce(auth.uid(), follower_user_id)`:
-- INSERT'te (takip/istek) aktör zaten follower'ın kendisidir; UPDATE'te
-- (kabul) GERÇEK aktör hedef taraftır (`acceptFollowRequestCore` `withRlsDb`
-- ile çalışır, bu yüzden `auth.uid()` bu transaction'da GÜVENİLİR biçimde
-- ayarlıdır) — `auth.uid()` mevcut olduğunda ondan tercih edilir, YALNIZCA
-- teorik bir gelecekteki service-role yolu için follower'a düşer.
create or replace function public.trg_social_follows_outbox() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_action text;
  v_follower uuid;
  v_following uuid;
  v_status public.follow_status;
  v_actor uuid;
begin
  if TG_OP = 'DELETE' then
    v_action := 'removed';
    v_follower := old.follower_user_id;
    v_following := old.following_user_id;
    v_status := old.status;
  elsif TG_OP = 'INSERT' then
    v_action := 'created';
    v_follower := new.follower_user_id;
    v_following := new.following_user_id;
    v_status := new.status;
  else
    v_action := 'updated';
    v_follower := new.follower_user_id;
    v_following := new.following_user_id;
    v_status := new.status;
  end if;

  v_actor := coalesce(auth.uid(), v_follower);

  insert into public.domain_outbox (event_type, aggregate_type, aggregate_id, actor_user_id, payload)
  values (
    'social.follow.changed',
    'social_follow',
    v_follower::text || ':' || v_following::text,
    v_actor,
    jsonb_build_object('followerUserId', v_follower, 'followingUserId', v_following, 'status', v_status, 'action', v_action)
  );

  if TG_OP = 'DELETE' then
    return old;
  else
    return new;
  end if;
end;
$$;
--> statement-breakpoint
revoke all on function public.trg_social_follows_outbox() from public;
--> statement-breakpoint
revoke all on function public.trg_social_follows_outbox() from anon, authenticated;
--> statement-breakpoint
create trigger trg_social_follows_outbox
  after insert or update or delete on "public"."social_follows"
  for each row execute function public.trg_social_follows_outbox();
--> statement-breakpoint

-- study_sessions — INSERT (§3 study.session.completed). Bir `study_session`
-- satırının KENDİSİ "tamamlanmış bir çalışma kaydı"dır (10.6 "Quick Log") —
-- ayrı bir durum-geçişi YOK, INSERT = olay. `authenticated` bu tabloya
-- doğrudan RLS ile yazar (kişisel CRUD) — trigger BU YÜZDEN zorunludur
-- (§4, S6'daki AYNI "RLS-yazılabilir kaynak → trigger" ilkesi).
create or replace function public.trg_study_sessions_outbox_insert() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.domain_outbox (event_type, aggregate_type, aggregate_id, actor_user_id, payload)
  values (
    'study.session.completed',
    'study_session',
    new.id::text,
    new.user_id,
    jsonb_build_object('studySessionId', new.id, 'userId', new.user_id, 'subjectId', new.subject_id, 'topicId', new.topic_id)
  );
  return new;
end;
$$;
--> statement-breakpoint
revoke all on function public.trg_study_sessions_outbox_insert() from public;
--> statement-breakpoint
revoke all on function public.trg_study_sessions_outbox_insert() from anon, authenticated;
--> statement-breakpoint
create trigger trg_study_sessions_outbox_insert
  after insert on "public"."study_sessions"
  for each row execute function public.trg_study_sessions_outbox_insert();
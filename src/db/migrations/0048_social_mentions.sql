ALTER TYPE "public"."social_notification_type" ADD VALUE 'post_mentioned';--> statement-breakpoint
ALTER TYPE "public"."social_notification_type" ADD VALUE 'comment_mentioned';--> statement-breakpoint
CREATE TABLE "social_mentions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"actor_user_id" uuid NOT NULL,
	"mentioned_user_id" uuid NOT NULL,
	"post_id" uuid NOT NULL,
	"comment_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "social_mentions_no_self_mention_check" CHECK ("social_mentions"."actor_user_id" <> "social_mentions"."mentioned_user_id")
);
--> statement-breakpoint
ALTER TABLE "social_mentions" ADD CONSTRAINT "social_mentions_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "social_mentions" ADD CONSTRAINT "social_mentions_mentioned_user_id_users_id_fk" FOREIGN KEY ("mentioned_user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "social_mentions" ADD CONSTRAINT "social_mentions_post_id_social_posts_id_fk" FOREIGN KEY ("post_id") REFERENCES "public"."social_posts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
-- `social_mentions_comment_id_post_id_fk` (aşağıda) `social_post_comments(id,
-- post_id)` üzerinde bir UNIQUE gerektirir — bu yüzden composite FK'den ÖNCE
-- gelmesi gerekir (drizzle-kit'in ürettiği doğal sıra bunu SONRAYA koyuyordu,
-- elle yeniden sıralandı; Postgres referans edilen kolonlarda ZATEN bir
-- unique constraint/index OLMASINI şart koşar).
ALTER TABLE "social_post_comments" ADD CONSTRAINT "social_post_comments_id_post_id_key" UNIQUE("id","post_id");--> statement-breakpoint
ALTER TABLE "social_mentions" ADD CONSTRAINT "social_mentions_comment_id_post_id_fk" FOREIGN KEY ("comment_id","post_id") REFERENCES "public"."social_post_comments"("id","post_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "social_mentions_post_id_idx" ON "social_mentions" USING btree ("post_id");--> statement-breakpoint
CREATE UNIQUE INDEX "social_mentions_post_mention_dedupe_idx" ON "social_mentions" USING btree ("post_id","mentioned_user_id") WHERE "social_mentions"."comment_id" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "social_mentions_comment_mention_dedupe_idx" ON "social_mentions" USING btree ("comment_id","mentioned_user_id") WHERE "social_mentions"."comment_id" is not null;
--> statement-breakpoint

-- NOT: `social_notifications_source_consistency_check` genişletmesi VE yeni
-- bildirim-dedupe index'leri KASITLI OLARAK BURADA DEĞİL, AYRI bir sonraki
-- migration'dadır (0049) — Postgres "unsafe use of new value ... New enum
-- values must be committed before they can be used" (ampirik olarak burada
-- keşfedildi: bir CHECK/partial-index İFADESİ, bu migration'ın KENDİSİNİN
-- yeni eklediği enum değerlerini AYNI transaction içinde KULLANAMAZ — bir
-- trigger FONKSİYON GÖVDESİNİN aksine, ki o yalnızca ilk ÇAĞRILDIĞINDA,
-- HER ZAMAN SONRAKİ/zaten commit edilmiş bir transaction'da derlenir, bkz.
-- DB-SCALE-B'nin AYNI ampirik bulgusu). Aşağıdaki trigger'ların gövdeleri bu
-- yüzden GÜVENLİDİR (yalnızca metin, ilk çağrıya kadar hiç değerlendirilmez).

alter table "public"."social_mentions" enable row level security;
--> statement-breakpoint

-- UPDATE/DELETE — `authenticated` için HİÇ politika YOK (§19 "no legitimate
-- mutation path" — mention edge'leri, oluşturulduktan sonra hiçbir zaman
-- güncellenmez/silinmez, yalnızca CASCADE ile kaybolur).
--
-- INSERT — §19 "prefer server-authoritative mention persistence, actor/
-- mentioned/post/comment sahteleneMEZ". Post kaynaklı bahisler SERVICE-ROLE
-- `db.transaction()` ile yazılır (RLS zaten bypass), ama yorum kaynaklı
-- bahisler `withRlsDb` (authenticated) ile AYNI transaction'da yazılmalıdır
-- (§8 atomiklik) — bu politika O yol için gerekli TEK meşru INSERT kapısıdır.
-- WITH CHECK üç şeyi birden zorlar: (1) `actor_user_id = auth.uid()` — istemci
-- başkası adına bahis oluşturamaz; (2) hedef post/yorum GERÇEKTEN `auth.uid()`e
-- AİT olmalı — bir bahis yalnızca KENDİ oluşturduğun içerikten doğabilir,
-- başkasının post'una bahis "enjekte" edilemez; (3) `comment_id`/`post_id`
-- ayrımı `social_mentions`in KENDİ semantiğiyle (§2) tutarlı tutulur.
-- `mentioned_user_id`nin METİNDE gerçekten geçtiğinin doğrulanması (parser
-- eşleşmesi) RLS'in YAPAMAYACAĞI/YAPMAMASI gereken bir iştir — bu, "server-
-- authoritative" TypeScript katmanına (application/social/mentions.ts)
-- BİLİNÇLİ OLARAK bırakılan güven sınırıdır.
create policy "insert_own_mention" on "public"."social_mentions"
  for insert to authenticated with check (
    actor_user_id = auth.uid()
    and (
      (comment_id is null and exists (
        select 1 from "public"."social_posts" sp where sp.id = post_id and sp.user_id = auth.uid()
      ))
      or (comment_id is not null and exists (
        select 1 from "public"."social_post_comments" sc where sc.id = comment_id and sc.post_id = post_id and sc.user_id = auth.uid()
      ))
    )
  );
--> statement-breakpoint

-- SELECT — §19 "this phase does not need a public who-was-mentioned
-- endpoint" İÇİN kasıtlı olarak DAR tutulur: yalnızca KENDİ oluşturduğun
-- bahisler (`actor_user_id = auth.uid()`) — "kim beni bahsetti" GÖRÜLEMEZ,
-- yalnızca "ben kimi bahsettim" (zaten kendi post/yorumunun METNİNDEN
-- BİLDİĞİN bir bilgi). Bu politika BİR ÜRÜN OKUMA İHTİYACINDAN DEĞİL, salt
-- teknik bir Postgres gereksiniminden doğar: `ON CONFLICT (...) WHERE ...
-- DO NOTHING` (application/social/mentions.ts, dedupe §5) RLS ALTINDA bir
-- SELECT politikası OLMADAN "permission denied"/"new row violates row-level
-- security policy" ile başarısız olur (ampirik olarak keşfedildi — çatışma
-- çıkarımının var olan satırları OKUYABİLMESİ gerekir). Post kaynaklı
-- bahisler (service-role) bundan ETKİLENMEZ, yalnızca yorum yolu (`withRlsDb`)
-- bu politikaya ihtiyaç duyar.
create policy "select_own_mention" on "public"."social_mentions"
  for select to authenticated using (actor_user_id = auth.uid());
--> statement-breakpoint

-- Kolon-seviyeli grant sertleştirmesi — `select_own_mention` yukarıdaki
-- SATIR filtresini uygular, ama Supabase'in geniş tablo-seviyeli varsayılan
-- SELECT grant'ı (0031/0032'nin AYNI bulgusu) hâlâ TÜM kolonları açardı.
-- Yalnızca `ON CONFLICT` çatışma çıkarımının fiilen dokunduğu 3 kolon
-- (`post_id`/`comment_id`/`mentioned_user_id`) grant edilir — `id`/
-- `actor_user_id`/`created_at` BİLEREK dışarıda bırakılır (`0032`nin AYNI
-- "yalnızca fiilen kullanılan kolonlar" ilkesi; `actor_user_id` zaten WITH
-- CHECK'te bir DEĞER olarak yazılır, okunması GEREKMEZ).
revoke select on table "public"."social_mentions" from "authenticated";
--> statement-breakpoint
grant select (post_id, comment_id, mentioned_user_id) on table "public"."social_mentions" to "authenticated";
--> statement-breakpoint
revoke update, delete on table "public"."social_mentions" from "authenticated";
--> statement-breakpoint
revoke all on table "public"."social_mentions" from "anon";
--> statement-breakpoint

-- §11 — Engelleme guard'ı. `social_follows`in (migration 0038) BİREBİR AYNI
-- SECURITY DEFINER deseni: `social_blocks` üzerindeki SELECT politikası
-- yalnızca blocker'a izin verdiğinden, RLS bypass EDİLMEZSE "beni kim
-- engelledi" yönü hiç görülemezdi. TEK FARK: `social_follows` guard'ı bir
-- İSTİSNA fırlatır (tek, doğrudan kullanıcı eylemi başarısız olmalı), BU
-- guard ise BEFORE INSERT'ten `null` DÖNER — bir post/yorumda 10'a kadar
-- bahis olabilir (§9), BİRİNİN engelli olması TÜM post/yorum oluşturma
-- işlemini asla başarısız KILMAMALI (§11/§12) — satır sessizce atlanır,
-- kimin kimi engellediği SIZDIRILMAZ.
create or replace function public.trg_social_mentions_block_guard() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (
    select 1 from public.social_blocks b
    where (b.blocker_user_id = new.actor_user_id and b.blocked_user_id = new.mentioned_user_id)
       or (b.blocker_user_id = new.mentioned_user_id and b.blocked_user_id = new.actor_user_id)
  ) then
    return null;
  end if;
  return new;
end;
$$;
--> statement-breakpoint
revoke all on function public.trg_social_mentions_block_guard() from public;
--> statement-breakpoint
revoke all on function public.trg_social_mentions_block_guard() from anon, authenticated;
--> statement-breakpoint
create trigger trg_social_mentions_block_guard before insert on "public"."social_mentions"
  for each row execute function public.trg_social_mentions_block_guard();
--> statement-breakpoint

-- §8/§14 — bildirim, `social_post_comments`in (migration 0042) AYNI ilkesiyle
-- YALNIZCA bu tablonun trigger'ından doğar: kaynak (`social_mentions`) İLE
-- bildirim AYNI transaction'da, birlikte ya-hep-ya-hiç yazılır. Kendi kendini
-- bahsetme burada AYRICA kontrol EDİLMEZ — `social_mentions_no_self_mention_
-- check` (yukarısı) bunu zaten yapısal olarak imkânsız kılar, bu satıra hiç
-- ULAŞILAMAZ.
create or replace function public.trg_social_mentions_notify_insert() returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.comment_id is null then
    insert into public.social_notifications (recipient_user_id, actor_user_id, notification_type, post_id, comment_id)
    values (new.mentioned_user_id, new.actor_user_id, 'post_mentioned', new.post_id, null)
    on conflict (recipient_user_id, actor_user_id, post_id) where notification_type = 'post_mentioned' do nothing;
  else
    insert into public.social_notifications (recipient_user_id, actor_user_id, notification_type, post_id, comment_id)
    values (new.mentioned_user_id, new.actor_user_id, 'comment_mentioned', new.post_id, new.comment_id)
    on conflict (recipient_user_id, comment_id) where notification_type = 'comment_mentioned' do nothing;
  end if;
  return new;
end;
$$;
--> statement-breakpoint
revoke all on function public.trg_social_mentions_notify_insert() from public;
--> statement-breakpoint
revoke all on function public.trg_social_mentions_notify_insert() from anon, authenticated;
--> statement-breakpoint
create trigger trg_social_mentions_notify_insert after insert on "public"."social_mentions"
  for each row execute function public.trg_social_mentions_notify_insert();
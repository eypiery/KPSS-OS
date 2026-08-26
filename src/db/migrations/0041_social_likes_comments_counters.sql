-- SOCIAL-S4 — Likes + Comments + Server-Authoritative Counters.
--
-- `social_post_likes`/`social_post_comments` tabloları + `social_posts`e
-- iki sayaç kolonu (drizzle-kit üretti, DEĞİŞTİRİLMEDİ). Bu dosyanın geri
-- kalanı (RLS, sayaç trigger'ları, grant sertleştirmesi) elle eklenmiştir —
-- 0038/0039/0040'ın aynı elle-genişletme deseni.

CREATE TABLE "social_post_likes" (
	"post_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "social_post_likes_post_id_user_id_pk" PRIMARY KEY("post_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "social_post_comments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"post_id" uuid NOT NULL,
	"user_id" uuid DEFAULT auth.uid() NOT NULL,
	"body" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "social_post_comments_body_length_check" CHECK (char_length("social_post_comments"."body") between 1 and 500)
);
--> statement-breakpoint
ALTER TABLE "social_posts" ADD COLUMN "likes_count" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "social_posts" ADD COLUMN "comments_count" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "social_post_likes" ADD CONSTRAINT "social_post_likes_post_id_social_posts_id_fk" FOREIGN KEY ("post_id") REFERENCES "public"."social_posts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "social_post_likes" ADD CONSTRAINT "social_post_likes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "social_post_comments" ADD CONSTRAINT "social_post_comments_post_id_social_posts_id_fk" FOREIGN KEY ("post_id") REFERENCES "public"."social_posts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "social_post_comments" ADD CONSTRAINT "social_post_comments_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "social_post_comments_post_created_idx" ON "social_post_comments" USING btree ("post_id","created_at","id");--> statement-breakpoint
ALTER TABLE "social_posts" ADD CONSTRAINT "social_posts_likes_count_check" CHECK ("social_posts"."likes_count" >= 0);--> statement-breakpoint
ALTER TABLE "social_posts" ADD CONSTRAINT "social_posts_comments_count_check" CHECK ("social_posts"."comments_count" >= 0);--> statement-breakpoint

alter table "public"."social_post_likes" enable row level security;
--> statement-breakpoint
alter table "public"."social_post_comments" enable row level security;
--> statement-breakpoint

-- SAYAÇ TRİGGER'LARI (§10/§11) — atomik `SET x = x ± 1`, JS'de okuyup-yazma
-- YOK, bu yüzden eşzamanlı beğeni/yorum yarışlarında bile satır-seviyeli
-- kilitlenme sayesinde her zaman doğru (§23/§24/§25 concurrency gereksinimi).
-- SECURITY DEFINER ZORUNLU: `authenticated`in `social_posts` üzerinde HİÇ
-- UPDATE grant'ı yok (S2'den beri, "verified alanlar sahtelenemez" ilkesiyle
-- aynı korumanın altında) — trigger bu korumayı SECURITY DEFINER ile
-- (yalnızca kendi dar sayaç güncellemesi için) aşar, `handle_new_user()`/
-- `trg_social_follows_block_guard()` ile AYNI hardening (boş search_path,
-- trigger-only — RPC EXECUTE grant'ı GEREKMEZ, bkz. §11 "trigger invocation
-- itself does not require RPC execution grants").
--
-- §13 "post silinirken sayaç azaltmaya ÇALIŞMA" — burada özel bir dal YOK,
-- çünkü GEREKMİYOR: `social_posts` satırı `DELETE FROM social_posts`
-- tarafından silindiğinde, bu komutun kendi ON DELETE CASCADE eylemi
-- `social_post_likes`/`social_post_comments` satırlarını AYNI komutun
-- ardışık bir adımı olarak siler — bu noktada üst `social_posts` satırı o
-- transaction'ın komut-sayacı açısından ZATEN silinmiştir, bu yüzden
-- aşağıdaki `UPDATE ... WHERE id = old.post_id` HİÇBİR satırı eşleştirmez
-- ve sessizce no-op olur (hata YOK, gereksiz bir satır da YARATILMAZ).
-- Bu, entegrasyon testinde (`delete post cascades interactions safely`)
-- ampirik olarak da doğrulanmıştır — spekülasyon değildir.
create or replace function public.trg_social_post_likes_count()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    update public.social_posts set likes_count = likes_count + 1 where id = new.post_id;
    return new;
  else
    update public.social_posts set likes_count = likes_count - 1 where id = old.post_id;
    return old;
  end if;
end;
$$;
--> statement-breakpoint
revoke all on function public.trg_social_post_likes_count() from public;
--> statement-breakpoint
revoke all on function public.trg_social_post_likes_count() from anon, authenticated;
--> statement-breakpoint
create trigger trg_social_post_likes_count_ins
  after insert on "public"."social_post_likes"
  for each row execute function public.trg_social_post_likes_count();
--> statement-breakpoint
create trigger trg_social_post_likes_count_del
  after delete on "public"."social_post_likes"
  for each row execute function public.trg_social_post_likes_count();
--> statement-breakpoint

create or replace function public.trg_social_post_comments_count()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    update public.social_posts set comments_count = comments_count + 1 where id = new.post_id;
    return new;
  else
    update public.social_posts set comments_count = comments_count - 1 where id = old.post_id;
    return old;
  end if;
end;
$$;
--> statement-breakpoint
revoke all on function public.trg_social_post_comments_count() from public;
--> statement-breakpoint
revoke all on function public.trg_social_post_comments_count() from anon, authenticated;
--> statement-breakpoint
create trigger trg_social_post_comments_count_ins
  after insert on "public"."social_post_comments"
  for each row execute function public.trg_social_post_comments_count();
--> statement-breakpoint
create trigger trg_social_post_comments_count_del
  after delete on "public"."social_post_comments"
  for each row execute function public.trg_social_post_comments_count();
--> statement-breakpoint

-- social_post_likes RLS (§15) — SELECT BİLEREK dar: yalnızca "ben beğendim
-- mi" (viewerHasLiked) desteklenir, tüm beğenen grafiği ifşa edilmez.
create policy "select_own_like" on "public"."social_post_likes"
  for select to authenticated using (user_id = auth.uid());
--> statement-breakpoint
-- INSERT — görünürlük BURADA yeniden uygulanmaz: `social_posts` alt
-- sorgusu o tablonun KENDİ `select_visible` politikasına tabidir (RLS
-- transitively) — tek doğruluk kaynağı budur (§4 "do not duplicate a
-- weaker visibility implementation").
create policy "insert_own_like" on "public"."social_post_likes"
  for insert to authenticated with check (
    user_id = auth.uid()
    and exists (select 1 from "public"."social_posts" sp where sp.id = post_id)
  );
--> statement-breakpoint
-- DELETE — görünürlük şartı YOK: unlike her zaman güvenli/idempotent
-- olmalı (§5), sonradan engellenmiş/gizlenmiş bir gönderiden bile kendi
-- beğenisini kaldırabilmeli.
create policy "delete_own_like" on "public"."social_post_likes"
  for delete to authenticated using (user_id = auth.uid());
--> statement-breakpoint

-- social_post_comments RLS (§16).
create policy "select_visible" on "public"."social_post_comments"
  for select to authenticated using (
    exists (select 1 from "public"."social_posts" sp where sp.id = post_id)
    and not public.social_has_block_with_current_user(user_id)
  );
--> statement-breakpoint
create policy "insert_own_comment" on "public"."social_post_comments"
  for insert to authenticated with check (
    user_id = auth.uid()
    and exists (select 1 from "public"."social_posts" sp where sp.id = post_id)
  );
--> statement-breakpoint
-- DELETE — yorum sahibi YA DA gönderi sahibi (§8 V1 moderasyon kuralı).
create policy "delete_own_or_post_owner" on "public"."social_post_comments"
  for delete to authenticated using (
    user_id = auth.uid()
    or exists (select 1 from "public"."social_posts" sp where sp.id = post_id and sp.user_id = auth.uid())
  );
--> statement-breakpoint

-- Grant sertleştirmesi (§17) — her iki tabloda da geçerli hiçbir UPDATE
-- senaryosu yok (yorum gövdesi değişmez, beğeni yalnızca var/yok) — 0032/
-- 0039'un aynı "meşru kullanım yoksa tablo-seviyeli UPDATE'i tamamen
-- kaldır" deseni.
revoke update on table "public"."social_post_likes" from "authenticated";
--> statement-breakpoint
revoke update on table "public"."social_post_comments" from "authenticated";

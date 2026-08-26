CREATE TABLE "social_post_bookmarks" (
	"post_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "social_post_bookmarks_post_id_user_id_pk" PRIMARY KEY("post_id","user_id")
);
--> statement-breakpoint
ALTER TABLE "social_post_bookmarks" ADD CONSTRAINT "social_post_bookmarks_post_id_social_posts_id_fk" FOREIGN KEY ("post_id") REFERENCES "public"."social_posts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "social_post_bookmarks" ADD CONSTRAINT "social_post_bookmarks_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "social_post_bookmarks_user_created_idx" ON "social_post_bookmarks" USING btree ("user_id","created_at","post_id");
--> statement-breakpoint

alter table "public"."social_post_bookmarks" enable row level security;
--> statement-breakpoint

-- SOCIAL-S7B §3 — `social_post_likes`in (migration 0041) BİREBİR AYNI RLS
-- deseni, ama SELECT'i AYRICA public bir sinyal olarak İFŞA ETMEYEN bir
-- tabloya uygulanır (bookmark zaten hiçbir yerde "kim kaydetti" listesi
-- sunmaz — bu satır, `select_own_bookmark` politikasının kapsamı dışında
-- hiçbir authenticated kullanıcı tarafından SELECT edilemeyeceğinden gelir).
create policy "select_own_bookmark" on "public"."social_post_bookmarks"
  for select to authenticated using (user_id = auth.uid());
--> statement-breakpoint
-- INSERT — görünürlük BURADA yeniden uygulanmaz: `social_posts` alt
-- sorgusu o tablonun KENDİ `select_visible` politikasına tabidir (RLS
-- transitively, §4 "knowing postId must never bypass visibility") — tek
-- doğruluk kaynağı budur, `insert_own_like`in AYNI ilkesi.
create policy "insert_own_bookmark" on "public"."social_post_bookmarks"
  for insert to authenticated with check (
    user_id = auth.uid()
    and exists (select 1 from "public"."social_posts" sp where sp.id = post_id)
  );
--> statement-breakpoint
-- DELETE — görünürlük şartı YOK: unbookmark her zaman güvenli/idempotent
-- olmalı (§6), sonradan engellenmiş/gizlenmiş/erişilemez hale gelmiş bir
-- gönderiden bile kendi kaydını kaldırabilmeli (`delete_own_like`in AYNI
-- ilkesi).
create policy "delete_own_bookmark" on "public"."social_post_bookmarks"
  for delete to authenticated using (user_id = auth.uid());
--> statement-breakpoint

-- Grant sertleştirmesi — bu tabloda geçerli hiçbir UPDATE senaryosu yok
-- (bir bookmark yalnızca var/yok, `social_post_likes`in AYNI gerekçesi,
-- migration 0041 §17).
revoke update on table "public"."social_post_bookmarks" from "authenticated";
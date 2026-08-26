import { index, pgTable, primaryKey, timestamp, uuid } from "drizzle-orm/pg-core";
import { authUsers } from "../profiles";
import { socialPosts } from "./post";

/**
 * SOCIAL-S7B — `social_post_bookmarks`. Instagram/Twitter tarzı ÖZEL
 * "kaydedilenler" — `social_post_likes`in (S4) BİREBİR AYNI yapısal deseni
 * (composite PK, FK'ler ON DELETE CASCADE, sayaç/trigger YOK) ama KAMUSAL
 * bir sinyal DEĞİL: like sayısı herkese görünürken, bookmark tamamen
 * ÖZELDİR — ne sayı ne de "kim kaydetti" listesi HİÇBİR yerde ifşa edilmez
 * (§3). `user_id` BİLEREK `default(auth.uid())` TAŞIMAZ — `likePostCore`
 * (S4) ile AYNI gerekçe: uygulama katmanı `actorUserId`yi HER ZAMAN açıkça
 * geçer, DB varsayılanına güvenmez.
 *
 * `post_id`/`user_id` sırası composite PK'de `(post_id, user_id)`dir (spec
 * §1) — bu, "bu gönderiyi ben kaydettim mi" (idempotent INSERT/DELETE)
 * sorgusu için doğal anahtar sırasıdır; LİSTELEME sorgusu (§8 "kendi
 * kaydettiklerim") ise KENDİ AYRI index'ini (`user_id, created_at, post_id`)
 * kullanır (aşağı bkz.) — PK'nın kendisi bu sıralama için kullanılmaz
 * (leftmost-prefix `user_id` ile başlamadığından).
 */
export const socialPostBookmarks = pgTable(
  "social_post_bookmarks",
  {
    postId: uuid("post_id")
      .notNull()
      .references(() => socialPosts.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => authUsers.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.postId, table.userId] }),
    // §1/§8/§9 — "kendi kaydettiklerim" listesi: `WHERE user_id = ? ORDER BY
    // created_at DESC, post_id DESC`. Düz artan (ASC) composite index yeterli
    // — S1/S4/S5'in AYNI kanıtlanmış deseni: Postgres bu şekli bir "Index
    // Scan Backward" ile karşılar, ayrı bir DESC index GEREKMEZ.
    index("social_post_bookmarks_user_created_idx").on(table.userId, table.createdAt, table.postId),
  ],
);

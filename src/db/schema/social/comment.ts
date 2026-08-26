import { sql } from "drizzle-orm";
import { check, index, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import { authUsers } from "../profiles";
import { socialPosts } from "./post";

/**
 * SOCIAL-S4 §6/§8 — yalnızca üst-seviye yorumlar; `parent_comment_id` yok
 * (spekülatif gelecek özellik için şimdiden şema genişletmek YAGNI'ye
 * aykırı, §6 "do not add parent_comment_id just for future speculation").
 * `updated_at`/edit YOK — yorum gövdesi değişmez (§8 "immutable comment
 * body simplifies moderation/history"), `social_posts`in `updated_at`
 * taşımama gerekçesiyle birebir aynı.
 */
export const socialPostComments = pgTable(
  "social_post_comments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    postId: uuid("post_id")
      .notNull()
      .references(() => socialPosts.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .default(sql`auth.uid()`)
      .references(() => authUsers.id, { onDelete: "cascade" }),
    body: text("body").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check("social_post_comments_body_length_check", sql`char_length(${table.body}) between 1 and 500`),
    // §20/§22 — yorum sayfası: `WHERE post_id = ? ORDER BY created_at DESC, id DESC`.
    index("social_post_comments_post_created_idx").on(table.postId, table.createdAt, table.id),
    // SOCIAL-S12B — `social_mentions.comment_id`in composite ownership FK
    // hedefi (`study_sessions_id_user_id_key`in AYNI deseni): "bu comment_id
    // GERÇEKTEN bu post_id'ye ait mi" §3 tutarlılığını, pahalı bir trigger/
    // runtime JOIN yerine salt bir FK ile zorlar. `id` zaten PK (benzersiz)
    // olduğundan bu, YENİ bir kısıt EKLEMEZ — yalnızca `(id, post_id)` çiftini
    // FK hedefi olarak İFADE EDİLEBİLİR kılar.
    unique("social_post_comments_id_post_id_key").on(table.id, table.postId),
  ],
);

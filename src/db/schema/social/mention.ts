import { sql } from "drizzle-orm";
import { check, foreignKey, index, pgTable, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { authUsers } from "../profiles";
import { socialPostComments } from "./comment";
import { socialPosts } from "./post";

/**
 * SOCIAL-S12B — `social_mentions`. Kalıcı @mention ilişkisi: bir post ya da
 * yorum METNİNDE geçen `@username`in, KİMİN (`actor_user_id`) KİMİ
 * (`mentioned_user_id`) NE ZAMAN bahsettiğinin donmuş kaydı. `comment_id`
 * NULL ise kaynak POST'tur, dolu ise kaynak o post'a ait bir YORUMDUR (§2).
 *
 * `post_id` HER ZAMAN dolu (yorum bahsi için de) — bu, tek bir sütunla "bu
 * bahis hangi posta ait" sorusuna hem post hem yorum bahsi için AYNI şekilde
 * cevap verir (`social_notifications`in AYNI iki-sütunlu deseni, migration
 * 0042).
 *
 * FK'ler KASITLI OLARAK `ON DELETE CASCADE` — `social_posts`in KENDİ
 * provenance kolonlarının (S2, "sosyal geçmişi koru") AKSİNE, `social_
 * notifications`ın AYNI gerekçesi geçerlidir: bir mention edge'inin kaynağı
 * (post/yorum) gittiğinde edge'in KENDİSİ de anlamsızlaşır, kısmi/tutarsız
 * bir durumda KALMAZ (bkz. `db/schema/social/notification.ts` dosya-üstü
 * yorumu, birebir aynı ilke).
 *
 * `comment_id` İÇİN AYRICA bir composite FK — `(comment_id, post_id) →
 * social_post_comments(id, post_id)` (migration'da eklenir, drizzle-kit
 * `unique(id, post_id)`i `comment.ts`te zaten üretti) — §3 "comment_id must
 * actually belong to post_id" tutarlılığını pahalı bir trigger/runtime JOIN
 * OLMADAN, salt bir FK ile yapısal olarak zorlar: `post_id`den FARKLI bir
 * post'a ait bir `comment_id` asla INSERT EDİLEMEZ.
 */
export const socialMentions = pgTable(
  "social_mentions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    actorUserId: uuid("actor_user_id")
      .notNull()
      .references(() => authUsers.id, { onDelete: "cascade" }),
    mentionedUserId: uuid("mentioned_user_id")
      .notNull()
      .references(() => authUsers.id, { onDelete: "cascade" }),
    postId: uuid("post_id")
      .notNull()
      .references(() => socialPosts.id, { onDelete: "cascade" }),
    // `.references()` YOK — tek doğruluk kaynağı aşağıdaki composite FK
    // (`social_posts`in KENDİ provenance kolonlarının AYNI deseni, S2): tekil
    // bir `comment_id → social_post_comments(id)` FK'si composite FK'nin
    // ZATEN kapsadığı bir kısıtı yinelerdi.
    commentId: uuid("comment_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    foreignKey({
      columns: [table.commentId, table.postId],
      foreignColumns: [socialPostComments.id, socialPostComments.postId],
      name: "social_mentions_comment_id_post_id_fk",
    }).onDelete("cascade"),

    // §4 — `social_blocks_no_self_block_check`in AYNI defense-in-depth
    // ilkesi: kalıcılık çözümleyicisi (application/social/mentions.ts)
    // kendi kendini bahsetmeyi ZATEN eler, bu YAPISAL olarak da imkânsız
    // kılınır.
    check("social_mentions_no_self_mention_check", sql`${table.actorUserId} <> ${table.mentionedUserId}`),

    // §20 — post/yorum silindiğinde CASCADE'in bu tabloda TÜM eşleşen
    // satırları (hem post hem yorum bahisleri) bulabilmesi için düz index —
    // aşağıdaki iki kısmi UNIQUE index'in ikisi de `post_id`i TEK BAŞINA
    // kapsamaz (biri yalnızca comment_id IS NULL alt kümesini kapsar).
    index("social_mentions_post_id_idx").on(table.postId),

    // §5/§16 — DB-seviyeli dedupe, "select sonra insert" yarış riskine karşı
    // (`social_notifications`in AYNI iki-kısmi-index deseni, migration 0042):
    // "@ali @ali @ali" TEK bir edge üretir, `ON CONFLICT DO NOTHING` (application/
    // social/mentions.ts) bu index'i hedefler.
    uniqueIndex("social_mentions_post_mention_dedupe_idx")
      .on(table.postId, table.mentionedUserId)
      .where(sql`${table.commentId} is null`),
    uniqueIndex("social_mentions_comment_mention_dedupe_idx")
      .on(table.commentId, table.mentionedUserId)
      .where(sql`${table.commentId} is not null`),
  ],
);

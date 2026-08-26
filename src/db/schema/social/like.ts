import { pgTable, primaryKey, timestamp, uuid } from "drizzle-orm/pg-core";
import { authUsers } from "../profiles";
import { socialPosts } from "./post";

/**
 * SOCIAL-S4 §2/§5 — V1 tek reaksiyon türü: like. Composite PK
 * `(post_id, user_id)` idempotency'yi ("bir kullanıcı bir gönderiyi en
 * fazla bir kez beğenebilir") YAPISAL olarak garanti eder — eşzamanlı
 * yinelenen beğeni istekleri DB'nin kendi unique-constraint çakışma
 * çözümlemesiyle (ikinci INSERT `ON CONFLICT DO NOTHING` ile no-op)
 * tek satıra iner, ekstra bir advisory lock/CAS gerekmez.
 *
 * `post_id` → `social_posts(id)` ON DELETE CASCADE: gönderi silinince
 * beğeniler de gider (§13). Bu CASCADE'in `social_posts.likes_count`
 * sayaç trigger'ıyla etkileşimi (üst satırın KENDİSİ de silinirken sayaç
 * güncellemesi denenmesin) migration 0041'in trigger yorumunda ele alınır.
 * `user_id` → `auth.users(id)` ON DELETE CASCADE: kullanıcı silinince
 * kendi beğenileri de gider (§14), yetim satır kalmaz.
 */
export const socialPostLikes = pgTable(
  "social_post_likes",
  {
    postId: uuid("post_id")
      .notNull()
      .references(() => socialPosts.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => authUsers.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.postId, table.userId] })],
);

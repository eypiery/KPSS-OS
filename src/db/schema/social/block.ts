import { sql } from "drizzle-orm";
import { check, index, pgTable, primaryKey, timestamp, uuid } from "drizzle-orm/pg-core";
import { authUsers } from "../profiles";

/**
 * SOCIAL-S1 — `social_blocks`. `blocker_user_id` RLS'in tek yetki kaynağıdır
 * ("blocker kendi block satırlarını kontrol eder" — S1 §13): SELECT/DELETE
 * politikaları yalnızca `blocker_user_id = auth.uid()`e izin verir,
 * `blocked_user_id` TARAFI kendine karşı kurulmuş bir block satırını hiç
 * GÖREMEZ (gerçek ürünlerdeki "engellendiğini doğrudan öğrenemezsin"
 * beklentisiyle tutarlı — S1'in kendisi bunu açıkça istemez ama daha az
 * bilgi sızdıran taraf budur). Buna rağmen `social_follows` üzerindeki
 * engelleme guard trigger'ı (migration 0038) BU tabloyu SECURITY DEFINER
 * ile, RLS'ten bağımsız olarak her iki yönde de okur — engellenen taraf bir
 * satırı SELECT edemese bile takip/istek girişimi yine de yapısal olarak
 * reddedilir.
 */
export const socialBlocks = pgTable(
  "social_blocks",
  {
    blockerUserId: uuid("blocker_user_id")
      .notNull()
      .references(() => authUsers.id, { onDelete: "cascade" }),
    blockedUserId: uuid("blocked_user_id")
      .notNull()
      .references(() => authUsers.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.blockerUserId, table.blockedUserId] }),
    check("social_blocks_no_self_block_check", sql`${table.blockerUserId} <> ${table.blockedUserId}`),
    // Ters yön arama ("beni kim engelledi mi?" — guard trigger'ın kendi
    // kontrolü) `blocked_user_id` öncelikli bir index olmadan tam tarama
    // gerektirirdi; PK yalnızca `blocker_user_id` öncelikli aramayı kapsar.
    index("social_blocks_blocked_idx").on(table.blockedUserId),
  ],
);

import { sql } from "drizzle-orm";
import { check, index, pgTable, primaryKey, timestamp, uuid } from "drizzle-orm/pg-core";
import { authUsers } from "../profiles";
import { followStatusEnum } from "./enums";

/**
 * SOCIAL-S1 — `social_follows`: tek tablo + durum modeli (S1 §9 seçenek A).
 * Ayrı bir `follow_requests` tablosuna karşı tercih edildi çünkü: (a) bir
 * kullanıcı çifti için AYNI ANDA yalnızca tek bir anlamlı ilişki durumu
 * olabilir (pending XOR accepted) — iki tabloya bölmek bu durumu iki yerde
 * tutarlı tutma yükü getirirdi; (b) RLS burada TEK bir politika yüzeyinde
 * ifade edilebiliyor (aşağıya bkz.), iki-tablolu modelde policy sayısı
 * ikiye katlanırdı invariant kazancı olmadan.
 *
 * Composite PK `(follower_user_id, following_user_id)` — hem "A zaten B'yi
 * takip ediyor/istek göndermiş mi" uniqueness'ini YAPISAL olarak garanti
 * eder (S1 §5/§15 "duplicate follow" gereksinimi) hem de `follower_user_id`
 * öncelikli sorgular için index görevi görür.
 */
export const socialFollows = pgTable(
  "social_follows",
  {
    followerUserId: uuid("follower_user_id")
      .notNull()
      .references(() => authUsers.id, { onDelete: "cascade" }),
    followingUserId: uuid("following_user_id")
      .notNull()
      .references(() => authUsers.id, { onDelete: "cascade" }),
    status: followStatusEnum("status").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.followerUserId, table.followingUserId] }),
    check("social_follows_no_self_follow_check", sql`${table.followerUserId} <> ${table.followingUserId}`),
    // Takipçi listesi (following_user_id = ? and status = 'accepted') VE
    // gelen bekleyen istekler (following_user_id = ? and status = 'pending')
    // — ikisi de bu tek index'ten karşılanır (S1 §16).
    index("social_follows_following_idx").on(table.followingUserId, table.status, table.createdAt),
    // Takip edilenler listesi VE giden bekleyen istekler — simetrik gerekçe.
    index("social_follows_follower_idx").on(table.followerUserId, table.status, table.createdAt),
  ],
);

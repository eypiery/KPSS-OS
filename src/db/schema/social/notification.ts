import { sql } from "drizzle-orm";
import { check, index, pgTable, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { authUsers } from "../profiles";
import { socialPostComments } from "./comment";
import { socialNotificationTypeEnum } from "./enums";
import { socialPosts } from "./post";

/**
 * SOCIAL-S5 — `social_notifications`. Satırlar YALNIZCA migration 0042'nin
 * trigger'larından (`social_follows`/`social_post_likes`/`social_post_
 * comments` üzerindeki AFTER INSERT/UPDATE/DELETE) doğar — bu, kaynak
 * mutasyonla bildirimin AYNI transaction'da, birlikte ya-hep-ya-hiç
 * yazılmasını garanti eder (§2 "a successful social mutation and its
 * notification must not drift apart"). `authenticated` için hiç INSERT
 * policy'si/grant'ı YOK (bkz. migration dosya-üstü RLS notu) — bu tablo
 * `social_posts`in "verified alanlar" ilkesiyle AYNI mantıkla korunur.
 *
 * `post_id`/`comment_id` KASITLI OLARAK `ON DELETE CASCADE` — `social_posts`in
 * KENDİ provenance kolonlarının `SET NULL` seçiminden (S2, sosyal geçmişi
 * korumak için) FARKLI bir karar: bir bildirimin "geçmiş değeri" yok, kaynağı
 * (gönderi/yorum) gittiğinde bildirimin KENDİSİ de anlamsızlaşır — satır
 * bütünüyle silinir, kısmi/tutarsız bir NULL durumunda KALMAZ. Bu yüzden
 * aşağıdaki CHECK, S2'nin "SET NULL sonrası da geçerli kalmalı" kısıtından
 * farklı olarak sıkı bir NOT NULL gereksinimi ifade EDEBİLİR — cascade onu
 * asla ihlal etmez (satır zaten gitmiş olur).
 */
export const socialNotifications = pgTable(
  "social_notifications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    recipientUserId: uuid("recipient_user_id")
      .notNull()
      .references(() => authUsers.id, { onDelete: "cascade" }),
    actorUserId: uuid("actor_user_id")
      .notNull()
      .references(() => authUsers.id, { onDelete: "cascade" }),
    notificationType: socialNotificationTypeEnum("notification_type").notNull(),
    postId: uuid("post_id").references(() => socialPosts.id, { onDelete: "cascade" }),
    commentId: uuid("comment_id").references(() => socialPostComments.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    readAt: timestamp("read_at", { withTimezone: true }),
  },
  (table) => [
    // §7 — tür ↔ kaynak sütun tutarlılığı, Zod'a değil DB'ye gömülü.
    check(
      "social_notifications_source_consistency_check",
      sql.raw(`
        case notification_type
          when 'post_liked' then post_id is not null and comment_id is null
          when 'post_commented' then post_id is not null and comment_id is not null
          when 'follow' then post_id is null and comment_id is null
          when 'follow_request' then post_id is null and comment_id is null
          when 'follow_accepted' then post_id is null and comment_id is null
          when 'post_mentioned' then post_id is not null and comment_id is null
          when 'comment_mentioned' then post_id is not null and comment_id is not null
        end
      `),
    ),

    // §18 "getNotifications: WHERE recipient_user_id = ? ORDER BY created_at DESC, id DESC".
    index("social_notifications_recipient_created_idx").on(table.recipientUserId, table.createdAt, table.id),
    // §21/§22 — okunmamış SAYIM sorgusu için dar, kısmi index (created_at GEREKMEZ — bir COUNT sıralama istemez).
    index("social_notifications_recipient_unread_idx").on(table.recipientUserId).where(sql`${table.readAt} is null`),

    // §9/§13 — DB-seviyeli dedupe, "select sonra insert" YARIŞ riskine karşı
    // (concurrent kaynak olayları). Üç ayrı kısmi unique index, üç ayrı
    // dedupe ŞEKLİNİ yansıtır (bkz. migration 0042'nin trigger'larındaki
    // eşleşen `ON CONFLICT (...) WHERE ...` hedefleri):
    uniqueIndex("social_notifications_post_liked_dedupe_idx")
      .on(table.actorUserId, table.postId)
      .where(sql`${table.notificationType} = 'post_liked'`),
    uniqueIndex("social_notifications_post_commented_dedupe_idx")
      .on(table.commentId)
      .where(sql`${table.notificationType} = 'post_commented'`),
    uniqueIndex("social_notifications_follow_dedupe_idx")
      .on(table.notificationType, table.actorUserId, table.recipientUserId)
      .where(sql`${table.notificationType} in ('follow', 'follow_request', 'follow_accepted')`),

    // SOCIAL-S12B §16 — @mention bildirimleri için AYNI dedupe deseni.
    // `post_mentioned` için `recipient_user_id` GEREKİR (`post_liked_dedupe_
    // idx`nin AKSİNE): bir postta BİRDEN FAZLA farklı kullanıcı bahsedilebilir,
    // her biri kendi bildirimini alır — tek recipient varsayımı geçersizdir.
    uniqueIndex("social_notifications_post_mentioned_dedupe_idx")
      .on(table.recipientUserId, table.actorUserId, table.postId)
      .where(sql`${table.notificationType} = 'post_mentioned'`),
    uniqueIndex("social_notifications_comment_mentioned_dedupe_idx")
      .on(table.recipientUserId, table.commentId)
      .where(sql`${table.notificationType} = 'comment_mentioned'`),
  ],
);

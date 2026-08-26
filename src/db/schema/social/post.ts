import { sql } from "drizzle-orm";
import { check, foreignKey, index, integer, jsonb, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import { dailyMetrics } from "../daily-metrics";
import { exams } from "../exams";
import { authUsers } from "../profiles";
import { studySessions } from "../study-sessions";
import { userTopicProgress } from "../user-topic-progress";
import { postVisibilityEnum, socialPostTypeEnum } from "./enums";

/**
 * SOCIAL-S2 — `social_posts`. Sağlanan doğruluk (`verified_snapshot`) ve
 * provenance kolonları (`*_id`) YALNIZCA service-role yazma yolundan
 * (`application/social/posts.ts`, `db.transaction`) doldurulur —
 * `authenticated` için hiç INSERT policy'si yok (bkz. dosya sonu RLS notu,
 * migration 0039). Bu, "istemci verified alanları sahtelendiremez"
 * gereksinimini (§14) allowlist/validation değil, YAPISAL olarak (yazma
 * yolunun kendisi yok) karşılar.
 *
 * `verified = true/false` (§25) AYRI BİR KOLON DEĞİL — kasıtlı olarak
 * `postType !== 'manual'` olarak YAPISAL şekilde türetilir (safe read
 * projection'da, bkz. `application/social/posts.ts`). Sahtelemenin
 * mümkün olduğu bir kolon hiç yoktur.
 *
 * `updated_at` YOK — post'lar hiç UPDATE edilmez (§15, "no post UPDATE
 * operation"); var olmayan bir mutasyon için sahte bir "son güncelleme"
 * kolonu tutmak yanıltıcı olurdu.
 */
export const socialPosts = pgTable(
  "social_posts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .default(sql`auth.uid()`)
      .references(() => authUsers.id, { onDelete: "cascade" }),
    postType: socialPostTypeEnum("post_type").notNull(),
    caption: text("caption"),
    visibility: postVisibilityEnum("visibility").notNull().default("public"),

    // Provenance — post_type başına EN FAZLA biri dolu olabilir (aşağıdaki
    // CHECK). `ON DELETE SET NULL`: kaynak çalışma kaydı/deneme/ilerleme
    // satırı sonradan temizlense bile sosyal gönderi (ve donmuş anlık
    // görüntüsü) hayatta kalır (§19 "do not accidentally delete social
    // history"). Bu YÜZDEN CHECK kısıtı "post_type'a uyan sütun NOT NULL
    // olmalı" DEMEZ — yalnızca "UYUMSUZ sütunlar NULL olmalı" der (SET NULL
    // sonrası da geçerli kalması için, bkz. dosya-üstü not).
    studySessionId: uuid("study_session_id"),
    topicProgressId: uuid("topic_progress_id"),
    examId: uuid("exam_id"),
    dailyMetricsId: uuid("daily_metrics_id"),

    // Oluşturma anında server tarafından üretilen, donmuş doğrulanmış özet
    // (§7 "prefer immutable verified snapshot semantics"). Yalnızca ürünün
    // güvenli saydığı, sınırlı alanlar (§5) — asla ham/hassas satır değil.
    verifiedSnapshot: jsonb("verified_snapshot"),

    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),

    // SOCIAL-S4 §10 — server/DB-otoriter sayaçlar. Yalnızca `social_post_likes`/
    // `social_post_comments` üzerindeki trigger'lar (migration 0041) tarafından
    // atomik `SET x = x + 1`/`x - 1` ile yazılır. `authenticated` bu tabloda
    // (S2'den beri) HİÇ UPDATE grant'ına sahip değil — istemcinin doğrudan
    // yazabileceği bir yol yapısal olarak yok (bkz. dosya-üstü genel not,
    // "verified alanlar" ile aynı ilke bu iki sayaç için de geçerli).
    likesCount: integer("likes_count").notNull().default(0),
    commentsCount: integer("comments_count").notNull().default(0),
  },
  (table) => [
    foreignKey({
      columns: [table.studySessionId, table.userId],
      foreignColumns: [studySessions.id, studySessions.userId],
      name: "social_posts_study_session_id_user_id_fk",
    }).onDelete("set null"),
    foreignKey({
      columns: [table.topicProgressId, table.userId],
      foreignColumns: [userTopicProgress.id, userTopicProgress.userId],
      name: "social_posts_topic_progress_id_user_id_fk",
    }).onDelete("set null"),
    foreignKey({
      columns: [table.examId, table.userId],
      foreignColumns: [exams.id, exams.userId],
      name: "social_posts_exam_id_user_id_fk",
    }).onDelete("set null"),
    foreignKey({
      columns: [table.dailyMetricsId, table.userId],
      foreignColumns: [dailyMetrics.id, dailyMetrics.userId],
      name: "social_posts_daily_metrics_id_user_id_fk",
    }).onDelete("set null"),

    // §6 "prefer preventing accidental duplicate verified posts" — bir
    // kaynak satırı EN FAZLA bir gönderiye bağlanabilir. NULL'lar
    // birbiriyle çakışmaz (manual post'lar sınırsız), bu yüzden sil+yeniden
    // paylaş (§15) otomatik olarak yeniden mümkün hale gelir.
    unique("social_posts_study_session_id_key").on(table.studySessionId),
    unique("social_posts_topic_progress_id_key").on(table.topicProgressId),
    unique("social_posts_exam_id_key").on(table.examId),
    unique("social_posts_daily_metrics_id_key").on(table.dailyMetricsId),

    check("social_posts_caption_length_check", sql`${table.caption} is null or char_length(${table.caption}) between 1 and 500`),
    check("social_posts_likes_count_check", sql`${table.likesCount} >= 0`),
    check("social_posts_comments_count_check", sql`${table.commentsCount} >= 0`),

    // §16 "verified post requires source/provenance; manual post cannot
    // carry verified payload" — Zod'a değil DB'ye gömülü yapısal invariant.
    // ÖNEMLİ: bir sütunun kaynak-cascade'i SET NULL yaptığında (yukarısı)
    // bu CHECK hâlâ geçerli kalmalı — bu yüzden yalnızca "UYUMSUZ sütunlar
    // NULL" ve "verified_snapshot doluluğu" zorlanır, "eşleşen sütun NOT
    // NULL" ZORLANMAZ (bkz. provenance kolonlarının dosya-üstü yorumu).
    check(
      "social_posts_type_payload_consistency_check",
      sql.raw(`
        case post_type
          when 'manual' then
            study_session_id is null and topic_progress_id is null
            and exam_id is null and daily_metrics_id is null
            and verified_snapshot is null
          when 'study_session' then
            topic_progress_id is null and exam_id is null and daily_metrics_id is null
            and verified_snapshot is not null
          when 'topic_completed' then
            study_session_id is null and exam_id is null and daily_metrics_id is null
            and verified_snapshot is not null
          when 'exam_result' then
            study_session_id is null and topic_progress_id is null and daily_metrics_id is null
            and verified_snapshot is not null
          when 'streak' then
            study_session_id is null and topic_progress_id is null and exam_id is null
            and verified_snapshot is not null
        end
      `),
    ),

    // §17 "posts by user: WHERE user_id = ? ORDER BY created_at DESC, id DESC".
    index("social_posts_user_created_idx").on(table.userId, table.createdAt, table.id),
  ],
);

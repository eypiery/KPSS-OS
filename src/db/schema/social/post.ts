import { sql } from "drizzle-orm";
import { check, foreignKey, index, integer, jsonb, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import { dailyMetrics } from "../daily-metrics";
import { exams } from "../exams";
import { authUsers } from "../profiles";
import { studySessions } from "../study-sessions";
import { subjects } from "../subjects";
import { topics } from "../topics";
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

    // SOCIAL-S11A — güvenli, SUNUCU-TÜRETİLİ keşif projeksiyonu (§2). `subjects`/
    // `topics` GLOBAL kataloglardır (sahiplik/RLS izolasyonu YOK, bkz. o
    // dosyaların dosya-üstü yorumları) — bu yüzden buraya kopyalanan değer
    // hiçbir zaman başka bir kullanıcının ÖZEL verisini SIZDIRMAZ, yalnızca
    // herkese-açık bir katalog kimliğini taşır. Yukarıdaki `study_session_id`/
    // `topic_progress_id` gibi asıl SAHİPLİK-provenance kolonlarından
    // KASITLI OLARAK AYRIDIR: onlar "bu gönderi hangi satırdan doğdu" (tekil,
    // sahiplik FK'li), bunlar "bu gönderi hangi ders/konu hakkında" (keşif
    // filtresi, paylaşılan kataloğa FK'li). `ON DELETE SET NULL` — bir ders/
    // konu kataloğu satırı (pratikte hemen hiç) silinse bile sosyal gönderi
    // hayatta kalır (aynı `study_session_id` vb. ile paylaşılan "asla sosyal
    // geçmişi kazayla silme" ilkesi, §3).
    //
    // İSTEMCİDEN ASLA DOĞRUDAN KABUL EDİLMEZ — yalnızca `application/social/
    // posts.ts`teki `insertPost` tarafından, ZATEN doğrulanmış kaynak
    // satırından (study_sessions.subject_id/topic_id veya topics.subject_id
    // + user_topic_progress.topic_id) türetilerek yazılır (§6). `social_posts`
    // üzerinde `authenticated`e hiç INSERT/UPDATE grant'ı/policy'si
    // OLMADIĞINDAN (migration 0039) bu iki kolon da AYNI yapısal
    // değişmezlikle korunur — ayrı bir immutability mekanizması EKLENMEDİ
    // (§7, mevcut invariant reuse edilir).
    subjectId: uuid("subject_id").references(() => subjects.id, { onDelete: "set null" }),
    topicId: uuid("topic_id").references(() => topics.id, { onDelete: "set null" }),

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

    // SOCIAL-S11A §10 — tek yönlü invariant (var olan `..._type_payload_
    // consistency_check`in AYNI ilkesi, dosya-üstü yorum): yalnızca
    // "bu post_type ASLA subject/topic taşıyamaz" YÖNÜ zorlanır, "taşımalı"
    // YÖNÜ ZORLANMAZ. Neden: `topic_id`/`subject_id` bağımsız `ON DELETE SET
    // NULL` FK'leri taşır (yukarısı) — bir katalog satırı (topic/subject)
    // silinirse bu, cascade'in KENDİSİ tarafından üretilen bir UPDATE'tir ve
    // AYNI CHECK'e tabidir; "topic_completed → topic_id NOT NULL olmalı" gibi
    // çift yönlü bir kural, bir topic'i silmeyi YAPISAL OLARAK İMKANSIZ
    // kılardı (cascade'in kendi UPDATE'i CHECK'i ihlal eder, silme başarısız
    // olurdu). `manual`/`exam_result`/`streak` için bu risk YOK — bu üç tür
    // hiçbir zaman bu kolonları yazmaz (§1 audit: exams/daily_metrics'in tek
    // bir ders/konu ile ilişkisi YOK), bu yüzden onlar için "asla" kuralı
    // güvenle sabit kalabilir. `study_session`/`topic_completed` için üst
    // sınır burada YOK — `insertPost`in server-taraflı türetimi (application/
    // social/posts.ts) zaten topic_id set edildiğinde subject_id'nin AYNI
    // kaynak zincirinden geldiğini garanti eder (çelişkili bir "topic_id=A,
    // subject_id=B" durumu YAZMA ANINDA yapısal olarak üretilemez); bu
    // garantiyi AYRICA burada bir cross-table trigger ile yeniden doğrulamak
    // pahalı bir per-row JOIN gerektirirdi (§10 "avoid expensive per-row
    // runtime validation" — kasıtlı olarak eklenmedi).
    check(
      "social_posts_subject_topic_projection_check",
      sql.raw(`
        case post_type
          when 'manual' then subject_id is null and topic_id is null
          when 'exam_result' then subject_id is null and topic_id is null
          when 'streak' then subject_id is null and topic_id is null
          else true
        end
      `),
    ),

    // §17 "posts by user: WHERE user_id = ? ORDER BY created_at DESC, id DESC".
    index("social_posts_user_created_idx").on(table.userId, table.createdAt, table.id),

    // SOCIAL-S11A §11 — keşif filtreleri. Kısmi index (yalnızca dolu satırlar
    // — `domain_outbox_unprocessed_idx`/`social_reports_pending_queue_idx`nin
    // AYNI "seyrek, ilgili alt küme" deseni): `manual`/`exam_result`/`streak`
    // post'ları BU index'lere HİÇ girmez (§ yukarıdaki CHECK zaten NULL'ı
    // garanti eder). Düz ARTAN sıra yeterli — `social_post_bookmarks`in AYNI
    // kanıtlanmış "Index Scan Backward, ayrı DESC index gerekmez" ilkesi.
    index("social_posts_subject_created_idx")
      .on(table.subjectId, table.createdAt, table.id)
      .where(sql`${table.subjectId} is not null`),
    index("social_posts_topic_created_idx")
      .on(table.topicId, table.createdAt, table.id)
      .where(sql`${table.topicId} is not null`),
  ],
);

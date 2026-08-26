import { sql } from "drizzle-orm";
import { check, index, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { authUsers } from "../profiles";
import { socialReportReasonEnum, socialReportStatusEnum, socialReportTargetTypeEnum } from "./enums";

/**
 * SOCIAL-S9A — `social_reports`. İç/moderasyon amaçlı, ÖZEL bir tablo
 * (§6 "internal moderation records") — `social_post_bookmarks`in (S7B)
 * "tamamen özel" ilkesiyle AYNI ruh, ama ondan farklı olarak bookmark'ta
 * sahibi kendi satırını okuyabilirken BURADA `authenticated` rolüne HİÇBİR
 * SELECT politikası YOK (bkz. migration RLS bölümü) — "prefer no general
 * authenticated SELECT access at all unless a product need is proven" (§6),
 * bu fazda böyle bir ürün ihtiyacı KANITLANMADI.
 *
 * `target_id` KASITLI OLARAK hiçbir tabloya FK DEĞİLDİR — polimorfik bir
 * referans (`target_type`e göre `social_posts`/`social_post_comments`/
 * `social_profiles`den biri). Postgres tek bir FK ile üç farklı hedef
 * tabloyu ifade edemez; geçerlilik INSERT ANINDA RLS `with check`
 * içindeki hedefe-özgü `exists` alt sorgularıyla (migration) uygulanır —
 * bu alt sorgular hedef tablonun KENDİ `select`/görünürlük politikasına
 * tabidir, yani "knowing targetId must never bypass visibility" (§5) DB
 * seviyesinde, ayrı bir görünürlük kopyası YAZMADAN sağlanır
 * (`insert_own_bookmark`in AYNI transitive-RLS ilkesi, S7B). Hedef satır
 * SONRADAN silinirse rapor YİNE DE hayatta kalır (iç tarihçe kaydı) — bu
 * BİLİNÇLİ bir tasarımdır, bu faz bir cascade/cleanup mekanizması
 * GEREKTİRMEZ.
 *
 * `reviewed_by` `auth.users`e FK'lidir (`ON DELETE SET NULL` — S2'nin
 * "aktör silinse de olay/kayıt hayatta kalır" ilkesiyle AYNI) ama bu fazda
 * HİÇBİR rol/yetki tablosuna bağlı DEĞİLDİR: bu kolonun "kim yazabilir"
 * sorusu DB/RLS seviyesinde değil, ÇAĞRI YERİ seviyesinde çözülür — bkz.
 * `application/social/reports.ts` dosya-üstü yorumu (`application/outbox.ts`
 * ile AYNI "hiçbir Server Action bu iç fonksiyonları çağırmaz" ilkesi).
 */
export const socialReports = pgTable(
  "social_reports",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    reporterUserId: uuid("reporter_user_id")
      .notNull()
      .references(() => authUsers.id, { onDelete: "cascade" }),
    targetType: socialReportTargetTypeEnum("target_type").notNull(),
    targetId: uuid("target_id").notNull(),
    reason: socialReportReasonEnum("reason").notNull(),
    details: text("details"),
    status: socialReportStatusEnum("status").notNull().default("pending"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    reviewedBy: uuid("reviewed_by").references(() => authUsers.id, { onDelete: "set null" }),
  },
  (table) => [
    // Literal `500` (drizzle-kit, `domain_outbox_last_error_length_check`in
    // AYNI gerekçesiyle) — bir JS sabiti `${}` ile buraya enjekte edilirse
    // drizzle-kit onu bir bind parametresine ($1) çevirir, ki CHECK
    // kısıtları içinde GEÇERSİZDİR. `MAX_REPORT_DETAILS_LENGTH` yine de tek
    // doğruluk kaynağıdır — uygulama katmanı (zod) AYNI sınırı ayrıca uygular.
    check("social_reports_details_length_check", sql`${table.details} is null or char_length(${table.details}) <= 500`),
    // §7 — aynı raportör + aynı hedef için AKTİF (pending/reviewing) ikinci
    // bir rapor engellenir (kısmi unique index). `resolved`/`dismissed`
    // durumundaki eski raporlar bu kısıtın DIŞINDADIR — spec test (14)
    // "resolved report allows future new report". Uygulama katmanı
    // (`createSocialReportCore`) bu ihlali `causeChainIncludes` ile
    // yakalayıp var olan aktif raporu döndürür (yinelenen İSTEK hatası
    // DEĞİL, idempotent "zaten var" davranışı, `bookmarkPostCore`nin AYNI
    // ruhu ama farklı mekanizma — burada composite PK yok, kısmi index var).
    uniqueIndex("social_reports_active_dup_idx")
      .on(table.reporterUserId, table.targetType, table.targetId)
      .where(sql`${table.status} = 'pending' or ${table.status} = 'reviewing'`),
    // §13/§14 — TEK okuma yolu: bekleyen moderasyon kuyruğu, `WHERE status =
    // 'pending' ORDER BY created_at ASC, id ASC` (§14 "choose one stable
    // queue convention" — burada ESKİDEN YENİYE, klasik FIFO abuse-kuyruğu).
    // Kısmi index (yalnızca `pending`) — `domain_outbox_unprocessed_idx`
    // (migration 0043) ile AYNI "küçülen, sınırlı kuyruk index'i" deseni.
    // `target_type + target_id` VE `reporter_user_id + created_at` (spec §13
    // "likely useful") BİLİNÇLİ OLARAK EKLENMEDİ — bu fazda onları kullanan
    // HİÇBİR sorgu yok (ne "bu hedefin tüm raporları" ne "kendi raporlarım"
    // okuması var, §13 "audit before adding, add only justified indexes").
    index("social_reports_pending_queue_idx")
      .on(table.createdAt, table.id)
      .where(sql`${table.status} = 'pending'`),
  ],
);

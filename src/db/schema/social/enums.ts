import { pgEnum } from "drizzle-orm/pg-core";
import { REPORT_REASONS, REPORT_STATUSES, REPORT_TARGET_TYPES } from "@/domain/social/reports";

/**
 * SOCIAL-S1 — Social domain durum makineleri (bkz. `schema/enums.ts`
 * dosya-üstü yorumundaki aynı ilke: taksonomiler DEĞİL, kapalı durum
 * kümeleri buraya `pgEnum` olarak yazılır).
 */

/** Hesap görünürlüğü — takip akışının (S1 §9) hangi dala gireceğini belirler. */
export const accountVisibilityEnum = pgEnum("account_visibility", ["public", "private"]);

/**
 * Takip ilişkisi durumu — `pending` yalnızca `private` hedef hesaplar için
 * üretilir (bkz. `follow.ts`). `rejected`/`cancelled` BİLEREK ayrı bir durum
 * DEĞİLDİR: reddetme/iptal, satırın kendisinin DELETE edilmesiyle ifade
 * edilir (S1 §9 "illegal state transitions imkânsız olmalı" ilkesi — geçmiş
 * bir red/iptal durumunu ayrıca modellemek gereksiz bir durum genişlemesi
 * olurdu, YAGNI).
 */
export const followStatusEnum = pgEnum("follow_status", ["pending", "accepted"]);

/**
 * SOCIAL-S2 §4 — yalnızca ARKA UÇTA kanonik, tek-kaynaklı doğruluğu olan
 * türler burada. `question_milestone`/`exam_improvement`/`daily_goal`/
 * `review_milestone` BİLİNÇLİ OLARAK YOK — bu proje şu an bu kavramların
 * hiçbiri için tek, belirsizliksiz bir "doğruluk" tanımına sahip değil
 * (ör. "milestone" hangi eşiklerde tetiklenir, "improvement" hangi önceki
 * denemeyle kıyaslanır — hiçbiri establişed değil). Spec'in kendi ilkesi:
 * "DEFER this post type. Do not guess." Yeni bir tür eklemek yeni bir
 * migration + `ALTER TYPE ... ADD VALUE` gerektirir — ucuz bir genişletme.
 */
export const socialPostTypeEnum = pgEnum("social_post_type", [
  "manual",
  "study_session",
  "topic_completed",
  "exam_result",
  "streak",
]);

/** SOCIAL-S2 §9 — gönderi görünürlüğü. Hesap gizliliğiyle etkileşimi RLS politikasına gömülüdür (bkz. `post.ts`). */
export const postVisibilityEnum = pgEnum("post_visibility", ["public", "followers", "private"]);

/**
 * SOCIAL-S5 §4 — kapalı bildirim türü kümesi. Her tür, kaynak DB mutasyonuna
 * (follow INSERT/UPDATE, like/comment INSERT) 1:1 karşılık gelen bir
 * trigger'dan üretilir (bkz. migration 0042) — burada spekülatif bir tür
 * YOK. Yeni bir tür `ALTER TYPE ... ADD VALUE` ile ucuza eklenebilir.
 */
export const socialNotificationTypeEnum = pgEnum("social_notification_type", [
  "follow",
  "follow_request",
  "follow_accepted",
  "post_liked",
  "post_commented",
  // SOCIAL-S12B — @mention bildirimleri. `post_commented`/`post_liked`
  // OVERLOAD edilmez (spec §7) — bir mention açık, kendi semantiğine sahip
  // bir olaydır (yorum/post yazarı DEĞİL, METİNDE bahsedilen kişi bildirilir).
  "post_mentioned",
  "comment_mentioned",
]);

/**
 * SOCIAL-S9A — kapalı rapor hedef/sebep/durum kümeleri. Tek doğruluk kaynağı
 * `domain/social/reports.ts`dir (bu dosya yalnızca o kümeleri `pgEnum`a
 * yansıtır, kendi başına bir taksonomi TANIMLAMAZ — dosya-üstü ilkeyle
 * tutarlı).
 */
export const socialReportTargetTypeEnum = pgEnum("social_report_target_type", REPORT_TARGET_TYPES);
export const socialReportReasonEnum = pgEnum("social_report_reason", REPORT_REASONS);
export const socialReportStatusEnum = pgEnum("social_report_status", REPORT_STATUSES);

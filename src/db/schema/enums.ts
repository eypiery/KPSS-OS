import { pgEnum } from "drizzle-orm/pg-core";

/**
 * Native PostgreSQL enum'lar — durum makineleri (Bölüm 9, RT2-18).
 * İçerik-taksonomileri (mistake_reason, insight_type) burada YOKTUR;
 * onlar text + check kısıtıyla tutulur (bkz. wrong-answers.ts, insights.ts).
 */

export const subjectCategoryEnum = pgEnum("subject_category", ["gy", "gk"]);

export const programPhaseEnum = pgEnum("program_phase", [
  "temel",
  "gelisim",
  "deneme",
  "taper",
  "sinav",
]);

export const taskTypeEnum = pgEnum("task_type", [
  "konu_calisma",
  "soru_cozumu",
  "tekrar",
  "deneme",
  "deneme_analizi",
  "yanlis_analizi",
]);

export const taskStatusEnum = pgEnum("task_status", [
  "bekliyor",
  "tamamlandi",
  "devredildi",
  "iptal",
]);

export const difficultyEnum = pgEnum("difficulty", ["kolay", "orta", "zor"]);

export const waStatusEnum = pgEnum("wa_status", ["acik", "cozuldu"]);

export const srRefTypeEnum = pgEnum("sr_ref_type", ["konu", "yanlis"]);

export const srStatusEnum = pgEnum("sr_status", [
  "aktif",
  "kalici",
  "donduruldu",
]);

export const reviewResultEnum = pgEnum("review_result", [
  "unuttum",
  "kismen",
  "hatirladim",
]);

export const examTypeEnum = pgEnum("exam_type", [
  "genel_deneme",
  "gy_brans",
  "gk_brans",
  "konu_denemesi",
]);

export const insightSeverityEnum = pgEnum("insight_severity", [
  "bilgi",
  "uyari",
  "kritik",
]);

export const insightStatusEnum = pgEnum("insight_status", [
  "aktif",
  "okundu",
  "cozuldu",
  "arsiv",
]);

/**
 * DB-SCALE-B §3 — transactional outbox olay türleri. Sosyal + öğrenme
 * alanlarını kapsadığından `social/enums.ts`e DEĞİL buraya (genel) konur.
 * Kapalı küme, yeni tür `ALTER TYPE ... ADD VALUE` ile ucuza eklenir
 * (`social_notification_type`in AYNI gerekçesi, bkz. `social/enums.ts`).
 * BİLEREK az sayıda, temsili olay — §3 "do not add dozens of speculative
 * events"; her biri gerçek bir kaynak tablonun trigger'ından doğar (bkz.
 * migration 0043).
 */
export const domainOutboxEventTypeEnum = pgEnum("domain_outbox_event_type", [
  "social.post.created",
  "social.post.deleted",
  "social.like.created",
  "social.like.deleted",
  "social.comment.created",
  "social.comment.deleted",
  "social.follow.changed",
  "study.session.completed",
  // SOCIAL-S9A — rapor oluşturma. Yalnızca CREATE olayı (§12 "do not emit
  // moderation-review events unless a real downstream consumer exists" —
  // durum geçişleri şu an hiçbir tüketicisi olmayan bir olay YAYINLAMAZ).
  "social.report.created",
  // W2-N1 — written by `handle_new_user()` (migration 0053) in the same transaction as the profile; relayed to the
  // local event backbone by `src/lib/account-lifecycle/registration-relay.ts`.
  "account.registered",
]);

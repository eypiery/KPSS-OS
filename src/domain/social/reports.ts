/**
 * SOCIAL-S9A — abuse report domain policy.
 *
 * Saf, izomorfik (I/O yok, DB yok) kurallar: kapalı durum kümesi + izin
 * verilen geçişler + `details` alanı için sınır. `mentions.ts`/`username.ts`
 * ile AYNI katman ilkesi (`domain/social/*` — hiçbir yerde Drizzle/Postgres
 * importu yok).
 */

export const REPORT_TARGET_TYPES = ["post", "comment", "profile"] as const;
export type ReportTargetType = (typeof REPORT_TARGET_TYPES)[number];

/**
 * §3 — sınırlı, kapalı sebep kümesi. Yeni bir sebep gerekiyorsa bu bir
 * migration (`ALTER TYPE ... ADD VALUE`) gerektirir — ucuz bir genişletme,
 * ama YENİ bir değer YALNIZCA gerçekten farklı bir kategori için eklenir
 * (spec §3 "do not create dozens of reasons").
 */
export const REPORT_REASONS = [
  "spam",
  "harassment",
  "hate_or_abuse",
  "sexual_content",
  "violence",
  "misinformation",
  "impersonation",
  "other",
] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

/**
 * Kapalı durum makinesi (spec §1 "Recommended status"). `rejected`/
 * `escalated` gibi ek durumlar BİLİNÇLİ OLARAK YOK — spec'in kendi ilkesi
 * "keep enums small" + bu fazın "do not auto-moderate" sınırı (§11).
 */
export const REPORT_STATUSES = ["pending", "reviewing", "resolved", "dismissed"] as const;
export type ReportStatus = (typeof REPORT_STATUSES)[number];

/** §7 — bir raporun "aktif" (yinelenen rapor bastırmasına konu) sayıldığı durumlar. */
export const ACTIVE_REPORT_STATUSES: readonly ReportStatus[] = ["pending", "reviewing"];

/** §3 — "bounded plain text", `social_post_comments.body`in AYNI ölçek mertebesi. */
export const MAX_REPORT_DETAILS_LENGTH = 500;

/**
 * §10 — izin verilen durum geçişleri. Terminal durumlardan (`resolved`/
 * `dismissed`) HİÇBİR geçiş yoktur (§11 "do not auto-moderate" ruhuyla
 * tutarlı: bir kez kapatılan rapor bu fazda yeniden açılmaz — spec'in kendi
 * §16 test (14)'ü zaten yeni bir RAPOR oluşturulabileceğini, eskisinin
 * yeniden açılabileceğini DEĞİL, doğrular). Aynı duruma "geçiş" (ör.
 * `pending` → `pending`) da BİLİNÇLİ OLARAK geçersizdir — bu bir durum
 * DEĞİŞİKLİĞİ değildir, `transitionSocialReportStatusCore`'un "geçerli bir
 * geçiş" sözleşmesinin dışındadır.
 */
const ALLOWED_REPORT_TRANSITIONS: ReadonlyMap<ReportStatus, ReadonlySet<ReportStatus>> = new Map([
  ["pending", new Set<ReportStatus>(["reviewing", "resolved", "dismissed"])],
  ["reviewing", new Set<ReportStatus>(["resolved", "dismissed"])],
  ["resolved", new Set<ReportStatus>()],
  ["dismissed", new Set<ReportStatus>()],
]);

export function isValidReportStatusTransition(current: ReportStatus, next: ReportStatus): boolean {
  return ALLOWED_REPORT_TRANSITIONS.get(current)?.has(next) ?? false;
}

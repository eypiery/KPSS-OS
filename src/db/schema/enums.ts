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

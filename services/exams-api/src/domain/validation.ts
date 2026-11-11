/**
 * @fileoverview Domain Validation Schemas for Practice Exams Service.
 * Validates inputs for exam creation, updates, and query filters.
 */

import { isAssessmentIsoDate } from "@kpss/contracts";
import { z } from "zod";

export const examSubjectResultSchema = z.object({
  subjectId: z.string().trim().min(1, "Ders kimliği zorunludur."),
  correct: z.number().int().min(0, "Doğru sayısı 0'dan küçük olamaz."),
  wrong: z.number().int().min(0, "Yanlış sayısı 0'dan küçük olamaz."),
  blank: z.number().int().min(0, "Boş sayısı 0'dan küçük olamaz."),
});

export const examTopicResultSchema = z.object({
  topicId: z.string().trim().min(1, "Konu kimliği zorunludur."),
  correctCount: z.number().int().min(0, "Doğru sayısı 0'dan küçük olamaz."),
  wrongCount: z.number().int().min(0, "Yanlış sayısı 0'dan küçük olamaz."),
  blankCount: z.number().int().min(0, "Boş sayısı 0'dan küçük olamaz.").optional().default(0),
});

export const createExamSchema = z.object({
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Geçersiz tarih formatı (YYYY-AA-GG).")
    .optional(),
  name: z
    .string()
    .trim()
    .min(1, "Deneme adı zorunlu.")
    .max(100, "Deneme adı en fazla 100 karakter olabilir."),
  publisher: z
    .string()
    .trim()
    .max(100, "Yayınevi en fazla 100 karakter olabilir.")
    .nullable()
    .optional(),
  type: z.enum(["genel_deneme", "gy_brans", "gk_brans", "konu_denemesi"]),
  durationMin: z
    .number()
    .int()
    .positive("Süre pozitif bir sayı olmalı.")
    .nullable()
    .optional(),
  totalQuestions: z
    .number()
    .int()
    .positive("Toplam soru sayısı pozitif bir sayı olmalı."),
  note: z
    .string()
    .trim()
    .max(1000, "Not en fazla 1000 karakter olabilir.")
    .nullable()
    .optional(),
  subjectResults: z
    .array(examSubjectResultSchema)
    .min(1, "En az bir ders için sonuç girilmeli.")
    .max(20, "En fazla 20 ders sonucu gönderilebilir."),
  topicResults: z
    .array(examTopicResultSchema)
    .max(150, "En fazla 150 konu sonucu gönderilebilir.")
    .optional()
    .default([]),
});

export const updateExamSchema = createExamSchema;

export const examListFiltersSchema = z.object({
  // Upper bound raised for the report-index metadata list (reuses this endpoint).
  limit: z.coerce.number().min(1).max(500).optional().default(50),
  offset: z.coerce.number().min(0).optional().default(0),
});

// ---------------------------------------------------------------------------
// EXAMS-RESIDUAL-SERVICE-SEAM-A — backup import shape guard
// ---------------------------------------------------------------------------

/**
 * W4-M §6 D3 (mirrors W4-L D8) — a restored exam `date` must be a real calendar date with a year in 0001–9999: the
 * `YYYY-MM-DD` shape alone would let `2025-02-30` or `0000-01-01` reach the database (a server error at insert).
 */
const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Geçersiz tarih (YYYY-AA-GG).")
  .refine((value) => isAssessmentIsoDate(value) && !value.startsWith("0000"), "Geçersiz tarih (YYYY-AA-GG).");

const BACKUP_TIMESTAMP_RE =
  /^(\d{4})-(\d{2})-(\d{2})[Tt ](\d{2}):(\d{2}):(\d{2})(?:\.\d{1,6})?(?:([Zz])|([+-])(\d{2})(?::?(\d{2}))?)$/;
const MIN_REPRESENTABLE_INSTANT_MS = Date.parse("0001-01-01T00:00:00Z");
const MAX_REPRESENTABLE_SECOND_MS = Date.parse("9999-12-31T23:59:59Z");

/**
 * W4-M §6 D3 — true iff `value` is an RFC 3339 timestamp (`T` or space separator, `Z` or a numeric offset up to ±15:59,
 * at most six fraction digits) on a real calendar date whose UTC instant lies within 0001-01-01T00:00:00Z ..
 * 9999-12-31T23:59:59.999999Z — exactly what the `assessment.exam.changed` contract can carry as `createdAt`. A restore
 * can therefore never store an exam the projection source would have to drop (`infinity`, a BC or five-digit year, an
 * offset that pushes the instant past year 9999).
 */
export function isRepresentableBackupTimestamp(value: string): boolean {
  const m = BACKUP_TIMESTAMP_RE.exec(value);
  if (!m) return false;
  const [year, month, day, hour, minute, second] = m.slice(1, 7).map(Number);
  if (year < 1 || !isAssessmentIsoDate(`${m[1]}-${m[2]}-${m[3]}`)) return false;
  if (hour > 23 || minute > 59 || second > 59) return false;
  let offsetMinutes = 0;
  if (m[7] === undefined) {
    const offsetHours = Number(m[9]);
    const offsetMins = m[10] === undefined ? 0 : Number(m[10]);
    if (offsetHours > 15 || offsetMins > 59) return false;
    offsetMinutes = (m[8] === "-" ? -1 : 1) * (offsetHours * 60 + offsetMins);
  }
  const local = new Date(0);
  local.setUTCFullYear(year, month - 1, day);
  local.setUTCHours(hour, minute, second, 0);
  // Whole seconds only: at most six fraction digits can never round the instant into the next second.
  const instantMs = local.getTime() - offsetMinutes * 60000;
  return instantMs >= MIN_REPRESENTABLE_INSTANT_MS && instantMs <= MAX_REPRESENTABLE_SECOND_MS;
}

const examBackupRowSchema = z.object({
  id: z.string().uuid("Geçersiz deneme kimliği."),
  userId: z.string().optional(),
  date: isoDate,
  name: z.string().trim().min(1).max(100),
  publisher: z.string().trim().max(100).nullable().optional().default(null),
  type: z.enum(["genel_deneme", "gy_brans", "gk_brans", "konu_denemesi"]),
  durationMin: z.number().int().positive().nullable().optional().default(null),
  totalQuestions: z.number().int().positive(),
  note: z.string().max(1000).nullable().optional().default(null),
  createdAt: z
    .string()
    .refine(isRepresentableBackupTimestamp, "Geçersiz oluşturulma zamanı (RFC 3339, yıl 0001–9999).")
    .optional(),
  updatedAt: z.string().optional(),
});

const examSubjectResultBackupRowSchema = z.object({
  id: z.string().uuid(),
  userId: z.string().optional(),
  examId: z.string().uuid(),
  subjectId: z.string().trim().min(1).max(128),
  correct: z.number().int().min(0),
  wrong: z.number().int().min(0),
  blank: z.number().int().min(0),
  net: z.number().optional(),
  createdAt: z.string().optional(),
  updatedAt: z.string().optional(),
});

const examTopicResultBackupRowSchema = z.object({
  id: z.string().uuid(),
  userId: z.string().optional(),
  examId: z.string().uuid(),
  topicId: z.string().trim().min(1).max(128),
  correctCount: z.number().int().min(0),
  wrongCount: z.number().int().min(0),
  blankCount: z.number().int().min(0),
  createdAt: z.string().optional(),
  updatedAt: z.string().optional(),
});

export const examsImportSchema = z.object({
  exams: z.array(examBackupRowSchema).max(2000).optional().default([]),
  examSubjectResults: z.array(examSubjectResultBackupRowSchema).max(40000).optional().default([]),
  examTopicResults: z.array(examTopicResultBackupRowSchema).max(300000).optional().default([]),
});

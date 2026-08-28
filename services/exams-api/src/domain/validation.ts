/**
 * @fileoverview Domain Validation Schemas for Practice Exams Service.
 * Validates inputs for exam creation, updates, and query filters.
 */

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

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Geçersiz tarih (YYYY-AA-GG).");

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
  createdAt: z.string().optional(),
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

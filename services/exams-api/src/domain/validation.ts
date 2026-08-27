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
  limit: z.coerce.number().min(1).max(100).optional().default(50),
  offset: z.coerce.number().min(0).optional().default(0),
});

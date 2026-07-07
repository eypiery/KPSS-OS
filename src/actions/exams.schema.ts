import { z } from "zod";

/**
 * Bölüm 6.9/15.5 — Deneme Merkezi giriş alanları. Ders sonuçları zorunlu
 * (altı ders satırı, `net` DB'de generated column — Bölüm 10.11); konu
 * kırılımı opsiyoneldir (RT2-11: yalnızca doğru+yanlış sayısı girilen
 * konular gönderilir).
 *
 * Ayrı dosyada tutulur: `exams.ts` bir `"use server"` modülüdür ve Next.js
 * yalnızca async fonksiyon export'una izin verir — şema (bir değer)
 * buradan doğrudan export edilemez.
 */
const examSubjectResultSchema = z.object({
  subjectId: z.string().uuid(),
  correct: z.number().int().min(0),
  wrong: z.number().int().min(0),
  blank: z.number().int().min(0),
});

const examTopicResultSchema = z.object({
  topicId: z.string().uuid(),
  correctCount: z.number().int().min(0),
  wrongCount: z.number().int().min(0),
  blankCount: z.number().int().min(0),
});

const examFields = {
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Geçersiz tarih.")
    .optional(),
  name: z.string().trim().min(1),
  publisher: z.string().trim().max(200).nullable().optional(),
  type: z.enum(["genel_deneme", "gy_brans", "gk_brans", "konu_denemesi"]),
  durationMin: z.number().int().positive().nullable().optional(),
  totalQuestions: z.number().int().positive(),
  note: z.string().trim().nullable().optional(),
  subjectResults: z.array(examSubjectResultSchema).min(1),
  topicResults: z.array(examTopicResultSchema).default([]),
};

export const createExamSchema = z.object(examFields);
export type CreateExamInput = z.infer<typeof createExamSchema>;

export const updateExamSchema = z.object({ ...examFields, id: z.string().uuid() });
export type UpdateExamInput = z.infer<typeof updateExamSchema>;

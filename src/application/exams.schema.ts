import { z } from "zod";
import {
  MAX_EXAM_SUBJECT_RESULTS,
  MAX_EXAM_TOPIC_RESULTS,
  MAX_NAME_LENGTH,
  MAX_NOTE_LENGTH,
} from "./input-limits";

/**
 * Bölüm 6.9/15.5 — Deneme Merkezi giriş alanları. Ders sonuçları zorunlu
 * (altı ders satırı, `net` DB'de generated column — Bölüm 10.11); konu
 * kırılımı opsiyoneldir (RT2-11: yalnızca doğru+yanlış sayısı girilen
 * konular gönderilir).
 *
 * P1-A: application katmanında yaşar — `createExamCore`/`updateExamCore`
 * (aynı katman) bu tiplerin sahibidir; `actions/exams.ts` (adapter) bu
 * şemayı yalnızca istemciden gelen isteği doğrulamak için import eder.
 */
const examSubjectResultSchema = z.object({
  subjectId: z.string().uuid("Geçersiz ders kimliği."),
  correct: z.number().int().min(0, "Doğru sayısı 0'dan küçük olamaz."),
  wrong: z.number().int().min(0, "Yanlış sayısı 0'dan küçük olamaz."),
  blank: z.number().int().min(0, "Boş sayısı 0'dan küçük olamaz."),
});

const examTopicResultSchema = z.object({
  topicId: z.string().uuid("Geçersiz konu kimliği."),
  correctCount: z.number().int().min(0, "Doğru sayısı 0'dan küçük olamaz."),
  wrongCount: z.number().int().min(0, "Yanlış sayısı 0'dan küçük olamaz."),
  blankCount: z.number().int().min(0, "Boş sayısı 0'dan küçük olamaz."),
});

const examFields = {
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Geçersiz tarih.")
    .optional(),
  name: z
    .string()
    .trim()
    .min(1, "Deneme adı zorunlu.")
    .max(MAX_NAME_LENGTH, `Deneme adı en fazla ${MAX_NAME_LENGTH} karakter olabilir.`),
  publisher: z.string().trim().max(MAX_NAME_LENGTH, `Yayınevi en fazla ${MAX_NAME_LENGTH} karakter olabilir.`).nullable().optional(),
  type: z.enum(["genel_deneme", "gy_brans", "gk_brans", "konu_denemesi"], {
    error: "Geçersiz deneme tipi.",
  }),
  durationMin: z.number().int().positive("Süre pozitif bir sayı olmalı.").nullable().optional(),
  totalQuestions: z.number().int().positive("Toplam soru sayısı pozitif bir sayı olmalı."),
  note: z.string().trim().max(MAX_NOTE_LENGTH, `Not en fazla ${MAX_NOTE_LENGTH} karakter olabilir.`).nullable().optional(),
  // Wave 2 C-13 — dizi üst sınırları (6 gerçek ders / 104 gerçek konu + pay).
  subjectResults: z
    .array(examSubjectResultSchema)
    .min(1, "En az bir ders için sonuç girilmeli.")
    .max(MAX_EXAM_SUBJECT_RESULTS, `En fazla ${MAX_EXAM_SUBJECT_RESULTS} ders sonucu gönderilebilir.`),
  topicResults: z
    .array(examTopicResultSchema)
    .max(MAX_EXAM_TOPIC_RESULTS, `En fazla ${MAX_EXAM_TOPIC_RESULTS} konu sonucu gönderilebilir.`)
    .default([]),
};

export const createExamSchema = z.object(examFields);
export type CreateExamInput = z.infer<typeof createExamSchema>;

export const updateExamSchema = z.object({ ...examFields, id: z.string().uuid("Geçersiz deneme kimliği.") });
export type UpdateExamInput = z.infer<typeof updateExamSchema>;

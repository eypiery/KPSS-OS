import { z } from "zod";
import { MAX_NOTE_LENGTH } from "./input-limits";

/**
 * Bölüm 6.6 — Görev durum makinesi (kullanıcı eylemleri): `bekliyor → tamamlandi`,
 * `→ iptal` (gerekçe notu zorunlu). Saf şema — framework/DB bağımsız.
 */
export const setTaskStatusSchema = z.discriminatedUnion("status", [
  z.object({ taskId: z.string().uuid("Geçersiz görev kimliği."), status: z.literal("tamamlandi") }),
  z.object({ taskId: z.string().uuid("Geçersiz görev kimliği."), status: z.literal("bekliyor") }),
  z.object({
    taskId: z.string().uuid("Geçersiz görev kimliği."),
    status: z.literal("iptal"),
    cancelNote: z
      .string()
      .trim()
      .min(1, "İptal gerekçesi zorunlu.")
      .max(MAX_NOTE_LENGTH, `İptal gerekçesi en fazla ${MAX_NOTE_LENGTH} karakter olabilir.`),
  }),
]);

export type SetTaskStatusInput = z.infer<typeof setTaskStatusSchema>;

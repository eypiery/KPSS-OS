import { z } from "zod";
import { BLOCK_PLANE_VALUES, KE_STATUS_VALUES, KE_SUBJECT_VALUES } from "@/domain/knowledge-engine/shared/enums";
import { ROLE_VALUES } from "@/domain/knowledge-engine/shared/roles";

/**
 * `blocks.*` Server Action girdi şemaları — Architecture §7 tablosu.
 *
 * `type` KASITLI OLARAK kapalı bir zod enum DEĞİLDİR: ratifiye Block Type
 * kayıt defteri (Block Types §3) `shared/enums.ts`te BİLE tanımlı değildir
 * (o dosyanın kendi notu: "kayıt defteri... kasıtlı olarak bu dosyada
 * YOKTUR"); geçerlilik denetimi `S-02` (Sprint 4 Validation Engine) işidir.
 * Bu şema yalnızca YAPISAL girdiyi (boş olmayan string) doğrular — iş
 * kuralını burada YİNELEMEZ (DRY, Zero New Rules).
 */
export const createBlockSchema = z.object({
  type: z.string().trim().min(1, "type zorunlu."),
  plane: z.enum(BLOCK_PLANE_VALUES),
  subject: z.enum(KE_SUBJECT_VALUES),
  status: z.enum(KE_STATUS_VALUES),
  scope: z.string().trim().min(1, "scope zorunlu."),
  supportsRef: z.string().uuid("Geçersiz supportsRef.").nullable(),
  unitOwnerId: z.string().uuid("Geçersiz unitOwnerId."),
  domainOwnerId: z.string().uuid("Geçersiz domainOwnerId."),
  actingAs: z.enum(ROLE_VALUES),
});
export type CreateBlockActionInput = z.infer<typeof createBlockSchema>;

export const createBlockVersionSchema = z.object({
  blockId: z.string().uuid("Geçersiz blockId."),
  version: z.string().regex(/^\d+\.\d+\.\d+$/, "Sürüm MAJOR.MINOR.PATCH biçiminde olmalı."),
  body: z.unknown(),
  actingAs: z.enum(ROLE_VALUES),
});
export type CreateBlockVersionActionInput = z.infer<typeof createBlockVersionSchema>;

export const submitBlockForReviewSchema = z.object({
  blockId: z.string().uuid("Geçersiz blockId."),
  actingAs: z.enum(ROLE_VALUES),
});
export type SubmitBlockForReviewActionInput = z.infer<typeof submitBlockForReviewSchema>;

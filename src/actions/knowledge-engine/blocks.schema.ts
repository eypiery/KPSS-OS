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
 *
 * P2-D.1 (AUTHZ boşluğu kapatıldı) — `governance.schema.ts`/`review.schema.ts`
 * ile AYNI iki-katman deseni: `*CoreSchema`/`*CoreInput` (`blocks.core.ts`nin
 * iç sözleşmesi, kimlik/yetki alanlarını — `actingAs`, `createBlockVersion`
 * için ayrıca `createdBy` — içerir) vs `*ActionSchema`/`*ActionInput`
 * (gerçek client-facing girdi, kimlik/yetki alanı YOK — `blocks.ts` bunları
 * `requireKeRole()`den doldurur). Önceden bu dosyada TEK bir şema vardı ve
 * `actingAs`i doğrudan client-facing kabul ediyordu (Sprint 7 teslim raporu,
 * "Authority gate" bulgusu — B-1 o zaman IMPLEMENTATION BLOCKED'tı); P2-A
 * B-1'i `requireKeRole()` ile KAPATTIĞINDAN (governance.ts/review.ts'te),
 * Blocks'un bu ayrı deseni sürdürmesi için hiçbir gerekçe kalmadı.
 */

// ============================================================
// CORE — blocks.core.ts'nin iç sözleşmesi (kimlik/yetki alanlarını içerir).
// ============================================================

const createBlockCoreFields = {
  type: z.string().trim().min(1, "type zorunlu."),
  plane: z.enum(BLOCK_PLANE_VALUES),
  subject: z.enum(KE_SUBJECT_VALUES),
  status: z.enum(KE_STATUS_VALUES),
  scope: z.string().trim().min(1, "scope zorunlu."),
  supportsRef: z.string().uuid("Geçersiz supportsRef.").nullable(),
  unitOwnerId: z.string().uuid("Geçersiz unitOwnerId."),
  domainOwnerId: z.string().uuid("Geçersiz domainOwnerId."),
};

export const createBlockCoreSchema = z.object({ ...createBlockCoreFields, actingAs: z.enum(ROLE_VALUES) });
export type CreateBlockCoreInput = z.infer<typeof createBlockCoreSchema>;

export const createBlockVersionCoreSchema = z.object({
  blockId: z.string().uuid("Geçersiz blockId."),
  version: z.string().regex(/^\d+\.\d+\.\d+$/, "Sürüm MAJOR.MINOR.PATCH biçiminde olmalı."),
  body: z.unknown(),
  createdBy: z.string().uuid("Geçersiz createdBy."),
  actingAs: z.enum(ROLE_VALUES),
});
export type CreateBlockVersionCoreInput = z.infer<typeof createBlockVersionCoreSchema>;

export const submitBlockForReviewCoreSchema = z.object({
  blockId: z.string().uuid("Geçersiz blockId."),
  actingAs: z.enum(ROLE_VALUES),
});
export type SubmitBlockForReviewCoreInput = z.infer<typeof submitBlockForReviewCoreSchema>;

/** P2-O — post-yayın TAM sürüm tanıtımı. `expectedCurrentPublishedVersion` çağıranın KENDİ gözlemlediği pointer'ı AÇIKÇA taşır. */
const promoteBlockUpdateVersionCoreFields = {
  blockId: z.string().uuid("Geçersiz blockId."),
  candidateVersion: z.string().regex(/^\d+\.\d+\.\d+$/, "Sürüm MAJOR.MINOR.PATCH biçiminde olmalı."),
  expectedCurrentPublishedVersion: z.string().regex(/^\d+\.\d+\.\d+$/, "Sürüm MAJOR.MINOR.PATCH biçiminde olmalı."),
};

export const promoteBlockUpdateVersionCoreSchema = z.object({
  ...promoteBlockUpdateVersionCoreFields,
  actingAs: z.enum(ROLE_VALUES),
});
export type PromoteBlockUpdateVersionCoreInput = z.infer<typeof promoteBlockUpdateVersionCoreSchema>;

// ============================================================
// ACTION — gerçek client-facing Server Action girdisi. Kimlik/yetki alanı
// YOK — `blocks.ts` bunları `requireKeRole()`den doldurur.
// ============================================================

export const createBlockActionSchema = z.object(createBlockCoreFields);
export type CreateBlockActionInput = z.infer<typeof createBlockActionSchema>;

export const createBlockVersionActionSchema = z.object({
  blockId: z.string().uuid("Geçersiz blockId."),
  version: z.string().regex(/^\d+\.\d+\.\d+$/, "Sürüm MAJOR.MINOR.PATCH biçiminde olmalı."),
  body: z.unknown(),
});
export type CreateBlockVersionActionInput = z.infer<typeof createBlockVersionActionSchema>;

export const submitBlockForReviewActionSchema = z.object({
  blockId: z.string().uuid("Geçersiz blockId."),
});
export type SubmitBlockForReviewActionInput = z.infer<typeof submitBlockForReviewActionSchema>;

export const promoteBlockUpdateVersionActionSchema = z.object(promoteBlockUpdateVersionCoreFields);
export type PromoteBlockUpdateVersionActionInput = z.infer<typeof promoteBlockUpdateVersionActionSchema>;

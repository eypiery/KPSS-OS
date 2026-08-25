import { z } from "zod";
import { VOLATILITY_TIER_VALUES } from "@/domain/knowledge-engine/shared/enums";
import { ROLE_VALUES } from "@/domain/knowledge-engine/shared/roles";

/** `facts.*` Server Action girdi şemaları — Architecture §7 tablosu. */
export const createFactNodeSchema = z.object({
  conceptId: z.string().uuid("Geçersiz conceptId."),
  volatilityTier: z.enum(VOLATILITY_TIER_VALUES),
  unitOwnerId: z.string().uuid("Geçersiz unitOwnerId."),
  domainOwnerId: z.string().uuid("Geçersiz domainOwnerId."),
  actingAs: z.enum(ROLE_VALUES),
});
export type CreateFactNodeActionInput = z.infer<typeof createFactNodeSchema>;

export const createFactNodeVersionSchema = z.object({
  factNodeId: z.string().uuid("Geçersiz factNodeId."),
  version: z.string().regex(/^\d+\.\d+\.\d+$/, "Sürüm MAJOR.MINOR.PATCH biçiminde olmalı."),
  canonicalValue: z.string().trim().min(1, "canonicalValue zorunlu."),
  actingAs: z.enum(ROLE_VALUES),
});
export type CreateFactNodeVersionActionInput = z.infer<typeof createFactNodeVersionSchema>;

/**
 * P2-P — `approveFactNodeVersion`/`promoteFactNodeVersion`. `createFactNode*`in
 * AKSİNE (yukarıdaki iki şema, kimlik alanını hâlâ client-facing kabul eden
 * ESKİ desendir — B-1 boşluğu, bu görevin kapsamı DIŞINDA, final backend
 * sweep'e not düşülür) bu ikisi `blocks.schema.ts`teki DOĞRU iki-katman
 * deseni kullanır: `*CoreSchema` (kimlik/yetki alanları İÇERİR) vs
 * `*ActionSchema` (client-facing, kimlik/yetki alanı YOK — `facts.ts`
 * bunları `requireKeRole()`den doldurur).
 */
const approveFactNodeVersionCoreFields = {
  factNodeId: z.string().uuid("Geçersiz factNodeId."),
  version: z.string().regex(/^\d+\.\d+\.\d+$/, "Sürüm MAJOR.MINOR.PATCH biçiminde olmalı."),
};
export const approveFactNodeVersionCoreSchema = z.object({
  ...approveFactNodeVersionCoreFields,
  reviewerId: z.string().uuid("Geçersiz reviewerId."),
  actingAs: z.enum(ROLE_VALUES),
});
export type ApproveFactNodeVersionCoreInput = z.infer<typeof approveFactNodeVersionCoreSchema>;
export const approveFactNodeVersionActionSchema = z.object(approveFactNodeVersionCoreFields);
export type ApproveFactNodeVersionActionInput = z.infer<typeof approveFactNodeVersionActionSchema>;

/** `expectedCurrentPublishedVersion` İLK yayın için `null` taşır (FactNode hiç yayınlanmamışken) — bkz. `PromoteFactNodeVersionInput` doc'u. */
const promoteFactNodeVersionCoreFields = {
  factNodeId: z.string().uuid("Geçersiz factNodeId."),
  candidateVersion: z.string().regex(/^\d+\.\d+\.\d+$/, "Sürüm MAJOR.MINOR.PATCH biçiminde olmalı."),
  expectedCurrentPublishedVersion: z.string().regex(/^\d+\.\d+\.\d+$/, "Sürüm MAJOR.MINOR.PATCH biçiminde olmalı.").nullable(),
};
export const promoteFactNodeVersionCoreSchema = z.object({
  ...promoteFactNodeVersionCoreFields,
  actingAs: z.enum(ROLE_VALUES),
});
export type PromoteFactNodeVersionCoreInput = z.infer<typeof promoteFactNodeVersionCoreSchema>;
export const promoteFactNodeVersionActionSchema = z.object(promoteFactNodeVersionCoreFields);
export type PromoteFactNodeVersionActionInput = z.infer<typeof promoteFactNodeVersionActionSchema>;

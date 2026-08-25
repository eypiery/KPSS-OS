import { z } from "zod";
import { VOLATILITY_TIER_VALUES } from "@/domain/knowledge-engine/shared/enums";
import { ROLE_VALUES } from "@/domain/knowledge-engine/shared/roles";

/**
 * `facts.*` Server Action girdi şemaları — Architecture §7 tablosu.
 *
 * P2-Q (final backend sweep, B-1 kapatma) — `blocks.schema.ts`teki DOĞRU
 * iki-katman deseni: `*CoreSchema` (`facts.core.ts`nin iç sözleşmesi,
 * kimlik/yetki alanını İÇERİR) vs `*ActionSchema` (gerçek client-facing
 * girdi, kimlik/yetki alanı YOK — `facts.ts` bunları `requireKeRole()`den
 * doldurur). P2-P'de bu iki şema (`createFactNode*`) HÂLÂ eski, tek-katmanlı
 * `actingAs` client-facing deseni kullanıyordu; final sweep'te kapatıldı.
 */
const createFactNodeCoreFields = {
  conceptId: z.string().uuid("Geçersiz conceptId."),
  volatilityTier: z.enum(VOLATILITY_TIER_VALUES),
  unitOwnerId: z.string().uuid("Geçersiz unitOwnerId."),
  domainOwnerId: z.string().uuid("Geçersiz domainOwnerId."),
};
export const createFactNodeCoreSchema = z.object({ ...createFactNodeCoreFields, actingAs: z.enum(ROLE_VALUES) });
export type CreateFactNodeCoreInput = z.infer<typeof createFactNodeCoreSchema>;
export const createFactNodeActionSchema = z.object(createFactNodeCoreFields);
export type CreateFactNodeActionInput = z.infer<typeof createFactNodeActionSchema>;

const createFactNodeVersionCoreFields = {
  factNodeId: z.string().uuid("Geçersiz factNodeId."),
  version: z.string().regex(/^\d+\.\d+\.\d+$/, "Sürüm MAJOR.MINOR.PATCH biçiminde olmalı."),
  canonicalValue: z.string().trim().min(1, "canonicalValue zorunlu."),
};
export const createFactNodeVersionCoreSchema = z.object({ ...createFactNodeVersionCoreFields, actingAs: z.enum(ROLE_VALUES) });
export type CreateFactNodeVersionCoreInput = z.infer<typeof createFactNodeVersionCoreSchema>;
export const createFactNodeVersionActionSchema = z.object(createFactNodeVersionCoreFields);
export type CreateFactNodeVersionActionInput = z.infer<typeof createFactNodeVersionActionSchema>;

/**
 * P2-P — `approveFactNodeVersion`/`promoteFactNodeVersion`. Bu ikisi ZATEN
 * `blocks.schema.ts`teki DOĞRU iki-katman deseni kullanıyordu (P2-Q'nun
 * kapattığı `createFactNode*` boşluğunu hiç taşımadılar).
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

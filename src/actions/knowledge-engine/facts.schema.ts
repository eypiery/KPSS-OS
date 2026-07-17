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

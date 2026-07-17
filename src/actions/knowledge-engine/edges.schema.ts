import { z } from "zod";
import { EDGE_TAXONOMY_TIER_VALUES } from "@/domain/knowledge-engine/shared/enums";
import { ROLE_VALUES } from "@/domain/knowledge-engine/shared/roles";

/**
 * `edges.*` Server Action girdi şemaları — Architecture §7 tablosu.
 *
 * `edgeType` KASITLI OLARAK kapalı bir zod enum DEĞİLDİR: ratifiye
 * Core/Extended kenar tipi kayıt defteri (`M-08`) `shared/enums.ts`te
 * tanımlı değildir (aynı kasıtlı boşluk, bkz. `blocks.schema.ts`); yalnızca
 * yapısal (boş olmayan string) doğrulanır. Geçerlilik `GraphService.
 * proposeEdge` (Sprint 3, gerçekten denetler — `unratified_edge_type`) işidir.
 */
export const proposeEdgeSchema = z.object({
  fromId: z.string().uuid("Geçersiz fromId."),
  toId: z.string().uuid("Geçersiz toId."),
  edgeType: z.string().trim().min(1, "edgeType zorunlu."),
  taxonomyTier: z.enum(EDGE_TAXONOMY_TIER_VALUES),
  actingAs: z.enum(ROLE_VALUES),
});
export type ProposeEdgeActionInput = z.infer<typeof proposeEdgeSchema>;

export const learningPathSchema = z.object({ fromId: z.string().uuid("Geçersiz fromId.") });
export type LearningPathActionInput = z.infer<typeof learningPathSchema>;

export const factFanOutSchema = z.object({ factNodeId: z.string().uuid("Geçersiz factNodeId.") });
export type FactFanOutActionInput = z.infer<typeof factFanOutSchema>;

export const prerequisitesOfSchema = z.object({ blockId: z.string().uuid("Geçersiz blockId.") });
export type PrerequisitesOfActionInput = z.infer<typeof prerequisitesOfSchema>;

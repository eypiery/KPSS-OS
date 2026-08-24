import { z } from "zod";
import { KE_SUBJECT_VALUES } from "@/domain/knowledge-engine/shared/enums";
import { ROLE_VALUES } from "@/domain/knowledge-engine/shared/roles";

/**
 * `concepts.*` Server Action girdi şemaları — Architecture §7 tablosu.
 *
 * `ConceptLifecycleService`in altı operasyonu (rename/alias/merge/split/
 * deprecate/redirect) frozen arayüzde `actor: UserId` alır — `actingAs:
 * Role` DEĞİL (Sprint 0'ın kendi tutarsızlığı, burada "düzeltilmez";
 * §7 kural: Sprint 0-6 arayüzleri yeniden tasarlanmaz).
 */
export const createConceptSchema = z.object({
  canonicalName: z.string().trim().min(1, "canonicalName zorunlu."),
  shortDefinition: z.string().trim().min(1, "shortDefinition zorunlu."),
  subject: z.enum(KE_SUBJECT_VALUES),
  unitOwnerId: z.string().uuid("Geçersiz unitOwnerId."),
  domainOwnerId: z.string().uuid("Geçersiz domainOwnerId."),
  actingAs: z.enum(ROLE_VALUES),
});
export type CreateConceptActionInput = z.infer<typeof createConceptSchema>;

export const addConceptAliasSchema = z.object({
  conceptId: z.string().uuid("Geçersiz conceptId."),
  alias: z.string().trim().min(1, "alias zorunlu."),
  actingAs: z.enum(ROLE_VALUES),
});
export type AddConceptAliasActionInput = z.infer<typeof addConceptAliasSchema>;

const lifecycleReasonFields = {
  actor: z.string().uuid("Geçersiz actor."),
  reason: z.string().trim().min(1, "reason zorunlu (Governance kaydı için)."),
};

export const renameConceptSchema = z.object({
  conceptId: z.string().uuid("Geçersiz conceptId."),
  newCanonicalName: z.string().trim().min(1, "newCanonicalName zorunlu."),
  ...lifecycleReasonFields,
});
export type RenameConceptActionInput = z.infer<typeof renameConceptSchema>;

/**
 * P2-E — `merge`, `concepts.*`in AYRI olarak Core/Action iki-katmanına
 * taşınan TEK operasyonudur (`governance.schema.ts`/`blocks.schema.ts`
 * ile aynı desen): `mergeConceptsCoreSchema` (`actor` dahil, `concepts.
 * core.ts`nin iç sözleşmesi) vs `mergeConceptsSchema` (client-facing,
 * `actor` YOK — `concepts.ts` bunu `requireKeRole()`den doldurur).
 * Diğer beş operasyon (rename/split/deprecate/redirect/alias) KASITLI
 * OLARAK bu göçe dahil EDİLMEDİ — bu P2-E'nin kapsamı yalnızca "merge
 * Server Action'ı" için yetki sınırını kapatmaktır (görev şartnamesi
 * §16), `concepts.*`in TÜM eylem yüzeyini yeniden denetlemek DEĞİLDİR;
 * bkz. P2-E teslim raporu, bilinen/belgelenmiş kapsam-dışı boşluk.
 */
export const mergeConceptsCoreSchema = z.object({
  losingConceptId: z.string().uuid("Geçersiz losingConceptId."),
  winningConceptId: z.string().uuid("Geçersiz winningConceptId."),
  ...lifecycleReasonFields,
});
export type MergeConceptsCoreInput = z.infer<typeof mergeConceptsCoreSchema>;

export const mergeConceptsSchema = z.object({
  losingConceptId: z.string().uuid("Geçersiz losingConceptId."),
  winningConceptId: z.string().uuid("Geçersiz winningConceptId."),
  reason: z.string().trim().min(1, "reason zorunlu (Governance kaydı için)."),
});
export type MergeConceptsActionInput = z.infer<typeof mergeConceptsSchema>;

export const splitConceptSchema = z.object({
  conceptId: z.string().uuid("Geçersiz conceptId."),
  ...lifecycleReasonFields,
});
export type SplitConceptActionInput = z.infer<typeof splitConceptSchema>;

export const deprecateConceptSchema = z.object({
  conceptId: z.string().uuid("Geçersiz conceptId."),
  ...lifecycleReasonFields,
});
export type DeprecateConceptActionInput = z.infer<typeof deprecateConceptSchema>;

export const redirectConceptSchema = z.object({
  fromConceptId: z.string().uuid("Geçersiz fromConceptId."),
  toConceptId: z.string().uuid("Geçersiz toConceptId."),
  ...lifecycleReasonFields,
});
export type RedirectConceptActionInput = z.infer<typeof redirectConceptSchema>;

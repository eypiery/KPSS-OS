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
 *
 * P2-E.1 (AUTHZ boşluğu kapatıldı) — `governance.schema.ts`/`blocks.
 * schema.ts`/`review.schema.ts` ile AYNI iki-katman deseni, ARTIK
 * `concepts.*`in TAMAMINA uygulanır: `*CoreSchema`/`*CoreInput`
 * (`concepts.core.ts`nin iç sözleşmesi, kimlik/yetki alanlarını —
 * `actingAs` veya `actor` — içerir) vs `*ActionSchema`/`*ActionInput`
 * (gerçek client-facing girdi, kimlik/yetki alanı YOK — `concepts.ts`
 * bunları `requireKeRole()`den doldurur). P2-E yalnızca `merge`i bu
 * desene taşımıştı ("merge secure, rename spoofable" gibi bir karışıklık
 * bırakmadan); bu dosya bu göçü diğer beş operasyona da GENİŞLETİR
 * (görev şartnamesi P2-E.1 §2: "do this consistently for the ENTIRE
 * concepts mutation surface"). `reason` KASITLI OLARAK Action şemalarında
 * KALIR — bu bir kimlik alanı DEĞİLDİR, sıradan bir governance-bağlam
 * alanıdır (`grantException`/`openSourceDefectEscalation`in `reason`
 * alanlarıyla AYNI sınıflandırma).
 */

// ============================================================
// CORE — concepts.core.ts'nin iç sözleşmesi (kimlik/yetki alanlarını içerir).
// ============================================================

const createConceptFields = {
  canonicalName: z.string().trim().min(1, "canonicalName zorunlu."),
  shortDefinition: z.string().trim().min(1, "shortDefinition zorunlu."),
  subject: z.enum(KE_SUBJECT_VALUES),
  unitOwnerId: z.string().uuid("Geçersiz unitOwnerId."),
  domainOwnerId: z.string().uuid("Geçersiz domainOwnerId."),
};

export const createConceptCoreSchema = z.object({ ...createConceptFields, actingAs: z.enum(ROLE_VALUES) });
export type CreateConceptCoreInput = z.infer<typeof createConceptCoreSchema>;

const addConceptAliasFields = {
  conceptId: z.string().uuid("Geçersiz conceptId."),
  alias: z.string().trim().min(1, "alias zorunlu."),
};

export const addConceptAliasCoreSchema = z.object({ ...addConceptAliasFields, actingAs: z.enum(ROLE_VALUES) });
export type AddConceptAliasCoreInput = z.infer<typeof addConceptAliasCoreSchema>;

const lifecycleReasonFields = {
  actor: z.string().uuid("Geçersiz actor."),
  reason: z.string().trim().min(1, "reason zorunlu (Governance kaydı için)."),
};

const renameConceptFields = {
  conceptId: z.string().uuid("Geçersiz conceptId."),
  newCanonicalName: z.string().trim().min(1, "newCanonicalName zorunlu."),
};

export const renameConceptCoreSchema = z.object({ ...renameConceptFields, ...lifecycleReasonFields });
export type RenameConceptCoreInput = z.infer<typeof renameConceptCoreSchema>;

export const mergeConceptsCoreSchema = z.object({
  losingConceptId: z.string().uuid("Geçersiz losingConceptId."),
  winningConceptId: z.string().uuid("Geçersiz winningConceptId."),
  ...lifecycleReasonFields,
});
export type MergeConceptsCoreInput = z.infer<typeof mergeConceptsCoreSchema>;

/** `split`/`deprecate` birebir AYNI alan kümesini paylaşır — `conceptId` + kimlik/reason. */
const conceptIdReasonFields = { conceptId: z.string().uuid("Geçersiz conceptId.") };

export const splitConceptCoreSchema = z.object({ ...conceptIdReasonFields, ...lifecycleReasonFields });
export type SplitConceptCoreInput = z.infer<typeof splitConceptCoreSchema>;

export const deprecateConceptCoreSchema = z.object({ ...conceptIdReasonFields, ...lifecycleReasonFields });
export type DeprecateConceptCoreInput = z.infer<typeof deprecateConceptCoreSchema>;

const redirectConceptFields = {
  fromConceptId: z.string().uuid("Geçersiz fromConceptId."),
  toConceptId: z.string().uuid("Geçersiz toConceptId."),
};

export const redirectConceptCoreSchema = z.object({ ...redirectConceptFields, ...lifecycleReasonFields });
export type RedirectConceptCoreInput = z.infer<typeof redirectConceptCoreSchema>;

// ============================================================
// ACTION — gerçek client-facing Server Action girdisi. Kimlik/yetki alanı
// YOK — `concepts.ts` bunları `requireKeRole()`den doldurur.
// ============================================================

export const createConceptSchema = z.object(createConceptFields);
export type CreateConceptActionInput = z.infer<typeof createConceptSchema>;

export const addConceptAliasSchema = z.object(addConceptAliasFields);
export type AddConceptAliasActionInput = z.infer<typeof addConceptAliasSchema>;

export const renameConceptSchema = z.object({
  ...renameConceptFields,
  reason: z.string().trim().min(1, "reason zorunlu (Governance kaydı için)."),
});
export type RenameConceptActionInput = z.infer<typeof renameConceptSchema>;

export const mergeConceptsSchema = z.object({
  losingConceptId: z.string().uuid("Geçersiz losingConceptId."),
  winningConceptId: z.string().uuid("Geçersiz winningConceptId."),
  reason: z.string().trim().min(1, "reason zorunlu (Governance kaydı için)."),
});
export type MergeConceptsActionInput = z.infer<typeof mergeConceptsSchema>;

export const splitConceptSchema = z.object({
  ...conceptIdReasonFields,
  reason: z.string().trim().min(1, "reason zorunlu (Governance kaydı için)."),
});
export type SplitConceptActionInput = z.infer<typeof splitConceptSchema>;

export const deprecateConceptSchema = z.object({
  ...conceptIdReasonFields,
  reason: z.string().trim().min(1, "reason zorunlu (Governance kaydı için)."),
});
export type DeprecateConceptActionInput = z.infer<typeof deprecateConceptSchema>;

export const redirectConceptSchema = z.object({
  ...redirectConceptFields,
  reason: z.string().trim().min(1, "reason zorunlu (Governance kaydı için)."),
});
export type RedirectConceptActionInput = z.infer<typeof redirectConceptSchema>;

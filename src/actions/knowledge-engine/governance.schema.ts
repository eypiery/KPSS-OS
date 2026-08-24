import { z } from "zod";
import { RFC_STAGE_VALUES } from "@/domain/knowledge-engine/shared/enums";
import { ROLE_VALUES } from "@/domain/knowledge-engine/shared/roles";

/**
 * P2-A (AUTHZ-02) — bu dosya iki katman tanımlar:
 *
 * 1. `*CoreSchema`/`*CoreInput` — `governance.core.ts`nin İÇ sözleşmesi.
 *    `actingAs`/`proposedBy`/`approverId`/`actorId` gibi kimlik alanlarını
 *    HÂLÂ içerir — bu, Section 7'nin izin verdiği durumdur: "core fonksiyonlar
 *    actor ID kabul edebilir, YALNIZCA dışarıdaki güvenilir servis/action
 *    katmanı bunları sağlıyorsa." `governance.ts` (`"use server"`) bu
 *    alanları asla client'tan almaz — `requireKeRole()`ün döndürdüğü
 *    sunucu-türetilmiş kimlikle doldurur.
 *
 * 2. `*ActionSchema`/`*ActionInput` — gerçek client-facing Server Action
 *    girdisi. YALNIZCA kullanıcı NİYETİNİ ifade eder (Section 7: "Preferred:
 *    approveThing({ proposalId })") — hiçbir kimlik/yetki alanı YOKTUR.
 */

// ============================================================
// CORE — governance.core.ts'nin iç sözleşmesi (değişmedi, yalnızca
// isimlendirme "ActionInput" -> "CoreInput" olarak netleştirildi).
// ============================================================

export const proposeRfcCoreSchema = z.object({
  proposedBy: z.string().uuid("Geçersiz proposedBy."),
  actingAs: z.enum(ROLE_VALUES),
});
export type ProposeRfcCoreInput = z.infer<typeof proposeRfcCoreSchema>;

export const advanceRfcStageCoreSchema = z.object({
  rfcId: z.string().uuid("Geçersiz rfcId."),
  toStage: z.enum(RFC_STAGE_VALUES),
  actingAs: z.enum(ROLE_VALUES),
});
export type AdvanceRfcStageCoreInput = z.infer<typeof advanceRfcStageCoreSchema>;

export const recordAdrCoreSchema = z.object({
  rfcId: z.string().uuid("Geçersiz rfcId."),
  actingAs: z.enum(ROLE_VALUES),
});
export type RecordAdrCoreInput = z.infer<typeof recordAdrCoreSchema>;

/** `rule` bir `VAL-####` id'sidir (Validation §7.0) — biçim yalnızca yapısal olarak doğrulanır. */
const grantCoreFields = {
  rule: z.string().regex(/^VAL-\d{4}$/, "rule VAL-#### biçiminde olmalı."),
  scope: z.string().trim().min(1, "scope zorunlu."),
  reason: z.string().trim().min(1, "reason zorunlu."),
  approverId: z.string().uuid("Geçersiz approverId."),
  reviewDate: z.coerce.date(),
  actingAs: z.enum(ROLE_VALUES),
};

export const grantExceptionCoreSchema = z.object(grantCoreFields);
export type GrantExceptionCoreInput = z.infer<typeof grantExceptionCoreSchema>;

export const grantOverrideCoreSchema = z.object(grantCoreFields);
export type GrantOverrideCoreInput = z.infer<typeof grantOverrideCoreSchema>;

export const transferOwnershipCoreSchema = z.object({
  entityRef: z.string().min(1, "entityRef zorunlu."),
  fromOwnerId: z.string().uuid("Geçersiz fromOwnerId."),
  toOwnerId: z.string().uuid("Geçersiz toOwnerId."),
  /** P2-F — kalıcı `governance_event` kaydının aktörü. Sunucu-türetilmiş (`requireKeRole()`), client asla sağlamaz. */
  actorId: z.string().uuid("Geçersiz actorId."),
  actingAs: z.enum(ROLE_VALUES),
});
export type TransferOwnershipCoreInput = z.infer<typeof transferOwnershipCoreSchema>;

export const recordAuditLogCoreSchema = z.object({
  ruleRef: z.string().min(1, "ruleRef zorunlu."),
  actorId: z.string().uuid("Geçersiz actorId."),
  action: z.string().trim().min(1, "action zorunlu."),
});
export type RecordAuditLogCoreInput = z.infer<typeof recordAuditLogCoreSchema>;

export const determineReleaseTypeSchema = z.object({ fanOutScope: z.array(z.string()) });
export type DetermineReleaseTypeActionInput = z.infer<typeof determineReleaseTypeSchema>;

// ============================================================
// ACTION — gerçek client-facing Server Action girdisi (P2-A, yeni).
// Kimlik/yetki alanı YOK — `governance.ts` bunları `requireKeRole()`den
// doldurur.
// ============================================================

export const proposeRfcActionSchema = z.object({});
export type ProposeRfcActionInput = z.infer<typeof proposeRfcActionSchema>;

export const advanceRfcStageActionSchema = z.object({
  rfcId: z.string().uuid("Geçersiz rfcId."),
  toStage: z.enum(RFC_STAGE_VALUES),
});
export type AdvanceRfcStageActionInput = z.infer<typeof advanceRfcStageActionSchema>;

export const recordAdrActionSchema = z.object({
  rfcId: z.string().uuid("Geçersiz rfcId."),
});
export type RecordAdrActionInput = z.infer<typeof recordAdrActionSchema>;

const grantActionFields = {
  rule: z.string().regex(/^VAL-\d{4}$/, "rule VAL-#### biçiminde olmalı."),
  scope: z.string().trim().min(1, "scope zorunlu."),
  reason: z.string().trim().min(1, "reason zorunlu."),
  reviewDate: z.coerce.date(),
};

export const grantExceptionActionSchema = z.object(grantActionFields);
export type GrantExceptionActionInput = z.infer<typeof grantExceptionActionSchema>;

export const grantOverrideActionSchema = z.object(grantActionFields);
export type GrantOverrideActionInput = z.infer<typeof grantOverrideActionSchema>;

/**
 * `fromOwnerId`/`toOwnerId` KASITLI OLARAK client input olarak KALIR —
 * bunlar çağıranın KİMLİĞİ değil, sahipliğin ARASINDA taşınacağı iki
 * SIRADAN varlık referansıdır (Section 6 sınıflandırması: (B) ordinary
 * referenced resource, actor identity DEĞİL). Yetki `actingAs` (server-
 * derived) ile sağlanır.
 */
export const transferOwnershipActionSchema = z.object({
  entityRef: z.string().min(1, "entityRef zorunlu."),
  fromOwnerId: z.string().uuid("Geçersiz fromOwnerId."),
  toOwnerId: z.string().uuid("Geçersiz toOwnerId."),
});
export type TransferOwnershipActionInput = z.infer<typeof transferOwnershipActionSchema>;

export const recordAuditLogActionSchema = z.object({
  ruleRef: z.string().min(1, "ruleRef zorunlu."),
  action: z.string().trim().min(1, "action zorunlu."),
});
export type RecordAuditLogActionInput = z.infer<typeof recordAuditLogActionSchema>;

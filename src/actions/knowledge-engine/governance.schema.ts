import { z } from "zod";
import { RFC_STAGE_VALUES } from "@/domain/knowledge-engine/shared/enums";
import { ROLE_VALUES } from "@/domain/knowledge-engine/shared/roles";

/** `governance.*` Server Action girdi şemaları — Architecture §7 tablosu / §11. */
export const proposeRfcSchema = z.object({
  proposedBy: z.string().uuid("Geçersiz proposedBy."),
  actingAs: z.enum(ROLE_VALUES),
});
export type ProposeRfcActionInput = z.infer<typeof proposeRfcSchema>;

export const advanceRfcStageSchema = z.object({
  rfcId: z.string().uuid("Geçersiz rfcId."),
  toStage: z.enum(RFC_STAGE_VALUES),
  actingAs: z.enum(ROLE_VALUES),
});
export type AdvanceRfcStageActionInput = z.infer<typeof advanceRfcStageSchema>;

export const recordAdrSchema = z.object({
  rfcId: z.string().uuid("Geçersiz rfcId."),
  actingAs: z.enum(ROLE_VALUES),
});
export type RecordAdrActionInput = z.infer<typeof recordAdrSchema>;

/** `rule` bir `VAL-####` id'sidir (Validation §7.0) — biçim yalnızca yapısal olarak doğrulanır. */
const grantFields = {
  rule: z.string().regex(/^VAL-\d{4}$/, "rule VAL-#### biçiminde olmalı."),
  scope: z.string().trim().min(1, "scope zorunlu."),
  reason: z.string().trim().min(1, "reason zorunlu."),
  approverId: z.string().uuid("Geçersiz approverId."),
  reviewDate: z.coerce.date(),
  actingAs: z.enum(ROLE_VALUES),
};

export const grantExceptionSchema = z.object(grantFields);
export type GrantExceptionActionInput = z.infer<typeof grantExceptionSchema>;

export const grantOverrideSchema = z.object(grantFields);
export type GrantOverrideActionInput = z.infer<typeof grantOverrideSchema>;

export const transferOwnershipSchema = z.object({
  entityRef: z.string().min(1, "entityRef zorunlu."),
  fromOwnerId: z.string().uuid("Geçersiz fromOwnerId."),
  toOwnerId: z.string().uuid("Geçersiz toOwnerId."),
  actingAs: z.enum(ROLE_VALUES),
});
export type TransferOwnershipActionInput = z.infer<typeof transferOwnershipSchema>;

export const recordAuditLogSchema = z.object({
  ruleRef: z.string().min(1, "ruleRef zorunlu."),
  actorId: z.string().uuid("Geçersiz actorId."),
  action: z.string().trim().min(1, "action zorunlu."),
});
export type RecordAuditLogActionInput = z.infer<typeof recordAuditLogSchema>;

export const determineReleaseTypeSchema = z.object({ fanOutScope: z.array(z.string()) });
export type DetermineReleaseTypeActionInput = z.infer<typeof determineReleaseTypeSchema>;

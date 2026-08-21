"use server";

import type { Adr, AuditLogEntry, ExceptionRecord, OverrideRecord, Rfc } from "@/domain/knowledge-engine/shared/entities";
import type { ReleaseType } from "@/domain/knowledge-engine/shared/enums";
import type { Result } from "@/domain/knowledge-engine/shared/result";
import type { ExceptionRejected, RfcRejected } from "@/services/knowledge-engine/governance.service";
import { requireAuthenticatedUser, requireKeRole } from "./auth";
import {
  advanceRfcStageCore,
  determineReleaseTypeCore,
  grantExceptionCore,
  grantOverrideCore,
  proposeRfcCore,
  recordAdrCore,
  recordAuditLogCore,
  transferOwnershipCore,
} from "./governance.core";
import {
  advanceRfcStageActionSchema,
  grantExceptionActionSchema,
  grantOverrideActionSchema,
  proposeRfcActionSchema,
  recordAdrActionSchema,
  recordAuditLogActionSchema,
  transferOwnershipActionSchema,
  type AdvanceRfcStageActionInput,
  type DetermineReleaseTypeActionInput,
  type GrantExceptionActionInput,
  type GrantOverrideActionInput,
  type ProposeRfcActionInput,
  type RecordAdrActionInput,
  type RecordAuditLogActionInput,
  type TransferOwnershipActionInput,
} from "./governance.schema";

/**
 * `governance.*` — Architecture §7: "RFC/ADR, exception, override,
 * ownership transfer, release". Authority gate: "Governance Board
 * (Governance §7)".
 *
 * P2-A (AUTHZ-02 / C-16 kapanışı) — `actingAs` artık İSTEMCİDEN gelmiyor.
 * Her fonksiyon `requireKeRole()` ile çağıranın DB'deki (`profiles.ke_role`)
 * GERÇEK rolünü çözer ve `.core`a onu geçirir — client'ın gönderdiği hiçbir
 * `actingAs`/`proposedBy`/`approverId`/`actorId` alanı YOKTUR (Zod şeması
 * bunları artık kabul ETMEZ, bkz. `governance.schema.ts` `*ActionSchema`).
 * `requireKeRole()` profili yoksa/rolü NULL'sa (sıradan öğrenci) FAIL-CLOSED
 * throw eder — hiçbir governance yazma işlemi rolsüz bir kimlikle mümkün
 * DEĞİLDİR.
 *
 * `grantException`/`grantOverride`/`transferOwnership` hâlâ IMPLEMENTATION
 * BLOCKED'dır (bkz. `governance.service.ts` drizzle impl) — bu sprint o
 * boşluğu KAPATMAZ, yalnızca kimlik/yetki sınırını düzeltir.
 *
 * `recordAuditLog`/`determineReleaseType`nin servis arayüzünde `actingAs`
 * parametresi YOKTUR (orijinal tasarım gereği rol-gated değildir) — bu
 * ikisi yalnızca `requireAuthenticatedUser()` ile korunur, `actorId` yine de
 * server-derived'dır (impersonation'ı kapatmak için, bkz. Section 6 (A)).
 *
 * Çekirdek mantık `governance.core.ts`tedir (`"use server"` DEĞİL) — Full
 * Red Team Finding 10 (bkz. `blocks.core.ts` doc-comment).
 */

export async function proposeRfc(input: ProposeRfcActionInput): Promise<Rfc> {
  proposeRfcActionSchema.parse(input);
  const actor = await requireKeRole();
  return proposeRfcCore({ proposedBy: actor.userId, actingAs: actor.role });
}

export async function advanceRfcStage(input: AdvanceRfcStageActionInput): Promise<Result<Rfc, RfcRejected>> {
  const parsed = advanceRfcStageActionSchema.parse(input);
  const actor = await requireKeRole();
  return advanceRfcStageCore({ rfcId: parsed.rfcId, toStage: parsed.toStage, actingAs: actor.role });
}

export async function recordAdr(input: RecordAdrActionInput): Promise<Adr> {
  const parsed = recordAdrActionSchema.parse(input);
  const actor = await requireKeRole();
  return recordAdrCore({ rfcId: parsed.rfcId, actingAs: actor.role });
}

export async function grantException(
  input: GrantExceptionActionInput,
): Promise<Result<ExceptionRecord, ExceptionRejected>> {
  const parsed = grantExceptionActionSchema.parse(input);
  const actor = await requireKeRole();
  return grantExceptionCore({ ...parsed, approverId: actor.userId, actingAs: actor.role });
}

export async function grantOverride(input: GrantOverrideActionInput): Promise<OverrideRecord> {
  const parsed = grantOverrideActionSchema.parse(input);
  const actor = await requireKeRole();
  return grantOverrideCore({ ...parsed, approverId: actor.userId, actingAs: actor.role });
}

export async function transferOwnership(input: TransferOwnershipActionInput): Promise<void> {
  const parsed = transferOwnershipActionSchema.parse(input);
  const actor = await requireKeRole();
  return transferOwnershipCore({ ...parsed, actingAs: actor.role });
}

export async function recordAuditLog(input: RecordAuditLogActionInput): Promise<AuditLogEntry> {
  const parsed = recordAuditLogActionSchema.parse(input);
  const user = await requireAuthenticatedUser();
  return recordAuditLogCore({ ...parsed, actorId: user.id });
}

export async function determineReleaseType(input: DetermineReleaseTypeActionInput): Promise<ReleaseType> {
  await requireAuthenticatedUser();
  return determineReleaseTypeCore(input);
}

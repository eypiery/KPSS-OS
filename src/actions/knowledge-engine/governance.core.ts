import type { Adr, AuditLogEntry, ExceptionRecord, OverrideRecord, Rfc } from "@/domain/knowledge-engine/shared/entities";
import type { ReleaseType } from "@/domain/knowledge-engine/shared/enums";
import { RfcId, UserId } from "@/domain/knowledge-engine/shared/ids";
import type { Result } from "@/domain/knowledge-engine/shared/result";
import type { ExceptionRejected, RfcRejected, TransferOwnershipRejected } from "@/services/knowledge-engine/governance.service";
import { keServices } from "./wiring";
import {
  advanceRfcStageCoreSchema,
  determineReleaseTypeSchema,
  grantExceptionCoreSchema,
  grantOverrideCoreSchema,
  proposeRfcCoreSchema,
  recordAdrCoreSchema,
  recordAuditLogCoreSchema,
  transferOwnershipCoreSchema,
  type AdvanceRfcStageCoreInput,
  type DetermineReleaseTypeActionInput,
  type GrantExceptionCoreInput,
  type GrantOverrideCoreInput,
  type ProposeRfcCoreInput,
  type RecordAdrCoreInput,
  type RecordAuditLogCoreInput,
  type TransferOwnershipCoreInput,
} from "./governance.schema";

/**
 * `governance.*` çekirdek mantığı — auth çözümlemesinden AYRI bir dosyada
 * (`"use server"` YOK). Full Red Team Finding 10 (bkz. `blocks.core.ts`
 * doc-comment, ayrıntılı gerekçe orada): bu ayrım, `*Core` fonksiyonlarının
 * kendi başına çağrılabilir bir Server Action RPC uç noktası haline
 * gelmesini önler — bu dosyadaki fonksiyonlar için ÖZELLİKLE önemlidir
 * (`grantException`/`grantOverride` GÜVENLİK-KRİTİK).
 */

export async function proposeRfcCore(input: ProposeRfcCoreInput): Promise<Rfc> {
  const parsed = proposeRfcCoreSchema.parse(input);
  return keServices.governanceService.proposeRfc({ proposedBy: UserId(parsed.proposedBy) }, parsed.actingAs);
}

export async function advanceRfcStageCore(input: AdvanceRfcStageCoreInput): Promise<Result<Rfc, RfcRejected>> {
  const parsed = advanceRfcStageCoreSchema.parse(input);
  return keServices.governanceService.advanceRfcStage(RfcId(parsed.rfcId), parsed.toStage, parsed.actingAs);
}

export async function recordAdrCore(input: RecordAdrCoreInput): Promise<Adr> {
  const parsed = recordAdrCoreSchema.parse(input);
  return keServices.governanceService.recordAdr({ rfcId: RfcId(parsed.rfcId) }, parsed.actingAs);
}

export async function grantExceptionCore(
  input: GrantExceptionCoreInput,
): Promise<Result<ExceptionRecord, ExceptionRejected>> {
  const parsed = grantExceptionCoreSchema.parse(input);
  return keServices.governanceService.grantException(
    {
      rule: parsed.rule,
      scope: parsed.scope,
      reason: parsed.reason,
      approverId: UserId(parsed.approverId),
      reviewDate: parsed.reviewDate,
    },
    parsed.actingAs,
  );
}

export async function grantOverrideCore(input: GrantOverrideCoreInput): Promise<OverrideRecord> {
  const parsed = grantOverrideCoreSchema.parse(input);
  return keServices.governanceService.grantOverride(
    {
      rule: parsed.rule,
      scope: parsed.scope,
      reason: parsed.reason,
      approverId: UserId(parsed.approverId),
      reviewDate: parsed.reviewDate,
    },
    parsed.actingAs,
  );
}

export async function transferOwnershipCore(
  input: TransferOwnershipCoreInput,
): Promise<Result<void, TransferOwnershipRejected>> {
  const parsed = transferOwnershipCoreSchema.parse(input);
  return keServices.governanceService.transferOwnership(
    parsed.entityRef,
    UserId(parsed.fromOwnerId),
    UserId(parsed.toOwnerId),
    UserId(parsed.actorId),
    parsed.actingAs,
  );
}

export async function recordAuditLogCore(input: RecordAuditLogCoreInput): Promise<AuditLogEntry> {
  const parsed = recordAuditLogCoreSchema.parse(input);
  return keServices.governanceService.recordAuditLog({
    ruleRef: parsed.ruleRef,
    actorId: UserId(parsed.actorId),
    action: parsed.action,
  });
}

export async function determineReleaseTypeCore(input: DetermineReleaseTypeActionInput): Promise<ReleaseType> {
  const parsed = determineReleaseTypeSchema.parse(input);
  return keServices.governanceService.determineReleaseType(parsed.fanOutScope);
}

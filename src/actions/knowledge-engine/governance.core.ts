import type { Adr, AuditLogEntry, ExceptionRecord, OverrideRecord, Rfc } from "@/domain/knowledge-engine/shared/entities";
import type { ReleaseType } from "@/domain/knowledge-engine/shared/enums";
import { RfcId, UserId } from "@/domain/knowledge-engine/shared/ids";
import type { Result } from "@/domain/knowledge-engine/shared/result";
import type { ExceptionRejected, RfcRejected } from "@/services/knowledge-engine/governance.service";
import { keServices } from "./wiring";
import {
  advanceRfcStageSchema,
  determineReleaseTypeSchema,
  grantExceptionSchema,
  grantOverrideSchema,
  proposeRfcSchema,
  recordAdrSchema,
  recordAuditLogSchema,
  transferOwnershipSchema,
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
 * `governance.*` çekirdek mantığı — auth çözümlemesinden AYRI bir dosyada
 * (`"use server"` YOK). Full Red Team Finding 10 (bkz. `blocks.core.ts`
 * doc-comment, ayrıntılı gerekçe orada): bu ayrım, `*Core` fonksiyonlarının
 * kendi başına çağrılabilir bir Server Action RPC uç noktası haline
 * gelmesini önler — bu dosyadaki fonksiyonlar için ÖZELLİKLE önemlidir
 * (`grantException`/`grantOverride` GÜVENLİK-KRİTİK).
 */

export async function proposeRfcCore(input: ProposeRfcActionInput): Promise<Rfc> {
  const parsed = proposeRfcSchema.parse(input);
  return keServices.governanceService.proposeRfc({ proposedBy: UserId(parsed.proposedBy) }, parsed.actingAs);
}

export async function advanceRfcStageCore(input: AdvanceRfcStageActionInput): Promise<Result<Rfc, RfcRejected>> {
  const parsed = advanceRfcStageSchema.parse(input);
  return keServices.governanceService.advanceRfcStage(RfcId(parsed.rfcId), parsed.toStage, parsed.actingAs);
}

export async function recordAdrCore(input: RecordAdrActionInput): Promise<Adr> {
  const parsed = recordAdrSchema.parse(input);
  return keServices.governanceService.recordAdr({ rfcId: RfcId(parsed.rfcId) }, parsed.actingAs);
}

export async function grantExceptionCore(
  input: GrantExceptionActionInput,
): Promise<Result<ExceptionRecord, ExceptionRejected>> {
  const parsed = grantExceptionSchema.parse(input);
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

export async function grantOverrideCore(input: GrantOverrideActionInput): Promise<OverrideRecord> {
  const parsed = grantOverrideSchema.parse(input);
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

export async function transferOwnershipCore(input: TransferOwnershipActionInput): Promise<void> {
  const parsed = transferOwnershipSchema.parse(input);
  return keServices.governanceService.transferOwnership(
    parsed.entityRef,
    UserId(parsed.fromOwnerId),
    UserId(parsed.toOwnerId),
    parsed.actingAs,
  );
}

export async function recordAuditLogCore(input: RecordAuditLogActionInput): Promise<AuditLogEntry> {
  const parsed = recordAuditLogSchema.parse(input);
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

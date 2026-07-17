"use server";

import type { Adr, AuditLogEntry, ExceptionRecord, OverrideRecord, Rfc } from "@/domain/knowledge-engine/shared/entities";
import type { ReleaseType } from "@/domain/knowledge-engine/shared/enums";
import type { Result } from "@/domain/knowledge-engine/shared/result";
import type { ExceptionRejected, RfcRejected } from "@/services/knowledge-engine/governance.service";
import { requireAuthenticatedUser } from "./auth";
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
import type {
  AdvanceRfcStageActionInput,
  DetermineReleaseTypeActionInput,
  GrantExceptionActionInput,
  GrantOverrideActionInput,
  ProposeRfcActionInput,
  RecordAdrActionInput,
  RecordAuditLogActionInput,
  TransferOwnershipActionInput,
} from "./governance.schema";

/**
 * `governance.*` — Architecture §7: "RFC/ADR, exception, override,
 * ownership transfer, release". Authority gate: "Governance Board
 * (Governance §7)" — B-1 nedeniyle KONTROL EDİLEMEZ; `actingAs` olduğu
 * gibi iletilir.
 *
 * `grantException`/`grantOverride`/`transferOwnership` Sprint 3'te
 * IMPLEMENTATION BLOCKED'dır (VAL-#### → overridable eşlemesi/sahiplik
 * UPDATE metodu yok) — bu aksiyonlar o hatayı GİZLEMEZ, özellikle
 * `grantException`/`grantOverride` GÜVENLİK-KRİTİKTİR (non-overridable
 * kural istisnasını yanlışlıkla onaylamamak için kasıtlı throw).
 *
 * Çekirdek mantık `governance.core.ts`tedir (`"use server"` DEĞİL) — Full
 * Red Team Finding 10 (bkz. `blocks.core.ts` doc-comment, ayrıntılı gerekçe
 * orada) — bu dosyadaki fonksiyonlar için ÖZELLİKLE önemlidir.
 */

export async function proposeRfc(input: ProposeRfcActionInput): Promise<Rfc> {
  await requireAuthenticatedUser();
  return proposeRfcCore(input);
}

export async function advanceRfcStage(input: AdvanceRfcStageActionInput): Promise<Result<Rfc, RfcRejected>> {
  await requireAuthenticatedUser();
  return advanceRfcStageCore(input);
}

export async function recordAdr(input: RecordAdrActionInput): Promise<Adr> {
  await requireAuthenticatedUser();
  return recordAdrCore(input);
}

export async function grantException(
  input: GrantExceptionActionInput,
): Promise<Result<ExceptionRecord, ExceptionRejected>> {
  await requireAuthenticatedUser();
  return grantExceptionCore(input);
}

export async function grantOverride(input: GrantOverrideActionInput): Promise<OverrideRecord> {
  await requireAuthenticatedUser();
  return grantOverrideCore(input);
}

export async function transferOwnership(input: TransferOwnershipActionInput): Promise<void> {
  await requireAuthenticatedUser();
  return transferOwnershipCore(input);
}

export async function recordAuditLog(input: RecordAuditLogActionInput): Promise<AuditLogEntry> {
  await requireAuthenticatedUser();
  return recordAuditLogCore(input);
}

export async function determineReleaseType(input: DetermineReleaseTypeActionInput): Promise<ReleaseType> {
  await requireAuthenticatedUser();
  return determineReleaseTypeCore(input);
}

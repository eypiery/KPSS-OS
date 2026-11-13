"use server";

import type { Adr, AuditLogEntry, ExceptionRecord, OverrideRecord, Rfc } from "@/domain/knowledge-engine/shared/entities";
import type { ReleaseType } from "@/domain/knowledge-engine/shared/enums";
import type { Result } from "@/domain/knowledge-engine/shared/result";
import type { ExceptionRejected, RfcRejected, TransferOwnershipRejected } from "@/services/knowledge-engine/governance.service";
import { withKeActor } from "@/application/ke-authoring-facts";
import { requireAuthenticatedUser, requireKeRole, resolveKeActorIfAssigned, withKeActorIfAssigned } from "./auth";
import { assertWriteRateLimit } from "@/lib/rate-limit";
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
 * `grantException`/`grantOverride` P2-B'de implement edildi (atomik,
 * transaction'lı — bkz. `governance.service.ts` drizzle impl). `transferOwnership`
 * P2-F'te implement edildi: Content Spec §18.5'in iki katmanlı sahiplik
 * modelinde `fromOwnerId`den `toOwnerId`ye koşullu (CAS) devir — hangi
 * kolonun (unit/domain/ikisi) devredileceği entity'nin GÜNCEL durumundan
 * türetilir, İCAT EDİLMEZ; KALICI `governance_event` kaydı AYNI transaction
 * içinde yazılır (bkz. `governance.service.ts` drizzle impl doc'u).
 * `actorId` — `fromOwnerId`/`toOwnerId`den (sıradan kaynak verisi) FARKLI
 * olarak, çağıranın KİMLİĞİDİR — `requireKeRole()`den server-derived, client
 * ASLA sağlamaz.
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
  return withKeActor(actor, () => proposeRfcCore({ proposedBy: actor.userId, actingAs: actor.role }));
}

export async function advanceRfcStage(input: AdvanceRfcStageActionInput): Promise<Result<Rfc, RfcRejected>> {
  const parsed = advanceRfcStageActionSchema.parse(input);
  const actor = await requireKeRole();
  return withKeActor(actor, () => advanceRfcStageCore({ rfcId: parsed.rfcId, toStage: parsed.toStage, actingAs: actor.role }));
}

export async function recordAdr(input: RecordAdrActionInput): Promise<Adr> {
  const parsed = recordAdrActionSchema.parse(input);
  const actor = await requireKeRole();
  return withKeActor(actor, () => recordAdrCore({ rfcId: parsed.rfcId, actingAs: actor.role }));
}

export async function grantException(
  input: GrantExceptionActionInput,
): Promise<Result<ExceptionRecord, ExceptionRejected>> {
  const parsed = grantExceptionActionSchema.parse(input);
  const actor = await requireKeRole();
  return withKeActor(actor, () => grantExceptionCore({ ...parsed, approverId: actor.userId, actingAs: actor.role }));
}

export async function grantOverride(input: GrantOverrideActionInput): Promise<OverrideRecord> {
  const parsed = grantOverrideActionSchema.parse(input);
  const actor = await requireKeRole();
  return withKeActor(actor, () => grantOverrideCore({ ...parsed, approverId: actor.userId, actingAs: actor.role }));
}

export async function transferOwnership(
  input: TransferOwnershipActionInput,
): Promise<Result<void, TransferOwnershipRejected>> {
  const parsed = transferOwnershipActionSchema.parse(input);
  const actor = await requireKeRole();
  return withKeActor(actor, () => transferOwnershipCore({ ...parsed, actorId: actor.userId, actingAs: actor.role }));
}

export async function recordAuditLog(input: RecordAuditLogActionInput): Promise<AuditLogEntry> {
  const parsed = recordAuditLogActionSchema.parse(input);
  const user = await requireAuthenticatedUser();
  // PUBLIC-WRITE-RATE-LIMIT-A — persists an audit row and (by design, Arch §7)
  // has no KE-role gate, so it does NOT pass through `requireKeRole()`; guard
  // it here so it cannot be used to flood `governance_event`.
  await assertWriteRateLimit(user.id, "ke_mutation");
  // W5-D1b — bind the caller's KE actor for the fact when they hold a KE role (read-only lookup, no new gate).
  const actor = await resolveKeActorIfAssigned(user.id);
  return withKeActorIfAssigned(actor, () => recordAuditLogCore({ ...parsed, actorId: user.id }));
}

export async function determineReleaseType(input: DetermineReleaseTypeActionInput): Promise<ReleaseType> {
  await requireAuthenticatedUser();
  return determineReleaseTypeCore(input);
}

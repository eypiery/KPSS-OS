import type { RfcId, UserId } from "@/domain/knowledge-engine/shared/ids";
import type { Adr, AuditLogEntry, ExceptionRecord, OverrideRecord, Rfc } from "@/domain/knowledge-engine/shared/entities";
import type { ReleaseType, RfcStage } from "@/domain/knowledge-engine/shared/enums";
import type { Role } from "@/domain/knowledge-engine/shared/roles";
import type { Result } from "@/domain/knowledge-engine/shared/result";

/**
 * `GovernanceService` — Technical Architecture §11.
 *
 * İş sorumluluğu: RFC/ADR akışı, istisnalar (non-overridable için
 * kesin ret), override'lar, sahiplik devri, audit (Governance §11, §14,
 * §8.2). Governance hiçbir teknik kuralı SAHİPLENMEZ, yalnızca süreç ve
 * yetkiyi yönetir.
 */

export type ProposeRfcInput = Omit<Rfc, "id" | "createdAt" | "stage">;
export type RecordAdrInput = Omit<Adr, "id" | "createdAt">;

/**
 * P2-B.1 — `stale_state` eklendi: eşzamanlı iki istek AYNI "current"
 * okumasına göre geçerli bir geçiş doğrulasa bile, yalnızca BİRİ gerçekten
 * yazabilir (repository'nin koşullu `updateRfcStage`i, bkz. `governance.
 * repository.ts`). Diğeri bu tipli reddi alır — asla sessizce üzerine
 * yazmaz, asla "başarılı" DÖNMEZ.
 */
export type RfcRejected =
  | { readonly reason: "invalid_stage_transition"; readonly from: RfcStage; readonly to: RfcStage }
  | { readonly reason: "stale_state"; readonly expectedFrom: RfcStage; readonly to: RfcStage };

/**
 * Validation §12.2 non-overridable küme reddi — bu ret asla Governance'a
 * ulaşmaz (Architecture §8.6, §11.3). P2-B — `rule_not_found` eklendi:
 * `grantException`in artık gerçekten `validation_rule`i okuduğu için (bkz.
 * `GovernanceRepository.findValidationRuleOverridable`) var olmayan bir
 * `VAL-####`e sessizce istisna VERİLEMEZ, tipli bir ret olarak ifade edilir.
 */
export type ExceptionRejected =
  | { readonly reason: "non_overridable_rule"; readonly rule: string }
  | { readonly reason: "rule_not_found"; readonly rule: string };

export type GrantExceptionInput = Omit<ExceptionRecord, "id">;
export type GrantOverrideInput = Omit<OverrideRecord, "id">;
export type RecordAuditLogInput = Omit<AuditLogEntry, "id" | "createdAt">;

export interface GovernanceService {
  proposeRfc(input: ProposeRfcInput, actingAs: Role): Promise<Rfc>;
  advanceRfcStage(rfcId: RfcId, toStage: RfcStage, actingAs: Role): Promise<Result<Rfc, RfcRejected>>;
  recordAdr(input: RecordAdrInput, actingAs: Role): Promise<Adr>;
  /** Non-overridable kurallar için her zaman `ExceptionRejected` döner — hiçbir zaman onay veremez (Validation §12.2.1) */
  grantException(input: GrantExceptionInput, actingAs: Role): Promise<Result<ExceptionRecord, ExceptionRejected>>;
  grantOverride(input: GrantOverrideInput, actingAs: Role): Promise<OverrideRecord>;
  /** Unit Owner ayrılışında sahiplik otomatik Domain Owner'a düşer (Content Spec §18.5) */
  transferOwnership(entityRef: string, fromOwnerId: UserId, toOwnerId: UserId, actingAs: Role): Promise<void>;
  recordAuditLog(input: RecordAuditLogInput): Promise<AuditLogEntry>;
  /** Fan-out kapsamına göre deterministik olarak belirlenir (Governance §17.1) */
  determineReleaseType(fanOutScope: readonly string[]): ReleaseType;
}

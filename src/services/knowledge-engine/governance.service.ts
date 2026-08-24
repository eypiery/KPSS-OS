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

/**
 * P2-F — `transferOwnership`in dönüş tipi bilerek `Promise<void>` OLARAK
 * KALMADI: beş bağımsız ret nedeni (not_found, unsupported_entity,
 * same_owner, owner_mismatch, stale_state) tek bir `throw new
 * Error(string)`la programatik olarak ayırt edilemezdi — `merge`in P2-E'de
 * çözdüğü AYNI sınıf problem, AYNI zaten var olan `Result<T, E>` sözleşmesi
 * kullanılır (yeni bir mekanizma İCAT EDİLMEDİ).
 */
export type TransferOwnershipRejected =
  | { readonly reason: "not_found" }
  | { readonly reason: "unsupported_entity" }
  | { readonly reason: "same_owner" }
  | { readonly reason: "owner_mismatch" }
  | { readonly reason: "stale_state" };

export interface GovernanceService {
  proposeRfc(input: ProposeRfcInput, actingAs: Role): Promise<Rfc>;
  advanceRfcStage(rfcId: RfcId, toStage: RfcStage, actingAs: Role): Promise<Result<Rfc, RfcRejected>>;
  recordAdr(input: RecordAdrInput, actingAs: Role): Promise<Adr>;
  /** Non-overridable kurallar için her zaman `ExceptionRejected` döner — hiçbir zaman onay veremez (Validation §12.2.1) */
  grantException(input: GrantExceptionInput, actingAs: Role): Promise<Result<ExceptionRecord, ExceptionRejected>>;
  grantOverride(input: GrantOverrideInput, actingAs: Role): Promise<OverrideRecord>;
  /**
   * Content Spec §18.5'in iki katmanlı sahiplik modelinde (`unit_owner_id`/
   * `domain_owner_id`) `fromOwnerId`den `toOwnerId`ye devir — HANGİ
   * kolon(lar)ın devredileceği, entity'nin GÜNCEL sahiplik durumundan
   * (fromOwnerId hangi koloda eşleşiyor) türetilir, çağırandan AYRICA
   * alınmaz (P2-F, bkz. `DrizzleGovernanceService` doc'u).
   *
   * `actorId` — P2-F'te eklendi: kalıcı `governance_event` kaydı KİMİN
   * devri yaptığını (yalnızca rolünü değil) taşımalıdır (Governance §8.2
   * "devir kaydı audit'e tabidir"). Sunucu-türetilmiş — client ASLA
   * sağlamaz (`requireKeRole()`ün `userId`si, `grantException`in
   * `approverId`siyle AYNI ilke).
   */
  transferOwnership(
    entityRef: string,
    fromOwnerId: UserId,
    toOwnerId: UserId,
    actorId: UserId,
    actingAs: Role,
  ): Promise<Result<void, TransferOwnershipRejected>>;
  recordAuditLog(input: RecordAuditLogInput): Promise<AuditLogEntry>;
  /** Fan-out kapsamına göre deterministik olarak belirlenir (Governance §17.1) */
  determineReleaseType(fanOutScope: readonly string[]): ReleaseType;
}

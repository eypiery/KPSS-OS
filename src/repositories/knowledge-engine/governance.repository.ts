import type {
  AdrId,
  AuditLogId,
  ExceptionRecordId,
  OverrideRecordId,
  RfcId,
} from "@/domain/knowledge-engine/shared/ids";
import type {
  Adr,
  AuditLogEntry,
  ExceptionRecord,
  GovernanceEvent,
  OverrideRecord,
  Rfc,
} from "@/domain/knowledge-engine/shared/entities";
import type { RfcStage } from "@/domain/knowledge-engine/shared/enums";
import type { KeTransaction } from "./transaction";

/**
 * `GovernanceRepository` — Technical Architecture §5.
 *
 * Sorumluluğu: RFC/ADR/istisna/override/audit kayıtlarını ekle
 * (append-only — Governance §11, §14, §20).
 *
 * ASLA yapmaz: istisna/override tanımak — bu `GovernanceService`'in
 * sorumluluğudur ve non-overridable küme için asla yapılmaz
 * (Validation §12.2.1).
 *
 * P2-B — `updateRfcStage`/`findValidationRuleOverridable` bu sözleşmenin
 * TAMAMLANMASIDIR (Sprint 3'ten kalan iki gerçek boşluk — repository
 * `rfc.stage`i güncelleyemiyordu ve `validation_rule.overridable`i
 * okuyamıyordu), yeni bir sorumluluk İCAT EDİLMEDİ: `updateRfcStage` hâlâ
 * yalnızca zaten `GovernanceService.advanceRfcStage`in kendisinin doğruladığı
 * bir GEÇİŞİ kalıcı kılar (geçiş geçerliliği burada YENİDEN denetlenmez);
 * `findValidationRuleOverridable` yalnızca OKUR, "istisna/override tanıma"
 * kararını hâlâ vermez (o karar `GovernanceService`te kalır).
 *
 * P2-B.1 — `updateRfcStage` KOŞULLU hale getirildi (`expectedStage`
 * parametresi + `boolean` dönüşü): `WHERE id=... AND stage=expectedStage`,
 * etkilenen satır sayısı 0 ise `false` döner. Bu, oku-doğrula-yaz (TOCTOU)
 * rekabetini repository seviyesinde kapatır — iki eşzamanlı istek AYNI
 * "current" okumasına göre geçerli bir geçiş doğrulasa bile, sadece BİRİ
 * gerçekten yazabilir; diğeri `false` alır ve `GovernanceService` bunu
 * tipli bir "bayat durum" reddi olarak yorumlar (bkz. `drizzle/governance.
 * service.ts`).
 */
export interface GovernanceRepository {
  findRfcById(id: RfcId, tx?: KeTransaction): Promise<Rfc | null>;
  findAdrById(id: AdrId, tx?: KeTransaction): Promise<Adr | null>;
  appendRfc(rfc: Rfc, tx?: KeTransaction): Promise<void>;
  appendAdr(adr: Adr, tx?: KeTransaction): Promise<void>;
  /**
   * Yalnızca `GovernanceService.advanceRfcStage`in ZATEN doğruladığı bir
   * geçişi kalıcı kılar — geçerlilik burada YENİDEN denetlenmez. Ama
   * KOŞULLUDUR: `expectedStage` DB'deki GÜNCEL stage ile eşleşmezse (başka
   * bir yazar araya girmiş) hiçbir satır güncellenmez ve `false` döner —
   * çağıran bunu "bayat okuma" olarak ele almalıdır.
   */
  updateRfcStage(id: RfcId, expectedStage: RfcStage, newStage: RfcStage, tx?: KeTransaction): Promise<boolean>;
  appendException(record: ExceptionRecord, tx?: KeTransaction): Promise<void>;
  appendOverride(record: OverrideRecord, tx?: KeTransaction): Promise<void>;
  appendAuditLog(entry: AuditLogEntry, tx?: KeTransaction): Promise<void>;
  findExceptionById(id: ExceptionRecordId, tx?: KeTransaction): Promise<ExceptionRecord | null>;
  findOverrideById(id: OverrideRecordId, tx?: KeTransaction): Promise<OverrideRecord | null>;
  listAuditLogByRuleRef(ruleRef: string, tx?: KeTransaction): Promise<readonly AuditLogEntry[]>;
  findAuditLogById(id: AuditLogId, tx?: KeTransaction): Promise<AuditLogEntry | null>;
  /** `validation_rule.val_id`den `overridable`i okur — kural yoksa `null`. Validation §12.2.1 non-overridable kümesi seed sırasında `overridable=false` olarak kodlanmıştır (bkz. `validation-registry.seed.ts`). */
  findValidationRuleOverridable(valId: string, tx?: KeTransaction): Promise<boolean | null>;
  /**
   * P2-F (migration 0036) — append-only. `audit_log`in `VAL-####`e FK'lı
   * olması nedeniyle KULLANILAMAYAN governance eylemleri (ör. sahiplik
   * devri, Content Spec §18.5) için kalıcı kayıt (bkz. `entities.ts`
   * `GovernanceEvent` doc'u).
   */
  appendGovernanceEvent(event: GovernanceEvent, tx?: KeTransaction): Promise<void>;
  /** `listAuditLogByRuleRef` ile AYNI amaç, `governance_event` için — doğrulama/test okuması. */
  listGovernanceEventsByEntityRef(entityRef: string, tx?: KeTransaction): Promise<readonly GovernanceEvent[]>;
}

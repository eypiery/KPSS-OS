import { randomUUID } from "node:crypto";
import { AdrId, AuditLogId, RfcId } from "@/domain/knowledge-engine/shared/ids";
import type { ReleaseType, RfcStage } from "@/domain/knowledge-engine/shared/enums";
import type { Adr, AuditLogEntry, ExceptionRecord, OverrideRecord, Rfc } from "@/domain/knowledge-engine/shared/entities";
import type { Role } from "@/domain/knowledge-engine/shared/roles";
import { err, type Result } from "@/domain/knowledge-engine/shared/result";
import type {
  ExceptionRejected,
  GovernanceService,
  GrantExceptionInput,
  GrantOverrideInput,
  ProposeRfcInput,
  RecordAdrInput,
  RecordAuditLogInput,
  RfcRejected,
} from "../governance.service";
import type { GovernanceRepository } from "@/repositories/knowledge-engine/governance.repository";
import type { Logger } from "@/lib/knowledge-engine/logger";

/**
 * `DrizzleGovernanceService` — `GovernanceService`in (Sprint 0, frozen)
 * gerçeklemesi.
 */
export class DrizzleGovernanceService implements GovernanceService {
  constructor(
    private readonly governanceRepo: GovernanceRepository,
    private readonly logger: Logger,
  ) {}

  /** Governance §11.2: RFC her zaman `draft` aşamasında başlar (yedi aşamalı sırının ilk adımı). */
  async proposeRfc(input: ProposeRfcInput, actingAs: Role): Promise<Rfc> {
    const entity: Rfc = { ...input, id: RfcId(randomUUID()), stage: "draft", createdAt: new Date() };
    await this.governanceRepo.appendRfc(entity);
    this.logger.info("rfc önerildi", { rfcId: entity.id, actingAs });
    return entity;
  }

  /**
   * IMPLEMENTATION BLOCKED (kök neden, teslim raporu §7): geçiş
   * GEÇERLİLİĞİ Governance §11.2'nin yedi-aşamalı sırasına göre denetlenir
   * (saf, repository gerekmez), ancak yeni aşamanın kalıcı kılınması
   * `GovernanceRepository`de bulunmayan bir UPDATE metodu gerektirir
   * (yalnızca `appendRfc`/`findRfcById` var, `stage` güncelleyen metot yok).
   */
  async advanceRfcStage(rfcId: RfcId, toStage: RfcStage, actingAs: Role): Promise<Result<Rfc, RfcRejected>> {
    const current = await this.governanceRepo.findRfcById(rfcId);
    if (!current) {
      throw new Error(`GovernanceService.advanceRfcStage: RFC "${rfcId}" bulunamadı.`);
    }
    if (!isNextRfcStage(current.stage, toStage)) {
      this.logger.warn("rfc aşama geçişi reddedildi: sıra dışı geçiş", { rfcId, from: current.stage, to: toStage, actingAs });
      return err({ reason: "invalid_stage_transition", from: current.stage, to: toStage });
    }
    throw new Error(
      `GovernanceService.advanceRfcStage(${rfcId}): IMPLEMENTATION BLOCKED — geçiş geçerli, ancak ` +
        "GovernanceRepository rfc.stage güncelleyen bir metot sunmuyor (bkz. Sprint 3 teslim raporu §7).",
    );
  }

  async recordAdr(input: RecordAdrInput, actingAs: Role): Promise<Adr> {
    const entity: Adr = { ...input, id: AdrId(randomUUID()), createdAt: new Date() };
    await this.governanceRepo.appendAdr(entity);
    this.logger.info("adr kaydedildi", { adrId: entity.id, rfcId: entity.rfcId, actingAs });
    return entity;
  }

  /**
   * IMPLEMENTATION BLOCKED: Validation §12.2.1 non-overridable kümesi
   * (S-01..05, BT·nesting, M-06, M-01, AI·OC-2, AI·GROUND, AI·DERIV,
   * GOV·RATIFY — Architecture §8.6) KAYNAK KODU (`source_code`) bazındadır,
   * ancak `ExceptionRecord.rule` bir `VAL-####` id'sidir (`validation_rule.
   * val_id`e FK). VAL-#### → source_code/`overridable` eşlemesini okuyacak
   * hiçbir frozen repository metodu yok (`ValidationResultRepository`
   * yalnızca `validation_result`i okur, `validation_rule`i DEĞİL). Bu
   * denetim GÜVENLİK-KRİTİKTİR (yanlışlıkla non-overridable bir kurala
   * istisna vermek); doğrulanamadığından güvenli tarafta kalınır ve
   * işlem asla sessizce onaylanmaz — açık hata fırlatılır.
   */
  async grantException(input: GrantExceptionInput): Promise<Result<ExceptionRecord, ExceptionRejected>> {
    throw new Error(
      `GovernanceService.grantException(rule=${input.rule}): IMPLEMENTATION BLOCKED — VAL-#### → ` +
        "overridable eşlemesini okuyacak repository metodu yok; non-overridable güvenlik denetimi " +
        "doğrulanamadan istisna VERİLEMEZ (bkz. Sprint 3 teslim raporu §7).",
    );
  }

  /** Aynı kök neden (yukarıya bakınız) — `grantOverride` da aynı VAL-#### → overridable eşlemesine muhtaçtır. */
  async grantOverride(input: GrantOverrideInput): Promise<OverrideRecord> {
    throw new Error(
      `GovernanceService.grantOverride(rule=${input.rule}): IMPLEMENTATION BLOCKED — VAL-#### → ` +
        "overridable eşlemesini okuyacak repository metodu yok (bkz. Sprint 3 teslim raporu §7).",
    );
  }

  /**
   * IMPLEMENTATION BLOCKED: `unit_owner_id`/`domain_owner_id` güncelleyen
   * hiçbir frozen repository metodu yok (Content Spec §18.5).
   */
  async transferOwnership(entityRef: string): Promise<void> {
    throw new Error(
      `GovernanceService.transferOwnership("${entityRef}"): IMPLEMENTATION BLOCKED — hiçbir frozen ` +
        "repository sahiplik kolonlarını güncelleyen bir metot sunmuyor (bkz. Sprint 3 teslim raporu §7).",
    );
  }

  async recordAuditLog(input: RecordAuditLogInput): Promise<AuditLogEntry> {
    const entity: AuditLogEntry = { ...input, id: AuditLogId(randomUUID()), createdAt: new Date() };
    await this.governanceRepo.appendAuditLog(entity);
    return entity;
  }

  /** Governance §17.1: boş fan-out → Independent Release; aksi halde Coordinated. */
  determineReleaseType(fanOutScope: readonly string[]): ReleaseType {
    return fanOutScope.length === 0 ? "independent" : "coordinated";
  }
}

/** Governance §11.2 yedi aşamalı, sıralı akış — atlama yok. */
const RFC_STAGE_ORDER: readonly RfcStage[] = [
  "draft",
  "review",
  "consistency_check",
  "decision",
  "adr",
  "apply_fan_out",
  "release",
];

function isNextRfcStage(from: RfcStage, to: RfcStage): boolean {
  const fromIndex = RFC_STAGE_ORDER.indexOf(from);
  const toIndex = RFC_STAGE_ORDER.indexOf(to);
  return fromIndex !== -1 && toIndex === fromIndex + 1;
}

import { randomUUID } from "node:crypto";
import { db } from "@/db/client";
import {
  AdrId,
  AuditLogId,
  BlockId,
  ConceptId,
  ExceptionRecordId,
  FactNodeId,
  GovernanceEventId,
  LearningObjectiveId,
  OverrideRecordId,
  PageId,
  RfcId,
  UserId,
} from "@/domain/knowledge-engine/shared/ids";
import type { ReleaseType, RfcStage } from "@/domain/knowledge-engine/shared/enums";
import type { Adr, AuditLogEntry, ExceptionRecord, OverrideRecord, Rfc } from "@/domain/knowledge-engine/shared/entities";
import type { Role } from "@/domain/knowledge-engine/shared/roles";
import { err, ok, type Result } from "@/domain/knowledge-engine/shared/result";
import type {
  ExceptionRejected,
  GovernanceService,
  GrantExceptionInput,
  GrantOverrideInput,
  ProposeRfcInput,
  RecordAdrInput,
  RecordAuditLogInput,
  RfcRejected,
  TransferOwnershipRejected,
} from "../governance.service";
import type { GovernanceRepository } from "@/repositories/knowledge-engine/governance.repository";
import type { ConceptRepository } from "@/repositories/knowledge-engine/concept.repository";
import type { FactNodeRepository } from "@/repositories/knowledge-engine/fact-node.repository";
import type { BlockRepository } from "@/repositories/knowledge-engine/block.repository";
import type { PageRepository } from "@/repositories/knowledge-engine/page.repository";
import type { LearningObjectiveRepository } from "@/repositories/knowledge-engine/learning-objective.repository";
import type { OwnershipTarget } from "@/repositories/knowledge-engine/ownership";
import type { KeTransaction } from "@/repositories/knowledge-engine/transaction";
import type { Logger } from "@/lib/knowledge-engine/logger";
import { parseEntityRef, type EntityRefTable, type ParsedEntityRef } from "./entity-ref";

/**
 * `DrizzleGovernanceService` — `GovernanceService`in (Sprint 0, frozen)
 * gerçeklemesi.
 */
export class DrizzleGovernanceService implements GovernanceService {
  constructor(
    private readonly governanceRepo: GovernanceRepository,
    private readonly conceptRepo: ConceptRepository,
    private readonly factNodeRepo: FactNodeRepository,
    private readonly blockRepo: BlockRepository,
    private readonly pageRepo: PageRepository,
    private readonly learningObjectiveRepo: LearningObjectiveRepository,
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
   * P2-B — geçiş GEÇERLİLİĞİ Governance §11.2'nin yedi-aşamalı sırasına göre
   * denetlenir (saf, repository gerekmez); geçerliyse `GovernanceRepository.
   * updateRfcStage` ile kalıcı kılınır (Sprint 3'ten kalan gerçek boşluk —
   * artık kapalı, bkz. `governance.repository.ts` P2-B notu).
   *
   * P2-B.1 — oku (`findRfcById`) → doğrula (`isNextRfcStage`) → yaz
   * (`updateRfcStage`) arasında bir TOCTOU penceresi vardır: iki eşzamanlı
   * istek AYNI `current`i okuyup İKİSİ DE geçerli bir geçiş doğrulayabilir.
   * Bunu KİLİT/ek transaction framework'üyle DEĞİL, `updateRfcStage`in
   * KOŞULLU yazımıyla (`WHERE id=... AND stage=expectedStage`) kapatırız:
   * yalnızca BİRİ gerçekten 1 satır etkiler; DİĞERİ `false` alır (0 satır —
   * DB'deki stage artık `current.stage` değil) ve tipli `stale_state`
   * reddi döner — asla sessizce üzerine YAZMAZ, asla "başarılı" dönmez.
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
    const applied = await this.governanceRepo.updateRfcStage(rfcId, current.stage, toStage);
    if (!applied) {
      this.logger.warn("rfc aşama geçişi reddedildi: bayat durum (eşzamanlı yazım)", {
        rfcId,
        expectedFrom: current.stage,
        to: toStage,
        actingAs,
      });
      return err({ reason: "stale_state", expectedFrom: current.stage, to: toStage });
    }
    this.logger.info("rfc aşaması ilerletildi", { rfcId, from: current.stage, to: toStage, actingAs });
    return ok({ ...current, stage: toStage });
  }

  async recordAdr(input: RecordAdrInput, actingAs: Role): Promise<Adr> {
    const entity: Adr = { ...input, id: AdrId(randomUUID()), createdAt: new Date() };
    await this.governanceRepo.appendAdr(entity);
    this.logger.info("adr kaydedildi", { adrId: entity.id, rfcId: entity.rfcId, actingAs });
    return entity;
  }

  /**
   * P2-B — Validation §12.2.1 non-overridable kümesi (S-01..05, BT·nesting,
   * M-06, M-01, AI·OC-2, AI·GROUND, AI·DERIV, GOV·RATIFY — Architecture
   * §8.6) `source_code` bazında TANIMLIDIR, ama bu tanım seed sırasında
   * `validation_rule.overridable`e (boolean) DOĞRU biçimde kodlanmıştır
   * (bkz. `validation-registry.seed.integration.test.ts` "non-overridable
   * küme DB'de de false" kanıtı) — bu yüzden `GovernanceRepository.
   * findValidationRuleOverridable` (Sprint 3'ten kalan gerçek boşluk, artık
   * kapalı) tek başına yeterli ve DOĞRU güvenlik denetimidir. Kural hiç
   * yoksa VEYA non-overridable ise istisna asla sessizce VERİLMEZ — tipli
   * bir ret döner.
   *
   * P2-B.1 — `findValidationRuleOverridable` okuması KASITLI OLARAK
   * transaction DIŞINDADIR: `validation_rule` kalıcı/append-only katalog
   * verisidir (yalnızca seed script'i yazar, bu operasyon boyunca hiçbir
   * yol onu MUTASYONA UĞRATMAZ) — bu yüzden okuma ile yazma arasında bir
   * TOCTOU riski YOKTUR (aksine, RFC stage'in aksine, burada eşzamanlı bir
   * "yazıcı" senaryosu mevcut değil). Onaylanırsa append-only kayıt + audit
   * log `db.transaction()` içinde TEK ATOMİK işlemde yazılır (approverId
   * server-derived, `actingAs` gibi P2-A'dan gelir — bu fonksiyon client
   * input'u asla görmez): audit log yazımı BAŞARISIZ olursa exception kaydı
   * da rollback edilir, ASLA yarım/tutarsız durum COMMIT edilmez.
   */
  async grantException(
    input: GrantExceptionInput,
    actingAs: Role,
  ): Promise<Result<ExceptionRecord, ExceptionRejected>> {
    const overridable = await this.governanceRepo.findValidationRuleOverridable(input.rule);
    if (overridable === null) {
      this.logger.warn("exception reddedildi: kural bulunamadı", { rule: input.rule, actingAs });
      return err({ reason: "rule_not_found", rule: input.rule });
    }
    if (!overridable) {
      this.logger.warn("exception reddedildi: non-overridable kural", { rule: input.rule, actingAs });
      return err({ reason: "non_overridable_rule", rule: input.rule });
    }
    const entity: ExceptionRecord = { ...input, id: ExceptionRecordId(randomUUID()) };
    await db.transaction(async (tx) => {
      await this.governanceRepo.appendException(entity, tx);
      await this.governanceRepo.appendAuditLog(
        {
          id: AuditLogId(randomUUID()),
          ruleRef: input.rule,
          actorId: input.approverId,
          action: "grant_exception",
          createdAt: new Date(),
        },
        tx,
      );
    });
    this.logger.info("exception verildi", { exceptionId: entity.id, rule: input.rule, actingAs });
    return ok(entity);
  }

  /**
   * Aynı denetim (yukarıya bakınız) — ama `GrantOverride`ın FROZEN dönüş
   * tipi (`Promise<OverrideRecord>`, `Result` SARMALAMAZ) bir "yumuşak ret"
   * ifade edemez; bu yüzden non-overridable/bulunamayan kural burada
   * (grantException'dan farklı olarak) THROW eder — arayüz sözleşmesi bunu
   * gerektirir, zayıflatılmadı.
   */
  /**
   * P2-B.1 — `findValidationRuleOverridable` okuması burada da (grantException
   * ile aynı gerekçeyle) transaction DIŞINDADIR: `validation_rule` kalıcı
   * katalog verisidir, bu operasyon onu asla mutasyona uğratmaz. Override
   * kaydı + audit log `db.transaction()` içinde TEK ATOMİK işlemde yazılır.
   */
  async grantOverride(input: GrantOverrideInput, actingAs: Role): Promise<OverrideRecord> {
    const overridable = await this.governanceRepo.findValidationRuleOverridable(input.rule);
    if (overridable === null) {
      throw new Error(`GovernanceService.grantOverride(rule=${input.rule}): kural bulunamadı.`);
    }
    if (!overridable) {
      throw new Error(
        `GovernanceService.grantOverride(rule=${input.rule}): non-overridable kural override edilemez ` +
          "(Validation §12.2.1).",
      );
    }
    const entity: OverrideRecord = { ...input, id: OverrideRecordId(randomUUID()) };
    await db.transaction(async (tx) => {
      await this.governanceRepo.appendOverride(entity, tx);
      await this.governanceRepo.appendAuditLog(
        {
          id: AuditLogId(randomUUID()),
          ruleRef: input.rule,
          actorId: input.approverId,
          action: "grant_override",
          createdAt: new Date(),
        },
        tx,
      );
    });
    this.logger.info("override verildi", { overrideId: entity.id, rule: input.rule, actingAs });
    return entity;
  }

  /**
   * P2-F — P2-B'nin iki bağımsız blokaj gerekçesi ŞÖYLE kapatıldı:
   *
   * 1) `entityRef` yönlendirmesi: mevcut `parseEntityRef` (`entity-ref.ts`,
   *    zaten `LifecycleService.transition`/`ValidationService.runForPhase`
   *    tarafından kullanılıyor) TAM OLARAK bu beş tabloyu (concept/
   *    fact_node/block/page/learning_objective) ayırt eder — dinamik SQL/
   *    tablo adı enterpolasyonu YOKTUR, `loadOwnership`/`transferOwnership
   *    IfCurrent`in `switch`i KAPALI bir allowlist'tir; tanınmayan tablo
   *    `parseEntityRef`in kendi throw'u ile yakalanır ve `unsupported_entity`e
   *    çevrilir (asla ham hata sızmaz).
   * 2) Content Spec §18.5'in DAR "Unit Owner ayrılınca sahiplik Domain
   *    Owner'a düşer" kuralı ile frozen `transferOwnership(entityRef,
   *    fromOwnerId, toOwnerId)`in JENERİK iki-taraflı imzası arasındaki
   *    uyumsuzluk — bu turun ÜRÜN KARARIYLA çözüldü: hangi kolonun
   *    (`unit_owner_id`/`domain_owner_id`/HER İKİSİ) devredileceği İCAT
   *    EDİLMEZ, entity'nin GÜNCEL durumundan TÜRETİLİR — `fromOwnerId`
   *    GÜNCEL olarak hangi kolona eşitse O (veya ikisi de eşitse HER
   *    İKİSİ) devredilir; hiçbiri eşit değilse `owner_mismatch`.
   *
   * KALICI AUDIT (P2-F revizyonu) — Governance §8.2 "devir kaydı audit'e
   * tabidir" gerçek bir kalıcılık gerekliliğidir. `audit_log.rule_ref`in
   * `validation_rule.val_id`e GERÇEK FK olması (sahte bir `VAL-####` icat
   * ETMEDEN kullanılamaz) ve `concept_lifecycle_event`in yalnızca concept'e
   * özgü olması (diğer dört varlık türünde hiç YOK) nedeniyle, migration
   * 0036 KASITLI OLARAK MİNİMAL yeni bir append-only tablo ekler:
   * `governance_event` (bkz. `entities.ts` `GovernanceEvent` doc'u, `db/
   * schema/knowledge-engine/governance.ts`). Yeni bir event-sourcing sistemi
   * İCAT EDİLMEDİ — yalnızca "hangi eylem, hangi entity'ye, kim tarafından"
   * sorusunu kaydeden TEK bir append-only tablo.
   *
   * ATOMİKLİK — okuma (`loadOwnership`), koşullu (CAS) sahiplik güncellemesi
   * VE `governance_event` INSERT'i AYNI `db.transaction()` içinde, AYNI
   * `tx` handle'ıyla yapılır (`grantException`/`grantOverride` ile aynı
   * ilke): event yazımı BAŞARISIZ olursa sahiplik güncellemesi de rollback
   * edilir; CAS kaybederse hiçbir event satırı yazılmaz. SERIALIZABLE
   * GEREKMEZ — mutasyon TEK bir satırın koşullu UPDATE'idir (`advanceRfcStage`
   * ile aynı sınıf, `appendBlock`in M-03 çok-satır TOCTOU'sundan farklı).
   *
   * `actorId` — sunucu-türetilmiş (`requireKeRole()`), client ASLA sağlamaz.
   */
  async transferOwnership(
    entityRef: string,
    fromOwnerId: UserId,
    toOwnerId: UserId,
    actorId: UserId,
    actingAs: Role,
  ): Promise<Result<void, TransferOwnershipRejected>> {
    if (fromOwnerId === toOwnerId) {
      this.logger.warn("sahiplik devri reddedildi: fromOwnerId ve toOwnerId aynı", { entityRef, actingAs });
      return err({ reason: "same_owner" });
    }

    let parsed: ParsedEntityRef;
    try {
      parsed = parseEntityRef(entityRef);
    } catch {
      this.logger.warn("sahiplik devri reddedildi: tanınmayan/geçersiz entityRef", { entityRef, actingAs });
      return err({ reason: "unsupported_entity" });
    }

    const result = await db.transaction(async (tx): Promise<Result<void, TransferOwnershipRejected>> => {
      const owned = await this.loadOwnership(parsed.table, parsed.id, tx);
      if (!owned) {
        this.logger.warn("sahiplik devri reddedildi: entity bulunamadı", { entityRef, actingAs });
        return err({ reason: "not_found" });
      }

      const unitMatches = owned.unitOwnerId === fromOwnerId;
      const domainMatches = owned.domainOwnerId === fromOwnerId;
      if (!unitMatches && !domainMatches) {
        this.logger.warn("sahiplik devri reddedildi: fromOwnerId ne unit ne domain sahibiyle eşleşiyor", {
          entityRef,
          actingAs,
        });
        return err({ reason: "owner_mismatch" });
      }
      const target: OwnershipTarget = unitMatches && domainMatches ? "both" : unitMatches ? "unit" : "domain";

      const applied = await this.transferOwnershipIfCurrent(parsed.table, parsed.id, target, fromOwnerId, toOwnerId, tx);
      if (!applied) {
        this.logger.warn("sahiplik devri reddedildi: bayat durum (eşzamanlı yazım)", { entityRef, actingAs });
        return err({ reason: "stale_state" });
      }

      await this.governanceRepo.appendGovernanceEvent(
        {
          id: GovernanceEventId(randomUUID()),
          eventType: "transfer_ownership",
          entityRef,
          actorUserId: actorId,
          actorRole: actingAs,
          payload: { fromOwnerId, toOwnerId, ownershipTarget: target },
          createdAt: new Date(),
        },
        tx,
      );

      return ok(undefined);
    });

    if (result.ok) {
      this.logger.info("sahiplik devredildi", { entityRef, fromOwnerId, toOwnerId, actorId, actingAs });
    }
    return result;
  }

  private async loadOwnership(
    table: EntityRefTable,
    id: string,
    tx: KeTransaction,
  ): Promise<{ readonly unitOwnerId: UserId; readonly domainOwnerId: UserId } | null> {
    switch (table) {
      case "concept":
        return this.conceptRepo.findById(ConceptId(id), tx);
      case "fact_node":
        return this.factNodeRepo.findById(FactNodeId(id), tx);
      case "block":
        return this.blockRepo.findById(BlockId(id), tx);
      case "page":
        return this.pageRepo.findById(PageId(id), tx);
      case "learning_objective":
        return this.learningObjectiveRepo.findById(LearningObjectiveId(id), tx);
      default:
        return null;
    }
  }

  private async transferOwnershipIfCurrent(
    table: EntityRefTable,
    id: string,
    target: OwnershipTarget,
    fromOwnerId: UserId,
    toOwnerId: UserId,
    tx: KeTransaction,
  ): Promise<boolean> {
    switch (table) {
      case "concept":
        return this.conceptRepo.transferOwnershipIfCurrent(ConceptId(id), target, fromOwnerId, toOwnerId, tx);
      case "fact_node":
        return this.factNodeRepo.transferOwnershipIfCurrent(FactNodeId(id), target, fromOwnerId, toOwnerId, tx);
      case "block":
        return this.blockRepo.transferOwnershipIfCurrent(BlockId(id), target, fromOwnerId, toOwnerId, tx);
      case "page":
        return this.pageRepo.transferOwnershipIfCurrent(PageId(id), target, fromOwnerId, toOwnerId, tx);
      case "learning_objective":
        return this.learningObjectiveRepo.transferOwnershipIfCurrent(LearningObjectiveId(id), target, fromOwnerId, toOwnerId, tx);
      default:
        return false;
    }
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

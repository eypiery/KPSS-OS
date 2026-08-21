import { randomUUID } from "node:crypto";
import { db } from "@/db/client";
import { AdrId, AuditLogId, ExceptionRecordId, OverrideRecordId, RfcId } from "@/domain/knowledge-engine/shared/ids";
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
   * P2-B'de KASITLI OLARAK hâlâ IMPLEMENTATION BLOCKED — kök neden ARTIK
   * "hiçbir repository metodu yok" değil (`block` tablosunda `unit_owner_id`/
   * `domain_owner_id` kolonları zaten var), asıl boşluk İKİ katmanlı:
   *
   * 1) `entityRef: string` frozen arayüzü HANGİ KE varlık TABLOSUNA
   *    (block/concept/fact_node/page/learning_objective — Architecture
   *    §"Ownership columns apply to owned content aggregates only")
   *    işaret ettiğini AYIRT ETMEZ; bu beşinin her biri ayrı repository/
   *    şema. Bir yönlendirme mekanizması İCAT ETMEK (bu turda) kapsam dışı.
   * 2) Content Spec §18.5'in TEK bağlayıcı kuralı "Unit Owner ayrıldığında
   *    sahiplik OTOMATİK Domain Owner'a düşer" — yani DAR, tek yönlü bir
   *    HALEFİYET kuralıdır; `transferOwnership(entityRef, fromOwnerId,
   *    toOwnerId)`in JENERİK iki-taraflı imzası bu kuralla BİREBİR
   *    eşleşmiyor (hangi kolonun — unit mi domain mi — transfer edildiği
   *    de belirsiz). Jenerik bir sahiplik-devri sistemi İCAT ETMEK yerine
   *    (açıkça yasak), bu netleşene kadar güvenli tarafta kalınır.
   *
   * Bkz. P2-B teslim raporu — NEEDS SCHEMA/DESIGN FOUNDATION.
   */
  async transferOwnership(entityRef: string): Promise<void> {
    throw new Error(
      `GovernanceService.transferOwnership("${entityRef}"): IMPLEMENTATION BLOCKED — entityRef hangi KE ` +
        "varlık tablosuna işaret ettiğini ayırt etmiyor VE Content Spec §18.5 jenerik bir iki-taraflı " +
        "devri değil, dar bir unit->domain haleftiyet kuralını tanımlıyor; ikisi arasındaki uyumsuzluk " +
        "çözülmeden (schema/tasarım kararı) güvenli tarafta kalınır (bkz. P2-B teslim raporu).",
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

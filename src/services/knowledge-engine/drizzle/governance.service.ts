import { randomUUID } from "node:crypto";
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
import { DrizzleGovernanceRepository } from "@/repositories/knowledge-engine/drizzle/governance.repository";
import type { Logger } from "@/lib/knowledge-engine/logger";
import {
  KE_NO_FACT_RECORDER,
  runKeAuthoringOp,
  type KeAuthoringOpRecorder,
  type KeAuthoringOpSpec,
} from "@/application/ke-authoring-facts";
import { parseEntityRef, type EntityRefTable, type ParsedEntityRef } from "./entity-ref";

/**
 * `DrizzleGovernanceService` — `GovernanceService`in (Sprint 0, frozen)
 * gerçeklemesi.
 *
 * W5-D2 (WAVE5_EXECUTION_BRIEF §4 "W5-D2") — FACT EMISSION. Each of the seven writing methods is ONE authoring op run
 * through `runKeAuthoringOp` (one transaction; every read the decision depends on, the writes and the fact — inserted
 * last — commit together or not at all):
 *   proposeRfc → `governance.propose_rfc` · advanceRfcStage → `governance.advance_rfc_stage` · recordAdr →
 *   `governance.record_adr` · grantException → `governance.grant_exception` · grantOverride →
 *   `governance.grant_override` · transferOwnership → `governance.transfer_ownership` · recordAuditLog →
 *   `governance.record_audit_log`.
 * Every row id is service-generated, so every effect is declared by key (no xmin scan). A typed rejection, a lost CAS
 * (`stale_state`) or a thrown precondition (unknown RFC, unknown / non-overridable rule in `grantOverride`) wrote
 * nothing: no fact. The former explicit `db.transaction(tx)` blocks (exception/override + audit log, ownership CAS +
 * `governance_event`) are now the op's own transaction (the repositories join it as the ambient KE transaction), and the
 * reads that ran outside them (`findValidationRuleOverridable`, `findRfcById`) moved inside. `determineReleaseType` is pure.
 *
 * PERSISTENCE CHECK — facts exist only on the PostgreSQL stack (`DrizzleGovernanceRepository`, as in the production and
 * integration wiring). Over in-memory doubles (`governance.service.unit.test.ts`) there is no transaction to record in:
 * the methods run directly with a no-op recorder.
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

  /** W5-D2 — runs `body` as the authoring op `spec` on the PostgreSQL stack; over in-memory doubles, directly. */
  private authoringOp<T>(spec: KeAuthoringOpSpec, body: (fact: KeAuthoringOpRecorder) => Promise<T>): Promise<T> {
    return this.governanceRepo instanceof DrizzleGovernanceRepository ? runKeAuthoringOp(spec, body) : body(KE_NO_FACT_RECORDER);
  }

  /** Governance §11.2: RFC her zaman `draft` aşamasında başlar (yedi aşamalı sırının ilk adımı). */
  async proposeRfc(input: ProposeRfcInput, actingAs: Role): Promise<Rfc> {
    const entity = await this.authoringOp(
      { op: "governance.propose_rfc", input: { ...input }, actor: { userId: input.proposedBy, role: actingAs } },
      async (fact) => {
        const created: Rfc = { ...input, id: RfcId(randomUUID()), stage: "draft", createdAt: new Date() };
        await this.governanceRepo.appendRfc(created);
        fact.touch("rfc", { id: created.id });
        return created;
      },
    );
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
    // W5-D2: `governance.advance_rfc_stage` — the read, the conditional (CAS) UPDATE and the fact in one transaction;
    // the CAS-observed stage is `generated.prior.stage`. An invalid transition or a lost CAS wrote nothing: no fact.
    return this.authoringOp({ op: "governance.advance_rfc_stage", input: { rfcId, toStage }, actor: { role: actingAs } }, async (fact) => {
      const result = await this.advanceRfcStageInOp(rfcId, toStage, actingAs, fact);
      if (result.ok) fact.touch("rfc", { id: rfcId });
      return result;
    });
  }

  private async advanceRfcStageInOp(
    rfcId: RfcId,
    toStage: RfcStage,
    actingAs: Role,
    fact: KeAuthoringOpRecorder,
  ): Promise<Result<Rfc, RfcRejected>> {
    const current = await this.governanceRepo.findRfcById(rfcId);
    if (!current) {
      throw new Error(`GovernanceService.advanceRfcStage: RFC "${rfcId}" bulunamadı.`);
    }
    if (!isNextRfcStage(current.stage, toStage)) {
      this.logger.warn("rfc aşama geçişi reddedildi: sıra dışı geçiş", { rfcId, from: current.stage, to: toStage, actingAs });
      return err({ reason: "invalid_stage_transition", from: current.stage, to: toStage });
    }
    fact.prior("stage", current.stage);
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
    const entity = await this.authoringOp({ op: "governance.record_adr", input: { ...input }, actor: { role: actingAs } }, async (fact) => {
      const created: Adr = { ...input, id: AdrId(randomUUID()), createdAt: new Date() };
      await this.governanceRepo.appendAdr(created);
      fact.touch("adr", { id: created.id });
      return created;
    });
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
    // W5-D2: `governance.grant_exception` — the overridable read, the exception + audit-log appends and the fact in ONE
    // transaction (this op's own transaction replaces the former explicit `db.transaction`). A rejection: no fact.
    const result = await this.authoringOp(
      { op: "governance.grant_exception", input: { ...input }, actor: { userId: input.approverId, role: actingAs } },
      async (fact): Promise<Result<ExceptionRecord, ExceptionRejected>> => {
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
        const auditLogId = AuditLogId(randomUUID());
        await this.governanceRepo.appendException(entity);
        await this.governanceRepo.appendAuditLog({
          id: auditLogId,
          ruleRef: input.rule,
          actorId: input.approverId,
          action: "grant_exception",
          createdAt: new Date(),
        });
        fact.touch("exception_record", { id: entity.id });
        fact.touch("audit_log", { id: auditLogId });
        return ok(entity);
      },
    );
    if (result.ok) this.logger.info("exception verildi", { exceptionId: result.value.id, rule: input.rule, actingAs });
    return result;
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
    // W5-D2: `governance.grant_override` — same shape as `grantException`; a thrown precondition rolls back: no fact.
    const entity = await this.authoringOp(
      { op: "governance.grant_override", input: { ...input }, actor: { userId: input.approverId, role: actingAs } },
      async (fact) => {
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
        const created: OverrideRecord = { ...input, id: OverrideRecordId(randomUUID()) };
        const auditLogId = AuditLogId(randomUUID());
        await this.governanceRepo.appendOverride(created);
        await this.governanceRepo.appendAuditLog({
          id: auditLogId,
          ruleRef: input.rule,
          actorId: input.approverId,
          action: "grant_override",
          createdAt: new Date(),
        });
        fact.touch("override_record", { id: created.id });
        fact.touch("audit_log", { id: auditLogId });
        return created;
      },
    );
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

    // W5-D2: `governance.transfer_ownership` — the ownership read, the CAS UPDATE, the `governance_event` INSERT and the
    // fact in this op's ONE transaction (it replaces the former explicit `db.transaction`; the repositories join it as
    // the ambient KE transaction). A typed rejection or a lost CAS wrote nothing: no fact.
    const result = await this.authoringOp(
      {
        op: "governance.transfer_ownership",
        input: { entityRef, fromOwnerId, toOwnerId },
        actor: { userId: actorId, role: actingAs },
      },
      async (fact): Promise<Result<void, TransferOwnershipRejected>> => {
        const owned = await this.loadOwnership(parsed.table, parsed.id);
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
        fact.prior("unitOwnerId", owned.unitOwnerId);
        fact.prior("domainOwnerId", owned.domainOwnerId);

        const applied = await this.transferOwnershipIfCurrent(parsed.table, parsed.id, target, fromOwnerId, toOwnerId);
        if (!applied) {
          this.logger.warn("sahiplik devri reddedildi: bayat durum (eşzamanlı yazım)", { entityRef, actingAs });
          return err({ reason: "stale_state" });
        }

        const governanceEventId = GovernanceEventId(randomUUID());
        await this.governanceRepo.appendGovernanceEvent({
          id: governanceEventId,
          eventType: "transfer_ownership",
          entityRef,
          actorUserId: actorId,
          actorRole: actingAs,
          payload: { fromOwnerId, toOwnerId, ownershipTarget: target },
          createdAt: new Date(),
        });
        fact.touch(parsed.table, { id: parsed.id });
        fact.touch("governance_event", { id: governanceEventId });
        fact.note("ownershipTarget", target);

        return ok(undefined);
      },
    );

    if (result.ok) {
      this.logger.info("sahiplik devredildi", { entityRef, fromOwnerId, toOwnerId, actorId, actingAs });
    }
    return result;
  }

  private async loadOwnership(
    table: EntityRefTable,
    id: string,
  ): Promise<{ readonly unitOwnerId: UserId; readonly domainOwnerId: UserId } | null> {
    switch (table) {
      case "concept":
        return this.conceptRepo.findById(ConceptId(id));
      case "fact_node":
        return this.factNodeRepo.findById(FactNodeId(id));
      case "block":
        return this.blockRepo.findById(BlockId(id));
      case "page":
        return this.pageRepo.findById(PageId(id));
      case "learning_objective":
        return this.learningObjectiveRepo.findById(LearningObjectiveId(id));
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
  ): Promise<boolean> {
    switch (table) {
      case "concept":
        return this.conceptRepo.transferOwnershipIfCurrent(ConceptId(id), target, fromOwnerId, toOwnerId);
      case "fact_node":
        return this.factNodeRepo.transferOwnershipIfCurrent(FactNodeId(id), target, fromOwnerId, toOwnerId);
      case "block":
        return this.blockRepo.transferOwnershipIfCurrent(BlockId(id), target, fromOwnerId, toOwnerId);
      case "page":
        return this.pageRepo.transferOwnershipIfCurrent(PageId(id), target, fromOwnerId, toOwnerId);
      case "learning_objective":
        return this.learningObjectiveRepo.transferOwnershipIfCurrent(LearningObjectiveId(id), target, fromOwnerId, toOwnerId);
      default:
        return false;
    }
  }

  /** W5-D2: `governance.record_audit_log` — the role is derived from the actor's profile (the signature carries none). */
  async recordAuditLog(input: RecordAuditLogInput): Promise<AuditLogEntry> {
    return this.authoringOp({ op: "governance.record_audit_log", input: { ...input }, actor: { userId: input.actorId } }, async (fact) => {
      const entity: AuditLogEntry = { ...input, id: AuditLogId(randomUUID()), createdAt: new Date() };
      await this.governanceRepo.appendAuditLog(entity);
      fact.touch("audit_log", { id: entity.id });
      return entity;
    });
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

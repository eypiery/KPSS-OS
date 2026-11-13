import { randomUUID } from "node:crypto";
import { BlockId } from "@/domain/knowledge-engine/shared/ids";
import type { Block, BlockVersion } from "@/domain/knowledge-engine/shared/entities";
import type { Role } from "@/domain/knowledge-engine/shared/roles";
import { err, ok, type Result } from "@/domain/knowledge-engine/shared/result";
import type {
  BlockCreationRejected,
  BlockService,
  CreateBlockInput,
  CreateBlockVersionInput,
  PromoteUpdateVersionInput,
  PromotionRejected,
} from "../block.service";
import type { BlockRepository } from "@/repositories/knowledge-engine/block.repository";
import type { ExitCriterionCode, ReviewService } from "../review.service";
import type { DuplicateChecker } from "./duplicate-checker";
import type { Logger } from "@/lib/knowledge-engine/logger";
import { formatEntityRef } from "./entity-ref";
import { runKeAuthoringOp } from "@/application/ke-authoring-facts";

/** Block Types §5.13 SUP-02: hedef mevcut değil / `draft` → dangling referans YASAK. */
const SUPPORTS_REF_VALID_STATUSES = new Set(["approved", "published"]);

/**
 * P2-O — P2-N.1'in kilitlediği ŞU ANKİ makine-uygulanabilir Exit Criteria alt
 * kümesi. EX-2 (Acceptance Criteria)/EX-3 (DoD)/EX-6 (AI traceability) BİLEREK
 * DIŞARIDA BIRAKILIR — alt sistemleri yok, KALICI OLARAK fail-closed kalırlar
 * (bkz. `DrizzleReviewService.assertExit` doc'u) ve onları burada zorunlu
 * kılmak tanıtımı SONSUZA DEK imkânsız kılardı (P2-N.1 Section 2: "Their
 * absence does NOT mean the system proved them passed... the human reviewer's
 * exact-version approve decision is the authoritative content-acceptance
 * attestation while those subsystems remain unavailable"). Bu, EBEDİ/nihai
 * bir Exit Criteria tanımı DEĞİLDİR — yalnızca BUGÜN gerçekten
 * denetlenebilenlerin kümesidir; ilgili alt sistemler inşa edildiğinde bu
 * küme GENİŞLETİLEBİLİR.
 */
const MACHINE_ENFORCEABLE_PROMOTION_CRITERIA: ReadonlySet<ExitCriterionCode> = new Set(["EX-1", "EX-4", "EX-5", "EX-7"]);

/**
 * `DrizzleBlockService` — `BlockService`in (Sprint 0, frozen) gerçeklemesi.
 *
 * P2-O — `reviewService` yeni bir constructor bağımlılığıdır: post-yayın
 * tanıtımın (`promoteUpdateVersion`) TAM sürüm için gerçek exit-kapısı
 * kanıtı (`assertExitForVersion`, P2-N) okuyabilmesi için gerekir.
 */
export class DrizzleBlockService implements BlockService {
  constructor(
    private readonly blockRepo: BlockRepository,
    private readonly duplicateChecker: DuplicateChecker,
    private readonly reviewService: ReviewService,
    private readonly logger: Logger,
  ) {}

  /** W5-D1: `block.create` — the SUP-02 / duplicate reads, the insert and the fact in one transaction. */
  async create(input: CreateBlockInput, actingAs: Role): Promise<Result<Block, BlockCreationRejected>> {
    return runKeAuthoringOp({ op: "block.create", input: { ...input }, actor: { role: actingAs } }, async (fact) => {
      const result = await this.createInOp(input, actingAs);
      if (result.ok) fact.touch("block", { id: result.value.id });
      return result;
    });
  }

  private async createInOp(input: CreateBlockInput, actingAs: Role): Promise<Result<Block, BlockCreationRejected>> {
    if (input.supportsRef !== null) {
      const target = await this.blockRepo.findById(input.supportsRef);
      if (!target || !SUPPORTS_REF_VALID_STATUSES.has(target.status)) {
        this.logger.warn("block oluşturma reddedildi: supports_ref geçersiz (SUP-02)", {
          supportsRef: input.supportsRef,
          actingAs,
        });
        return err({ reason: "supports_ref_invalid" });
      }
    }

    const outcome = await this.duplicateChecker.check({ kind: "block", type: input.type });
    if (outcome !== "none") {
      this.logger.warn("block oluşturma reddedildi: duplicate prevention check", { outcome, actingAs });
      return err({ reason: "duplicate_prevention_check_failed" });
    }

    const now = new Date();
    const entity: Block = { ...input, id: BlockId(randomUUID()), latestPublishedVersion: null, createdAt: now, updatedAt: now };
    await this.blockRepo.insert(entity);
    this.logger.info("block oluşturuldu", { blockId: entity.id, type: entity.type, actingAs });
    return ok(entity);
  }

  /**
   * Immutable — `block_version` append-only (Content Spec §9.3, §19.2).
   *
   * P2-D.1 — `createdBy` çalışma-zamanı koruması: `CreateBlockVersionInput`
   * tipi zaten `createdBy: UserId`i (non-null) zorunlu kılar, ama TS tipleri
   * yalnızca DERLEME zamanında iş görür — bu servis metodu doğrudan
   * (niteliksiz/JS, ya da `as never` ile tip zorlanmış bir) çağıran
   * tarafından da çağrılabilir. Fail-closed: `createdBy` boş/null/undefined
   * ise İSTİSNA fırlatılır, asla sessizce null yazarla kalıcı kılınmaz.
   */
  async createVersion(id: BlockId, input: CreateBlockVersionInput, actingAs: Role): Promise<BlockVersion> {
    if (!input.createdBy) {
      throw new Error(
        `DrizzleBlockService.createVersion(${id}): createdBy zorunlu — yeni bir block_version ASLA ` +
          "yazarsız oluşturulamaz (P2-D.1 çalışma-zamanı koruması, Content Spec §17.3).",
      );
    }
    // W5-D1: the fact carries the FULL version body (incl. quiz answer data) so the Spring shadow apply can rebuild the
    // row; C12 limits only the Spring outbox event. A very large body therefore fails closed with ENVELOPE_OVERSIZE
    // (the version is not created). Body-hash/reference instead of the full body is an open owner/lead decision before
    // W5-E. The actor `userId` is `input.createdBy` (the frozen signature carries no authenticated caller).
    const version = await runKeAuthoringOp(
      { op: "block.create_version", input: { id, input: { ...input } }, actor: { userId: input.createdBy, role: actingAs } },
      async (fact) => {
        const created: BlockVersion = { ...input, blockId: id, createdAt: new Date() };
        await this.blockRepo.insertVersion(created);
        fact.touch("block_version", { block_id: id, version: created.version });
        return created;
      },
    );
    this.logger.info("block_version oluşturuldu", { blockId: id, version: version.version, actingAs });
    return version;
  }

  /**
   * P2-O — bkz. arayüz doc'u (`BlockService.promoteUpdateVersion`). Sıra:
   * (1) Block var mı, (2) ÖN-UÇUŞ (preflight): `status==='published'` VE
   * pointer TAM `expectedCurrentPublishedVersion`e eşit mi — DEĞİLSE, GERÇEK
   * validation'ı hiç ÇALIŞTIRMADAN `stale_state` döner (bu işlem ZATEN
   * uygulanamaz/bayat bir durumdaysa GEREKSİZ bir TAZE `validation_result`
   * kanıtı ÜRETMEMEK için — Section 1A), (3) TAM aday sürüm gerçekten var mı
   * (`findVersion`, "en son" DEĞİL — çağıran seçer), (4)
   * `assertExitForVersion(ref, candidateVersion, "update")` İLE TAZE bir
   * değerlendirme çalıştırılır (P2-N: bu, `runForVersion`i İÇERİDEN çağırır
   * — TAM V2'yi doğrular, TAZE bir `validation_result` yazar, EX-5 kanıtını
   * TAM V2 için okur), (5) yalnızca `MACHINE_ENFORCEABLE_PROMOTION_CRITERIA`
   * (EX-1/4/5/7) kümesindeki başarısızlıklar tanıtımı ENGELLER — `gate.
   * passed`in KENDİSİ ASLA denetlenmez (P2-N.1: EX-2/3/6 kalıcı fail-closed,
   * `passed` bu yüzden bu sistemde ASLA `true` olamaz), (6) TEK atomik CAS
   * UPDATE (`promoteExactVersionIfCurrent`) status='published' VE pointer'ın
   * TAM `expectedCurrentPublishedVersion`e eşit olmasını birlikte denetler
   * (ÖN-UÇUŞ kontrolünün AYNISI, ama ATOMİK — ön-uçuş yalnızca ERKEN, UCUZ
   * bir kısayoldur, NİHAİ garanti DEĞİLDİR: ön-uçuş İLE CAS arasında durum
   * değişebilir) — CAS başarısız olursa (başka bir tanıtım kazandı, YA DA
   * Block bu arada `deprecated`e geçti) `stale_state` döner, çağıran YENİDEN
   * değerlendirmelidir (otomatik retry YOK).
   *
   * Aday sürümün ön-uçuş (`findVersion`) İLE nihai CAS arasında SİLİNMESİ
   * OLASILIĞI: yapısal olarak İMKÂNSIZDIR — `block_version`in `block_id`si
   * `block.id`ye `ON DELETE RESTRICT` iledir (block_version varken block
   * silinemez) VE bu repository'nin/kod tabanının HİÇBİR YERİNDE tek bir
   * `block_version` satırını silen bir metot/yol YOKTUR (AP-29, "no hard
   * delete" — grep ile doğrulandı). Bu yüzden `promoteExactVersionIfCurrent`e
   * ayrı bir EXISTS alt sorgusu EKLENMEDİ — var olmayan bir yarışı ÖNLEMEK
   * için gereksiz karmaşıklık olurdu.
   */
  async promoteUpdateVersion(input: PromoteUpdateVersionInput, actingAs: Role): Promise<Result<Block, PromotionRejected>> {
    // W5-D1: `block.promote_update_version` — a PUBLISHING op. The exit gate's fresh `validation_result` rows (written
    // by `ReviewService.assertExitForVersion` → `ValidationService.runForVersion` through the ambient transaction)
    // are effects of this op even when it is then rejected (they commit either way, exactly as before) and are carried
    // as evidence in `generated.validationResults`. On success the fact carries `publication`.
    // CONSUMER NOTE (W5-G1 / W5-H): a REJECTED promotion still emits a fact under this op name, carrying ONLY
    // `validation_result` effects and NO `publication` / no `block` effect. The op name alone never means "promoted":
    // a consumer must read success from `publication` (or the `block` effect), never from `op`.
    // NOTE: `assertExitForVersion` (D2-owned) runs inside the ambient transaction and swallows errors; a swallowed SQL
    // error would abort the transaction (25P02) and this op then fails closed at finalization instead of returning a
    // typed rejection. Moving those calls into `withKeSavepoint` is a D2 decision — and the validation rows must then be
    // declared with `touch()` by id (`carryValidationResults` is rejected across a savepoint).
    return runKeAuthoringOp({ op: "block.promote_update_version", input: { ...input }, actor: { role: actingAs } }, async (fact) => {
      fact.prior("latestPublishedVersion", input.expectedCurrentPublishedVersion);
      fact.carryValidationResults(formatEntityRef("block", input.blockId));
      const result = await this.promoteUpdateVersionInOp(input, actingAs);
      if (result.ok) {
        fact.touch("block", { id: input.blockId });
        fact.publish("block", input.blockId);
      }
      return result;
    });
  }

  private async promoteUpdateVersionInOp(input: PromoteUpdateVersionInput, actingAs: Role): Promise<Result<Block, PromotionRejected>> {
    const block = await this.blockRepo.findById(input.blockId);
    if (block === null) {
      this.logger.warn("tanıtım reddedildi: block bulunamadı", { blockId: input.blockId, actingAs });
      return err({ reason: "block_not_found" });
    }

    if (block.status !== "published" || block.latestPublishedVersion !== input.expectedCurrentPublishedVersion) {
      this.logger.warn("tanıtım reddedildi (ön-uçuş): durum/pointer beklenenden farklı — gerçek doğrulama hiç çalıştırılmadı", {
        blockId: input.blockId,
        actualStatus: block.status,
        actualPointer: block.latestPublishedVersion,
        expectedCurrentPublishedVersion: input.expectedCurrentPublishedVersion,
        actingAs,
      });
      return err({ reason: "stale_state" });
    }

    const candidate = await this.blockRepo.findVersion(input.blockId, input.candidateVersion);
    if (candidate === null) {
      this.logger.warn("tanıtım reddedildi: aday sürüm bulunamadı", {
        blockId: input.blockId,
        candidateVersion: input.candidateVersion,
        actingAs,
      });
      return err({ reason: "candidate_version_not_found" });
    }

    const entityRef = formatEntityRef("block", input.blockId);
    const gate = await this.reviewService.assertExitForVersion(entityRef, input.candidateVersion, "update");
    const blockingCriteria = gate.failedCriteria.filter((code) => MACHINE_ENFORCEABLE_PROMOTION_CRITERIA.has(code));
    if (blockingCriteria.length > 0) {
      this.logger.warn("tanıtım reddedildi: makine-uygulanabilir kriter(ler) başarısız", {
        blockId: input.blockId,
        candidateVersion: input.candidateVersion,
        blockingCriteria,
        actingAs,
      });
      return err({ reason: "not_eligible", blockingCriteria });
    }

    const promoted = await this.blockRepo.promoteExactVersionIfCurrent(
      input.blockId,
      input.candidateVersion,
      input.expectedCurrentPublishedVersion,
    );
    if (!promoted) {
      this.logger.warn("tanıtım reddedildi: bayat durum (status/pointer beklenenden farklı)", {
        blockId: input.blockId,
        candidateVersion: input.candidateVersion,
        expectedCurrentPublishedVersion: input.expectedCurrentPublishedVersion,
        actingAs,
      });
      return err({ reason: "stale_state" });
    }

    // CAS UPDATE'i BİRAZ önce başarıyla eşleşti — satır silinemez (hard delete
    // yok, AP-29); bu yüzden `findById` burada GÜVENLE non-null kabul edilir.
    const updated = await this.blockRepo.findById(input.blockId);
    this.logger.info("block sürümü tanıtıldı (post-yayın güncelleme)", {
      blockId: input.blockId,
      candidateVersion: input.candidateVersion,
      actingAs,
    });
    return ok(updated!);
  }
}

import { BlockId, ConceptId, FactNodeId, LearningObjectiveId, PageId } from "@/domain/knowledge-engine/shared/ids";
import type { ValidationEngine, ValidationPhase, ValidationRegistry } from "@/domain/knowledge-engine/validation/types";
import type { ValidationRunResult } from "@/domain/knowledge-engine/shared/validation-report";
import type { SemanticVersion } from "@/domain/knowledge-engine/shared/entities";
import type { BlockSnapshot, PageSnapshot, ValidationSnapshot } from "@/domain/knowledge-engine/validation/snapshot";
import type { ValidationService } from "../validation.service";
import type { ConceptRepository } from "@/repositories/knowledge-engine/concept.repository";
import type { FactNodeRepository } from "@/repositories/knowledge-engine/fact-node.repository";
import type { BlockRepository } from "@/repositories/knowledge-engine/block.repository";
import type { PageRepository } from "@/repositories/knowledge-engine/page.repository";
import type { EdgeRepository } from "@/repositories/knowledge-engine/edge.repository";
import type { LearningObjectiveRepository } from "@/repositories/knowledge-engine/learning-objective.repository";
import type { ValidationResultRepository } from "@/repositories/knowledge-engine/validation-result.repository";
import type { ReviewRepository } from "@/repositories/knowledge-engine/review.repository";
import type { Logger } from "@/lib/knowledge-engine/logger";
import type { KeAuthoringOpRecorder } from "@/application/ke-authoring-facts";
import { formatEntityRef, parseEntityRef } from "./entity-ref";

/**
 * W5-D2 — the fact producer is loaded LAZILY (first op), never at module load: this module must stay importable without
 * the database client (`DrizzleReviewService` imports this class for its persistence check, and the W5-B differential
 * corpus generator — `npx tsx services/spring-platform/scripts/generate-ke-differential-corpus.mjs`, plain Node, where
 * `server-only` throws — imports `DrizzleReviewService`).
 */
const loadKeAuthoringFacts = () => import("@/application/ke-authoring-facts");

/**
 * `DrizzleValidationService` — `ValidationService`in (Sprint 0, frozen)
 * gerçeklemesi. Çağrı noktasını kurar: entity'yi `ValidationSnapshot`
 * biçiminde TOPLAR (assemble), saf `ValidationEngine.run`ı çağırır, sonucu
 * kalıcı kılar. `engine`/`registry` constructor'dan enjekte edilir.
 *
 * P2-M — `reviewRepo` yeni bir constructor bağımlılığıdır: EG · ED-10'un
 * artık gerçek `review_record` kanıtı okuyabilmesi için gerekir (bkz.
 * `hasApprovedReviewRecord`). `ValidationService` (frozen port) DEĞİŞMEDİ —
 * bu YALNIZCA somut sınıfın kurucusudur.
 */
export class DrizzleValidationService implements ValidationService {
  constructor(
    private readonly engine: ValidationEngine,
    private readonly registry: ValidationRegistry,
    private readonly conceptRepo: ConceptRepository,
    private readonly factNodeRepo: FactNodeRepository,
    private readonly blockRepo: BlockRepository,
    private readonly pageRepo: PageRepository,
    private readonly edgeRepo: EdgeRepository,
    private readonly learningObjectiveRepo: LearningObjectiveRepository,
    private readonly reviewRepo: ReviewRepository,
    private readonly validationResultRepo: ValidationResultRepository,
    private readonly logger: Logger,
  ) {}

  /**
   * W5-D2 — `validation.run`: the snapshot reads, the engine run, the `validation_result` INSERT and the fact in ONE
   * transaction; the inserted row is declared by id (effect + `validationResults` evidence). Nested inside
   * `review.assert_exit` it joins that op (recorded in `generated.nestedOps`). A run that throws before the INSERT
   * (unknown entity, engine refusal) wrote nothing and emits no fact.
   */
  async runForPhase(entityRef: string, phase: ValidationPhase): Promise<ValidationRunResult> {
    const { runKeAuthoringOp } = await loadKeAuthoringFacts();
    return runKeAuthoringOp({ op: "validation.run", input: { entityRef, phase }, actor: {} }, (fact) =>
      this.runForPhaseInOp(entityRef, phase, fact),
    );
  }

  private async runForPhaseInOp(entityRef: string, phase: ValidationPhase, fact: KeAuthoringOpRecorder): Promise<ValidationRunResult> {
    const parsed = parseEntityRef(entityRef);
    const entityData = await this.loadSnapshot(parsed.table, parsed.id);
    if (entityData === null) {
      throw new Error(`ValidationService.runForPhase: "${entityRef}" bulunamadı.`);
    }

    // Full Red Team Finding 3: `engine.run` (ör. eksik RuleFn — IMPLEMENTATION
    // BLOCKED, bkz. `RuleExecutor.runLevel`) reddettiğinde önceden HİÇBİR log
    // kaydı üretilmiyordu — hata sessizce üst katmana sızıyordu. Motor
    // kasıtlı olarak fırlatmaya devam eder (uydurma bir "geçti" sonucu asla
    // üretilmez — bu motorun temel tasarımıdır); burada değişen yalnızca
    // ÜRETİM GÖZLEMLENEBİLİRLİĞİ'dir, davranış/sözleşme AYNI kalır.
    let result: ValidationRunResult;
    try {
      result = this.engine.run({ entityRef, entityData }, phase, this.registry);
    } catch (error) {
      this.logger.error("validation motoru reddetti (engine.run fırlattı)", {
        entityRef,
        phase,
        error: error instanceof Error ? error.message : String(error),
      });
      throw error;
    }
    this.logger.info("validation çalıştırıldı", { entityRef, phase, kind: result.kind });

    // `persist` artık GERÇEKTEN yazar — eski Sprint 2 blocker'ı (`version`
    // NOT NULL) migration 0012 ile kök nedenden çözüldü (bkz.
    // `DrizzleValidationResultRepository.persist`). Finding 3'ün gözlemlenebilirlik
    // sarmalayıcısı korunur: persist BAŞKA bir nedenle reddederse loglanıp
    // aynen fırlatılır.
    try {
      await fact.recordValidationResultWrites(entityRef, () => this.validationResultRepo.persist(entityRef, result));
    } catch (error) {
      this.logger.error("validation sonucu kalıcı kılınamadı (persist fırlattı)", {
        entityRef,
        phase,
        error: error instanceof Error ? error.message : String(error),
      });
      throw error;
    }
    return result;
  }

  /**
   * P2-L — bkz. `ValidationService.runForVersion` arayüz doc'u. `runForPhase`
   * ile KASITLI olarak paralel, AYRI bir metottur: aynı hata-loglama/throw
   * ve `engine.run` çağırma deseni tekrarlanır (motor/kural anlamı
   * DEĞİŞMEZ), tek fark WHICH snapshot'ın yüklendiği ve NASIL kalıcı
   * kılındığıdır — `loadVersionedSnapshot`/`persistForVersion` kullanır,
   * `loadSnapshot`/`persist` DEĞİL.
   */
  async runForVersion(entityRef: string, version: SemanticVersion, phase: ValidationPhase): Promise<ValidationRunResult> {
    // W5-D2 — `validation.run` (version-targeted), same shape as `runForPhase`. Nested inside
    // `block.promote_update_version` (through `ReviewService.assertExitForVersion`, in a savepoint) it joins that op.
    const { runKeAuthoringOp } = await loadKeAuthoringFacts();
    return runKeAuthoringOp({ op: "validation.run", input: { entityRef, version, phase }, actor: {} }, (fact) =>
      this.runForVersionInOp(entityRef, version, phase, fact),
    );
  }

  private async runForVersionInOp(
    entityRef: string,
    version: SemanticVersion,
    phase: ValidationPhase,
    fact: KeAuthoringOpRecorder,
  ): Promise<ValidationRunResult> {
    const parsed = parseEntityRef(entityRef);
    const entityData = await this.loadVersionedSnapshot(parsed.table, parsed.id, version);
    if (entityData === null) {
      throw new Error(`ValidationService.runForVersion: "${entityRef}" sürüm "${version}" ile bulunamadı.`);
    }

    let result: ValidationRunResult;
    try {
      result = this.engine.run({ entityRef, entityData }, phase, this.registry);
    } catch (error) {
      this.logger.error("validation motoru reddetti (engine.run fırlattı, runForVersion)", {
        entityRef,
        version,
        phase,
        error: error instanceof Error ? error.message : String(error),
      });
      throw error;
    }
    this.logger.info("sürüm-etiketli validation çalıştırıldı", { entityRef, version, phase, kind: result.kind });

    try {
      await fact.recordValidationResultWrites(entityRef, () => this.validationResultRepo.persistForVersion(entityRef, version, result));
    } catch (error) {
      this.logger.error("sürüm-etiketli validation sonucu kalıcı kılınamadı (persistForVersion fırlattı)", {
        entityRef,
        version,
        phase,
        error: error instanceof Error ? error.message : String(error),
      });
      throw error;
    }
    return result;
  }

  /**
   * P2-L — `loadSnapshot`in sürüm-hedefli KARDEŞİ. `latest_published_version`
   * pointer'ına ASLA bakmaz — yalnızca ÇAĞIRANIN talep ettiği TAM sürümü
   * (`findVersion`) okur. Talep edilen sürüm yoksa (veya entity'nin kendisi
   * yoksa) `null` döner — `runForVersion` bunu `loadSnapshot`in "bulunamadı"
   * sözleşmesiyle AYNI şekilde fail-closed'a çevirir (asla en son yayınlanan/
   * oluşturulan sürüme sessizce geri düşmez).
   *
   * Yalnızca sürüm kavramı taşıyan `block`/`fact_node` desteklenir;
   * `concept`/`page`/`learning_objective` için sürüm İCAT EDİLMEZ — bu üç
   * tür açıkça fırlatır (P2-K.2 Section 1.E, "do not invent versioning").
   */
  private async loadVersionedSnapshot(table: string, id: string, version: SemanticVersion): Promise<ValidationSnapshot | null> {
    switch (table) {
      case "block":
        return this.assembleBlockSnapshotForVersion(id, version);
      case "fact_node": {
        const factNodeId = FactNodeId(id);
        const factNode = await this.factNodeRepo.findById(factNodeId);
        if (factNode === null) return null;
        const versionRow = await this.factNodeRepo.findVersion(factNodeId, version);
        if (versionRow === null) return null;
        return { kind: "fact_node", factNode, version: versionRow };
      }
      case "concept":
      case "page":
      case "learning_objective":
        throw new Error(
          `ValidationService.runForVersion: "${table}" bir sürüm kavramı taşımaz — yalnızca "block"/"fact_node" desteklenir.`,
        );
      default:
        throw new Error(`ValidationService.runForVersion: tanınmayan tablo "${table}".`);
    }
  }

  /**
   * Full Red Team / Final Audit Finding 2 — snapshot assembly.
   *
   * Önceden bu metot HAM entity (`Block`/`Concept`/... — `kind` alanı YOK)
   * döndürüyordu; kural fonksiyonları ise `ValidationSnapshot` (ayırt edici
   * `kind` + join'lerle zenginleştirilmiş) bekler, `asSnapshot()` ham entity
   * için `null` dönüyor ve TÜM snapshot-bağımlı kurallar yapısal/vacuous
   * PASS veriyordu. Bu metot artık gerçek snapshot'ı MEVCUT frozen repository
   * metotlarıyla TOPLAR (yeni repository/arayüz YOK); yalnızca genuine
   * biçimde erişilemeyen alanlar dürüstçe boş/türetilmiş bırakılır (aşağıda
   * her biri gerekçelendirilir — uydurma değer YAZILMAZ).
   *
   * Kaynak sözleşmesi (snapshot.ts): "Snapshot'ı DOLDURMAK... çağıranın
   * işidir" — bu metot tam olarak o çağırandır.
   */
  private async loadSnapshot(table: string, id: string): Promise<ValidationSnapshot | null> {
    switch (table) {
      case "concept": {
        const concept = await this.conceptRepo.findById(ConceptId(id));
        return concept === null ? null : { kind: "concept", concept };
      }
      case "fact_node": {
        const factNodeId = FactNodeId(id);
        const factNode = await this.factNodeRepo.findById(factNodeId);
        if (factNode === null) return null;
        const versions = await this.factNodeRepo.listVersions(factNodeId);
        return { kind: "fact_node", factNode, version: versions.at(-1) ?? null };
      }
      case "block":
        return this.assembleBlockSnapshot(id);
      case "page":
        return this.assemblePageSnapshot(id);
      case "learning_objective": {
        // P2-G — kök neden ARTIK doğru değil: `LearningObjectiveRepository`
        // P2-E'de (merge referans taşıma) eklendi, `findById` P2-F'te (ownership
        // transfer okuması) eklendi — snapshot toplama diğer dört kind ile AYNI
        // desendir (tek `findById`, join yok, `LearningObjectiveSnapshot`
        // zaten `snapshot.ts`de frozen olarak tanımlıydı, yalnızca hiç
        // DOLDURULMUYORDU).
        const learningObjective = await this.learningObjectiveRepo.findById(LearningObjectiveId(id));
        return learningObjective === null ? null : { kind: "learning_objective", learningObjective };
      }
      default:
        throw new Error(`ValidationService.runForPhase: tanınmayan tablo "${table}".`);
    }
  }

  private async assembleBlockSnapshot(id: string): Promise<BlockSnapshot | null> {
    const blockId = BlockId(id);
    const block = await this.blockRepo.findById(blockId);
    if (block === null) return null;

    const [learningObjectives, concepts, factRefs, outgoingEdges, incomingEdges, version, supportsRefTarget, hasHumanEditorialApproval] =
      await Promise.all([
        this.blockRepo.listLearningObjectives(blockId),
        this.blockRepo.listConcepts(blockId),
        this.blockRepo.listFactRefs(blockId),
        this.edgeRepo.outgoing(id),
        this.edgeRepo.incoming(id),
        block.latestPublishedVersion === null
          ? Promise.resolve(null)
          : this.blockRepo.findVersion(blockId, block.latestPublishedVersion),
        block.supportsRef === null ? Promise.resolve(null) : this.blockRepo.findById(block.supportsRef),
        block.latestPublishedVersion === null
          ? Promise.resolve(false)
          : this.hasApprovedReviewRecord(formatEntityRef("block", blockId), block.latestPublishedVersion),
      ]);

    return {
      kind: "block",
      block,
      version,
      // `bodyText`/`stepCount`: `block_version.body` SERBEST JSON'dur (Content
      // Spec §1.4 — biçim implementasyona bırakılmıştır) ve kod tabanında
      // hiçbir metin-çıkarım konvansiyonu TANIMLI DEĞİLDİR (grep ile
      // doğrulandı). Bir alan (ör. `body.text`) seçmek, hiçbir frozen belgenin
      // tanımlamadığı bir konvansiyon UYDURMAK olurdu; bu yüzden metin çıkarımı
      // bilinçli olarak yapılmaz. `null` = "metin çıkarılmadı" — metin-bağımlı
      // editoryal kurallar (P-02/04, EG·F1-9) bu durumda passthrough eder
      // (fixtures da varsayılan olarak `null` taşır). AYRI, açık, veri-modeli
      // kararı gerektiren bir kalem; burada uydurulmaz.
      bodyText: null,
      stepCount: null,
      learningObjectiveIds: learningObjectives.map((l) => String(l.learningObjectiveId)),
      conceptIds: concepts.map((c) => String(c.conceptId)),
      factRefs: factRefs.map((f) => ({ factNodeId: String(f.factNodeId), resolutionMode: f.resolutionMode })),
      supportsRefTargetStatus: supportsRefTarget?.status ?? null,
      outgoingEdges,
      incomingEdges,
      // `isAiGenerated`: sistemde AI-ÜRETİM YOLU YOKTUR — `AiAuthoringService`
      // wiring'e KASITLI olarak bağlanmamıştır, `ConstrainedTransformer`ın
      // somut implementasyonu yoktur (Sprint 6/7). Dolayısıyla hiçbir Block bu
      // sistem üzerinden AI-üretimi OLAMAZ; `false` uydurma bir değer DEĞİL,
      // sistemin mimarisinden TÜRETİLEN kesin bir olgudur (S-04'ün PK garantisi,
      // M-04/M-05'in FK garantisiyle AYNI ilke — "türetilmiş doğru", tahmin
      // değil). AI yolu açıldığı gün bir provenance kolonu zorunlu olur (ayrı
      // karar; o güne dek `false` değişmez biçimde doğrudur).
      isAiGenerated: false,
      hasHumanEditorialApproval,
    };
  }

  /**
   * P2-M — bkz. `BlockSnapshot.hasHumanEditorialApproval` doc'u. Review
   * §24.1.3 ("kim tarafından onaylandı 10 yıl sonra da cevaplanabilmelidir")
   * ve §9.2 ("ya tüm Exit Criteria geçer ya geçmez", ara durum yok) TARİHSEL
   * bir OLGU sorusu çerçevesi çizer — bu yüzden burada BİLEREK "EN SON
   * outcome kazanır" gibi bir SIRALAMA kuralı İCAT EDİLMEZ: yalnızca bu TAM
   * (contentRef, contentVersion) çifti için `outcome="approve"` olan EN AZ
   * BİR gerçek `review_record` var mı sorusuna bakılır (append-only
   * geçmişte bir VARLIK denetimi, bir "en güncel durum" denetimi DEĞİL).
   * `listForContent`, dört-göz denetimli `DrizzleReviewService.submitOutcome`ın
   * yazdığı GERÇEK kayıtları döner — burada yeniden uygulanan/gevşetilen bir
   * yetki kontrolü YOKTUR; yalnızca ZATEN var olan kanıt okunur.
   */
  private async hasApprovedReviewRecord(entityRef: string, version: SemanticVersion): Promise<boolean> {
    const records = await this.reviewRepo.listForContent(entityRef);
    return records.some((r) => r.contentVersion === version && r.outcome === "approve");
  }

  /**
   * P2-L — `assembleBlockSnapshot`in sürüm-hedefli KARDEŞİ. BİLEREK ayrı
   * bir metottur (paylaşılan bir yardımcıya REFAKTÖR EDİLMEDİ): `runForPhase`
   * yolunun (`assembleBlockSnapshot`) davranışını/eşzamanlılık şeklini BİR
   * BİT bile değiştirmeme gereği (P2-L Section 12) tek bir paylaşılan
   * metodu riskli kılar. Tek anlamlı fark: `version`, pointer'dan DEĞİL,
   * doğrudan `blockRepo.findVersion(blockId, requestedVersion)`den gelir —
   * ve talep edilen sürüm yoksa (Block'un KENDİSİ var olsa bile) `null`
   * döner (fail-closed — asla `bodyText`/vb. ile "boş ama başarılı" bir
   * snapshot üretmez).
   */
  private async assembleBlockSnapshotForVersion(id: string, requestedVersion: SemanticVersion): Promise<BlockSnapshot | null> {
    const blockId = BlockId(id);
    const block = await this.blockRepo.findById(blockId);
    if (block === null) return null;

    const [learningObjectives, concepts, factRefs, outgoingEdges, incomingEdges, version, supportsRefTarget, hasHumanEditorialApproval] =
      await Promise.all([
        this.blockRepo.listLearningObjectives(blockId),
        this.blockRepo.listConcepts(blockId),
        this.blockRepo.listFactRefs(blockId),
        this.edgeRepo.outgoing(id),
        this.edgeRepo.incoming(id),
        this.blockRepo.findVersion(blockId, requestedVersion),
        block.supportsRef === null ? Promise.resolve(null) : this.blockRepo.findById(block.supportsRef),
        this.hasApprovedReviewRecord(formatEntityRef("block", blockId), requestedVersion),
      ]);

    if (version === null) return null;

    return {
      kind: "block",
      block,
      version,
      bodyText: null,
      stepCount: null,
      learningObjectiveIds: learningObjectives.map((l) => String(l.learningObjectiveId)),
      conceptIds: concepts.map((c) => String(c.conceptId)),
      factRefs: factRefs.map((f) => ({ factNodeId: String(f.factNodeId), resolutionMode: f.resolutionMode })),
      supportsRefTargetStatus: supportsRefTarget?.status ?? null,
      outgoingEdges,
      incomingEdges,
      isAiGenerated: false,
      hasHumanEditorialApproval,
    };
  }

  private async assemblePageSnapshot(id: string): Promise<PageSnapshot | null> {
    const pageId = PageId(id);
    const page = await this.pageRepo.findById(pageId);
    if (page === null) return null;

    const blocks = await this.pageRepo.listBlocks(pageId);

    const [blockRows, contradictsEdgeLists] = await Promise.all([
      Promise.all(blocks.map((b) => this.blockRepo.findById(b.blockId))),
      // Her page bloğunun `contradicts` çıkan kenarları — iki ucu da bu
      // page'de olan bir çift M-03 çakışmasıdır (mRule03 bunu `blockIds`e
      // karşı denetler). Kenarlar ham blok-uuid saklar; PageBlock.blockId de
      // aynı biçimdedir (`String(...)`), bu yüzden eşleşir.
      Promise.all(blocks.map((b) => this.edgeRepo.outgoing(String(b.blockId), "contradicts"))),
    ]);

    const blockStatuses = new Map<string, string>();
    blocks.forEach((b, i) => {
      const row = blockRows[i];
      if (row !== null) blockStatuses.set(String(b.blockId), row.status);
    });

    const contradictsPairs = new Set<string>();
    for (const edges of contradictsEdgeLists) {
      for (const e of edges) contradictsPairs.add(`${e.fromId}::${e.toId}`);
    }

    return { kind: "page", page, blocks, blockStatuses, contradictsPairs };
  }
}

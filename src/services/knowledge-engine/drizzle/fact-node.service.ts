import { randomUUID } from "node:crypto";
import { FactNodeId, StaleDependencyQueueId } from "@/domain/knowledge-engine/shared/ids";
import type { FactNode, FactNodeVersion, ReviewRecord } from "@/domain/knowledge-engine/shared/entities";
import type { Role } from "@/domain/knowledge-engine/shared/roles";
import { err, ok, type Result } from "@/domain/knowledge-engine/shared/result";
import type {
  CreateFactNodeInput,
  CreateFactNodeVersionInput,
  FactNodeApprovalInput,
  FactNodeApprovalRejected,
  FactNodeCreationRejected,
  FactNodePromotionRejected,
  FactNodeService,
  PromoteFactNodeVersionInput,
} from "../fact-node.service";
import type { FactNodeRepository } from "@/repositories/knowledge-engine/fact-node.repository";
import type { BlockRepository } from "@/repositories/knowledge-engine/block.repository";
import type { StaleQueueRepository } from "@/repositories/knowledge-engine/stale-queue.repository";
import type { GraphService } from "../graph.service";
import type { ReviewService } from "../review.service";
import type { DuplicateChecker } from "./duplicate-checker";
import type { Logger } from "@/lib/knowledge-engine/logger";
import { withKeSavepoint } from "@/repositories/knowledge-engine/drizzle/executor";
import { runKeAuthoringOp } from "@/application/ke-authoring-facts";
import { formatEntityRef } from "./entity-ref";
import { classifyVersionBump } from "./semver";

/**
 * `DrizzleFactNodeService` — `FactNodeService`in (Sprint 0, frozen)
 * gerçeklemesi. Yalnızca repository/servis orkestrasyonu yapar; SQL/Drizzle
 * yazmaz (Sprint 3 kuralı).
 *
 * P2-P — `reviewService` yeni bir constructor bağımlılığıdır: `promoteVersion`
 * GERÇEK insan onay kanıtını (`ReviewService.hasApprovedVersion`) okuyabilmesi
 * için gerekir.
 */
export class DrizzleFactNodeService implements FactNodeService {
  constructor(
    private readonly factNodeRepo: FactNodeRepository,
    private readonly blockRepo: BlockRepository,
    private readonly staleQueueRepo: StaleQueueRepository,
    private readonly graphService: GraphService,
    private readonly duplicateChecker: DuplicateChecker,
    private readonly reviewService: ReviewService,
    private readonly logger: Logger,
  ) {}

  /** W5-D1: `fact_node.create` — the duplicate check, the insert and the fact in one transaction. */
  async create(input: CreateFactNodeInput, actingAs: Role): Promise<Result<FactNode, FactNodeCreationRejected>> {
    return runKeAuthoringOp({ op: "fact_node.create", input: { ...input }, actor: { role: actingAs } }, async (fact) => {
      const outcome = await this.duplicateChecker.check({ kind: "fact_node", conceptId: input.conceptId });
      if (outcome !== "none") {
        this.logger.warn("fact_node oluşturma reddedildi: duplicate prevention check", { outcome, actingAs });
        return err({ reason: "duplicate_prevention_check_failed" as const });
      }

      const now = new Date();
      const entity: FactNode = {
        ...input,
        id: FactNodeId(randomUUID()),
        latestPublishedVersion: null,
        createdAt: now,
        updatedAt: now,
      };
      await this.factNodeRepo.insert(entity);
      fact.touch("fact_node", { id: entity.id });
      this.logger.info("fact_node oluşturuldu", { factNodeId: entity.id, actingAs });
      return ok(entity);
    });
  }

  /**
   * P2-Q (final backend sweep) — bkz. arayüz doc'u (`FactNodeApprovalRejected`).
   * TAM FactNode + TAM aday sürüm gerçekten var mı denetler, SONRA gerçek
   * yazmayı `ReviewService.approveFactNodeVersion`e (P2-P, dört-göz YOK,
   * FN-A) devreder — `BlockService.promoteUpdateVersion`in "önce entite-sahibi
   * repo'da var mı denetle, sonra ReviewService'e devret" sırasıyla AYNI.
   */
  async approveVersion(
    input: FactNodeApprovalInput,
    actingAs: Role,
  ): Promise<Result<ReviewRecord, FactNodeApprovalRejected>> {
    // W5-D1: `fact_node.approve_version`. The review_record is written by `ReviewService.approveFactNodeVersion`
    // (no `tx` parameter — it joins this op through the ambient KE transaction); its database-generated identity is
    // picked up from what this transaction wrote.
    return runKeAuthoringOp(
      { op: "fact_node.approve_version", input: { ...input }, actor: { userId: input.reviewerId, role: actingAs } },
      async (fact) => {
        const result = await this.approveVersionInOp(input, actingAs);
        if (result.ok) {
          fact.touchWrittenInTx("review_record", {
            content_ref: formatEntityRef("fact_node", input.factNodeId),
            content_version: input.version,
          });
        }
        return result;
      },
    );
  }

  private async approveVersionInOp(
    input: FactNodeApprovalInput,
    actingAs: Role,
  ): Promise<Result<ReviewRecord, FactNodeApprovalRejected>> {
    const factNode = await this.factNodeRepo.findById(input.factNodeId);
    if (factNode === null) {
      this.logger.warn("fact_node onayı reddedildi: fact_node bulunamadı", { factNodeId: input.factNodeId, actingAs });
      return err({ reason: "fact_node_not_found" });
    }

    const candidate = await this.factNodeRepo.findVersion(input.factNodeId, input.version);
    if (candidate === null) {
      this.logger.warn("fact_node onayı reddedildi: aday sürüm bulunamadı", {
        factNodeId: input.factNodeId,
        version: input.version,
        actingAs,
      });
      return err({ reason: "candidate_version_not_found" });
    }

    const record = await this.reviewService.approveFactNodeVersion(
      { contentRef: formatEntityRef("fact_node", input.factNodeId), contentVersion: input.version, reviewerId: input.reviewerId },
      actingAs,
    );
    return ok(record);
  }

  /**
   * Content Spec §9.3, §19.2. Sürüm INSERT'i immutable, append-only bir
   * ADAY sürümdür — YAYIN DEĞİLDİR (Governance karar paketi, P2-P; bkz.
   * arayüz doc'u). P2-P ÖNCESİ bu metot MAJOR/MINOR bump'ta doğrudan Stale
   * Queue'ya kuyruklardı ("oluşturma ≈ yayın" varsayımıyla) — bu SEMANTİK
   * OLARAK ERKENDİ: §9.5 kuyruğu "hedefin daha yeni bir PUBLISHED sürümü"
   * olduğunda dolar der, salt yeni bir ADAY var olduğunda DEĞİL (bir aday
   * hiçbir PINNED referansı henüz bayat KILMAZ — referanslar published
   * sürüme kilitlenir, aday sürüme değil). Kuyruklama ARTIK `promoteVersion`e
   * TAŞINDI (bkz. o metodun doc'u) — burada TEKRARLANMAZ (çift kuyruklama
   * YOK).
   */
  async createVersion(
    id: FactNodeId,
    input: CreateFactNodeVersionInput,
    actingAs: Role,
  ): Promise<FactNodeVersion> {
    const version = await runKeAuthoringOp(
      { op: "fact_node.create_version", input: { id, input: { ...input } }, actor: { role: actingAs } },
      async (fact) => {
        const created: FactNodeVersion = { ...input, factNodeId: id, createdAt: new Date() };
        await this.factNodeRepo.insertVersion(created);
        fact.touch("fact_node_version", { fact_node_id: id, version: created.version });
        return created;
      },
    );
    this.logger.info("fact_node_version oluşturuldu", { factNodeId: id, version: version.version, actingAs });
    return version;
  }

  /**
   * P2-P — bkz. arayüz doc'u (`FactNodeService.promoteVersion`). Aday
   * sürümün ön-uçuş (`findVersion`) İLE nihai CAS arasında SİLİNMESİ
   * yapısal olarak İMKÂNSIZDIR — `fact_node_version.fact_node_id`, `fact_node
   * .id`ye `ON DELETE RESTRICT` iledir VE bu repository'nin/kod tabanının
   * HİÇBİR YERİNDE tek bir `fact_node_version` satırını silen bir metot/yol
   * YOKTUR (AP-29, Block'un `promoteExactVersionIfCurrent`iyle AYNI kanıt) —
   * bu yüzden ayrı bir EXISTS alt sorgusu EKLENMEDİ.
   */
  async promoteVersion(
    input: PromoteFactNodeVersionInput,
    actingAs: Role,
  ): Promise<Result<FactNode, FactNodePromotionRejected>> {
    // W5-D1: `fact_node.promote_version` — a PUBLISHING op: on success the fact carries `publication` (the
    // content_hash of the fact node's published body after the commit). The best-effort fan-out stays inside its
    // savepoint (W5-D1a) and `stale_dependency_queue` rows are not effects (brief §4 "W5-D1").
    return runKeAuthoringOp({ op: "fact_node.promote_version", input: { ...input }, actor: { role: actingAs } }, async (fact) => {
      fact.prior("latestPublishedVersion", input.expectedCurrentPublishedVersion);
      const result = await this.promoteVersionInOp(input, actingAs);
      if (result.ok) {
        fact.touch("fact_node", { id: input.factNodeId });
        fact.publish("fact_node", input.factNodeId);
      }
      return result;
    });
  }

  private async promoteVersionInOp(
    input: PromoteFactNodeVersionInput,
    actingAs: Role,
  ): Promise<Result<FactNode, FactNodePromotionRejected>> {
    const factNode = await this.factNodeRepo.findById(input.factNodeId);
    if (factNode === null) {
      this.logger.warn("fact_node tanıtımı reddedildi: fact_node bulunamadı", { factNodeId: input.factNodeId, actingAs });
      return err({ reason: "fact_node_not_found" });
    }

    if (factNode.latestPublishedVersion !== input.expectedCurrentPublishedVersion) {
      this.logger.warn("fact_node tanıtımı reddedildi: pointer beklenenden farklı", {
        factNodeId: input.factNodeId,
        actualPointer: factNode.latestPublishedVersion,
        expectedCurrentPublishedVersion: input.expectedCurrentPublishedVersion,
        actingAs,
      });
      return err({ reason: "stale_state" });
    }

    const candidate = await this.factNodeRepo.findVersion(input.factNodeId, input.candidateVersion);
    if (candidate === null) {
      this.logger.warn("fact_node tanıtımı reddedildi: aday sürüm bulunamadı", {
        factNodeId: input.factNodeId,
        candidateVersion: input.candidateVersion,
        actingAs,
      });
      return err({ reason: "candidate_version_not_found" });
    }

    const entityRef = formatEntityRef("fact_node", input.factNodeId);
    const approved = await this.reviewService.hasApprovedVersion(entityRef, input.candidateVersion);
    if (!approved) {
      this.logger.warn("fact_node tanıtımı reddedildi: gerçek insan onayı yok", {
        factNodeId: input.factNodeId,
        candidateVersion: input.candidateVersion,
        actingAs,
      });
      return err({ reason: "not_approved" });
    }

    const promoted = await this.factNodeRepo.promoteExactVersionIfCurrent(
      input.factNodeId,
      input.candidateVersion,
      input.expectedCurrentPublishedVersion,
    );
    if (!promoted) {
      this.logger.warn("fact_node tanıtımı reddedildi: bayat durum (pointer beklenenden farklı)", {
        factNodeId: input.factNodeId,
        candidateVersion: input.candidateVersion,
        expectedCurrentPublishedVersion: input.expectedCurrentPublishedVersion,
        actingAs,
      });
      return err({ reason: "stale_state" });
    }

    // §9.5: kuyruk yalnızca ÖNCEKİ bir published sürüm VARSA dolar (bağımlıların
    // bayatlayabileceği bir "eski published sürüm" ilk yayında yoktur).
    if (input.expectedCurrentPublishedVersion !== null) {
      const bump = classifyVersionBump(input.expectedCurrentPublishedVersion, input.candidateVersion);
      if (bump === "major" || bump === "minor") {
        await this.enqueueChangeFanOut(input.factNodeId, input.expectedCurrentPublishedVersion, input.candidateVersion, bump);
      }
    }

    // CAS UPDATE'i BİRAZ önce başarıyla eşleşti — satır silinemez (hard delete
    // yok, AP-29); bu yüzden `findById` burada GÜVENLE non-null kabul edilir.
    const updated = await this.factNodeRepo.findById(input.factNodeId);
    this.logger.info("fact_node sürümü tanıtıldı (yayın)", {
      factNodeId: input.factNodeId,
      candidateVersion: input.candidateVersion,
      actingAs,
    });
    return ok(updated!);
  }

  private async enqueueChangeFanOut(
    factNodeId: FactNodeId,
    pinnedVersion: string,
    latestVersion: string,
    magnitude: "major" | "minor",
  ): Promise<void> {
    try {
      // W5-D1a (T3): fan-out hatası aşağıda YUTULUR. Ambient bir KE
      // transaction altında (runKeOp) başarısız bir ifade bütün transaction'ı
      // iptal ederdi (25P02) ve pointer CAS'ı da geri alınırdı; savepoint
      // hatayı yalnızca fan-out'a sınırlar. Ambient yoksa doğrudan çalışır.
      await withKeSavepoint(async () => {
        const dependentBlockIds = await this.graphService.factFanOut(factNodeId);
        for (const blockId of dependentBlockIds) {
          const block = await this.blockRepo.findById(blockId);
          if (!block) continue;
          await this.staleQueueRepo.enqueue({
            id: StaleDependencyQueueId(randomUUID()),
            refSource: formatEntityRef("fact_node", factNodeId),
            target: formatEntityRef("block", blockId),
            pinnedVersion,
            latestVersion,
            changeMagnitude: magnitude,
            ownerId: block.domainOwnerId,
            slaState: magnitude === "major" ? "pending" : "recommended",
          });
        }
      });
    } catch (error) {
      // Architecture §13.3: fan-out ana işlemin ATOMIKLIĞINI bloklamaz.
      this.logger.error(`${magnitude} fact_node değişikliği fan-out başarısız — Stale Queue kuyruklanamadı`, {
        factNodeId,
        magnitude,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
}

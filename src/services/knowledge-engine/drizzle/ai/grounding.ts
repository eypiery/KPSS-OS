import { err, ok, type Result } from "@/domain/knowledge-engine/shared/result";
import type { AiSignal } from "@/domain/knowledge-engine/shared/ai-signals";
import type { FactNode, Concept, LearningObjective } from "@/domain/knowledge-engine/shared/entities";
import type { FactNodeRepository } from "@/repositories/knowledge-engine/fact-node.repository";
import type { ConceptRepository } from "@/repositories/knowledge-engine/concept.repository";
import type { LearningObjectiveRepository } from "@/repositories/knowledge-engine/learning-objective.repository";
import type { Logger } from "@/lib/knowledge-engine/logger";
import type { GroundingSet, GroundingSetRequest } from "../../ai/types";
import type { GroundingSetAssembler } from "../../ai/grounding";

/**
 * `DrizzleGroundingSetAssembler` — `GroundingSetAssembler`in (Sprint 0,
 * frozen) gerçeklemesi. AI Contract §3.1/§3.4: yalnızca KG-kaynaklı
 * DOĞRULANMIŞ (published) birimleri toplar; boş/yetersizse
 * `INSUFFICIENT_INPUT` (§23), çözülemeyen bir referans varsa
 * `UNRESOLVED_REFERENCE` (§24/§3.5) döner — dolgu/tahmin ÜRETMEZ.
 *
 * P2-H — `targetLearningObjectiveIds` artık gerçekten çözülür.
 * `LearningObjectiveRepository` P2-E'de eklendi, `findById` P2-F'te —
 * kök neden (Sprint 3/6'nın "tekil-ID okuma metodu yok" notu) ARTIK
 * GEÇERSİZ. Fact Node/Concept'in aksine LO için bir "yayınlanmamış" ret
 * YOKTUR: `learning_objective` şemasında (`db/schema/knowledge-engine/
 * learning-objective.ts`) bir yaşam-döngüsü/durum kolonu hiç YOKTUR
 * (P2-C'de de bağımsızca doğrulanmış aynı gerçek şema boşluğu) VE AI
 * Contract §3.1 zaten LO'ları "hedef" olarak (doğrulanacak KAYNAK olgu
 * değil) tanımlar — bu yüzden LO için TEK denetim VAROLUŞtur (§3.5/§24.1
 * "referans çözülemiyor" ilkesi): bulunamazsa `UNRESOLVED_REFERENCE`,
 * bulunursa doğrudan dahil edilir. Var olmayan bir alanı icat edip sahte
 * bir "yayın durumu" kontrolü eklemek §1.2/Zero New Rules ihlali olurdu.
 */
export class DrizzleGroundingSetAssembler implements GroundingSetAssembler {
  constructor(
    private readonly factNodeRepo: FactNodeRepository,
    private readonly conceptRepo: ConceptRepository,
    private readonly learningObjectiveRepo: LearningObjectiveRepository,
    private readonly logger: Logger,
  ) {}

  async assemble(request: GroundingSetRequest): Promise<Result<GroundingSet, AiSignal>> {
    if (
      request.factNodeIds.length === 0 &&
      request.conceptIds.length === 0 &&
      request.targetLearningObjectiveIds.length === 0
    ) {
      this.logger.warn("grounding set boş talep edildi (§3.4)", { targetBlockType: request.targetBlockType });
      return err("INSUFFICIENT_INPUT");
    }

    const factNodesResult = await this.resolveFactNodes(request.factNodeIds);
    if (!factNodesResult.ok) return factNodesResult;

    const conceptsResult = await this.resolveConcepts(request.conceptIds);
    if (!conceptsResult.ok) return conceptsResult;

    const learningObjectivesResult = await this.resolveLearningObjectives(request.targetLearningObjectiveIds);
    if (!learningObjectivesResult.ok) return learningObjectivesResult;

    return ok({
      factNodes: factNodesResult.value,
      concepts: conceptsResult.value,
      learningObjectives: learningObjectivesResult.value,
    });
  }

  /**
   * Full Red Team Finding 13: önceden `for...of` + `await` sıralı N+1
   * sorgu deseniydi (N kimlik → N ARDIŞIK round-trip). `Promise.all` ile
   * tüm `findById` çağrıları EŞZAMANLI ateşlenir; sonuçlar yine ID SIRASINA
   * göre (deterministik "ilk hata" raporlaması korunur — davranış/log
   * mesajları BİREBİR aynı, yalnızca gecikme azalır) işlenir.
   */
  private async resolveFactNodes(ids: GroundingSetRequest["factNodeIds"]): Promise<Result<readonly FactNode[], AiSignal>> {
    const results = await Promise.all(ids.map((id) => this.factNodeRepo.findById(id)));

    const factNodes: FactNode[] = [];
    for (let i = 0; i < ids.length; i++) {
      const id = ids[i];
      const factNode = results[i];
      if (factNode === null) {
        this.logger.warn("grounding: fact node çözülemedi", { factNodeId: id });
        return err("UNRESOLVED_REFERENCE");
      }
      // AI Contract §3.1 "doğrulanmış birimler" — yayınlanmamış bir Fact Node
      // henüz kanonik/doğrulanmış sayılmaz; kırık bir referans DEĞİLDİR
      // (var), ama grounding için YETERSİZDİR.
      if (factNode.latestPublishedVersion === null) {
        this.logger.warn("grounding: fact node henüz yayınlanmamış (doğrulanmamış)", { factNodeId: id });
        return err("INSUFFICIENT_INPUT");
      }
      factNodes.push(factNode);
    }
    return ok(factNodes);
  }

  private async resolveConcepts(ids: GroundingSetRequest["conceptIds"]): Promise<Result<readonly Concept[], AiSignal>> {
    const results = await Promise.all(ids.map((id) => this.conceptRepo.findById(id)));

    const concepts: Concept[] = [];
    for (let i = 0; i < ids.length; i++) {
      const id = ids[i];
      const concept = results[i];
      if (concept === null) {
        this.logger.warn("grounding: concept çözülemedi", { conceptId: id });
        return err("UNRESOLVED_REFERENCE");
      }
      if (concept.lifecycleStatus !== "published") {
        this.logger.warn("grounding: concept henüz yayınlanmamış (doğrulanmamış)", { conceptId: id });
        return err("INSUFFICIENT_INPUT");
      }
      concepts.push(concept);
    }
    return ok(concepts);
  }

  /**
   * FactNode/Concept'in aksine bir "yayınlanmamış" dalı YOKTUR — bkz. sınıf
   * doc'u: `learning_objective` şemasında yaşam-döngüsü/durum kolonu hiç
   * yoktur, AI Contract §3.1 LO'ları zaten "hedef" (kaynak olgu değil)
   * olarak tanımlar. Sıralama/dedup FactNode/Concept ile AYNIDIR: `ids`
   * sırası korunur, yinelenen id'ler yineleneni ÇÖZER (dedup YOK).
   */
  private async resolveLearningObjectives(
    ids: GroundingSetRequest["targetLearningObjectiveIds"],
  ): Promise<Result<readonly LearningObjective[], AiSignal>> {
    const results = await Promise.all(ids.map((id) => this.learningObjectiveRepo.findById(id)));

    const learningObjectives: LearningObjective[] = [];
    for (let i = 0; i < ids.length; i++) {
      const id = ids[i];
      const learningObjective = results[i];
      if (learningObjective === null) {
        this.logger.warn("grounding: learning objective çözülemedi", { learningObjectiveId: id });
        return err("UNRESOLVED_REFERENCE");
      }
      learningObjectives.push(learningObjective);
    }
    return ok(learningObjectives);
  }
}

import { err, ok, type Result } from "@/domain/knowledge-engine/shared/result";
import type { AiSignal } from "@/domain/knowledge-engine/shared/ai-signals";
import type { FactNode, Concept, LearningObjective } from "@/domain/knowledge-engine/shared/entities";
import type { FactNodeRepository } from "@/repositories/knowledge-engine/fact-node.repository";
import type { ConceptRepository } from "@/repositories/knowledge-engine/concept.repository";
import type { Logger } from "@/lib/knowledge-engine/logger";
import type { GroundingSet, GroundingSetRequest } from "../../ai/types";
import type { GroundingSetAssembler } from "../../ai/grounding";

/**
 * `DrizzleGroundingSetAssembler` — `GroundingSetAssembler`in (Sprint 0,
 * frozen) gerçeklemesi. AI Contract §3.1/§3.4: yalnızca KG-kaynaklı
 * DOĞRULANMIŞ (published) birimleri toplar; boş/yetersizse
 * `INSUFFICIENT_INPUT` (§23), çözülemeyen bir referans varsa
 * `UNRESOLVED_REFERENCE` (§24) döner — dolgu/tahmin ÜRETMEZ.
 *
 * IMPLEMENTATION BLOCKED (kısmi — yalnızca Learning Objective yolu):
 * `request.targetLearningObjectiveIds` boş değilse bu metot IMPLEMENTATION
 * BLOCKED hatası fırlatır. Sprint 0'ın 10 frozen repository'si arasında
 * `LearningObjectiveId` ile tekil bir LO okuyan bir metot YOKTUR — aynı kök
 * neden Sprint 3'te `ValidationService.loadEntityData`nın `learning_objective`
 * dalında ve `ReviewService.assertEntry`nin EN-3 kontrolünde de raporlandı
 * (bkz. Sprint 6 teslim raporu §7). Fact Node ve Concept yolları GERÇEK
 * repository IO'suyla tam çalışır.
 */
export class DrizzleGroundingSetAssembler implements GroundingSetAssembler {
  constructor(
    private readonly factNodeRepo: FactNodeRepository,
    private readonly conceptRepo: ConceptRepository,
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

    if (request.targetLearningObjectiveIds.length > 0) {
      throw new Error(
        "GroundingSetAssembler.assemble: IMPLEMENTATION BLOCKED — Learning Objective çözümlemesi için hiçbir " +
          "frozen repository'de tekil-ID okuma metodu yok (bkz. Sprint 3 teslim raporu §7, Sprint 6 teslim raporu §7).",
      );
    }
    const learningObjectives: readonly LearningObjective[] = [];

    return ok({ factNodes: factNodesResult.value, concepts: conceptsResult.value, learningObjectives });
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
}

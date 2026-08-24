import { randomUUID } from "node:crypto";
import { inArray } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { concept, factNode } from "@/db/schema";
import { ConceptId, FactNodeId } from "@/domain/knowledge-engine/shared/ids";
import type { Result } from "@/domain/knowledge-engine/shared/result";
import { ok } from "@/domain/knowledge-engine/shared/result";
import type { AiSignal } from "@/domain/knowledge-engine/shared/ai-signals";
import { ConsoleLogger } from "@/lib/knowledge-engine/logger";
import { DrizzleConceptRepository } from "@/repositories/knowledge-engine/drizzle/concept.repository";
import { DrizzleFactNodeRepository } from "@/repositories/knowledge-engine/drizzle/fact-node.repository";
import { DrizzleLearningObjectiveRepository } from "@/repositories/knowledge-engine/drizzle/learning-objective.repository";
import { keDbAvailable, skipMessage } from "@/repositories/knowledge-engine/drizzle/__tests__/ke-test-db";
import { DrizzleGroundingSetAssembler } from "../ai/grounding";
import { DeterministicPreValidator } from "../ai/pre-validation";
import { DeterministicOutputContractAssembler } from "../ai/output-contract";
import { DrizzleSignalEmitter } from "../ai/signals";
import { DrizzleAiAuthoringService } from "../ai-authoring.service";
import type { ConstrainedTransformer } from "../../ai/transformer";
import type { GeneratedBlockDraft, GroundingSet } from "../../ai/types";

/**
 * Sprint 6, Görev #66 — gerçek `GroundingSetAssembler`/`PreValidator`/
 * `OutputContractAssembler`/`SignalEmitter`i, DEĞİŞTİRİLMEMİŞ Sprint 3
 * `DrizzleAiAuthoringService`ye kablolar (Sprint 4'teki
 * `validation-engine-wiring.integration.test.ts` deseniyle birebir).
 *
 * `ConstrainedTransformer` — Sprint 6'da IMPLEMENTATION BLOCKED (§7):
 * hiçbir frozen belge bir LLM sağlayıcısı/kimlik bilgisi belirtmez. Bu test
 * dosyası bir PRODUCTION implementasyonu İDDİA ETMEZ; yalnızca TEST-YEREL
 * bir çift (Sprint 3'ün kendi `lifecycle-validation.service.integration.
 * test.ts`sindeki `stubEngine`/`stubRegistry` ile AYNI, önceden kurulmuş
 * desen) kullanarak zincirin GERÇEK kısımlarının (grounding→preValidation→
 * output-contract→signal) doğru sırayla ve doğru veriyle çalıştığını
 * kanıtlar.
 */
class TestDoubleTransformer implements ConstrainedTransformer {
  async transform(groundingSet: GroundingSet, targetBlockType: string): Promise<Result<GeneratedBlockDraft, AiSignal>> {
    return ok({
      blockType: targetBlockType,
      body: {},
      factNodeRefs: groundingSet.factNodes.map((f) => f.id),
    });
  }
}

describe("AI Pipeline kablolama — gerçek grounding/preValidation/outputContract/signals", () => {
  let dbAvailable = false;
  const createdConceptIds: string[] = [];
  const createdFactNodeIds: string[] = [];

  const logger = new ConsoleLogger({ module: "ke-ai-pipeline-wiring-test" });
  const service = new DrizzleAiAuthoringService(
    new DrizzleGroundingSetAssembler(
      new DrizzleFactNodeRepository(),
      new DrizzleConceptRepository(),
      new DrizzleLearningObjectiveRepository(),
      logger,
    ),
    new TestDoubleTransformer(),
    new DeterministicPreValidator(),
    new DeterministicOutputContractAssembler(),
    new DrizzleSignalEmitter(),
    logger,
  );

  beforeEach(async () => {
    dbAvailable = await keDbAvailable();
  });

  afterEach(async () => {
    if (!dbAvailable) return;
    if (createdFactNodeIds.length > 0) {
      await db.delete(factNode).where(inArray(factNode.id, createdFactNodeIds));
      createdFactNodeIds.length = 0;
    }
    if (createdConceptIds.length > 0) {
      await db.delete(concept).where(inArray(concept.id, createdConceptIds));
      createdConceptIds.length = 0;
    }
  });

  it("boş grounding talebi -> INSUFFICIENT_INPUT (gerçek assembler, transformer'a hiç ULAŞMAZ)", async () => {
    if (!dbAvailable) return skipMessage("ai pipeline wiring — DB yok");
    const result = await service.produce({
      targetLearningObjectiveIds: [],
      conceptIds: [],
      factNodeIds: [],
      targetBlockType: "definition",
      subject: "matematik",
    });
    expect(result).toEqual({ ok: false, error: { signal: "INSUFFICIENT_INPUT", detail: expect.any(String) } });
  });

  it("var olmayan concept -> UNRESOLVED_REFERENCE (gerçek DB araması)", async () => {
    if (!dbAvailable) return skipMessage("ai pipeline wiring — DB yok");
    const result = await service.produce({
      targetLearningObjectiveIds: [],
      conceptIds: [ConceptId(randomUUID())],
      factNodeIds: [],
      targetBlockType: "definition",
      subject: "matematik",
    });
    expect(result).toEqual({ ok: false, error: { signal: "UNRESOLVED_REFERENCE", detail: expect.any(String) } });
  });

  it("gerçek yayınlanmış concept + fact node: grounding BAŞARILI, transformer draft üretir, GERÇEK pre-validation çalışır ve mevcut yapısal sınırlar nedeniyle TYPE_CONSTRAINT_VIOLATION ile durur", async () => {
    if (!dbAvailable) return skipMessage("ai pipeline wiring — DB yok");
    const conceptId = randomUUID();
    createdConceptIds.push(conceptId);
    await db.insert(concept).values({
      id: conceptId,
      unitOwnerId: randomUUID(),
      domainOwnerId: randomUUID(),
      canonicalName: `Test Kavram ${conceptId}`,
      shortDefinition: "Test.",
      subject: "matematik",
      lifecycleStatus: "published",
    });
    const factNodeId = randomUUID();
    createdFactNodeIds.push(factNodeId);
    await db.insert(factNode).values({
      id: factNodeId,
      unitOwnerId: randomUUID(),
      domainOwnerId: randomUUID(),
      conceptId,
      volatilityTier: "stable",
      latestPublishedVersion: "1.0.0",
    });

    const result = await service.produce({
      targetLearningObjectiveIds: [],
      conceptIds: [ConceptId(conceptId)],
      factNodeIds: [FactNodeId(factNodeId)],
      targetBlockType: "definition",
      subject: "matematik",
    });

    // Grounding + transformer (test double) BAŞARILI oldu (PRE-1 gerçekten geçti — bkz. aşağıdaki
    // ayrı unit testler); ancak DeterministicPreValidator'ın PRE-2/3/4/5/6/8'i her zaman `false`
    // döndürmesi (bkz. Sprint 6 teslim raporu §7) preValidation.passed'ı false yapar; orkestratör
    // (Sprint 3, DEĞİŞTİRİLMEDİ) bunu bir sinyale eşler — motor/grounding hatası DEĞİL, dürüst boşluk.
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.signal).toBe("TYPE_CONSTRAINT_VIOLATION");
    }
  });
});

import { randomUUID } from "node:crypto";
import { inArray } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { concept, factNode, learningObjective } from "@/db/schema";
import { ConceptId, FactNodeId, LearningObjectiveId } from "@/domain/knowledge-engine/shared/ids";
import { ConsoleLogger } from "@/lib/knowledge-engine/logger";
import { DrizzleConceptRepository } from "@/repositories/knowledge-engine/drizzle/concept.repository";
import { DrizzleFactNodeRepository } from "@/repositories/knowledge-engine/drizzle/fact-node.repository";
import { DrizzleLearningObjectiveRepository } from "@/repositories/knowledge-engine/drizzle/learning-objective.repository";
import { keDbAvailable, skipMessage } from "@/repositories/knowledge-engine/drizzle/__tests__/ke-test-db";
import { DrizzleGroundingSetAssembler } from "../grounding";

describe("DrizzleGroundingSetAssembler (AI Contract §3)", () => {
  let dbAvailable = false;
  const createdConceptIds: string[] = [];
  const createdFactNodeIds: string[] = [];
  const createdLearningObjectiveIds: string[] = [];

  const assembler = new DrizzleGroundingSetAssembler(
    new DrizzleFactNodeRepository(),
    new DrizzleConceptRepository(),
    new DrizzleLearningObjectiveRepository(),
    new ConsoleLogger({ module: "ke-grounding-test" }),
  );

  beforeEach(async () => {
    dbAvailable = await keDbAvailable();
  });

  afterEach(async () => {
    if (!dbAvailable) return;
    if (createdLearningObjectiveIds.length > 0) {
      await db.delete(learningObjective).where(inArray(learningObjective.id, createdLearningObjectiveIds));
      createdLearningObjectiveIds.length = 0;
    }
    if (createdFactNodeIds.length > 0) {
      await db.delete(factNode).where(inArray(factNode.id, createdFactNodeIds));
      createdFactNodeIds.length = 0;
    }
    if (createdConceptIds.length > 0) {
      await db.delete(concept).where(inArray(concept.id, createdConceptIds));
      createdConceptIds.length = 0;
    }
  });

  async function insertConcept(overrides: { lifecycleStatus?: "draft" | "published" } = {}): Promise<string> {
    const id = randomUUID();
    createdConceptIds.push(id);
    await db.insert(concept).values({
      id,
      unitOwnerId: randomUUID(),
      domainOwnerId: randomUUID(),
      canonicalName: `Test Kavram ${id}`,
      shortDefinition: "Test.",
      subject: "matematik",
      lifecycleStatus: overrides.lifecycleStatus ?? "published",
    });
    return id;
  }

  async function insertFactNode(conceptIdRef: string, overrides: { published?: boolean } = {}): Promise<string> {
    const id = randomUUID();
    createdFactNodeIds.push(id);
    await db.insert(factNode).values({
      id,
      unitOwnerId: randomUUID(),
      domainOwnerId: randomUUID(),
      conceptId: conceptIdRef,
      volatilityTier: "stable",
      latestPublishedVersion: overrides.published === false ? null : "1.0.0",
    });
    return id;
  }

  async function insertLearningObjective(conceptIdRef: string, actionVerb = "açıklar"): Promise<string> {
    const [row] = await db
      .insert(learningObjective)
      .values({
        conceptId: conceptIdRef,
        actionVerb,
        criterion: "test kriteri",
        unitOwnerId: randomUUID(),
        domainOwnerId: randomUUID(),
      })
      .returning({ id: learningObjective.id });
    createdLearningObjectiveIds.push(row!.id);
    return row!.id;
  }

  it("boş talep -> INSUFFICIENT_INPUT (§3.4)", async () => {
    const result = await assembler.assemble({
      targetLearningObjectiveIds: [],
      conceptIds: [],
      factNodeIds: [],
      targetBlockType: "definition",
      subject: "matematik",
    });
    expect(result).toEqual({ ok: false, error: "INSUFFICIENT_INPUT" });
  });

  it("var olmayan concept ID -> UNRESOLVED_REFERENCE (§3.5)", async () => {
    if (!dbAvailable) return skipMessage("grounding concept resolution");
    const result = await assembler.assemble({
      targetLearningObjectiveIds: [],
      conceptIds: [ConceptId(randomUUID())],
      factNodeIds: [],
      targetBlockType: "definition",
      subject: "matematik",
    });
    expect(result).toEqual({ ok: false, error: "UNRESOLVED_REFERENCE" });
  });

  it("var olmayan fact node ID -> UNRESOLVED_REFERENCE (§3.5)", async () => {
    if (!dbAvailable) return skipMessage("grounding fact node resolution");
    const result = await assembler.assemble({
      targetLearningObjectiveIds: [],
      conceptIds: [],
      factNodeIds: [FactNodeId(randomUUID())],
      targetBlockType: "definition",
      subject: "matematik",
    });
    expect(result).toEqual({ ok: false, error: "UNRESOLVED_REFERENCE" });
  });

  it("yayınlanmamış (draft) concept -> INSUFFICIENT_INPUT (§3.1 'doğrulanmış birimler')", async () => {
    if (!dbAvailable) return skipMessage("grounding unpublished concept");
    const conceptId = await insertConcept({ lifecycleStatus: "draft" });
    const result = await assembler.assemble({
      targetLearningObjectiveIds: [],
      conceptIds: [ConceptId(conceptId)],
      factNodeIds: [],
      targetBlockType: "definition",
      subject: "matematik",
    });
    expect(result).toEqual({ ok: false, error: "INSUFFICIENT_INPUT" });
  });

  it("yayınlanmamış fact node -> INSUFFICIENT_INPUT", async () => {
    if (!dbAvailable) return skipMessage("grounding unpublished fact node");
    const conceptId = await insertConcept();
    const factNodeId = await insertFactNode(conceptId, { published: false });
    const result = await assembler.assemble({
      targetLearningObjectiveIds: [],
      conceptIds: [],
      factNodeIds: [FactNodeId(factNodeId)],
      targetBlockType: "definition",
      subject: "matematik",
    });
    expect(result).toEqual({ ok: false, error: "INSUFFICIENT_INPUT" });
  });

  it("gerçek, yayınlanmış concept + fact node -> başarılı GroundingSet (gerçek DB IO)", async () => {
    if (!dbAvailable) return skipMessage("grounding happy path");
    const conceptId = await insertConcept();
    const factNodeId = await insertFactNode(conceptId);
    const result = await assembler.assemble({
      targetLearningObjectiveIds: [],
      conceptIds: [ConceptId(conceptId)],
      factNodeIds: [FactNodeId(factNodeId)],
      targetBlockType: "definition",
      subject: "matematik",
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.concepts).toHaveLength(1);
      expect(result.value.factNodes).toHaveLength(1);
      expect(result.value.learningObjectives).toEqual([]);
    }
  });

  /**
   * P2-H — `targetLearningObjectiveIds` artık gerçekten çözülür (bkz.
   * `../grounding.ts` sınıf doc'u). Bu blok, hiçbir ağ/LLM çağrısı
   * İÇERMEYEN — yalnızca `LearningObjectiveRepository.findById` (gerçek
   * TEST DB) kullanan — deterministik grounding-context montajını kanıtlar.
   */
  describe("Learning Objective — P2-H", () => {
    it("(A/B) var olan Learning Objective yüklenir ve DAHİL edilir; dönen veri GERÇEK entity ile eşleşir", async () => {
      if (!dbAvailable) return skipMessage("grounding LO happy path");
      const conceptId = await insertConcept();
      const loId = await insertLearningObjective(conceptId, "açıklar");

      const result = await assembler.assemble({
        targetLearningObjectiveIds: [LearningObjectiveId(loId)],
        conceptIds: [],
        factNodeIds: [],
        targetBlockType: "definition",
        subject: "matematik",
      });

      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.value.learningObjectives).toHaveLength(1);
        expect(result.value.learningObjectives[0]).toMatchObject({
          id: loId,
          conceptId,
          actionVerb: "açıklar",
          criterion: "test kriteri",
        });
      }
    });

    it("(C) var olmayan Learning Objective ID -> UNRESOLVED_REFERENCE (Fact Node/Concept ile AYNI 'referans çözülemedi' sözleşmesi, §3.5)", async () => {
      if (!dbAvailable) return skipMessage("grounding LO not found");
      const result = await assembler.assemble({
        targetLearningObjectiveIds: [LearningObjectiveId(randomUUID())],
        conceptIds: [],
        factNodeIds: [],
        targetBlockType: "definition",
        subject: "matematik",
      });
      expect(result).toEqual({ ok: false, error: "UNRESOLVED_REFERENCE" });
    });

    it("(D) karışık grounding talebi: concept + fact_node + learning_objective BİRLİKTE, deterministik olarak montajlanır", async () => {
      if (!dbAvailable) return skipMessage("grounding LO mixed");
      const conceptId = await insertConcept();
      const factNodeId = await insertFactNode(conceptId);
      const loId = await insertLearningObjective(conceptId);

      const result = await assembler.assemble({
        targetLearningObjectiveIds: [LearningObjectiveId(loId)],
        conceptIds: [ConceptId(conceptId)],
        factNodeIds: [FactNodeId(factNodeId)],
        targetBlockType: "definition",
        subject: "matematik",
      });

      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.value.concepts).toHaveLength(1);
        expect(result.value.factNodes).toHaveLength(1);
        expect(result.value.learningObjectives).toHaveLength(1);
        expect(result.value.learningObjectives[0]?.id).toBe(loId);
      }
    });

    it("(E) yinelenen Learning Objective ID'leri: FactNode/Concept ile AYNI sıra/dedup semantiği — sıra korunur, dedup YOK", async () => {
      if (!dbAvailable) return skipMessage("grounding LO duplicate ids");
      const conceptId = await insertConcept();
      const loIdA = await insertLearningObjective(conceptId, "açıklar");
      const loIdB = await insertLearningObjective(conceptId, "listeler");

      const result = await assembler.assemble({
        targetLearningObjectiveIds: [LearningObjectiveId(loIdB), LearningObjectiveId(loIdA), LearningObjectiveId(loIdB)],
        conceptIds: [],
        factNodeIds: [],
        targetBlockType: "definition",
        subject: "matematik",
      });

      expect(result.ok).toBe(true);
      if (result.ok) {
        // Çağıran sırası KORUNUR, yinelenen id İKİ KEZ çözülür (dedup yok) —
        // `resolveFactNodes`/`resolveConcepts` ile BİREBİR aynı davranış.
        expect(result.value.learningObjectives.map((lo) => lo.id)).toEqual([loIdB, loIdA, loIdB]);
      }
    });
  });
});

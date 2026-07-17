import { randomUUID } from "node:crypto";
import { inArray } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { concept, factNode } from "@/db/schema";
import { ConceptId, FactNodeId, LearningObjectiveId } from "@/domain/knowledge-engine/shared/ids";
import { ConsoleLogger } from "@/lib/knowledge-engine/logger";
import { DrizzleConceptRepository } from "@/repositories/knowledge-engine/drizzle/concept.repository";
import { DrizzleFactNodeRepository } from "@/repositories/knowledge-engine/drizzle/fact-node.repository";
import { keDbAvailable, skipMessage } from "@/repositories/knowledge-engine/drizzle/__tests__/ke-test-db";
import { DrizzleGroundingSetAssembler } from "../grounding";

describe("DrizzleGroundingSetAssembler (AI Contract §3)", () => {
  let dbAvailable = false;
  const createdConceptIds: string[] = [];
  const createdFactNodeIds: string[] = [];

  const assembler = new DrizzleGroundingSetAssembler(
    new DrizzleFactNodeRepository(),
    new DrizzleConceptRepository(),
    new ConsoleLogger({ module: "ke-grounding-test" }),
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

  it("Learning Objective talep edilirse IMPLEMENTATION BLOCKED fırlatır (LearningObjectiveRepository yok)", async () => {
    if (!dbAvailable) return skipMessage("grounding LO blocked");
    const conceptId = await insertConcept();
    await expect(
      assembler.assemble({
        targetLearningObjectiveIds: [LearningObjectiveId(randomUUID())],
        conceptIds: [ConceptId(conceptId)],
        factNodeIds: [],
        targetBlockType: "definition",
        subject: "matematik",
      }),
    ).rejects.toThrow(/IMPLEMENTATION BLOCKED/);
  });
});

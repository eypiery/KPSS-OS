import { randomUUID } from "node:crypto";
import { inArray } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import {
  block,
  blockConcept,
  blockFactRef,
  blockLearningObjective,
  blockVersion,
  concept,
  factNode,
  learningObjective,
} from "@/db/schema";
import { BlockId, ConceptId, FactNodeId, LearningObjectiveId, UserId } from "@/domain/knowledge-engine/shared/ids";
import type { Block } from "@/domain/knowledge-engine/shared/entities";
import { DrizzleBlockRepository } from "../block.repository";
import { keDbAvailable, skipMessage } from "./ke-test-db";

const repo = new DrizzleBlockRepository();
let dbAvailable = false;
const createdConceptIds: string[] = [];
const createdFactNodeIds: string[] = [];
const createdLearningObjectiveIds: string[] = [];
const createdBlockIds: string[] = [];

function makeBlock(overrides: Partial<Block> = {}): Block {
  const now = new Date();
  return {
    id: BlockId(randomUUID()),
    type: "definition",
    plane: "knowledge",
    subject: "matematik",
    status: "draft",
    scope: "KPSS/tr-TR",
    latestPublishedVersion: null,
    supportsRef: null,
    unitOwnerId: UserId(randomUUID()),
    domainOwnerId: UserId(randomUUID()),
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

async function seedConcept(): Promise<ConceptId> {
  const id = ConceptId(randomUUID());
  createdConceptIds.push(id);
  await db.insert(concept).values({
    id,
    unitOwnerId: randomUUID(),
    domainOwnerId: randomUUID(),
    canonicalName: `Test Kavram ${randomUUID()}`,
    shortDefinition: "Test tanımı.",
    subject: "matematik",
    lifecycleStatus: "draft",
  });
  return id;
}

async function seedFactNode(conceptId: ConceptId): Promise<FactNodeId> {
  const id = FactNodeId(randomUUID());
  createdFactNodeIds.push(id);
  await db.insert(factNode).values({
    id,
    unitOwnerId: randomUUID(),
    domainOwnerId: randomUUID(),
    conceptId,
    volatilityTier: "stable",
  });
  return id;
}

async function seedLearningObjective(conceptId: ConceptId): Promise<LearningObjectiveId> {
  const id = LearningObjectiveId(randomUUID());
  createdLearningObjectiveIds.push(id);
  await db.insert(learningObjective).values({
    id,
    unitOwnerId: randomUUID(),
    domainOwnerId: randomUUID(),
    actionVerb: "hesaplar",
    conceptId,
    criterion: "Test kriteri.",
  });
  return id;
}

beforeEach(async () => {
  dbAvailable = await keDbAvailable();
});

afterEach(async () => {
  if (!dbAvailable) return;
  if (createdBlockIds.length > 0) {
    await db.delete(blockLearningObjective).where(inArray(blockLearningObjective.blockId, createdBlockIds));
    await db.delete(blockConcept).where(inArray(blockConcept.blockId, createdBlockIds));
    await db.delete(blockFactRef).where(inArray(blockFactRef.blockId, createdBlockIds));
    await db.delete(blockVersion).where(inArray(blockVersion.blockId, createdBlockIds));
    await db.delete(block).where(inArray(block.id, createdBlockIds));
    createdBlockIds.length = 0;
  }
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

describe("DrizzleBlockRepository", () => {
  it("insert + findById round-trip", async () => {
    if (!dbAvailable) return skipMessage("BlockRepository insert+findById");
    const b = makeBlock();
    createdBlockIds.push(b.id);
    await repo.insert(b);

    const found = await repo.findById(b.id);
    expect(found).toMatchObject({ id: b.id, type: "definition", plane: "knowledge", status: "draft" });
  });

  it("findByTypeAndStatus / findBySubjectAndStatus", async () => {
    if (!dbAvailable) return skipMessage("BlockRepository findBy*");
    const b = makeBlock({ type: "formula", subject: "matematik", status: "review" });
    createdBlockIds.push(b.id);
    await repo.insert(b);

    const byType = await repo.findByTypeAndStatus("formula", "review");
    expect(byType.map((x) => x.id)).toContain(b.id);

    const bySubject = await repo.findBySubjectAndStatus("matematik", "review");
    expect(bySubject.map((x) => x.id)).toContain(b.id);
  });

  it("insertVersion + findVersion — immutable body (jsonb)", async () => {
    if (!dbAvailable) return skipMessage("BlockRepository version");
    const b = makeBlock();
    createdBlockIds.push(b.id);
    await repo.insert(b);

    await repo.insertVersion({ blockId: b.id, version: "1.0.0", body: { term: "test" }, createdAt: new Date(), createdBy: null });
    const found = await repo.findVersion(b.id, "1.0.0");
    expect(found?.body).toEqual({ term: "test" });
  });

  it("constraint: block_version varken üst block silinemez (Full Red Team Finding 7, restrict)", async () => {
    if (!dbAvailable) return skipMessage("BlockRepository version FK restrict");
    const b = makeBlock();
    createdBlockIds.push(b.id);
    await repo.insert(b);
    await repo.insertVersion({ blockId: b.id, version: "1.0.0", body: { term: "test" }, createdAt: new Date(), createdBy: null });

    // Kasıtlı ihlal: sürüm ÖNCE silinmeden üst satırın silinmesi denenir —
    // önceden (`cascade`) bu SESSİZCE başarılı olur ve sürümü de silerdi;
    // artık (`restrict`) reddedilmesi beklenir.
    await expect(db.delete(block).where(inArray(block.id, [b.id]))).rejects.toThrow();

    const stillThere = await repo.findVersion(b.id, "1.0.0");
    expect(stillThere?.body).toEqual({ term: "test" });
  });

  it("link* metodları — learning objective / concept / fact ref bağları", async () => {
    if (!dbAvailable) return skipMessage("BlockRepository links");
    const conceptId = await seedConcept();
    const factNodeId = await seedFactNode(conceptId);
    const loId = await seedLearningObjective(conceptId);
    const b = makeBlock();
    createdBlockIds.push(b.id);
    await repo.insert(b);

    await repo.linkLearningObjective({ blockId: b.id, learningObjectiveId: loId });
    await repo.linkConcept({ blockId: b.id, conceptId });
    await repo.linkFactRef({ blockId: b.id, factNodeId, resolutionMode: "pinned" });

    expect((await repo.listLearningObjectives(b.id)).map((x) => x.learningObjectiveId)).toEqual([loId]);
    expect((await repo.listConcepts(b.id)).map((x) => x.conceptId)).toEqual([conceptId]);
    const factRefs = await repo.listFactRefs(b.id);
    expect(factRefs).toEqual([{ blockId: b.id, factNodeId, resolutionMode: "pinned" }]);
  });

  it("self-referans: supports_ref aynı tablodaki başka bir bloğa işaret edebilir", async () => {
    if (!dbAvailable) return skipMessage("BlockRepository supports_ref self-reference");
    const target = makeBlock({ type: "explanation" });
    createdBlockIds.push(target.id);
    await repo.insert(target);

    const supporting = makeBlock({ type: "tip", supportsRef: target.id });
    createdBlockIds.push(supporting.id);
    await repo.insert(supporting);

    const found = await repo.findById(supporting.id);
    expect(found?.supportsRef).toBe(target.id);
  });

  it("constraint ihlali: ratifiye olmayan block type reddedilir", async () => {
    if (!dbAvailable) return skipMessage("BlockRepository ratified type constraint");
    const b = makeBlock({ type: "not_a_ratified_type" });
    createdBlockIds.push(b.id);
    await expect(repo.insert(b)).rejects.toThrow();
  });
});

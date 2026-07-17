import { randomUUID } from "node:crypto";
import { inArray } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { block, concept, edge, learningObjective, page, pageBlock, pageLearningObjective } from "@/db/schema";
import { BlockId, EdgeId, LearningObjectiveId, PageId, UserId } from "@/domain/knowledge-engine/shared/ids";
import type { Page } from "@/domain/knowledge-engine/shared/entities";
import { DrizzleEdgeRepository } from "../edge.repository";
import { DrizzlePageRepository } from "../page.repository";
import { keDbAvailable, skipMessage } from "./ke-test-db";

const edgeRepo = new DrizzleEdgeRepository();
const pageRepo = new DrizzlePageRepository();
let dbAvailable = false;
const createdEdgeIds: string[] = [];
const createdPageIds: string[] = [];
const createdBlockIds: string[] = [];
const createdLearningObjectiveIds: string[] = [];
const createdConceptIds: string[] = [];

beforeEach(async () => {
  dbAvailable = await keDbAvailable();
});

afterEach(async () => {
  if (!dbAvailable) return;
  if (createdEdgeIds.length > 0) {
    await db.delete(edge).where(inArray(edge.id, createdEdgeIds));
    createdEdgeIds.length = 0;
  }
  if (createdPageIds.length > 0) {
    await db.delete(pageBlock).where(inArray(pageBlock.pageId, createdPageIds));
    await db.delete(pageLearningObjective).where(inArray(pageLearningObjective.pageId, createdPageIds));
    await db.delete(page).where(inArray(page.id, createdPageIds));
    createdPageIds.length = 0;
  }
  if (createdBlockIds.length > 0) {
    await db.delete(block).where(inArray(block.id, createdBlockIds));
    createdBlockIds.length = 0;
  }
  if (createdLearningObjectiveIds.length > 0) {
    await db.delete(learningObjective).where(inArray(learningObjective.id, createdLearningObjectiveIds));
    createdLearningObjectiveIds.length = 0;
  }
  // `concept` en son silinir — `learning_objective.concept_id` FK RESTRICT
  // (Sprint 1) üzerinden hâlâ referans verildiği sürece concept silinemez.
  if (createdConceptIds.length > 0) {
    await db.delete(concept).where(inArray(concept.id, createdConceptIds));
    createdConceptIds.length = 0;
  }
});

describe("DrizzleEdgeRepository", () => {
  it("insert + findById + outgoing/incoming (edge_type filtreli)", async () => {
    if (!dbAvailable) return skipMessage("EdgeRepository CRUD");
    const from = randomUUID();
    const to = randomUUID();
    const e = { id: EdgeId(randomUUID()), fromId: from, toId: to, edgeType: "requires", taxonomyTier: "core" as const };
    createdEdgeIds.push(e.id);
    await edgeRepo.insert(e);

    expect((await edgeRepo.findById(e.id))?.edgeType).toBe("requires");
    expect((await edgeRepo.outgoing(from)).map((x) => x.id)).toContain(e.id);
    expect((await edgeRepo.outgoing(from, "requires")).map((x) => x.id)).toContain(e.id);
    expect((await edgeRepo.outgoing(from, "relatedTo")).map((x) => x.id)).not.toContain(e.id);
    expect((await edgeRepo.incoming(to)).map((x) => x.id)).toContain(e.id);
  });

  it("constraint ihlali: ratifiye olmayan/rezerve edge type reddedilir", async () => {
    if (!dbAvailable) return skipMessage("EdgeRepository ratified type constraint");
    const e = {
      id: EdgeId(randomUUID()),
      fromId: randomUUID(),
      toId: randomUUID(),
      edgeType: "strategyFor", // rezerve — henüz ratifiye edilmemiş (Content Spec §3.3)
      taxonomyTier: "extended" as const,
    };
    createdEdgeIds.push(e.id);
    await expect(edgeRepo.insert(e)).rejects.toThrow();
  });
});

describe("DrizzlePageRepository", () => {
  async function seedBlock(): Promise<BlockId> {
    const id = BlockId(randomUUID());
    createdBlockIds.push(id);
    await db.insert(block).values({
      id,
      unitOwnerId: randomUUID(),
      domainOwnerId: randomUUID(),
      type: "definition",
      plane: "knowledge",
      subject: "matematik",
      status: "published",
    });
    return id;
  }

  function makePage(): Page {
    const now = new Date();
    return {
      id: PageId(randomUUID()),
      status: "draft",
      scope: "KPSS/tr-TR",
      unitOwnerId: UserId(randomUUID()),
      domainOwnerId: UserId(randomUUID()),
      createdAt: now,
      updatedAt: now,
    };
  }

  it("insert + findById + appendBlock + listBlocks (position sırasına göre)", async () => {
    if (!dbAvailable) return skipMessage("PageRepository composition");
    const p = makePage();
    createdPageIds.push(p.id);
    await pageRepo.insert(p);

    const blockA = await seedBlock();
    const blockB = await seedBlock();
    await pageRepo.appendBlock({ pageId: p.id, blockId: blockB, blockVersion: "1.0.0", position: 1, resolutionMode: "pinned" });
    await pageRepo.appendBlock({ pageId: p.id, blockId: blockA, blockVersion: "1.0.0", position: 0, resolutionMode: "pinned" });

    const found = await pageRepo.findById(p.id);
    expect(found?.status).toBe("draft");

    const blocks = await pageRepo.listBlocks(p.id);
    expect(blocks.map((b) => b.blockId)).toEqual([blockA, blockB]);
  });

  it("linkLearningObjective + listLearningObjectives", async () => {
    if (!dbAvailable) return skipMessage("PageRepository learning objectives");
    const p = makePage();
    createdPageIds.push(p.id);
    await pageRepo.insert(p);

    const loId = LearningObjectiveId(randomUUID());
    // learning_objective concept_id'ye bağımlı olduğundan minimal bir concept seed edilir.
    const conceptId = randomUUID();
    createdConceptIds.push(conceptId);
    await db.insert(concept).values({
      id: conceptId,
      unitOwnerId: randomUUID(),
      domainOwnerId: randomUUID(),
      canonicalName: `Test Kavram ${randomUUID()}`,
      shortDefinition: "Test.",
      subject: "matematik",
      lifecycleStatus: "draft",
    });
    createdLearningObjectiveIds.push(loId);
    await db.insert(learningObjective).values({
      id: loId,
      unitOwnerId: randomUUID(),
      domainOwnerId: randomUUID(),
      actionVerb: "hesaplar",
      conceptId,
      criterion: "Test kriteri.",
    });

    await pageRepo.linkLearningObjective({ pageId: p.id, learningObjectiveId: loId });
    const links = await pageRepo.listLearningObjectives(p.id);
    expect(links).toEqual([{ pageId: p.id, learningObjectiveId: loId }]);
  });
});

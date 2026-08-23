import { randomUUID } from "node:crypto";
import { inArray } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { block, blockFactRef, concept, factNode, factNodeVersion } from "@/db/schema";
import { BlockId, ConceptId, FactNodeId, UserId } from "@/domain/knowledge-engine/shared/ids";
import type { Block, Concept, FactNode } from "@/domain/knowledge-engine/shared/entities";
import { DrizzleBlockRepository } from "../block.repository";
import { DrizzleFactNodeRepository } from "../fact-node.repository";
import { keDbAvailable, skipMessage } from "./ke-test-db";

const repo = new DrizzleFactNodeRepository();
const blockRepo = new DrizzleBlockRepository();
let dbAvailable = false;
const createdConceptIds: string[] = [];
const createdFactNodeIds: string[] = [];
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

function makeConcept(): Concept {
  const now = new Date();
  return {
    id: ConceptId(randomUUID()),
    canonicalName: `Test Kavram ${randomUUID()}`,
    shortDefinition: "Test tanımı.",
    subject: "matematik",
    lifecycleStatus: "draft",
    unitOwnerId: UserId(randomUUID()),
    domainOwnerId: UserId(randomUUID()),
    createdAt: now,
    updatedAt: now,
  };
}

function makeFactNode(conceptId: ConceptId, overrides: Partial<FactNode> = {}): FactNode {
  const now = new Date();
  return {
    id: FactNodeId(randomUUID()),
    conceptId,
    volatilityTier: "stable",
    latestPublishedVersion: null,
    unitOwnerId: UserId(randomUUID()),
    domainOwnerId: UserId(randomUUID()),
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

async function seedConcept(): Promise<Concept> {
  const c = makeConcept();
  createdConceptIds.push(c.id);
  await db.insert(concept).values({
    id: c.id,
    unitOwnerId: c.unitOwnerId,
    domainOwnerId: c.domainOwnerId,
    createdAt: c.createdAt,
    updatedAt: c.updatedAt,
    canonicalName: c.canonicalName,
    shortDefinition: c.shortDefinition,
    subject: c.subject,
    lifecycleStatus: c.lifecycleStatus,
  });
  return c;
}

beforeEach(async () => {
  dbAvailable = await keDbAvailable();
});

afterEach(async () => {
  if (!dbAvailable) return;
  if (createdFactNodeIds.length > 0) {
    await db.delete(blockFactRef).where(inArray(blockFactRef.factNodeId, createdFactNodeIds));
    await db.delete(factNodeVersion).where(inArray(factNodeVersion.factNodeId, createdFactNodeIds));
    await db.delete(factNode).where(inArray(factNode.id, createdFactNodeIds));
    createdFactNodeIds.length = 0;
  }
  if (createdBlockIds.length > 0) {
    await db.delete(block).where(inArray(block.id, createdBlockIds));
    createdBlockIds.length = 0;
  }
  if (createdConceptIds.length > 0) {
    await db.delete(concept).where(inArray(concept.id, createdConceptIds));
    createdConceptIds.length = 0;
  }
});

describe("DrizzleFactNodeRepository", () => {
  it("insert + findById round-trip (canonical_source_ref alanı YOK — B-2 çözümü)", async () => {
    if (!dbAvailable) return skipMessage("FactNodeRepository insert+findById");
    const c = await seedConcept();
    const fn = makeFactNode(c.id);
    createdFactNodeIds.push(fn.id);

    await repo.insert(fn);
    const found = await repo.findById(fn.id);
    expect(found).toMatchObject({ id: fn.id, conceptId: c.id, volatilityTier: "stable" });
    expect(found).not.toHaveProperty("canonicalSourceRef");
  });

  it("findByConceptId", async () => {
    if (!dbAvailable) return skipMessage("FactNodeRepository findByConceptId");
    const c = await seedConcept();
    const fn1 = makeFactNode(c.id);
    const fn2 = makeFactNode(c.id);
    createdFactNodeIds.push(fn1.id, fn2.id);
    await repo.insert(fn1);
    await repo.insert(fn2);

    const found = await repo.findByConceptId(c.id);
    expect(found.map((f) => f.id).sort()).toEqual([fn1.id, fn2.id].sort());
  });

  it("insertVersion + listVersions + findVersion — immutable append-only", async () => {
    if (!dbAvailable) return skipMessage("FactNodeRepository versions");
    const c = await seedConcept();
    const fn = makeFactNode(c.id);
    createdFactNodeIds.push(fn.id);
    await repo.insert(fn);

    await repo.insertVersion({ factNodeId: fn.id, version: "1.0.0", canonicalValue: "İlk kanonik değer.", createdAt: new Date() });
    await repo.insertVersion({ factNodeId: fn.id, version: "1.1.0", canonicalValue: "Genişletilmiş değer.", createdAt: new Date() });

    const versions = await repo.listVersions(fn.id);
    expect(versions.map((v) => v.version)).toEqual(["1.0.0", "1.1.0"]);

    const found = await repo.findVersion(fn.id, "1.0.0");
    expect(found?.canonicalValue).toBe("İlk kanonik değer.");
  });

  it("constraint ihlali: aynı (fact_node_id, version) çifti ikinci kez eklenemez", async () => {
    if (!dbAvailable) return skipMessage("FactNodeRepository version unique constraint");
    const c = await seedConcept();
    const fn = makeFactNode(c.id);
    createdFactNodeIds.push(fn.id);
    await repo.insert(fn);

    await repo.insertVersion({ factNodeId: fn.id, version: "1.0.0", canonicalValue: "A", createdAt: new Date() });
    await expect(
      repo.insertVersion({ factNodeId: fn.id, version: "1.0.0", canonicalValue: "B", createdAt: new Date() }),
    ).rejects.toThrow();
  });

  it("constraint: fact_node_version varken üst fact_node silinemez (Full Red Team Finding 7, restrict)", async () => {
    if (!dbAvailable) return skipMessage("FactNodeRepository version FK restrict");
    const c = await seedConcept();
    const fn = makeFactNode(c.id);
    createdFactNodeIds.push(fn.id);
    await repo.insert(fn);
    await repo.insertVersion({ factNodeId: fn.id, version: "1.0.0", canonicalValue: "A", createdAt: new Date() });

    // Kasıtlı ihlal: sürüm ÖNCE silinmeden üst satırın silinmesi denenir —
    // önceden (`cascade`) bu SESSİZCE başarılı olur ve sürümü de silerdi;
    // artık (`restrict`) reddedilmesi beklenir.
    await expect(db.delete(factNode).where(inArray(factNode.id, [fn.id]))).rejects.toThrow();

    const stillThere = await repo.findVersion(fn.id, "1.0.0");
    expect(stillThere?.canonicalValue).toBe("A");
  });

  it("constraint ihlali: semver olmayan latest_published_version formatı reddedilir", async () => {
    if (!dbAvailable) return skipMessage("FactNodeRepository semver format constraint");
    const c = await seedConcept();
    const fn = makeFactNode(c.id, { latestPublishedVersion: "not-a-semver" });
    createdFactNodeIds.push(fn.id);

    await expect(repo.insert(fn)).rejects.toThrow();
  });

  it("dependentsOf: hiçbir blok referans vermiyorsa boş liste döner (P2-C)", async () => {
    if (!dbAvailable) return skipMessage("FactNodeRepository dependentsOf empty");
    const c = await seedConcept();
    const fn = makeFactNode(c.id);
    createdFactNodeIds.push(fn.id);
    await repo.insert(fn);

    expect(await repo.dependentsOf(fn.id)).toEqual([]);
  });

  it("dependentsOf: block_fact_ref üzerinden BU OLGUYA referans veren blokların ID'lerini döner, fact_node ID'si DEĞİL (P2-C — Sprint 0/2 arayüz kusuru düzeltildi)", async () => {
    if (!dbAvailable) return skipMessage("FactNodeRepository dependentsOf");
    const c = await seedConcept();
    const fn = makeFactNode(c.id);
    createdFactNodeIds.push(fn.id);
    await repo.insert(fn);

    const blockA = makeBlock();
    const blockB = makeBlock({ type: "explanation" });
    createdBlockIds.push(blockA.id, blockB.id);
    await blockRepo.insert(blockA);
    await blockRepo.insert(blockB);
    await blockRepo.linkFactRef({ blockId: blockA.id, factNodeId: fn.id, resolutionMode: "pinned" });
    await blockRepo.linkFactRef({ blockId: blockB.id, factNodeId: fn.id, resolutionMode: "pinned" });

    const dependents = await repo.dependentsOf(fn.id);
    expect(dependents.slice().sort()).toEqual([blockA.id, blockB.id].sort());
  });
});

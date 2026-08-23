import { randomUUID } from "node:crypto";
import { inArray } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { block, blockFactRef, concept, edge, factNode } from "@/db/schema";
import { BlockId, ConceptId, FactNodeId } from "@/domain/knowledge-engine/shared/ids";
import { keDbAvailable, skipMessage } from "@/repositories/knowledge-engine/drizzle/__tests__/ke-test-db";
import { createTestWiring } from "./wiring";

const wiring = createTestWiring();
let dbAvailable = false;
const createdEdgeIds: string[] = [];
const createdBlockIds: string[] = [];
const createdFactNodeIds: string[] = [];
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
  if (createdFactNodeIds.length > 0) {
    await db.delete(blockFactRef).where(inArray(blockFactRef.factNodeId, createdFactNodeIds));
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

describe("DrizzleGraphService", () => {
  it("proposeEdge: geçerli 'requires' kenarı kabul edilir", async () => {
    if (!dbAvailable) return skipMessage("GraphService.proposeEdge valid");
    const a = randomUUID();
    const b = randomUUID();
    const result = await wiring.services.graphService.proposeEdge(
      { fromId: a, toId: b, edgeType: "requires", taxonomyTier: "core" },
      "author",
    );
    expect(result.ok).toBe(true);
    if (result.ok) createdEdgeIds.push(result.edge.id);
  });

  it("proposeEdge: döngü oluşturan 'requires' kenarı reddedilir (M-01)", async () => {
    if (!dbAvailable) return skipMessage("GraphService.proposeEdge cycle");
    const a = randomUUID();
    const b = randomUUID();
    const c = randomUUID();

    const e1 = await wiring.services.graphService.proposeEdge({ fromId: a, toId: b, edgeType: "requires", taxonomyTier: "core" }, "author");
    const e2 = await wiring.services.graphService.proposeEdge({ fromId: b, toId: c, edgeType: "requires", taxonomyTier: "core" }, "author");
    if (e1.ok) createdEdgeIds.push(e1.edge.id);
    if (e2.ok) createdEdgeIds.push(e2.edge.id);

    // c -> a kapatılırsa a->b->c->a döngüsü oluşur.
    const e3 = await wiring.services.graphService.proposeEdge({ fromId: c, toId: a, edgeType: "requires", taxonomyTier: "core" }, "author");
    expect(e3.ok).toBe(false);
    if (!e3.ok) expect(e3.error.reason).toBe("cycle_detected");
  });

  it("proposeEdge: rezerve/ratifiye-olmayan tip reddedilir (M-08, DB CHECK eşlemesi)", async () => {
    if (!dbAvailable) return skipMessage("GraphService.proposeEdge unratified");
    const result = await wiring.services.graphService.proposeEdge(
      { fromId: randomUUID(), toId: randomUUID(), edgeType: "strategyFor", taxonomyTier: "extended" },
      "author",
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.reason).toBe("unratified_edge_type");
  });

  it("learningPath: önkoşullar önce, hedef düğüm en sonda", async () => {
    if (!dbAvailable) return skipMessage("GraphService.learningPath");
    const a = randomUUID();
    const b = randomUUID();
    const c = randomUUID();
    const e1 = await wiring.services.graphService.proposeEdge({ fromId: a, toId: b, edgeType: "requires", taxonomyTier: "core" }, "author");
    const e2 = await wiring.services.graphService.proposeEdge({ fromId: b, toId: c, edgeType: "requires", taxonomyTier: "core" }, "author");
    if (e1.ok) createdEdgeIds.push(e1.edge.id);
    if (e2.ok) createdEdgeIds.push(e2.edge.id);

    const path = await wiring.services.graphService.learningPath(a);
    expect(path).toEqual([c, b, a]);
  });

  it("prerequisitesOf: yalnızca doğrudan 'requires' hedeflerini döner", async () => {
    if (!dbAvailable) return skipMessage("GraphService.prerequisitesOf");
    const a = randomUUID();
    const b = randomUUID();
    const e1 = await wiring.services.graphService.proposeEdge({ fromId: a, toId: b, edgeType: "requires", taxonomyTier: "core" }, "author");
    if (e1.ok) createdEdgeIds.push(e1.edge.id);

    const prereqs = await wiring.services.graphService.prerequisitesOf(BlockId(a));
    expect(prereqs).toEqual([b]);
  });

  it("factFanOut: gerçek DB — block_fact_ref üzerinden bu olguya referans veren blokları döner (P2-C)", async () => {
    if (!dbAvailable) return skipMessage("GraphService.factFanOut");
    const conceptId = ConceptId(randomUUID());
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
    const factNodeId = FactNodeId(randomUUID());
    createdFactNodeIds.push(factNodeId);
    await db.insert(factNode).values({
      id: factNodeId,
      unitOwnerId: randomUUID(),
      domainOwnerId: randomUUID(),
      conceptId,
      volatilityTier: "stable",
      latestPublishedVersion: null,
    });
    const blockId = BlockId(randomUUID());
    createdBlockIds.push(blockId);
    await db.insert(block).values({
      id: blockId,
      unitOwnerId: randomUUID(),
      domainOwnerId: randomUUID(),
      type: "definition",
      plane: "knowledge",
      subject: "matematik",
      status: "draft",
      scope: "KPSS/tr-TR",
      supportsRef: null,
    });
    await db.insert(blockFactRef).values({ blockId, factNodeId, resolutionMode: "pinned" });

    const fanOut = await wiring.services.graphService.factFanOut(factNodeId);
    expect(fanOut).toEqual([blockId]);
  });

  it("factFanOut: hiç referans yoksa boş liste döner", async () => {
    if (!dbAvailable) return skipMessage("GraphService.factFanOut empty");
    expect(await wiring.services.graphService.factFanOut(FactNodeId(randomUUID()))).toEqual([]);
  });
});

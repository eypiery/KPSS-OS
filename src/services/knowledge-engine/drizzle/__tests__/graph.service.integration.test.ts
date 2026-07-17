import { randomUUID } from "node:crypto";
import { inArray } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { edge } from "@/db/schema";
import { BlockId, FactNodeId } from "@/domain/knowledge-engine/shared/ids";
import { keDbAvailable, skipMessage } from "@/repositories/knowledge-engine/drizzle/__tests__/ke-test-db";
import { createTestWiring } from "./wiring";

const wiring = createTestWiring();
let dbAvailable = false;
const createdEdgeIds: string[] = [];

beforeEach(async () => {
  dbAvailable = await keDbAvailable();
});

afterEach(async () => {
  if (!dbAvailable || createdEdgeIds.length === 0) return;
  await db.delete(edge).where(inArray(edge.id, createdEdgeIds));
  createdEdgeIds.length = 0;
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

  it("factFanOut: IMPLEMENTATION BLOCKED — hata fırlatır (bkz. Sprint 2/3 teslim raporları §7)", async () => {
    if (!dbAvailable) return skipMessage("GraphService.factFanOut blocked");
    await expect(wiring.services.graphService.factFanOut(FactNodeId(randomUUID()))).rejects.toThrow(
      /IMPLEMENTATION BLOCKED/,
    );
  });
});

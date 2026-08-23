import { randomUUID } from "node:crypto";
import { inArray } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { edge } from "@/db/schema";
import { keDbAvailable, skipMessage } from "@/repositories/knowledge-engine/drizzle/__tests__/ke-test-db";
import { getFactFanOutCore, getLearningPathCore, getPrerequisitesOfCore, proposeEdgeCore } from "../edges.core";

describe("actions/knowledge-engine/edges (Architecture §7 'edges.*')", () => {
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

  it("Zod: geçersiz taxonomyTier reddedilir", async () => {
    await expect(
      proposeEdgeCore({
        fromId: randomUUID(),
        toId: randomUUID(),
        edgeType: "relatedTo",
        taxonomyTier: "invalid" as never,
        actingAs: "author",
      }),
    ).rejects.toThrow();
  });

  it("ratifiye olmayan edgeType -> unratified_edge_type (M-08, gerçek DB CHECK denetimi)", async () => {
    if (!dbAvailable) return skipMessage("edges action — DB yok");
    const result = await proposeEdgeCore({
      fromId: randomUUID(),
      toId: randomUUID(),
      edgeType: "uydurma_tip",
      taxonomyTier: "core",
      actingAs: "author",
    });
    expect(result).toEqual({ ok: false, error: { reason: "unratified_edge_type" } });
  });

  it("gerçek DB: ratifiye tipte edge oluşturur", async () => {
    if (!dbAvailable) return skipMessage("edges action — DB yok");
    const result = await proposeEdgeCore({
      fromId: randomUUID(),
      toId: randomUUID(),
      edgeType: "relatedTo",
      taxonomyTier: "core",
      actingAs: "author",
    });
    expect(result.ok).toBe(true);
    if (result.ok) createdEdgeIds.push(result.edge.id);
  });

  it("learningPath: kenarı olmayan düğüm için yalnızca kendisini döner", async () => {
    if (!dbAvailable) return skipMessage("edges action — DB yok");
    const path = await getLearningPathCore({ fromId: randomUUID() });
    expect(path).toHaveLength(1);
  });

  it("prerequisitesOf: requires kenarı yoksa boş dizi", async () => {
    if (!dbAvailable) return skipMessage("edges action — DB yok");
    const result = await getPrerequisitesOfCore({ blockId: randomUUID() });
    expect(result).toEqual([]);
  });

  it("factFanOut: gerçek DB — var olmayan/referanssız bir fact node için boş liste döner (P2-C)", async () => {
    if (!dbAvailable) return skipMessage("edges action — DB yok");
    expect(await getFactFanOutCore({ factNodeId: randomUUID() })).toEqual([]);
  });
});

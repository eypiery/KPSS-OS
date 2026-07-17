import { randomUUID } from "node:crypto";
import { inArray } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { concept, factNode, factNodeVersion } from "@/db/schema";
import { keDbAvailable, skipMessage } from "@/repositories/knowledge-engine/drizzle/__tests__/ke-test-db";
import { createFactNodeCore, createFactNodeVersionCore } from "../facts.core";

describe("actions/knowledge-engine/facts (Architecture §7 'facts.*')", () => {
  let dbAvailable = false;
  const createdConceptIds: string[] = [];
  const createdFactNodeIds: string[] = [];

  beforeEach(async () => {
    dbAvailable = await keDbAvailable();
  });

  afterEach(async () => {
    if (!dbAvailable) return;
    if (createdFactNodeIds.length > 0) {
      // Full Red Team Finding 7: `fact_node_version.fact_node_id` artık `restrict`
      // (önceden `cascade`) — sürüm önce silinmezse üst satırın silinmesi reddedilir.
      await db.delete(factNodeVersion).where(inArray(factNodeVersion.factNodeId, createdFactNodeIds));
      await db.delete(factNode).where(inArray(factNode.id, createdFactNodeIds));
      createdFactNodeIds.length = 0;
    }
    if (createdConceptIds.length > 0) {
      await db.delete(concept).where(inArray(concept.id, createdConceptIds));
      createdConceptIds.length = 0;
    }
  });

  async function insertConcept(): Promise<string> {
    const id = randomUUID();
    createdConceptIds.push(id);
    await db.insert(concept).values({
      id,
      unitOwnerId: randomUUID(),
      domainOwnerId: randomUUID(),
      canonicalName: `Test Kavram ${id}`,
      shortDefinition: "Test.",
      subject: "matematik",
      lifecycleStatus: "draft",
    });
    return id;
  }

  it("Zod: geçersiz volatilityTier reddedilir", async () => {
    await expect(
      createFactNodeCore({
        conceptId: randomUUID(),
        volatilityTier: "invalid" as never,
        unitOwnerId: randomUUID(),
        domainOwnerId: randomUUID(),
        actingAs: "author",
      }),
    ).rejects.toThrow();
  });

  it("gerçek DB: yeni Fact Node oluşturur", async () => {
    if (!dbAvailable) return skipMessage("facts action — DB yok");
    const conceptId = await insertConcept();
    const result = await createFactNodeCore({
      conceptId,
      volatilityTier: "stable",
      unitOwnerId: randomUUID(),
      domainOwnerId: randomUUID(),
      actingAs: "author",
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      createdFactNodeIds.push(result.value.id);
      expect(result.value.conceptId).toBe(conceptId);
    }
  });

  it("gerçek DB: Fact Node sürümü oluşturur", async () => {
    if (!dbAvailable) return skipMessage("facts action — DB yok");
    const conceptId = await insertConcept();
    const created = await createFactNodeCore({
      conceptId,
      volatilityTier: "stable",
      unitOwnerId: randomUUID(),
      domainOwnerId: randomUUID(),
      actingAs: "author",
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    createdFactNodeIds.push(created.value.id);

    const version = await createFactNodeVersionCore({
      factNodeId: created.value.id,
      version: "1.0.0",
      canonicalValue: "Ekvator 0° enlemdir.",
      actingAs: "author",
    });
    expect(version.canonicalValue).toBe("Ekvator 0° enlemdir.");
  });
});

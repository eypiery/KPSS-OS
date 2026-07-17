import { randomUUID } from "node:crypto";
import { inArray } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { concept, factNode } from "@/db/schema";
import { ConceptId, FactNodeId, UserId } from "@/domain/knowledge-engine/shared/ids";
import type { Concept, FactNode } from "@/domain/knowledge-engine/shared/entities";
import { DrizzleConceptRepository } from "../concept.repository";
import { DrizzleFactNodeRepository } from "../fact-node.repository";
import { keDbAvailable, skipMessage } from "./ke-test-db";

/**
 * Technical Architecture §5: "repositories accept a transaction handle so
 * a service can wrap multiple repository calls in one transaction ...
 * Repositories never open their own top-level transaction." Bu dosya, iki
 * repository çağrısının TEK bir `db.transaction()` altında atomik
 * davrandığını (ya hepsi ya hiçbiri) doğrular.
 */
const conceptRepo = new DrizzleConceptRepository();
const factNodeRepo = new DrizzleFactNodeRepository();
let dbAvailable = false;
const createdConceptIds: string[] = [];
const createdFactNodeIds: string[] = [];

function makeConcept(): Concept {
  const now = new Date();
  return {
    id: ConceptId(randomUUID()),
    canonicalName: `Test Kavram ${randomUUID()}`,
    shortDefinition: "Test.",
    subject: "matematik",
    lifecycleStatus: "draft",
    unitOwnerId: UserId(randomUUID()),
    domainOwnerId: UserId(randomUUID()),
    createdAt: now,
    updatedAt: now,
  };
}

function makeFactNode(conceptId: ConceptId): FactNode {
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
  };
}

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

describe("Knowledge Engine repository transaction boundary", () => {
  it("başarılı transaction: iki repository çağrısı da kalıcı olur", async () => {
    if (!dbAvailable) return skipMessage("transaction commit");
    const c = makeConcept();
    const fn = makeFactNode(c.id);
    createdConceptIds.push(c.id);
    createdFactNodeIds.push(fn.id);

    await db.transaction(async (tx) => {
      await conceptRepo.insert(c, tx);
      await factNodeRepo.insert(fn, tx);
    });

    expect(await conceptRepo.findById(c.id)).not.toBeNull();
    expect(await factNodeRepo.findById(fn.id)).not.toBeNull();
  });

  it("rollback: ikinci çağrı başarısız olursa BİRİNCİ çağrının etkisi de geri alınır", async () => {
    if (!dbAvailable) return skipMessage("transaction rollback");
    const c = makeConcept();
    createdConceptIds.push(c.id); // afterEach güvenliği için — satır kalıcı olmamalı, no-op silme olur

    await expect(
      db.transaction(async (tx) => {
        await conceptRepo.insert(c, tx);
        // Kasıtlı ihlal: var olmayan concept_id → FK RESTRICT (fact_node_concept_id_concept_id_fk) reddeder.
        await factNodeRepo.insert(makeFactNode(ConceptId(randomUUID())), tx);
      }),
    ).rejects.toThrow();

    // Transaction'ın TAMAMI geri alınmış olmalı — ilk INSERT edilen concept de görünmemeli.
    const found = await conceptRepo.findById(c.id);
    expect(found).toBeNull();
  });

  it("harici tx verilmezse repository paylaşılan bağlantıyı (db) kullanır", async () => {
    if (!dbAvailable) return skipMessage("transaction default executor");
    const c = makeConcept();
    createdConceptIds.push(c.id);

    await conceptRepo.insert(c); // tx parametresi verilmedi
    expect(await conceptRepo.findById(c.id)).not.toBeNull();
  });
});

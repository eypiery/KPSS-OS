import { randomUUID } from "node:crypto";
import { inArray } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { concept, factNode, factNodeVersion } from "@/db/schema";
import { ConceptId, UserId } from "@/domain/knowledge-engine/shared/ids";
import { isOk } from "@/domain/knowledge-engine/shared/result";
import { keDbAvailable, skipMessage } from "@/repositories/knowledge-engine/drizzle/__tests__/ke-test-db";
import { createTestWiring } from "./wiring";

const wiring = createTestWiring();
let dbAvailable = false;
const createdConceptIds: string[] = [];
const createdFactNodeIds: string[] = [];

async function seedConcept(): Promise<ConceptId> {
  const id = ConceptId(randomUUID());
  createdConceptIds.push(id);
  await db.insert(concept).values({
    id,
    unitOwnerId: randomUUID(),
    domainOwnerId: randomUUID(),
    canonicalName: `Test Kavram ${randomUUID()}`,
    shortDefinition: "Test.",
    subject: "matematik",
    lifecycleStatus: "draft",
  });
  return id;
}

beforeEach(async () => {
  dbAvailable = await keDbAvailable();
});

afterEach(async () => {
  if (!dbAvailable) return;
  if (createdFactNodeIds.length > 0) {
    await db.delete(factNodeVersion).where(inArray(factNodeVersion.factNodeId, createdFactNodeIds));
    await db.delete(factNode).where(inArray(factNode.id, createdFactNodeIds));
    createdFactNodeIds.length = 0;
  }
  if (createdConceptIds.length > 0) {
    await db.delete(concept).where(inArray(concept.id, createdConceptIds));
    createdConceptIds.length = 0;
  }
});

describe("DrizzleFactNodeService", () => {
  it("create: NoopDuplicateChecker her zaman geçer, fact_node kalıcı olur", async () => {
    if (!dbAvailable) return skipMessage("FactNodeService.create");
    const conceptId = await seedConcept();
    const result = await wiring.services.factNodeService.create(
      { conceptId, volatilityTier: "stable", unitOwnerId: UserId(randomUUID()), domainOwnerId: UserId(randomUUID()) },
      "author",
    );
    expect(isOk(result)).toBe(true);
    if (isOk(result)) {
      createdFactNodeIds.push(result.value.id);
      const found = await wiring.repos.factNodeRepo.findById(result.value.id);
      expect(found?.conceptId).toBe(conceptId);
    }
  });

  it("createVersion: immutable append-only, MINOR değişiklikte fan-out TETİKLENMEZ", async () => {
    if (!dbAvailable) return skipMessage("FactNodeService.createVersion MINOR");
    const conceptId = await seedConcept();
    const created = await wiring.services.factNodeService.create(
      { conceptId, volatilityTier: "stable", unitOwnerId: UserId(randomUUID()), domainOwnerId: UserId(randomUUID()) },
      "author",
    );
    if (!isOk(created)) throw new Error("beklenmeyen ret");
    createdFactNodeIds.push(created.value.id);

    await wiring.services.factNodeService.createVersion(
      created.value.id,
      { factNodeId: created.value.id, version: "1.0.0", canonicalValue: "İlk değer" },
      "author",
    );
    // MINOR bump — fan-out denemez (yalnızca MAJOR tetikler), bu yüzden hata beklenmez.
    const version = await wiring.services.factNodeService.createVersion(
      created.value.id,
      { factNodeId: created.value.id, version: "1.1.0", canonicalValue: "Genişletilmiş değer" },
      "author",
    );
    expect(version.version).toBe("1.1.0");

    const versions = await wiring.repos.factNodeRepo.listVersions(created.value.id);
    expect(versions.map((v) => v.version)).toEqual(["1.0.0", "1.1.0"]);
  });

  it("createVersion: MAJOR değişiklik fan-out'u DENER, GraphService.factFanOut BLOCKED olduğundan best-effort loglanır ve yine de sürüm oluşur", async () => {
    if (!dbAvailable) return skipMessage("FactNodeService.createVersion MAJOR");
    const conceptId = await seedConcept();
    const created = await wiring.services.factNodeService.create(
      { conceptId, volatilityTier: "stable", unitOwnerId: UserId(randomUUID()), domainOwnerId: UserId(randomUUID()) },
      "author",
    );
    if (!isOk(created)) throw new Error("beklenmeyen ret");
    createdFactNodeIds.push(created.value.id);

    await wiring.services.factNodeService.createVersion(
      created.value.id,
      { factNodeId: created.value.id, version: "1.0.0", canonicalValue: "İlk değer" },
      "author",
    );
    // MAJOR bump (1.x.x -> 2.x.x) — fan-out denenir ve BLOCKED hatasıyla karşılaşır,
    // ancak bu, createVersion'ın kendisini BAŞARISIZ KILMAZ (Architecture §13.3).
    const version = await wiring.services.factNodeService.createVersion(
      created.value.id,
      { factNodeId: created.value.id, version: "2.0.0", canonicalValue: "Düzeltilmiş değer" },
      "author",
    );
    expect(version.version).toBe("2.0.0");
  });
});

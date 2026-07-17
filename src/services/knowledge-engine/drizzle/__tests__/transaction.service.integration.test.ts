import { randomUUID } from "node:crypto";
import { inArray } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { concept, factNode } from "@/db/schema";
import { ConceptId, FactNodeId, UserId } from "@/domain/knowledge-engine/shared/ids";
import { keDbAvailable, skipMessage } from "@/repositories/knowledge-engine/drizzle/__tests__/ke-test-db";
import { createTestWiring } from "./wiring";

/**
 * NOT: Sprint 0'ın 9 frozen servis arayüzünün HİÇBİRİ bir `tx` parametresi
 * kabul etmez (yalnızca repository arayüzleri `tx?: KeTransaction` alır).
 * Bu, servis metotlarının kendi aralarında (ör. iki ayrı servis çağrısını
 * TEK bir dış transaction'da) doğrudan bileştirilemeyeceği anlamına gelir
 * — Architecture §5 transaction sorumluluğunu servis SEVİYESİNE bırakır,
 * ancak frozen arayüzler bunun için bir tutamaç sunmaz (bkz. teslim
 * raporu §7). Bu dosya, servislerin ÜZERİNE kurulduğu repository
 * katmanının transaction sınırını (`db.transaction`) doğrular — servis
 * metotları bugün tek-repository-çağrılı olduğundan (FactNodeService
 * .create tek INSERT, vb.), bu tek transaction ihtiyacı zaten
 * budur; MAJOR fan-out'un KASITLI OLARAK ayrı/best-effort tutulduğu
 * (Architecture §13.3) `fact-node.service.integration.test.ts`te ayrıca
 * doğrulanmıştır.
 */
const wiring = createTestWiring();
let dbAvailable = false;
const createdConceptIds: string[] = [];
const createdFactNodeIds: string[] = [];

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

describe("Knowledge Engine servis katmanının dayandığı repository transaction sınırı", () => {
  it("rollback: servislerin kullandığı repository'ler ortak bir db.transaction() altında atomik davranır", async () => {
    if (!dbAvailable) return skipMessage("service-layer transaction rollback");
    const conceptId = ConceptId(randomUUID());
    createdConceptIds.push(conceptId);

    await expect(
      db.transaction(async (tx) => {
        await wiring.repos.conceptRepo.insert(
          {
            id: conceptId,
            canonicalName: `Test Kavram ${randomUUID()}`,
            shortDefinition: "Test.",
            subject: "matematik",
            lifecycleStatus: "draft",
            unitOwnerId: UserId(randomUUID()),
            domainOwnerId: UserId(randomUUID()),
            createdAt: new Date(),
            updatedAt: new Date(),
          },
          tx,
        );
        // Kasıtlı ihlal: var olmayan concept_id → FK RESTRICT reddeder, transaction geri alınır.
        await wiring.repos.factNodeRepo.insert(
          {
            id: FactNodeId(randomUUID()),
            conceptId: ConceptId(randomUUID()),
            volatilityTier: "stable",
            latestPublishedVersion: null,
            unitOwnerId: UserId(randomUUID()),
            domainOwnerId: UserId(randomUUID()),
            createdAt: new Date(),
            updatedAt: new Date(),
          },
          tx,
        );
      }),
    ).rejects.toThrow();

    const found = await wiring.repos.conceptRepo.findById(conceptId);
    expect(found).toBeNull();
  });
});

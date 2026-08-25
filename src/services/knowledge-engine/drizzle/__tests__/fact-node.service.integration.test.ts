import { randomUUID } from "node:crypto";
import { inArray } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { block, blockFactRef, concept, factNode, factNodeVersion, reviewRecord, staleDependencyQueue } from "@/db/schema";
import type { ReviewRecord } from "@/domain/knowledge-engine/shared/entities";
import { BlockId, ConceptId, FactNodeId, UserId } from "@/domain/knowledge-engine/shared/ids";
import { isErr, isOk } from "@/domain/knowledge-engine/shared/result";
import { keDbAvailable, skipMessage } from "@/repositories/knowledge-engine/drizzle/__tests__/ke-test-db";
import { createTestWiring } from "./wiring";

const wiring = createTestWiring();
let dbAvailable = false;
const createdConceptIds: string[] = [];
const createdFactNodeIds: string[] = [];
const createdBlockIds: string[] = [];
const createdStaleQueueIds: string[] = [];
const createdReviewRecordIds: string[] = [];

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

/** Gerçek dependent Block — `block_fact_ref` ile fact_node'a bağlı, `domainOwnerId` gerçek ve bilinen (kuyruk satırının `ownerId`sini doğrulamak için). */
async function seedDependentBlock(factNodeId: FactNodeId, domainOwnerId: string): Promise<BlockId> {
  const created = await wiring.services.blockService.create(
    {
      type: "definition",
      plane: "knowledge",
      subject: "matematik",
      status: "draft",
      scope: "KPSS/tr-TR",
      supportsRef: null,
      unitOwnerId: UserId(randomUUID()),
      domainOwnerId: UserId(domainOwnerId),
    },
    "author",
  );
  if (!isOk(created)) throw new Error("beklenmeyen ret");
  createdBlockIds.push(created.value.id);
  await wiring.repos.blockRepo.linkFactRef({ blockId: created.value.id, factNodeId, resolutionMode: "pinned" });
  return created.value.id;
}

/** GERÇEK üretim onay yolu (`FactNodeService.approveVersion` — P2-Q'nun var mı denetimi dahil) — hiçbir başarılı fixture için `reviewRepo.append`e DOĞRUDAN çağrı YOKTUR. */
async function realApprove(factNodeId: FactNodeId, version: string, reviewerId: string): Promise<ReviewRecord> {
  const result = await wiring.services.factNodeService.approveVersion(
    { factNodeId, version, reviewerId: UserId(reviewerId) },
    "reviewer",
  );
  if (isErr(result)) {
    throw new Error(`beklenmeyen onay reddi: ${result.error.reason}`);
  }
  if (isOk(result)) {
    createdReviewRecordIds.push(result.value.id);
    return result.value;
  }
  throw new Error("unreachable");
}

beforeEach(async () => {
  dbAvailable = await keDbAvailable();
});

afterEach(async () => {
  if (!dbAvailable) return;
  if (createdStaleQueueIds.length > 0) {
    await db.delete(staleDependencyQueue).where(inArray(staleDependencyQueue.id, createdStaleQueueIds));
    createdStaleQueueIds.length = 0;
  }
  if (createdReviewRecordIds.length > 0) {
    await db.delete(reviewRecord).where(inArray(reviewRecord.id, createdReviewRecordIds));
    createdReviewRecordIds.length = 0;
  }
  if (createdBlockIds.length > 0) {
    // block_fact_ref.fact_node_id -> fact_node RESTRICT — fact_node silinmeden ÖNCE bu satırlar silinmeli.
    await db.delete(blockFactRef).where(inArray(blockFactRef.blockId, createdBlockIds));
    await db.delete(block).where(inArray(block.id, createdBlockIds));
    createdBlockIds.length = 0;
  }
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

  it("createVersion: MAJOR/MINOR bump dahi HİÇBİR fan-out DENEMEZ (P2-P: oluşturma ≠ yayın — kuyruklama artık promoteVersion'da)", async () => {
    if (!dbAvailable) return skipMessage("FactNodeService.createVersion no fan-out at create time");
    const conceptId = await seedConcept();
    const created = await wiring.services.factNodeService.create(
      { conceptId, volatilityTier: "stable", unitOwnerId: UserId(randomUUID()), domainOwnerId: UserId(randomUUID()) },
      "author",
    );
    if (!isOk(created)) throw new Error("beklenmeyen ret");
    createdFactNodeIds.push(created.value.id);
    const ownerId = randomUUID();
    const dependentBlockId = await seedDependentBlock(created.value.id, ownerId);

    await wiring.services.factNodeService.createVersion(
      created.value.id,
      { factNodeId: created.value.id, version: "1.0.0", canonicalValue: "İlk değer" },
      "author",
    );
    const version = await wiring.services.factNodeService.createVersion(
      created.value.id,
      { factNodeId: created.value.id, version: "2.0.0", canonicalValue: "Düzeltilmiş değer" },
      "author",
    );
    expect(version.version).toBe("2.0.0");

    const versions = await wiring.repos.factNodeRepo.listVersions(created.value.id);
    expect(versions.map((v) => v.version)).toEqual(["1.0.0", "2.0.0"]);

    // Bir dependent Block GERÇEKTEN var (fan-out DENENEBİLİRDİ), ama fact_node
    // HİÇ yayınlanmadığından (`latestPublishedVersion` hâlâ null) hiçbir kuyruk
    // satırı YAZILMAMALI — createVersion tek başına bunu asla tetiklemez.
    const [major, minor] = await Promise.all([
      wiring.repos.staleQueueRepo.listByMagnitude("major"),
      wiring.repos.staleQueueRepo.listByMagnitude("minor"),
    ]);
    const target = `block:${dependentBlockId}`;
    expect(major.some((e) => e.target === target)).toBe(false);
    expect(minor.some((e) => e.target === target)).toBe(false);
  });

  /**
   * P2-I → P2-P — UÇTAN UCA kanıt: fan-out ARTIK yalnızca GERÇEK yayın
   * (`promoteVersion`) anında tetiklenir (Content Spec §9.5: kuyruk
   * "hedefin daha yeni bir PUBLISHED sürümü" olduğunda dolar — salt yeni bir
   * ADAY sürüm oluşturulduğunda DEĞİL). Değişim büyüklüğü ÖNCEKİ published
   * sürümden (`expectedCurrentPublishedVersion`) YENİ adaya göre hesaplanır.
   */
  describe("Stale Dependency Queue fan-out — GERÇEK yayın anında (P2-P)", () => {
    it("MAJOR bump: gerçek dependent block için gerçek bir kuyruk satırı YALNIZCA promoteVersion'da yazılır (magnitude=major, slaState=pending)", async () => {
      if (!dbAvailable) return skipMessage("MAJOR fan-out enqueue at publish time");
      const conceptId = await seedConcept();
      const created = await wiring.services.factNodeService.create(
        { conceptId, volatilityTier: "stable", unitOwnerId: UserId(randomUUID()), domainOwnerId: UserId(randomUUID()) },
        "author",
      );
      if (!isOk(created)) throw new Error("beklenmeyen ret");
      createdFactNodeIds.push(created.value.id);
      const reviewerB = randomUUID();

      await wiring.services.factNodeService.createVersion(
        created.value.id,
        { factNodeId: created.value.id, version: "1.0.0", canonicalValue: "İlk değer" },
        "author",
      );
      await realApprove(created.value.id, "1.0.0", reviewerB);
      const firstPublish = await wiring.services.factNodeService.promoteVersion(
        { factNodeId: created.value.id, candidateVersion: "1.0.0", expectedCurrentPublishedVersion: null },
        "reviewer",
      );
      expect(isOk(firstPublish)).toBe(true); // İLK yayın — henüz bağımlı yok, kuyruk boş kalmalı (önceki published sürüm yok).

      const ownerId = randomUUID();
      const dependentBlockId = await seedDependentBlock(created.value.id, ownerId);

      await wiring.services.factNodeService.createVersion(
        created.value.id,
        { factNodeId: created.value.id, version: "2.0.0", canonicalValue: "Düzeltilmiş değer" },
        "author",
      );
      // Aday HENÜZ onaylı değilken/yayınlanmamışken hiçbir kuyruk satırı OLMAMALI.
      const beforePublish = await wiring.repos.staleQueueRepo.listByMagnitude("major");
      expect(beforePublish.some((e) => e.target === `block:${dependentBlockId}`)).toBe(false);

      await realApprove(created.value.id, "2.0.0", reviewerB);
      const secondPublish = await wiring.services.factNodeService.promoteVersion(
        { factNodeId: created.value.id, candidateVersion: "2.0.0", expectedCurrentPublishedVersion: "1.0.0" },
        "reviewer",
      );
      expect(isOk(secondPublish)).toBe(true); // BU GERÇEK yayın fan-out'u tetikler.

      const queueEntries = await wiring.repos.staleQueueRepo.listByMagnitude("major");
      const entry = queueEntries.find((e) => e.target === `block:${dependentBlockId}`);
      expect(entry).toBeDefined();
      createdStaleQueueIds.push(entry!.id);
      expect(entry).toMatchObject({
        refSource: `fact_node:${created.value.id}`,
        target: `block:${dependentBlockId}`,
        pinnedVersion: "1.0.0",
        latestVersion: "2.0.0",
        changeMagnitude: "major",
        ownerId,
        slaState: "pending",
      });
    });

    it("MINOR bump: gerçek dependent block için de kuyruk satırı YALNIZCA promoteVersion'da yazılır (magnitude=minor, slaState=recommended — SLA'ya tabi DEĞİL)", async () => {
      if (!dbAvailable) return skipMessage("MINOR fan-out enqueue at publish time");
      const conceptId = await seedConcept();
      const created = await wiring.services.factNodeService.create(
        { conceptId, volatilityTier: "stable", unitOwnerId: UserId(randomUUID()), domainOwnerId: UserId(randomUUID()) },
        "author",
      );
      if (!isOk(created)) throw new Error("beklenmeyen ret");
      createdFactNodeIds.push(created.value.id);
      const reviewerB = randomUUID();

      await wiring.services.factNodeService.createVersion(
        created.value.id,
        { factNodeId: created.value.id, version: "1.0.0", canonicalValue: "İlk değer" },
        "author",
      );
      await realApprove(created.value.id, "1.0.0", reviewerB);
      await wiring.services.factNodeService.promoteVersion(
        { factNodeId: created.value.id, candidateVersion: "1.0.0", expectedCurrentPublishedVersion: null },
        "reviewer",
      );

      const ownerId = randomUUID();
      const dependentBlockId = await seedDependentBlock(created.value.id, ownerId);

      await wiring.services.factNodeService.createVersion(
        created.value.id,
        { factNodeId: created.value.id, version: "1.1.0", canonicalValue: "Genişletilmiş değer" },
        "author",
      );
      await realApprove(created.value.id, "1.1.0", reviewerB);
      const promoted = await wiring.services.factNodeService.promoteVersion(
        { factNodeId: created.value.id, candidateVersion: "1.1.0", expectedCurrentPublishedVersion: "1.0.0" },
        "reviewer",
      );
      expect(isOk(promoted)).toBe(true);

      const queueEntries = await wiring.repos.staleQueueRepo.listByMagnitude("minor");
      const entry = queueEntries.find((e) => e.target === `block:${dependentBlockId}`);
      expect(entry).toBeDefined();
      createdStaleQueueIds.push(entry!.id);
      expect(entry).toMatchObject({
        pinnedVersion: "1.0.0",
        latestVersion: "1.1.0",
        changeMagnitude: "minor",
        ownerId,
        slaState: "recommended",
      });
    });

    it("PATCH bump: HİÇBİR kuyruk satırı yazılmaz (§9.5: 'Otomatik adopte edilebilir... onay gerektirmez' — onay gerektirmeyen bir iş kuyruğu satırı YOK)", async () => {
      if (!dbAvailable) return skipMessage("PATCH no enqueue at publish time");
      const conceptId = await seedConcept();
      const created = await wiring.services.factNodeService.create(
        { conceptId, volatilityTier: "stable", unitOwnerId: UserId(randomUUID()), domainOwnerId: UserId(randomUUID()) },
        "author",
      );
      if (!isOk(created)) throw new Error("beklenmeyen ret");
      createdFactNodeIds.push(created.value.id);
      const reviewerB = randomUUID();

      await wiring.services.factNodeService.createVersion(
        created.value.id,
        { factNodeId: created.value.id, version: "1.0.0", canonicalValue: "İlk değer" },
        "author",
      );
      await realApprove(created.value.id, "1.0.0", reviewerB);
      await wiring.services.factNodeService.promoteVersion(
        { factNodeId: created.value.id, candidateVersion: "1.0.0", expectedCurrentPublishedVersion: null },
        "reviewer",
      );

      const dependentBlockId = await seedDependentBlock(created.value.id, randomUUID());

      await wiring.services.factNodeService.createVersion(
        created.value.id,
        { factNodeId: created.value.id, version: "1.0.1", canonicalValue: "Yazım düzeltmesi" },
        "author",
      );
      await realApprove(created.value.id, "1.0.1", reviewerB);
      const promoted = await wiring.services.factNodeService.promoteVersion(
        { factNodeId: created.value.id, candidateVersion: "1.0.1", expectedCurrentPublishedVersion: "1.0.0" },
        "reviewer",
      );
      expect(isOk(promoted)).toBe(true);

      const [major, minor] = await Promise.all([
        wiring.repos.staleQueueRepo.listByMagnitude("major"),
        wiring.repos.staleQueueRepo.listByMagnitude("minor"),
      ]);
      const target = `block:${dependentBlockId}`;
      expect(major.some((e) => e.target === target)).toBe(false);
      expect(minor.some((e) => e.target === target)).toBe(false);
    });

    it("İLK yayın (expectedCurrentPublishedVersion=null): bağımlı olsa BİLE fan-out YOK (bayatlayacak önceki published sürüm yok)", async () => {
      if (!dbAvailable) return skipMessage("first publication never enqueues");
      const conceptId = await seedConcept();
      const created = await wiring.services.factNodeService.create(
        { conceptId, volatilityTier: "stable", unitOwnerId: UserId(randomUUID()), domainOwnerId: UserId(randomUUID()) },
        "author",
      );
      if (!isOk(created)) throw new Error("beklenmeyen ret");
      createdFactNodeIds.push(created.value.id);
      const dependentBlockId = await seedDependentBlock(created.value.id, randomUUID());

      await wiring.services.factNodeService.createVersion(
        created.value.id,
        { factNodeId: created.value.id, version: "1.0.0", canonicalValue: "İlk değer" },
        "author",
      );
      await realApprove(created.value.id, "1.0.0", randomUUID());
      const promoted = await wiring.services.factNodeService.promoteVersion(
        { factNodeId: created.value.id, candidateVersion: "1.0.0", expectedCurrentPublishedVersion: null },
        "reviewer",
      );
      expect(isOk(promoted)).toBe(true);

      const [major, minor] = await Promise.all([
        wiring.repos.staleQueueRepo.listByMagnitude("major"),
        wiring.repos.staleQueueRepo.listByMagnitude("minor"),
      ]);
      const target = `block:${dependentBlockId}`;
      expect(major.some((e) => e.target === target)).toBe(false);
      expect(minor.some((e) => e.target === target)).toBe(false);
    });
  });
});

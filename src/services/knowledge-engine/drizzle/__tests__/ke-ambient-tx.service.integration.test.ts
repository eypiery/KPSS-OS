import { randomUUID } from "node:crypto";
import { eq, inArray, sql } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { concept, edge, factNode, factNodeVersion, reviewRecord } from "@/db/schema";
import type { Concept, ReviewRecord } from "@/domain/knowledge-engine/shared/entities";
import { ConceptId, FactNodeId, UserId } from "@/domain/knowledge-engine/shared/ids";
import { isErr, isOk } from "@/domain/knowledge-engine/shared/result";
import type { LogFields, Logger } from "@/lib/knowledge-engine/logger";
import { keDbAvailable, skipMessage } from "@/repositories/knowledge-engine/drizzle/__tests__/ke-test-db";
import { currentAmbientKeTx, resolveExecutor } from "@/repositories/knowledge-engine/drizzle/executor";
import { runKeOp } from "@/repositories/knowledge-engine/drizzle/ke-op";
import { pgErrorCode } from "../errors";
import { DrizzleFactNodeService } from "../fact-node.service";
import { DrizzleGraphService } from "../graph.service";
import { createTestWiring } from "./wiring";

/**
 * W5-D1a — ambient KE transaction, GERÇEK PostgreSQL'e karşı.
 *
 * Kanıtlanan sözleşme (Wave 5 brief, W5-D1a "Tests"):
 * 1. runKeOp içinde, hiçbiri `tx` geçmeyen iç içe servis çağrıları
 *    (servis → servis → repository) aynı transaction'ı görür ve birlikte
 *    geri alınır / commit edilir;
 * 2. yutulan bir fan-out hatası (promoteVersion) pointer CAS'ını geri ALMAZ;
 *    `proposeEdge`in CHECK ihlali de dış transaction'ı iptal etmez;
 * 3. eşzamanlı çağrılar arasında ALS sızıntısı yoktur.
 * Ambient olmadan (runKeOp dışında) davranış birebir aynıdır.
 */

const wiring = createTestWiring();
let dbAvailable = false;
const createdConceptIds: string[] = [];
const createdFactNodeIds: string[] = [];
const createdReviewRecordIds: string[] = [];
const createdEdgeIds: string[] = [];

class Rollback extends Error {
  constructor() {
    super("kasıtlı rollback");
  }
}

/** Mesajları yakalayan logger — yutulan fan-out hatasının gerçekten oluştuğunu doğrulamak için. */
class CapturingLogger implements Logger {
  readonly errors: { message: string; fields?: LogFields }[] = [];
  debug(): void {}
  info(): void {}
  warn(): void {}
  error(message: string, fields?: LogFields): void {
    this.errors.push({ message, fields });
  }
  child(): Logger {
    return this;
  }
}

/**
 * Fan-out'u, transaction'ı gerçekten "aborted" durumuna sokan bir SQL
 * hatasıyla (division_by_zero, 22012) başarısız kılar. `resolveExecutor()`
 * ambient yoldan çözülür — tıpkı gerçek repository'ler gibi.
 */
class FailingFanOutGraphService extends DrizzleGraphService {
  override async factFanOut(): Promise<readonly never[]> {
    await resolveExecutor().execute(sql`select 1 / 0`);
    return [];
  }
}

function newConcept(): Concept {
  const id = ConceptId(randomUUID());
  createdConceptIds.push(id);
  return {
    id,
    canonicalName: `Ambient Kavram ${randomUUID()}`,
    shortDefinition: "Test.",
    subject: "matematik",
    lifecycleStatus: "draft",
    unitOwnerId: UserId(randomUUID()),
    domainOwnerId: UserId(randomUUID()),
    createdAt: new Date(),
    updatedAt: new Date(),
  };
}

async function committedConcept(id: string): Promise<boolean> {
  const rows = await db.select({ id: concept.id }).from(concept).where(eq(concept.id, id));
  return rows.length === 1;
}

async function committedFactNode(id: string): Promise<{ latestPublishedVersion: string | null } | null> {
  const rows = await db
    .select({ latestPublishedVersion: factNode.latestPublishedVersion })
    .from(factNode)
    .where(eq(factNode.id, id));
  return rows[0] ?? null;
}

async function realApprove(factNodeId: FactNodeId, version: string, reviewerId: string): Promise<ReviewRecord> {
  const result = await wiring.services.factNodeService.approveVersion(
    { factNodeId, version, reviewerId: UserId(reviewerId) },
    "reviewer",
  );
  if (!isOk(result)) throw new Error(`beklenmeyen onay reddi: ${isErr(result) ? result.error.reason : "?"}`);
  createdReviewRecordIds.push(result.value.id);
  return result.value;
}

/** v1.0.0 yayında, v2.0.0 onaylı (MAJOR) bir fact_node hazırlar — fan-out'u tetikleyecek tanıtıma hazır. */
async function seedFactNodeReadyForMajorPromotion(): Promise<FactNodeId> {
  const c = newConcept();
  await wiring.repos.conceptRepo.insert(c);
  const created = await wiring.services.factNodeService.create(
    { conceptId: c.id, volatilityTier: "stable", unitOwnerId: UserId(randomUUID()), domainOwnerId: UserId(randomUUID()) },
    "author",
  );
  if (!isOk(created)) throw new Error("beklenmeyen ret");
  const id = created.value.id;
  createdFactNodeIds.push(id);
  const reviewer = randomUUID();
  await wiring.services.factNodeService.createVersion(id, { factNodeId: id, version: "1.0.0", canonicalValue: "v1" }, "author");
  await realApprove(id, "1.0.0", reviewer);
  const first = await wiring.services.factNodeService.promoteVersion(
    { factNodeId: id, candidateVersion: "1.0.0", expectedCurrentPublishedVersion: null },
    "reviewer",
  );
  if (!isOk(first)) throw new Error("ilk yayın başarısız");
  await wiring.services.factNodeService.createVersion(id, { factNodeId: id, version: "2.0.0", canonicalValue: "v2" }, "author");
  await realApprove(id, "2.0.0", reviewer);
  return id;
}

function factNodeServiceWithFailingFanOut(logger: Logger): DrizzleFactNodeService {
  const { repos, services, duplicateChecker } = wiring;
  return new DrizzleFactNodeService(
    repos.factNodeRepo,
    repos.blockRepo,
    repos.staleQueueRepo,
    new FailingFanOutGraphService(repos.edgeRepo, repos.factNodeRepo, logger),
    duplicateChecker,
    services.reviewService,
    logger,
  );
}

beforeEach(async () => {
  dbAvailable = await keDbAvailable();
});

afterEach(async () => {
  if (!dbAvailable) return;
  if (createdEdgeIds.length > 0) {
    await db.delete(edge).where(inArray(edge.id, createdEdgeIds));
    createdEdgeIds.length = 0;
  }
  if (createdReviewRecordIds.length > 0) {
    await db.delete(reviewRecord).where(inArray(reviewRecord.id, createdReviewRecordIds));
    createdReviewRecordIds.length = 0;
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

describe("W5-D1a ambient KE transaction — iç içe servis çağrıları", () => {
  it("tx geçmeyen servis → servis → repository çağrıları aynı transaction'ı görür; rollback hepsini geri alır", async () => {
    if (!dbAvailable) return skipMessage("ambient tx nested services rollback");
    const c = newConcept();
    let factNodeId: string | undefined;

    await expect(
      runKeOp(async () => {
        await wiring.repos.conceptRepo.insert(c); // tx YOK → ambient
        // fact_node.concept_id → concept FK: concept yalnızca AYNI transaction'da görünür.
        const created = await wiring.services.factNodeService.create(
          { conceptId: c.id, volatilityTier: "stable", unitOwnerId: UserId(randomUUID()), domainOwnerId: UserId(randomUUID()) },
          "author",
        );
        if (!isOk(created)) throw new Error("beklenmeyen ret");
        factNodeId = created.value.id;
        createdFactNodeIds.push(factNodeId);
        await wiring.services.factNodeService.createVersion(
          created.value.id,
          { factNodeId: created.value.id, version: "1.0.0", canonicalValue: "v1" },
          "author",
        );
        // FactNodeService.approveVersion → ReviewService.approveFactNodeVersion → ReviewRepository:
        // iki servis katmanı, hiçbiri tx geçmez.
        const approved = await wiring.services.factNodeService.approveVersion(
          { factNodeId: created.value.id, version: "1.0.0", reviewerId: UserId(randomUUID()) },
          "reviewer",
        );
        expect(isOk(approved)).toBe(true);
        expect(await wiring.repos.conceptRepo.findById(c.id)).not.toBeNull();

        // Ambient'in DIŞINDAKİ paylaşılan havuz bağlantısı commit edilmemiş satırı GÖRMEZ.
        const outside = await db.select({ id: concept.id }).from(concept).where(eq(concept.id, c.id));
        expect(outside).toHaveLength(0);
        throw new Rollback();
      }),
    ).rejects.toBeInstanceOf(Rollback);

    expect(await committedConcept(c.id)).toBe(false);
    expect(await committedFactNode(factNodeId!)).toBeNull();
    const reviews = await db
      .select({ id: reviewRecord.id })
      .from(reviewRecord)
      .where(eq(reviewRecord.contentRef, `fact_node:${factNodeId}`));
    expect(reviews).toHaveLength(0);
  });

  it("başarılı op tüm iç içe yazımları tek seferde commit eder", async () => {
    if (!dbAvailable) return skipMessage("ambient tx nested services commit");
    const c = newConcept();
    const factNodeId = await runKeOp(async () => {
      await wiring.repos.conceptRepo.insert(c);
      const created = await wiring.services.factNodeService.create(
        { conceptId: c.id, volatilityTier: "stable", unitOwnerId: UserId(randomUUID()), domainOwnerId: UserId(randomUUID()) },
        "author",
      );
      if (!isOk(created)) throw new Error("beklenmeyen ret");
      createdFactNodeIds.push(created.value.id);
      return created.value.id;
    });
    expect(await committedConcept(c.id)).toBe(true);
    expect(await committedFactNode(factNodeId)).toEqual({ latestPublishedVersion: null });
  });
});

describe("W5-D1a savepoint — yutulan hatalar dış transaction'ı iptal etmez", () => {
  it("kontrol: savepoint OLMADAN yutulan bir SQL hatası transaction'ı iptal eder (25P02) ve commit'i bozar", async () => {
    if (!dbAvailable) return skipMessage("ambient tx control: aborted transaction");
    const c = newConcept();
    let caught: unknown;
    await runKeOp(async () => {
      await wiring.repos.conceptRepo.insert(c);
      await resolveExecutor()
        .execute(sql`select 1 / 0`)
        .catch(() => undefined); // yutuldu — ama PostgreSQL transaction'ı artık aborted
      try {
        await wiring.repos.conceptRepo.findById(c.id);
      } catch (error) {
        caught = error;
      }
    }).catch(() => undefined);
    expect(pgErrorCode(caught)).toBe("25P02");
    expect(await committedConcept(c.id)).toBe(false);
  });

  it("promoteVersion: runKeOp içinde fan-out başarısız olsa da pointer CAS commit edilir", async () => {
    if (!dbAvailable) return skipMessage("ambient tx promoteVersion swallowed fan-out");
    const id = await seedFactNodeReadyForMajorPromotion();
    const logger = new CapturingLogger();
    const service = factNodeServiceWithFailingFanOut(logger);

    const result = await runKeOp(() =>
      service.promoteVersion({ factNodeId: id, candidateVersion: "2.0.0", expectedCurrentPublishedVersion: "1.0.0" }, "reviewer"),
    );

    expect(isOk(result)).toBe(true);
    if (isOk(result)) expect(result.value.latestPublishedVersion).toBe("2.0.0");
    expect(logger.errors).toHaveLength(1);
    expect(logger.errors[0]!.fields).toMatchObject({ factNodeId: id, magnitude: "major" });
    expect(await committedFactNode(id)).toEqual({ latestPublishedVersion: "2.0.0" });
  });

  it("promoteVersion: ambient OLMADAN (bugünkü yol) fan-out hatası yine yutulur ve pointer ilerler — davranış aynı", async () => {
    if (!dbAvailable) return skipMessage("promoteVersion swallowed fan-out without ambient");
    const id = await seedFactNodeReadyForMajorPromotion();
    const logger = new CapturingLogger();
    const service = factNodeServiceWithFailingFanOut(logger);

    const result = await service.promoteVersion(
      { factNodeId: id, candidateVersion: "2.0.0", expectedCurrentPublishedVersion: "1.0.0" },
      "reviewer",
    );

    expect(isOk(result)).toBe(true);
    expect(logger.errors).toHaveLength(1);
    expect(await committedFactNode(id)).toEqual({ latestPublishedVersion: "2.0.0" });
  });

  it("proposeEdge: runKeOp içinde CHECK ihlali reddedilir, aynı op'taki sonraki yazım commit edilir", async () => {
    if (!dbAvailable) return skipMessage("ambient tx proposeEdge check violation");
    const { rejected, accepted } = await runKeOp(async () => {
      const rejected = await wiring.services.graphService.proposeEdge(
        { fromId: randomUUID(), toId: randomUUID(), edgeType: "strategyFor", taxonomyTier: "extended" },
        "author",
      );
      const accepted = await wiring.services.graphService.proposeEdge(
        { fromId: randomUUID(), toId: randomUUID(), edgeType: "requires", taxonomyTier: "core" },
        "author",
      );
      return { rejected, accepted };
    });

    expect(rejected).toEqual({ ok: false, error: { reason: "unratified_edge_type" } });
    expect(accepted.ok).toBe(true);
    if (!accepted.ok) return;
    createdEdgeIds.push(accepted.edge.id);
    const rows = await db.select({ id: edge.id }).from(edge).where(eq(edge.id, accepted.edge.id));
    expect(rows).toHaveLength(1);
  });
});

describe("W5-D1a ALS — eşzamanlı çağrılar arasında sızıntı yok", () => {
  it("6 eşzamanlı op: her biri kendi tx'ini görür; tek numaralılar geri alınır, çiftler commit edilir", async () => {
    if (!dbAvailable) return skipMessage("ambient tx concurrency isolation");
    const concepts = Array.from({ length: 6 }, () => newConcept());

    const outcomes = await Promise.allSettled(
      concepts.map((c, i) =>
        runKeOp(async (tx) => {
          await wiring.repos.conceptRepo.insert(c);
          await new Promise((resolve) => setTimeout(resolve, ((i * 5) % 7) + 1));
          expect(currentAmbientKeTx()).toBe(tx);
          // Kendi yazımı görünür; geri alınacak (tek numaralı) op'ların hiç commit
          // edilmeyen satırları başka bir tx'ten ASLA görünmez. (Çift numaralılar
          // read committed altında commit ettikten sonra görünebilir — bu doğru.)
          for (const [j, other] of concepts.entries()) {
            const seen = await wiring.repos.conceptRepo.findById(other.id);
            if (j === i) expect(seen).not.toBeNull();
            else if (j % 2 === 1) expect(seen).toBeNull();
          }
          if (i % 2 === 1) throw new Rollback();
          return tx;
        }),
      ),
    );

    const txs = outcomes.flatMap((o) => (o.status === "fulfilled" ? [o.value] : []));
    expect(txs).toHaveLength(3);
    expect(new Set(txs).size).toBe(3);
    for (const [i, o] of outcomes.entries()) {
      if (i % 2 === 1) {
        expect(o.status).toBe("rejected");
        if (o.status === "rejected") expect(o.reason).toBeInstanceOf(Rollback);
      } else {
        expect(o.status).toBe("fulfilled");
      }
    }
    for (const [i, c] of concepts.entries()) {
      expect(await committedConcept(c.id)).toBe(i % 2 === 0);
    }
    expect(currentAmbientKeTx()).toBeUndefined();
    expect(resolveExecutor()).toBe(db);
  });
});

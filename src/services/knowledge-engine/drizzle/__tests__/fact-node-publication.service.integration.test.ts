import { randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { concept, factNode, factNodeVersion, reviewRecord } from "@/db/schema";
import type { ReviewRecord } from "@/domain/knowledge-engine/shared/entities";
import { ConceptId, FactNodeId, UserId } from "@/domain/knowledge-engine/shared/ids";
import { isErr, isOk } from "@/domain/knowledge-engine/shared/result";
import { keDbAvailable, skipMessage } from "@/repositories/knowledge-engine/drizzle/__tests__/ke-test-db";
import { DrizzleGroundingSetAssembler } from "../ai/grounding";
import { createTestWiring } from "./wiring";

/**
 * P2-P — `FactNodeService.promoteVersion` uçtan uca kanıt: gerçek
 * `ReviewService.approveFactNodeVersion` (dört-göz YOK, FN-A) + gerçek
 * `FactNodeRepository.promoteExactVersionIfCurrent` (CAS, `null` destekli).
 * Hiçbir başarılı fixture için `reviewRepo.append`e DOĞRUDAN çağrı YOKTUR.
 */
const wiring = createTestWiring();
const grounding = new DrizzleGroundingSetAssembler(
  wiring.repos.factNodeRepo,
  wiring.repos.conceptRepo,
  wiring.repos.learningObjectiveRepo,
  wiring.logger,
);

describe("DrizzleFactNodeService.promoteVersion (P2-P)", () => {
  let dbAvailable = false;
  const createdConceptIds: string[] = [];
  const createdFactNodeIds: string[] = [];
  const createdReviewRecordIds: string[] = [];

  beforeEach(async () => {
    dbAvailable = await keDbAvailable();
  });

  afterEach(async () => {
    if (!dbAvailable) return;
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

  async function seedConcept(): Promise<ConceptId> {
    const id = ConceptId(randomUUID());
    createdConceptIds.push(id);
    await db.insert(concept).values({
      id,
      unitOwnerId: randomUUID(),
      domainOwnerId: randomUUID(),
      canonicalName: `Test Kavram ${id}`,
      shortDefinition: "Test.",
      subject: "matematik",
      lifecycleStatus: "published",
    });
    return id;
  }

  /** Hiç yayınlanmamış, hiç sürümü olmayan FactNode. */
  async function seedFactNode(conceptId: ConceptId): Promise<FactNodeId> {
    const created = await wiring.services.factNodeService.create(
      { conceptId, volatilityTier: "stable", unitOwnerId: UserId(randomUUID()), domainOwnerId: UserId(randomUUID()) },
      "author",
    );
    if (!isOk(created)) throw new Error("beklenmeyen ret");
    createdFactNodeIds.push(created.value.id);
    return created.value.id;
  }

  async function addVersion(factNodeId: FactNodeId, version: string, canonicalValue = `Değer ${version}`): Promise<void> {
    await wiring.services.factNodeService.createVersion(factNodeId, { factNodeId, version, canonicalValue }, "author");
  }

  /** P2-Q: `FactNodeService.approveVersion` üzerinden — var mı denetimi dahil GERÇEK üretim yolu. */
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

  it("A) İLK YAYIN (NULL->V1): onay öncesi grounding reddeder, gerçek onay+tanıtımdan SONRA groundable", async () => {
    if (!dbAvailable) return skipMessage("first publication NULL->V1");
    const conceptId = await seedConcept();
    const factNodeId = await seedFactNode(conceptId);
    await addVersion(factNodeId, "1.0.0");

    const beforeGrounding = await grounding.assemble({
      targetLearningObjectiveIds: [],
      conceptIds: [],
      factNodeIds: [factNodeId],
      targetBlockType: "definition",
      subject: "matematik",
    });
    expect(beforeGrounding).toEqual({ ok: false, error: "INSUFFICIENT_INPUT" });

    const reviewerB = randomUUID();
    await realApprove(factNodeId, "1.0.0", reviewerB);

    const promoted = await wiring.services.factNodeService.promoteVersion(
      { factNodeId, candidateVersion: "1.0.0", expectedCurrentPublishedVersion: null },
      "reviewer",
    );
    expect(isOk(promoted)).toBe(true);
    if (isOk(promoted)) expect(promoted.value.latestPublishedVersion).toBe("1.0.0");

    const persisted = await wiring.repos.factNodeRepo.findById(factNodeId);
    expect(persisted?.latestPublishedVersion).toBe("1.0.0");

    const afterGrounding = await grounding.assemble({
      targetLearningObjectiveIds: [],
      conceptIds: [],
      factNodeIds: [factNodeId],
      targetBlockType: "definition",
      subject: "matematik",
    });
    expect(afterGrounding.ok).toBe(true);
    if (afterGrounding.ok) expect(afterGrounding.value.factNodes[0]?.latestPublishedVersion).toBe("1.0.0");
  });

  it("B) GÜNCELLEME (V1->V2): V2 onaysızken tanıtım FAIL (not_approved), pointer V1'de kalır; gerçek onaydan SONRA V2'ye ilerler ve groundable olur", async () => {
    if (!dbAvailable) return skipMessage("update V1->V2");
    const conceptId = await seedConcept();
    const factNodeId = await seedFactNode(conceptId);
    await addVersion(factNodeId, "1.0.0");
    const reviewerB = randomUUID();
    await realApprove(factNodeId, "1.0.0", reviewerB);
    await wiring.services.factNodeService.promoteVersion(
      { factNodeId, candidateVersion: "1.0.0", expectedCurrentPublishedVersion: null },
      "reviewer",
    );

    await addVersion(factNodeId, "2.0.0");

    const rejected = await wiring.services.factNodeService.promoteVersion(
      { factNodeId, candidateVersion: "2.0.0", expectedCurrentPublishedVersion: "1.0.0" },
      "reviewer",
    );
    expect(isErr(rejected)).toBe(true);
    if (isErr(rejected)) expect(rejected.error.reason).toBe("not_approved");
    expect((await wiring.repos.factNodeRepo.findById(factNodeId))?.latestPublishedVersion).toBe("1.0.0");

    // Onay öncesi grounding HÂLÂ (yalnızca) V1'i görür.
    const stillV1 = await grounding.assemble({
      targetLearningObjectiveIds: [],
      conceptIds: [],
      factNodeIds: [factNodeId],
      targetBlockType: "definition",
      subject: "matematik",
    });
    expect(stillV1.ok).toBe(true);
    if (stillV1.ok) expect(stillV1.value.factNodes[0]?.latestPublishedVersion).toBe("1.0.0");

    await realApprove(factNodeId, "2.0.0", reviewerB);
    const promoted = await wiring.services.factNodeService.promoteVersion(
      { factNodeId, candidateVersion: "2.0.0", expectedCurrentPublishedVersion: "1.0.0" },
      "reviewer",
    );
    expect(isOk(promoted)).toBe(true);
    expect((await wiring.repos.factNodeRepo.findById(factNodeId))?.latestPublishedVersion).toBe("2.0.0");

    const nowV2 = await grounding.assemble({
      targetLearningObjectiveIds: [],
      conceptIds: [],
      factNodeIds: [factNodeId],
      targetBlockType: "definition",
      subject: "matematik",
    });
    expect(nowV2.ok).toBe(true);
    if (nowV2.ok) expect(nowV2.value.factNodes[0]?.latestPublishedVersion).toBe("2.0.0");
  });

  it("C) V1 ONAYI V2'YE SIZMAZ: yalnızca V1 onaylı, V2 tanıtımı FAIL (not_approved), pointer V1'de KALIR", async () => {
    if (!dbAvailable) return skipMessage("V1 approval does not leak to V2");
    const conceptId = await seedConcept();
    const factNodeId = await seedFactNode(conceptId);
    await addVersion(factNodeId, "1.0.0");
    const reviewerB = randomUUID();
    await realApprove(factNodeId, "1.0.0", reviewerB);
    await wiring.services.factNodeService.promoteVersion(
      { factNodeId, candidateVersion: "1.0.0", expectedCurrentPublishedVersion: null },
      "reviewer",
    );
    await addVersion(factNodeId, "2.0.0");
    // BİLEREK V2 için onay YOK — yalnızca V1 onaylı.

    const rejected = await wiring.services.factNodeService.promoteVersion(
      { factNodeId, candidateVersion: "2.0.0", expectedCurrentPublishedVersion: "1.0.0" },
      "reviewer",
    );
    expect(isErr(rejected)).toBe(true);
    if (isErr(rejected)) expect(rejected.error.reason).toBe("not_approved");
    expect((await wiring.repos.factNodeRepo.findById(factNodeId))?.latestPublishedVersion).toBe("1.0.0");
  });

  it("D) EŞZAMANLI V2/V3 TANITIMI: yalnızca BİRİ CAS'ı kazanır, kaybeden stale_state alır, pointer TAM kazananın adayıdır", async () => {
    if (!dbAvailable) return skipMessage("concurrent V2/V3 promotion CAS");
    const conceptId = await seedConcept();
    const factNodeId = await seedFactNode(conceptId);
    await addVersion(factNodeId, "1.0.0");
    const reviewerB = randomUUID();
    await realApprove(factNodeId, "1.0.0", reviewerB);
    await wiring.services.factNodeService.promoteVersion(
      { factNodeId, candidateVersion: "1.0.0", expectedCurrentPublishedVersion: null },
      "reviewer",
    );

    await addVersion(factNodeId, "2.0.0");
    await addVersion(factNodeId, "3.0.0");
    const reviewerC = randomUUID();
    await realApprove(factNodeId, "2.0.0", reviewerB);
    await realApprove(factNodeId, "3.0.0", reviewerC);

    const [resultV2, resultV3] = await Promise.all([
      wiring.services.factNodeService.promoteVersion(
        { factNodeId, candidateVersion: "2.0.0", expectedCurrentPublishedVersion: "1.0.0" },
        "reviewer",
      ),
      wiring.services.factNodeService.promoteVersion(
        { factNodeId, candidateVersion: "3.0.0", expectedCurrentPublishedVersion: "1.0.0" },
        "reviewer",
      ),
    ]);

    const results = [resultV2, resultV3];
    expect(results.filter(isOk)).toHaveLength(1);
    const losses = results.filter(isErr);
    expect(losses).toHaveLength(1);
    if (isErr(losses[0]!)) expect(losses[0]!.error.reason).toBe("stale_state");

    const persisted = await wiring.repos.factNodeRepo.findById(factNodeId);
    const winnerVersion = isOk(resultV2) ? "2.0.0" : "3.0.0";
    expect(persisted?.latestPublishedVersion).toBe(winnerVersion);
  });

  it("E) POINTER ZATEN BAYAT: beklenen V1 ama gerçek pointer ZATEN V2 — stale_state, otomatik retry YOK", async () => {
    if (!dbAvailable) return skipMessage("stale expected pointer");
    const conceptId = await seedConcept();
    const factNodeId = await seedFactNode(conceptId);
    await addVersion(factNodeId, "1.0.0");
    const reviewerB = randomUUID();
    await realApprove(factNodeId, "1.0.0", reviewerB);
    await wiring.services.factNodeService.promoteVersion(
      { factNodeId, candidateVersion: "1.0.0", expectedCurrentPublishedVersion: null },
      "reviewer",
    );
    await addVersion(factNodeId, "2.0.0");
    await realApprove(factNodeId, "2.0.0", reviewerB);
    await wiring.services.factNodeService.promoteVersion(
      { factNodeId, candidateVersion: "2.0.0", expectedCurrentPublishedVersion: "1.0.0" },
      "reviewer",
    );

    await addVersion(factNodeId, "3.0.0");
    await realApprove(factNodeId, "3.0.0", reviewerB);
    const staleAttempt = await wiring.services.factNodeService.promoteVersion(
      { factNodeId, candidateVersion: "3.0.0", expectedCurrentPublishedVersion: "1.0.0" },
      "reviewer",
    );
    expect(isErr(staleAttempt)).toBe(true);
    if (isErr(staleAttempt)) expect(staleAttempt.error.reason).toBe("stale_state");

    expect((await wiring.repos.factNodeRepo.findById(factNodeId))?.latestPublishedVersion).toBe("2.0.0");
  });

  it("F) ADAY KESİNLİĞİ: V3 sonradan yaratılıp onaylansa bile TAM V2 hedeflenir, ASLA V3 DEĞİL", async () => {
    if (!dbAvailable) return skipMessage("exact candidate targeting, not newer V3");
    const conceptId = await seedConcept();
    const factNodeId = await seedFactNode(conceptId);
    await addVersion(factNodeId, "1.0.0");
    const reviewerB = randomUUID();
    await realApprove(factNodeId, "1.0.0", reviewerB);
    await wiring.services.factNodeService.promoteVersion(
      { factNodeId, candidateVersion: "1.0.0", expectedCurrentPublishedVersion: null },
      "reviewer",
    );

    await addVersion(factNodeId, "2.0.0");
    await realApprove(factNodeId, "2.0.0", reviewerB);
    // V3, V2'nin uygunluğu KURULDUKTAN SONRA yaratılır VE onaylanır.
    await addVersion(factNodeId, "3.0.0");
    await realApprove(factNodeId, "3.0.0", reviewerB);

    const promoted = await wiring.services.factNodeService.promoteVersion(
      { factNodeId, candidateVersion: "2.0.0", expectedCurrentPublishedVersion: "1.0.0" },
      "reviewer",
    );
    expect(isOk(promoted)).toBe(true);
    expect((await wiring.repos.factNodeRepo.findById(factNodeId))?.latestPublishedVersion).toBe("2.0.0"); // ASLA "3.0.0" DEĞİL
  });

  it("G) VAR OLMAYAN fact_node: fact_node_not_found, hiçbir mutasyon yok", async () => {
    if (!dbAvailable) return skipMessage("fact_node_not_found");
    const result = await wiring.services.factNodeService.promoteVersion(
      { factNodeId: FactNodeId(randomUUID()), candidateVersion: "1.0.0", expectedCurrentPublishedVersion: null },
      "reviewer",
    );
    expect(isErr(result)).toBe(true);
    if (isErr(result)) expect(result.error.reason).toBe("fact_node_not_found");
  });

  it("H) VAR OLMAYAN aday sürüm: candidate_version_not_found, pointer DOKUNULMAZ", async () => {
    if (!dbAvailable) return skipMessage("candidate_version_not_found");
    const conceptId = await seedConcept();
    const factNodeId = await seedFactNode(conceptId);
    await addVersion(factNodeId, "1.0.0");

    const result = await wiring.services.factNodeService.promoteVersion(
      { factNodeId, candidateVersion: "9.9.9", expectedCurrentPublishedVersion: null },
      "reviewer",
    );
    expect(isErr(result)).toBe(true);
    if (isErr(result)) expect(result.error.reason).toBe("candidate_version_not_found");
    expect((await wiring.repos.factNodeRepo.findById(factNodeId))?.latestPublishedVersion).toBeNull();
  });

  /**
   * P2-Q (final backend sweep) — "öksüz onay" bulgusu: `ReviewService.
   * approveFactNodeVersion`in kendisi (polimorfik, entite-bağımsız) hiçbir
   * varlık denetimi yapmaz; bu üç test `FactNodeService.approveVersion`in
   * (üretim-erişilebilir yol, bkz. `facts.core.ts`) TAM FactNode + TAM
   * aday sürüm var mı denetimini KANITLAR — hem reddedilen durumlarda
   * SIFIR `review_record` yazıldığını, hem geçerli durumda TAM BİR gerçek
   * kayıt yazıldığını.
   */
  describe("I) onay bütünlüğü — öksüz kanıt reddi (P2-Q)", () => {
    it("var olmayan FactNode için onay REDDEDİLİR, hiçbir review_record yazılmaz", async () => {
      if (!dbAvailable) return skipMessage("orphan approval: nonexistent fact_node");
      const nonexistentFactNodeId = FactNodeId(randomUUID());
      const result = await wiring.services.factNodeService.approveVersion(
        { factNodeId: nonexistentFactNodeId, version: "9.9.9", reviewerId: UserId(randomUUID()) },
        "reviewer",
      );
      expect(isErr(result)).toBe(true);
      if (isErr(result)) expect(result.error.reason).toBe("fact_node_not_found");

      const rows = await db
        .select({ id: reviewRecord.id })
        .from(reviewRecord)
        .where(eq(reviewRecord.contentRef, `fact_node:${nonexistentFactNodeId}`));
      expect(rows).toHaveLength(0);
    });

    it("var olan FactNode + var olmayan sürüm için onay REDDEDİLİR, hiçbir review_record yazılmaz", async () => {
      if (!dbAvailable) return skipMessage("orphan approval: nonexistent version");
      const conceptId = await seedConcept();
      const factNodeId = await seedFactNode(conceptId);
      await addVersion(factNodeId, "1.0.0");

      const result = await wiring.services.factNodeService.approveVersion(
        { factNodeId, version: "9.9.9", reviewerId: UserId(randomUUID()) },
        "reviewer",
      );
      expect(isErr(result)).toBe(true);
      if (isErr(result)) expect(result.error.reason).toBe("candidate_version_not_found");

      const rows = await db
        .select({ id: reviewRecord.id })
        .from(reviewRecord)
        .where(eq(reviewRecord.contentRef, `fact_node:${factNodeId}`));
      expect(rows).toHaveLength(0);
    });

    it("var olan TAM FactNode + TAM sürüm + geçerli reviewer için onay BAŞARILI, TEK gerçek review_record yazılır", async () => {
      if (!dbAvailable) return skipMessage("orphan approval: valid exact approval");
      const conceptId = await seedConcept();
      const factNodeId = await seedFactNode(conceptId);
      await addVersion(factNodeId, "1.0.0");

      const result = await wiring.services.factNodeService.approveVersion(
        { factNodeId, version: "1.0.0", reviewerId: UserId(randomUUID()) },
        "reviewer",
      );
      expect(isOk(result)).toBe(true);
      if (isOk(result)) {
        createdReviewRecordIds.push(result.value.id);
        expect(result.value.contentRef).toBe(`fact_node:${factNodeId}`);
        expect(result.value.contentVersion).toBe("1.0.0");
        expect(result.value.outcome).toBe("approve");
      }

      const rows = await db
        .select({ id: reviewRecord.id })
        .from(reviewRecord)
        .where(eq(reviewRecord.contentRef, `fact_node:${factNodeId}`));
      expect(rows).toHaveLength(1);
    });
  });
});

import { randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { block, blockConcept, blockLearningObjective, blockVersion, concept, edge, learningObjective, reviewRecord, validationResult } from "@/db/schema";
import { BlockId, ConceptId, EdgeId, LearningObjectiveId, UserId } from "@/domain/knowledge-engine/shared/ids";
import { isOk } from "@/domain/knowledge-engine/shared/result";
import { keDbAvailable, skipMessage } from "@/repositories/knowledge-engine/drizzle/__tests__/ke-test-db";
import { formatEntityRef } from "../entity-ref";
import { createTestWiring } from "./wiring";

/**
 * P2-O.1 — `EG · F8`/`EG · F10`'un yargı katmanının ED-10 ile AYNI gerçek
 * `hasHumanEditorialApproval` kanıtını okuduğunu kanıtlar (P2-O audit
 * bulgusu: F8 koşulsuz `false` idi, §6.1'in "Mandatory ⇒ makine
 * deterministik PASS/FAIL verebilmeli" şartını ihlal ediyordu). Gerçek
 * `ReviewService.submitOutcome` kullanılır — hiçbir başarılı fixture için
 * `reviewRepo.append`e DOĞRUDAN çağrı YOKTUR.
 */
const wiring = createTestWiring();

describe("EG · F8 / EG · F10 — gerçek insan-editoryal kanıt (P2-O.1)", () => {
  let dbAvailable = false;
  const createdBlockIds: string[] = [];
  const createdReviewRecordIds: string[] = [];
  const createdValidationResultEntityRefs: string[] = [];
  const createdConceptIds: string[] = [];
  const createdLoIds: string[] = [];
  const createdEdgeIds: string[] = [];

  beforeEach(async () => {
    dbAvailable = await keDbAvailable();
  });

  afterEach(async () => {
    if (!dbAvailable) return;
    if (createdValidationResultEntityRefs.length > 0) {
      await db.delete(validationResult).where(inArray(validationResult.entityRef, createdValidationResultEntityRefs));
      createdValidationResultEntityRefs.length = 0;
    }
    if (createdReviewRecordIds.length > 0) {
      await db.delete(reviewRecord).where(inArray(reviewRecord.id, createdReviewRecordIds));
      createdReviewRecordIds.length = 0;
    }
    if (createdEdgeIds.length > 0) {
      await db.delete(edge).where(inArray(edge.id, createdEdgeIds));
      createdEdgeIds.length = 0;
    }
    if (createdBlockIds.length > 0) {
      await db.delete(blockLearningObjective).where(inArray(blockLearningObjective.blockId, createdBlockIds));
      await db.delete(blockConcept).where(inArray(blockConcept.blockId, createdBlockIds));
      await db.delete(blockVersion).where(inArray(blockVersion.blockId, createdBlockIds));
      await db.delete(block).where(inArray(block.id, createdBlockIds));
      createdBlockIds.length = 0;
    }
    if (createdLoIds.length > 0) {
      await db.delete(learningObjective).where(inArray(learningObjective.id, createdLoIds));
      createdLoIds.length = 0;
    }
    if (createdConceptIds.length > 0) {
      await db.delete(concept).where(inArray(concept.id, createdConceptIds));
      createdConceptIds.length = 0;
    }
  });

  /** published Block (V1) + yayınlanmamış aday sürüm V2 (yazarı `authorId`). */
  async function seedPublishedBlockWithCandidate(authorId: string, overrides: { type?: string } = {}): Promise<BlockId> {
    const blockId = BlockId(randomUUID());
    createdBlockIds.push(blockId);
    await wiring.repos.blockRepo.insert({
      id: blockId,
      type: overrides.type ?? "definition",
      plane: "knowledge",
      subject: "matematik",
      status: "approved",
      scope: "KPSS/tr-TR",
      latestPublishedVersion: null,
      supportsRef: null,
      unitOwnerId: UserId(randomUUID()),
      domainOwnerId: UserId(randomUUID()),
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    await wiring.repos.blockRepo.insertVersion({
      blockId,
      version: "1.0.0",
      body: { text: "Eski yayınlanmış içerik" },
      createdAt: new Date(),
      createdBy: UserId(randomUUID()),
    });
    const published = await wiring.services.lifecycleService.transition(
      formatEntityRef("block", blockId),
      "approved",
      "published",
      "reviewer",
    );
    if (!isOk(published)) throw new Error("beklenmeyen ret");
    await wiring.repos.blockRepo.insertVersion({
      blockId,
      version: "2.0.0",
      body: { text: "Yeni aday içerik" },
      createdAt: new Date(),
      createdBy: UserId(authorId),
    });
    return blockId;
  }

  async function realApprove(entityRef: string, version: string, reviewerId: string) {
    const result = await wiring.services.reviewService.submitOutcome(
      {
        contentRef: entityRef,
        contentVersion: version,
        reviewerId: UserId(reviewerId),
        outcome: "approve",
        violatedCodes: [],
        ruleVersions: "test-1",
      },
      "reviewer",
    );
    if (isOk(result)) createdReviewRecordIds.push(result.value.id);
    return result;
  }

  describe("EG · F8 (VAL-7008)", () => {
    it("onay öncesi: runForVersion(B,'2.0.0','update') VAL-7008 İÇERİR", async () => {
      if (!dbAvailable) return skipMessage("F8 before approval");
      const authorA = randomUUID();
      const blockId = await seedPublishedBlockWithCandidate(authorA);
      const entityRef = formatEntityRef("block", blockId);
      createdValidationResultEntityRefs.push(entityRef);

      const result = await wiring.services.validationService.runForVersion(entityRef, "2.0.0", "update");
      expect(result.violations.some((v) => v.code === "VAL-7008")).toBe(true);
    });

    it("FARKLI reviewer GERÇEKTEN onaylayınca VAL-7008 ARTIK YOK", async () => {
      if (!dbAvailable) return skipMessage("F8 after real approval");
      const authorA = randomUUID();
      const reviewerB = randomUUID();
      const blockId = await seedPublishedBlockWithCandidate(authorA);
      const entityRef = formatEntityRef("block", blockId);
      createdValidationResultEntityRefs.push(entityRef);

      const approved = await realApprove(entityRef, "2.0.0", reviewerB);
      expect(isOk(approved)).toBe(true);

      const result = await wiring.services.validationService.runForVersion(entityRef, "2.0.0", "update");
      expect(result.violations.some((v) => v.code === "VAL-7008")).toBe(false);
    });

    it("V1'in onayı V2'YE SIZMAZ: V1 onaylı, V2 onaysızken VAL-7008 HÂLÂ VAR", async () => {
      if (!dbAvailable) return skipMessage("F8 approval does not leak across versions");
      const authorA = randomUUID();
      const reviewerB = randomUUID();
      const blockId = await seedPublishedBlockWithCandidate(authorA);
      const entityRef = formatEntityRef("block", blockId);
      createdValidationResultEntityRefs.push(entityRef);

      const approved = await realApprove(entityRef, "1.0.0", reviewerB);
      expect(isOk(approved)).toBe(true);

      const result = await wiring.services.validationService.runForVersion(entityRef, "2.0.0", "update");
      expect(result.violations.some((v) => v.code === "VAL-7008")).toBe(true);
    });

    it("AYNI YAZAR onay DENEMESİ kayıt yazmaz, VAL-7008 HÂLÂ VAR", async () => {
      if (!dbAvailable) return skipMessage("F8 same-author rejection");
      const authorA = randomUUID();
      const blockId = await seedPublishedBlockWithCandidate(authorA);
      const entityRef = formatEntityRef("block", blockId);
      createdValidationResultEntityRefs.push(entityRef);

      const rejected = await wiring.services.reviewService.submitOutcome(
        { contentRef: entityRef, contentVersion: "2.0.0", reviewerId: UserId(authorA), outcome: "approve", violatedCodes: [], ruleVersions: "test-1" },
        "reviewer",
      );
      expect(isOk(rejected)).toBe(false);

      const rows = await db.select({ id: reviewRecord.id }).from(reviewRecord).where(eq(reviewRecord.contentRef, entityRef));
      expect(rows).toHaveLength(0);

      const result = await wiring.services.validationService.runForVersion(entityRef, "2.0.0", "update");
      expect(result.violations.some((v) => v.code === "VAL-7008")).toBe(true);
    });
  });

  describe("EG · F10 (VAL-7010)", () => {
    it("common_mistake tipi: DEĞİŞMEDİ — onay OLMADAN BİLE VAL-7010 hiç YOK", async () => {
      if (!dbAvailable) return skipMessage("F10 common_mistake deterministic exemption unchanged");
      const authorA = randomUUID();
      const blockId = await seedPublishedBlockWithCandidate(authorA, { type: "common_mistake" });
      const entityRef = formatEntityRef("block", blockId);
      createdValidationResultEntityRefs.push(entityRef);

      const result = await wiring.services.validationService.runForVersion(entityRef, "2.0.0", "update");
      expect(result.violations.some((v) => v.code === "VAL-7010")).toBe(false);
    });

    it("common_mistake DIŞI tip: onay öncesi VAL-7010 VAR", async () => {
      if (!dbAvailable) return skipMessage("F10 before approval (non-common_mistake)");
      const authorA = randomUUID();
      const blockId = await seedPublishedBlockWithCandidate(authorA);
      const entityRef = formatEntityRef("block", blockId);
      createdValidationResultEntityRefs.push(entityRef);

      const result = await wiring.services.validationService.runForVersion(entityRef, "2.0.0", "update");
      expect(result.violations.some((v) => v.code === "VAL-7010")).toBe(true);
    });

    it("common_mistake DIŞI tip: FARKLI reviewer GERÇEKTEN onaylayınca VAL-7010 ARTIK YOK", async () => {
      if (!dbAvailable) return skipMessage("F10 after real approval (non-common_mistake)");
      const authorA = randomUUID();
      const reviewerB = randomUUID();
      const blockId = await seedPublishedBlockWithCandidate(authorA);
      const entityRef = formatEntityRef("block", blockId);
      createdValidationResultEntityRefs.push(entityRef);

      const approved = await realApprove(entityRef, "2.0.0", reviewerB);
      expect(isOk(approved)).toBe(true);

      const result = await wiring.services.validationService.runForVersion(entityRef, "2.0.0", "update");
      expect(result.violations.some((v) => v.code === "VAL-7010")).toBe(false);
    });

    it("V1'in onayı V2'YE SIZMAZ: V1 onaylı, V2 onaysızken VAL-7010 HÂLÂ VAR", async () => {
      if (!dbAvailable) return skipMessage("F10 approval does not leak across versions");
      const authorA = randomUUID();
      const reviewerB = randomUUID();
      const blockId = await seedPublishedBlockWithCandidate(authorA);
      const entityRef = formatEntityRef("block", blockId);
      createdValidationResultEntityRefs.push(entityRef);

      const approved = await realApprove(entityRef, "1.0.0", reviewerB);
      expect(isOk(approved)).toBe(true);

      const result = await wiring.services.validationService.runForVersion(entityRef, "2.0.0", "update");
      expect(result.violations.some((v) => v.code === "VAL-7010")).toBe(true);
    });
  });

  describe("EX-1 gerçekçi fixture doğrulaması (P2-O'nun durduğu nokta)", () => {
    /** M-02/M-04/P-01'i temizleyen tam bağlı fixture — P2-O test A ile AYNI desen. */
    async function linkFullGraph(blockId: BlockId): Promise<void> {
      const conceptId = randomUUID();
      createdConceptIds.push(conceptId);
      await db.insert(concept).values({
        id: conceptId,
        unitOwnerId: randomUUID(),
        domainOwnerId: randomUUID(),
        canonicalName: `P2-O.1 Test Kavram ${conceptId}`,
        shortDefinition: "Test.",
        subject: "matematik",
        lifecycleStatus: "draft",
      });
      const loId = randomUUID();
      createdLoIds.push(loId);
      await db.insert(learningObjective).values({
        id: loId,
        unitOwnerId: randomUUID(),
        domainOwnerId: randomUUID(),
        actionVerb: "hesaplar",
        conceptId,
        criterion: "Test kriteri.",
      });
      await wiring.repos.blockRepo.linkConcept({ blockId, conceptId: ConceptId(conceptId) });
      await wiring.repos.blockRepo.linkLearningObjective({ blockId, learningObjectiveId: LearningObjectiveId(loId) });

      const edgeTargetId = BlockId(randomUUID());
      createdBlockIds.push(edgeTargetId);
      await wiring.repos.blockRepo.insert({
        id: edgeTargetId,
        type: "definition",
        plane: "knowledge",
        subject: "matematik",
        status: "draft",
        scope: "KPSS/tr-TR",
        latestPublishedVersion: null,
        supportsRef: null,
        unitOwnerId: UserId(randomUUID()),
        domainOwnerId: UserId(randomUUID()),
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      const edgeId = EdgeId(randomUUID());
      createdEdgeIds.push(edgeId);
      await wiring.repos.edgeRepo.insert({ id: edgeId, fromId: blockId, toId: edgeTargetId, edgeType: "relatedTo", taxonomyTier: "core" });
    }

    it("tam bağlı fixture + gerçek farklı-reviewer onayı: F8/F10 artık EX-1'i BLOKE ETMEZ; kalan her ihlal sınıflandırılır", async () => {
      if (!dbAvailable) return skipMessage("EX-1 realistic fixture after F8/F10 evidence wiring");
      const authorA = randomUUID();
      const reviewerB = randomUUID();
      const blockId = await seedPublishedBlockWithCandidate(authorA);
      await linkFullGraph(blockId);
      const entityRef = formatEntityRef("block", blockId);
      createdValidationResultEntityRefs.push(entityRef);

      const approved = await realApprove(entityRef, "2.0.0", reviewerB);
      expect(isOk(approved)).toBe(true);

      const result = await wiring.services.validationService.runForVersion(entityRef, "2.0.0", "update");

      // F8/F10 ARTIK gerçek kanıtla temizlendi — EX-1'i bloke eden KALICI/manuel
      // bir kural DEĞİLLER.
      expect(result.violations.some((v) => v.code === "VAL-7008")).toBe(false);
      expect(result.violations.some((v) => v.code === "VAL-7010")).toBe(false);

      const mandatoryViolations = result.violations.filter((v) => v.category === "mandatory");
      // Bu satır BİLEREK "expect 0" DEĞİLDİR: amaç kalan HER mandatory ihlali
      // GÖRÜNÜR kılmak (Section 13 — "her kalan blocker sınıflandırılır, sessizce
      // başka bir kural DEĞİŞTİRİLMEZ"). Konsola dökülür, otomatik yeşil
      // sayılmaz.
      console.log(
        "KALAN MANDATORY İHLALLER (F8/F10 hariç):",
        JSON.stringify(mandatoryViolations.map((v) => ({ code: v.code, level: v.level, locus: v.locus }))),
      );
      console.log("NOT_EVALUATED:", JSON.stringify(result.notEvaluated));
    });
  });
});

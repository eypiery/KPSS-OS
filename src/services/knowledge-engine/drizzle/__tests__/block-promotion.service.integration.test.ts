import { randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { block, blockConcept, blockLearningObjective, blockVersion, concept, edge, learningObjective, reviewRecord, validationResult } from "@/db/schema";
import { BlockId, ConceptId, EdgeId, LearningObjectiveId, UserId } from "@/domain/knowledge-engine/shared/ids";
import { isErr, isOk } from "@/domain/knowledge-engine/shared/result";
import { keDbAvailable, skipMessage } from "@/repositories/knowledge-engine/drizzle/__tests__/ke-test-db";
import { formatEntityRef } from "../entity-ref";
import { createTestWiring } from "./wiring";

/**
 * P2-O — `BlockService.promoteUpdateVersion` uçtan uca kanıt. Gerçek
 * `ValidationPipeline` + gerçek `ReviewService.submitOutcome` (P2-M.1'in
 * artık üretim-erişilebilir onay yazarı) kullanılır — hiçbir başarılı
 * fixture için `reviewRepo.append`e DOĞRUDAN çağrı YOKTUR.
 *
 * BULGU (P2-O devam oturumu) — EX-1 (dolayısıyla `MACHINE_ENFORCEABLE_
 * PROMOTION_CRITERIA`) bu sistemde HİÇBİR Block için, HİÇBİR fixture
 * kalitesinde ASLA geçemez: `EG · F8` (`eg-rules.ts`, VAL-7008,
 * L7_EDITORIAL, mandatory) KOŞULSUZ `outcome(false)` döner — istisnasız,
 * girdiden bağımsız (F10'un `common_mistake` istisnasının AKSİNE). `EX-1`in
 * `hasMandatoryViolation` denetimi (`review.service.ts`) TÜM mandatory
 * ihlalleri kural ailesine BAKMAKSIZIN sayar (EX-4/EX-7'nin `EDITORIAL_
 * DOD_SOURCE_CODES`/`CONTENT_CONSISTENCY_SOURCE_CODES` ile SINIRLI
 * kapsamının AKSİNE) — bu yüzden F8 tek başına EX-1'i KALICI OLARAK
 * bloke eder. Kullanıcı onayıyla (P2-O devam oturumu) bu KEŞFEDİLEN,
 * P2-O'dan ÖNCE var olan (P2-H.4'ten beri değişmemiş) davranış SESSİZCE
 * gizlenmez/etrafından dolaşılmaz: A/B senaryoları "gerçek başarı" yerine
 * "sistem yalnızca yapısal-kalıcı EX-1'den doğru biçimde REDDEDER, başka
 * hiçbir kontrolden DEĞİL" kanıtına dönüştürülmüştür. F/G/H'nin ASIL
 * kanıtlamak istediği özellik (CAS'ın TAM adayı hedeflemesi, eşzamanlı
 * yarışta TEK kazanan, deprecation yarışında güvenli davranış) SERVİS
 * katmanından BAĞIMSIZ, `BlockRepository.promoteExactVersionIfCurrent`
 * PRİMİTİFİNİN KENDİSİNE ait olduğundan bu üçü DOĞRUDAN repository
 * seviyesinde kanıtlanır (servis her zaman EX-1'de reddederdi, CAS'a hiç
 * ulaşmadan — bu da GERÇEK yarışı hiç sınamazdı). I, kurulum adımı için
 * AYNI kanıtlanmış repository primitive'ini kullanır (servisin hiçbir
 * zaman başarılı olamayacağı bir "önceki başarılı tanıtım" adımına
 * ihtiyaç duymadan bayat-pointer durumunu üretir).
 */
const wiring = createTestWiring();

describe("DrizzleBlockService.promoteUpdateVersion (P2-O)", () => {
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

  /** published Block (V1) — çağıran isterse `type` override edebilir (test E: deterministik ED-8 ihlali için "prerequisite"). */
  async function seedPublishedBlock(overrides: { type?: string } = {}): Promise<BlockId> {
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
    return blockId;
  }

  async function addCandidateVersion(blockId: BlockId, version: string, authorId: string): Promise<void> {
    await wiring.repos.blockRepo.insertVersion({
      blockId,
      version,
      body: { text: `Aday içerik ${version}` },
      createdAt: new Date(),
      createdBy: UserId(authorId),
    });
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

  /**
   * M-02 (VAL-5002, ≥1 tiplenmiş kenar), M-04 (VAL-3002, ≥1 Concept bağı),
   * P-01 (VAL-6001, ≥1 Learning Objective bağı) — hepsi FİXABLE, EX-1'in
   * KALICI parçası (F8/F10) DEĞİL. Bu yardımcı bu üçünü TEMİZLER, böylece
   * "en iyi durumda" testleri (A/B) blockingCriteria'yı TAM `["EX-1"]`e
   * indirger (EX-7/genel EX-1 gürültüsü olmadan).
   */
  async function linkFullGraph(blockId: BlockId): Promise<void> {
    const conceptId = randomUUID();
    createdConceptIds.push(conceptId);
    await db.insert(concept).values({
      id: conceptId,
      unitOwnerId: randomUUID(),
      domainOwnerId: randomUUID(),
      canonicalName: `P2-O Test Kavram ${conceptId}`,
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

  it("A) EN İYİ DURUMDA BİLE EX-1 (EG·F8) TANITIMI ENGELLER: tam bağlı fixture + gerçek farklı-reviewer onayı → blockingCriteria TAM [EX-1], pointer V1'de KALIR", async () => {
    if (!dbAvailable) return skipMessage("EX-1/F8 permanent block on a fully-linked, fully-approved fixture");
    const authorA = randomUUID();
    const reviewerB = randomUUID();
    const blockId = await seedPublishedBlock();
    await linkFullGraph(blockId);
    const entityRef = formatEntityRef("block", blockId);
    createdValidationResultEntityRefs.push(entityRef);
    await addCandidateVersion(blockId, "2.0.0", authorA);

    const approved = await realApprove(entityRef, "2.0.0", reviewerB);
    expect(isOk(approved)).toBe(true);

    const result = await wiring.services.blockService.promoteUpdateVersion(
      { blockId, candidateVersion: "2.0.0", expectedCurrentPublishedVersion: "1.0.0" },
      "reviewer",
    );
    expect(isErr(result)).toBe(true);
    if (isErr(result)) {
      expect(result.error.reason).toBe("not_eligible");
      // LO+Concept+edge bağları M-02/M-04/P-01'i temizler, gerçek farklı-reviewer
      // onayı EX-4/EX-5'i temizler — geriye KALAN TEK engel yapısal-kalıcı EX-1'dir.
      expect(result.error.blockingCriteria).toContain("EX-1");
      expect(result.error.blockingCriteria).not.toContain("EX-4");
      expect(result.error.blockingCriteria).not.toContain("EX-5");
      expect(result.error.blockingCriteria).not.toContain("EX-7");
      expect(result.error.blockingCriteria).toHaveLength(1);
    }

    const persisted = await wiring.repos.blockRepo.findById(blockId);
    expect(persisted?.latestPublishedVersion).toBe("1.0.0"); // asla ilerlemedi

    const freshEvidence = await wiring.repos.validationResultRepo.findLatestForEntityVersion(entityRef, "2.0.0");
    expect(freshEvidence).not.toBeNull(); // ön-uçuş GEÇTİ, gerçek doğrulama GERÇEKTEN çalıştı
  });

  it("B) EX-2/3/6 ÇIKMAZI REGRESYONU (ZORUNLU): gate.failedCriteria EX-2/3/6'yı (VE yapısal-kalıcı EX-1'i) içerir, ama blockingCriteria EX-2/3/6'yı FİLTRELER — ret SADECE EX-1'den", async () => {
    if (!dbAvailable) return skipMessage("EX-2/3/6 deadlock regression filter");
    const authorA = randomUUID();
    const reviewerB = randomUUID();
    const blockId = await seedPublishedBlock();
    await linkFullGraph(blockId);
    const entityRef = formatEntityRef("block", blockId);
    createdValidationResultEntityRefs.push(entityRef);
    await addCandidateVersion(blockId, "2.0.0", authorA);

    const approved = await realApprove(entityRef, "2.0.0", reviewerB);
    expect(isOk(approved)).toBe(true);

    // Doğrudan kanıt: genel kapı hâlâ FAIL (EX-1 KALICI + EX-2/3/6 alt-sistem yok),
    // ama EX-4/5/7 hiçbiri değil.
    const gate = await wiring.services.reviewService.assertExitForVersion(entityRef, "2.0.0", "update");
    expect(gate.passed).toBe(false);
    expect(gate.failedCriteria).toEqual(expect.arrayContaining(["EX-1", "EX-2", "EX-3", "EX-6"]));
    expect(gate.failedCriteria).not.toEqual(expect.arrayContaining(["EX-4"]));
    expect(gate.failedCriteria).not.toEqual(expect.arrayContaining(["EX-5"]));
    expect(gate.failedCriteria).not.toEqual(expect.arrayContaining(["EX-7"]));

    const result = await wiring.services.blockService.promoteUpdateVersion(
      { blockId, candidateVersion: "2.0.0", expectedCurrentPublishedVersion: "1.0.0" },
      "reviewer",
    );
    expect(isErr(result)).toBe(true);
    if (isErr(result)) {
      // BU testin KORUDUĞU regresyon: `blockingCriteria` EX-2/3/6'yı TAŞIMAZ —
      // yalnızca `gate.passed` denetleyen naif bir gelecekteki değişiklik bunu
      // KIRARDI (o zaman ret nedeni ayırt edilemez hale gelirdi).
      expect(result.error.blockingCriteria).not.toContain("EX-2");
      expect(result.error.blockingCriteria).not.toContain("EX-3");
      expect(result.error.blockingCriteria).not.toContain("EX-6");
      expect(result.error.blockingCriteria).toEqual(["EX-1"]);
    }
    const persisted = await wiring.repos.blockRepo.findById(blockId);
    expect(persisted?.latestPublishedVersion).toBe("1.0.0");
  });

  it("C) ONAY YOK: V2 var ama onaylı değil — not_eligible (EX-4/EX-5), pointer V1'de KALIR", async () => {
    if (!dbAvailable) return skipMessage("no approval blocks promotion");
    const authorA = randomUUID();
    const blockId = await seedPublishedBlock();
    const entityRef = formatEntityRef("block", blockId);
    createdValidationResultEntityRefs.push(entityRef);
    await addCandidateVersion(blockId, "2.0.0", authorA);

    const result = await wiring.services.blockService.promoteUpdateVersion(
      { blockId, candidateVersion: "2.0.0", expectedCurrentPublishedVersion: "1.0.0" },
      "reviewer",
    );
    expect(isErr(result)).toBe(true);
    if (isErr(result)) {
      expect(result.error.reason).toBe("not_eligible");
      expect(result.error.blockingCriteria).toEqual(expect.arrayContaining(["EX-4", "EX-5"]));
    }

    const persisted = await wiring.repos.blockRepo.findById(blockId);
    expect(persisted?.latestPublishedVersion).toBe("1.0.0");
  });

  it("D) AYNI YAZAR: gerçek submitOutcome reviewer_is_author ile reddeder, kayıt YOK, tanıtım BAŞARISIZ, pointer V1'de KALIR", async () => {
    if (!dbAvailable) return skipMessage("same-author blocks promotion");
    const authorA = randomUUID();
    const blockId = await seedPublishedBlock();
    const entityRef = formatEntityRef("block", blockId);
    createdValidationResultEntityRefs.push(entityRef);
    await addCandidateVersion(blockId, "2.0.0", authorA);

    const rejected = await wiring.services.reviewService.submitOutcome(
      {
        contentRef: entityRef,
        contentVersion: "2.0.0",
        reviewerId: UserId(authorA),
        outcome: "approve",
        violatedCodes: [],
        ruleVersions: "test-1",
      },
      "reviewer",
    );
    expect(isErr(rejected)).toBe(true);
    if (isErr(rejected)) expect(rejected.error).toEqual({ reason: "reviewer_is_author" });

    const rows = await db.select({ id: reviewRecord.id }).from(reviewRecord).where(eq(reviewRecord.contentRef, entityRef));
    expect(rows).toHaveLength(0);

    const result = await wiring.services.blockService.promoteUpdateVersion(
      { blockId, candidateVersion: "2.0.0", expectedCurrentPublishedVersion: "1.0.0" },
      "reviewer",
    );
    expect(isErr(result)).toBe(true);
    if (isErr(result)) expect(result.error.reason).toBe("not_eligible");

    const persisted = await wiring.repos.blockRepo.findById(blockId);
    expect(persisted?.latestPublishedVersion).toBe("1.0.0");
  });

  /**
   * E) MAKİNE DOĞRULAMA İHLALİ — `EG · ED-8` (VAL-7032, `L7_EDITORIAL`,
   * mandatory) `block.type==="prerequisite"` için KOŞULSUZ FAIL üretir
   * (`eg-rules.ts`, ZATEN var olan, İCAT EDİLMEMİŞ bir kural). EX-4
   * bunu ENGELLEMELİDİR — dört-göz onayı GEÇSE bile.
   */
  it("E) MAKİNE DOĞRULAMA İHLALİ: geçerli farklı-reviewer onayına RAĞMEN gerçek mandatory ihlali (ED-8) tanıtımı ENGELLER", async () => {
    if (!dbAvailable) return skipMessage("machine validation failure blocks promotion");
    const authorA = randomUUID();
    const reviewerB = randomUUID();
    const blockId = await seedPublishedBlock({ type: "prerequisite" });
    const entityRef = formatEntityRef("block", blockId);
    createdValidationResultEntityRefs.push(entityRef);
    await addCandidateVersion(blockId, "2.0.0", authorA);

    const approved = await realApprove(entityRef, "2.0.0", reviewerB);
    expect(isOk(approved)).toBe(true);

    const result = await wiring.services.blockService.promoteUpdateVersion(
      { blockId, candidateVersion: "2.0.0", expectedCurrentPublishedVersion: "1.0.0" },
      "reviewer",
    );
    expect(isErr(result)).toBe(true);
    if (isErr(result)) {
      expect(result.error.reason).toBe("not_eligible");
      expect(result.error.blockingCriteria).toEqual(expect.arrayContaining(["EX-4"]));
    }

    const persisted = await wiring.repos.blockRepo.findById(blockId);
    expect(persisted?.latestPublishedVersion).toBe("1.0.0");
  });

  it("F) DOĞRULANMIŞ V2 / DAHA YENİ V3 (repository CAS): V3 sonradan yaratılsa bile TAM V2 hedeflenir, ASLA V3 DEĞİL", async () => {
    if (!dbAvailable) return skipMessage("exact V2 target, not newer V3 (repository CAS)");
    const authorA = randomUUID();
    const blockId = await seedPublishedBlock();
    await addCandidateVersion(blockId, "2.0.0", authorA);
    // V3, V2'nin varlığı KURULDUKTAN SONRA yaratılır — "en son"un YANLIŞLIKLA
    // seçilmediğini kanıtlamak için.
    await addCandidateVersion(blockId, "3.0.0", authorA);

    const promoted = await wiring.repos.blockRepo.promoteExactVersionIfCurrent(blockId, "2.0.0", "1.0.0");
    expect(promoted).toBe(true);

    const persisted = await wiring.repos.blockRepo.findById(blockId);
    expect(persisted?.latestPublishedVersion).toBe("2.0.0"); // ASLA "3.0.0" DEĞİL
  });

  it("G) EŞZAMANLI V2/V3 TANITIMI (repository CAS): yalnızca BİRİ CAS'ı kazanır, pointer TAM kazananın adayıdır", async () => {
    if (!dbAvailable) return skipMessage("concurrent V2/V3 promotion CAS (repository)");
    const authorA = randomUUID();
    const blockId = await seedPublishedBlock();
    await addCandidateVersion(blockId, "2.0.0", authorA);
    await addCandidateVersion(blockId, "3.0.0", authorA);

    const [wonV2, wonV3] = await Promise.all([
      wiring.repos.blockRepo.promoteExactVersionIfCurrent(blockId, "2.0.0", "1.0.0"),
      wiring.repos.blockRepo.promoteExactVersionIfCurrent(blockId, "3.0.0", "1.0.0"),
    ]);

    expect([wonV2, wonV3].filter(Boolean)).toHaveLength(1); // TEK kazanan

    const persisted = await wiring.repos.blockRepo.findById(blockId);
    const winnerVersion = wonV2 ? "2.0.0" : "3.0.0";
    expect(persisted?.latestPublishedVersion).toBe(winnerVersion);
  });

  it("H) DEPRECATION YARIŞI (repository CAS): status=published->deprecated tanıtımla YARIŞIR — YASAK olan (deprecated + sessizce ilerlemiş pointer) ASLA oluşmaz", async () => {
    if (!dbAvailable) return skipMessage("deprecation race CAS safety (repository)");
    const authorA = randomUUID();
    const blockId = await seedPublishedBlock();
    await addCandidateVersion(blockId, "2.0.0", authorA);

    const [depWon, promoWon] = await Promise.all([
      wiring.repos.blockRepo.updateStatusIfCurrent(blockId, "published", "deprecated"),
      wiring.repos.blockRepo.promoteExactVersionIfCurrent(blockId, "2.0.0", "1.0.0"),
    ]);

    // Deprecation'ın KENDİ CAS'ı yalnızca `status='published'` arar (pointer'dan
    // bağımsız) ve TEK deneme yapılır — bu yüzden sıraya bakılmaksızın HER ZAMAN
    // kazanır.
    expect(depWon).toBe(true);
    const final = await wiring.repos.blockRepo.findById(blockId);
    expect(final?.status).toBe("deprecated");
    if (promoWon) {
      // Tanıtım ÖNCE kazandı: status hâlâ 'published'dı, CAS geçti; deprecation
      // ARDINDAN hâlâ kendi CAS'ını geçebildi (pointer'a bakmaz).
      expect(final?.latestPublishedVersion).toBe("2.0.0");
    } else {
      // Deprecation ÖNCE kazandı: tanıtımın CAS'ı status='published' bulamadı.
      expect(final?.latestPublishedVersion).toBe("1.0.0"); // ASLA ilerlemedi
    }
  });

  it("I) POINTER ZATEN BAYAT: beklenen V1 ama gerçek pointer ZATEN V2 — ÖN-UÇUŞ stale_state ile reddeder, TAZE validation_result ÜRETMEZ", async () => {
    if (!dbAvailable) return skipMessage("preflight catches stale pointer before validation");
    const authorA = randomUUID();
    const blockId = await seedPublishedBlock();
    const entityRef = formatEntityRef("block", blockId);
    createdValidationResultEntityRefs.push(entityRef);
    await addCandidateVersion(blockId, "2.0.0", authorA);
    await addCandidateVersion(blockId, "3.0.0", authorA);

    // Kurulum: SERVİS zinciri EX-1/F8 yüzünden asla başarılı olamayacağından
    // (bkz. dosya başı bulgu notu), pointer'ı KANITLANMIŞ-DOĞRU (F/G) repository
    // CAS primitive'iyle DOĞRUDAN V2'ye ilerletiyoruz — hiçbir review/validation
    // kanıtı üretilmez, yalnızca gerçekçi ÖNCEKİ durum kurulur.
    const setupPromoted = await wiring.repos.blockRepo.promoteExactVersionIfCurrent(blockId, "2.0.0", "1.0.0");
    expect(setupPromoted).toBe(true);

    const beforeCount = (await db.select({ id: validationResult.id }).from(validationResult).where(eq(validationResult.entityRef, entityRef))).length;

    // Beklenen (bayat) V1 ile dener — GERÇEK pointer artık V2'dir.
    const staleAttempt = await wiring.services.blockService.promoteUpdateVersion(
      { blockId, candidateVersion: "3.0.0", expectedCurrentPublishedVersion: "1.0.0" },
      "reviewer",
    );
    expect(isErr(staleAttempt)).toBe(true);
    if (isErr(staleAttempt)) expect(staleAttempt.error.reason).toBe("stale_state");

    const afterCount = (await db.select({ id: validationResult.id }).from(validationResult).where(eq(validationResult.entityRef, entityRef))).length;
    expect(afterCount).toBe(beforeCount); // ön-uçuş GERÇEK doğrulamayı hiç çalıştırmadı

    const persisted = await wiring.repos.blockRepo.findById(blockId);
    expect(persisted?.latestPublishedVersion).toBe("2.0.0"); // otomatik retry YOK, hiç değişmedi
  });

  it("J) YAYINLANMAMIŞ DURUM: draft/approved bir Block post-yayın tanıtımını KULLANAMAZ — stale_state, pointer/status DOKUNULMAZ", async () => {
    if (!dbAvailable) return skipMessage("non-published block cannot use update promotion");
    const blockId = BlockId(randomUUID());
    createdBlockIds.push(blockId);
    await wiring.repos.blockRepo.insert({
      id: blockId,
      type: "definition",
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
      body: { text: "Henüz yayınlanmamış" },
      createdAt: new Date(),
      createdBy: UserId(randomUUID()),
    });

    const result = await wiring.services.blockService.promoteUpdateVersion(
      { blockId, candidateVersion: "1.0.0", expectedCurrentPublishedVersion: "1.0.0" },
      "reviewer",
    );
    expect(isErr(result)).toBe(true);
    if (isErr(result)) expect(result.error.reason).toBe("stale_state");

    const persisted = await wiring.repos.blockRepo.findById(blockId);
    expect(persisted?.status).toBe("approved");
    expect(persisted?.latestPublishedVersion).toBeNull();
  });
});

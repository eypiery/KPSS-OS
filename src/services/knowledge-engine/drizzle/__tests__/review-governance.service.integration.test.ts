import { randomUUID } from "node:crypto";
import { inArray } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import {
  adr,
  auditLog,
  block,
  blockConcept,
  blockFactRef,
  blockLearningObjective,
  concept,
  exceptionRecord,
  factNode,
  learningObjective,
  overrideRecord,
  reviewRecord,
  rfc,
  validationRule,
} from "@/db/schema";
import { ConceptId, FactNodeId, LearningObjectiveId, UserId } from "@/domain/knowledge-engine/shared/ids";
import { isErr, isOk } from "@/domain/knowledge-engine/shared/result";
import { createTestValidationRule, keDbAvailable, skipMessage } from "@/repositories/knowledge-engine/drizzle/__tests__/ke-test-db";
import { createTestWiring } from "./wiring";

const wiring = createTestWiring();
let dbAvailable = false;
const createdBlockIds: string[] = [];
const createdConceptIds: string[] = [];
const createdLoIds: string[] = [];
const createdFactNodeIds: string[] = [];
const createdReviewRecordIds: string[] = [];
const createdRfcIds: string[] = [];
const createdAdrIds: string[] = [];
const createdAuditLogIds: string[] = [];
const createdValIds: string[] = [];

beforeEach(async () => {
  dbAvailable = await keDbAvailable();
});

afterEach(async () => {
  if (!dbAvailable) return;
  if (createdReviewRecordIds.length > 0) {
    await db.delete(reviewRecord).where(inArray(reviewRecord.id, createdReviewRecordIds));
    createdReviewRecordIds.length = 0;
  }
  if (createdBlockIds.length > 0) {
    // block_fact_ref.fact_node_id -> fact_node RESTRICT (P2-H.2) — fact_node
    // silinmeden ÖNCE bu satırlar (ve diğer block-bağlı satırlar) silinmeli.
    await db.delete(blockFactRef).where(inArray(blockFactRef.blockId, createdBlockIds));
    await db.delete(blockLearningObjective).where(inArray(blockLearningObjective.blockId, createdBlockIds));
    await db.delete(blockConcept).where(inArray(blockConcept.blockId, createdBlockIds));
    await db.delete(block).where(inArray(block.id, createdBlockIds));
    createdBlockIds.length = 0;
  }
  if (createdFactNodeIds.length > 0) {
    await db.delete(factNode).where(inArray(factNode.id, createdFactNodeIds));
    createdFactNodeIds.length = 0;
  }
  if (createdLoIds.length > 0) {
    await db.delete(learningObjective).where(inArray(learningObjective.id, createdLoIds));
    createdLoIds.length = 0;
  }
  if (createdConceptIds.length > 0) {
    await db.delete(concept).where(inArray(concept.id, createdConceptIds));
    createdConceptIds.length = 0;
  }
  if (createdAdrIds.length > 0) {
    await db.delete(adr).where(inArray(adr.id, createdAdrIds));
    createdAdrIds.length = 0;
  }
  if (createdRfcIds.length > 0) {
    await db.delete(rfc).where(inArray(rfc.id, createdRfcIds));
    createdRfcIds.length = 0;
  }
  if (createdAuditLogIds.length > 0) {
    await db.delete(auditLog).where(inArray(auditLog.id, createdAuditLogIds));
    createdAuditLogIds.length = 0;
  }
  // `validation_rule` en son silinir — `audit_log.rule_ref`/`exception_record.
  // rule`/`override_record.rule` FK'leri hâlâ referans verdiği sürece
  // silinemez (Sprint 2'deki aynı desen). P2-B — grantException/
  // grantOverride artık YAN ETKİ olarak audit_log + exception_record/
  // override_record satırları da yaratır; hepsi bu dosyanın sahiplendiği
  // (createdValIds) fixture kurallarına ait olduğundan rule-kapsamlı silinir.
  if (createdValIds.length > 0) {
    await db.delete(auditLog).where(inArray(auditLog.ruleRef, createdValIds));
    await db.delete(exceptionRecord).where(inArray(exceptionRecord.rule, createdValIds));
    await db.delete(overrideRecord).where(inArray(overrideRecord.rule, createdValIds));
    await db.delete(validationRule).where(inArray(validationRule.valId, createdValIds));
    createdValIds.length = 0;
  }
});

describe("DrizzleReviewService", () => {
  it("assertEntry: LO/Concept bağı olmayan blok için EN-3 dahil çoğu kriter FAIL döner", async () => {
    if (!dbAvailable) return skipMessage("ReviewService.assertEntry no bonds");
    const b = await wiring.services.blockService.create(
      {
        type: "definition",
        plane: "knowledge",
        subject: "matematik",
        status: "draft",
        scope: "KPSS/tr-TR",
        supportsRef: null,
        unitOwnerId: UserId(randomUUID()),
        domainOwnerId: UserId(randomUUID()),
      },
      "author",
    );
    if (!isOk(b)) throw new Error("beklenmeyen ret");
    createdBlockIds.push(b.value.id);

    const gate = await wiring.services.reviewService.assertEntry(`block:${b.value.id}`);
    expect(gate.passed).toBe(false);
    expect(gate.failedCriteria).toContain("EN-3");
  });

  it("assertEntry: LO+Concept bağı olan blok için EN-3 GEÇER (diğerleri hâlâ FAIL — Validation Engine yok)", async () => {
    if (!dbAvailable) return skipMessage("ReviewService.assertEntry with bonds");
    const conceptId = randomUUID();
    createdConceptIds.push(conceptId);
    await db.insert(concept).values({
      id: conceptId,
      unitOwnerId: randomUUID(),
      domainOwnerId: randomUUID(),
      canonicalName: `Test Kavram ${randomUUID()}`,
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

    const b = await wiring.services.blockService.create(
      {
        type: "definition",
        plane: "knowledge",
        subject: "matematik",
        status: "draft",
        scope: "KPSS/tr-TR",
        supportsRef: null,
        unitOwnerId: UserId(randomUUID()),
        domainOwnerId: UserId(randomUUID()),
      },
      "author",
    );
    if (!isOk(b)) throw new Error("beklenmeyen ret");
    createdBlockIds.push(b.value.id);
    await wiring.repos.blockRepo.linkLearningObjective({ blockId: b.value.id, learningObjectiveId: LearningObjectiveId(loId) });
    await wiring.repos.blockRepo.linkConcept({ blockId: b.value.id, conceptId: ConceptId(conceptId) });

    const gate = await wiring.services.reviewService.assertEntry(`block:${b.value.id}`);
    expect(gate.failedCriteria).not.toContain("EN-3");
    expect(gate.passed).toBe(false); // EN-1/2/5/6/7 hâlâ doğrulanamaz
  });

  /**
   * P2-H.2 — EN-4 ("Olgular Fact Node'a bağlı (satır içi kopya yok)",
   * Review_Workflow.md §8, kaynak `M-06`) denetimi. `assertEntry` EN-4'ü
   * HİÇBİR ZAMAN `failedCriteria`ya EKLEMEZ (kod yorumu: `block_fact_ref.
   * fact_node_id` NOT NULL+FK olduğundan bir satır zaten Fact Node'suz var
   * olamaz). Bu davranış EN-3'ün AKSİNE bir "≥1 bağ" sayımı DEĞİLDİR — EN-4
   * metninde EN-3'ün taşıdığı açık "≥1" niceleyicisi YOKTUR ve kaynağı M-06
   * (`p-rules.ts`/`m-rules.ts`'e bakınız — GERÇEKTE `m-rules.ts`te) zaten
   * KOŞULSUZ `true` döner ("block'ta serbest-metin kanonik-değer kolonu
   * YOKTUR, ihlal temsil edilemez" — kasıtlı, dondurulmuş Sprint 1/5 kararı).
   * Bu yüzden EN-4, fact-ref bağı OLSUN ya da OLMASIN, her zaman aynı
   * (vacuous PASS) sonucu verir — aşağıdaki iki test bunu HER İKİ durumda da
   * kanıtlar (icat edilmiş bir "≥1 fact-ref zorunlu" kuralı YOK).
   */
  async function seedFactNode(conceptIdRef: string): Promise<string> {
    const id = randomUUID();
    createdFactNodeIds.push(id);
    await db.insert(factNode).values({
      id,
      unitOwnerId: randomUUID(),
      domainOwnerId: randomUUID(),
      conceptId: conceptIdRef,
      volatilityTier: "stable",
      latestPublishedVersion: null,
    });
    return id;
  }

  it("EN-4 (A): geçerli bir Fact Node bağı olan blok için EN-4 hiçbir zaman failedCriteria'da DEĞİLDİR", async () => {
    if (!dbAvailable) return skipMessage("ReviewService.assertEntry EN-4 with bond");
    const conceptId = randomUUID();
    createdConceptIds.push(conceptId);
    await db.insert(concept).values({
      id: conceptId,
      unitOwnerId: randomUUID(),
      domainOwnerId: randomUUID(),
      canonicalName: `Test Kavram ${randomUUID()}`,
      shortDefinition: "Test.",
      subject: "matematik",
      lifecycleStatus: "draft",
    });
    const factNodeId = await seedFactNode(conceptId);

    const b = await wiring.services.blockService.create(
      {
        type: "definition",
        plane: "knowledge",
        subject: "matematik",
        status: "draft",
        scope: "KPSS/tr-TR",
        supportsRef: null,
        unitOwnerId: UserId(randomUUID()),
        domainOwnerId: UserId(randomUUID()),
      },
      "author",
    );
    if (!isOk(b)) throw new Error("beklenmeyen ret");
    createdBlockIds.push(b.value.id);
    await wiring.repos.blockRepo.linkFactRef({ blockId: b.value.id, factNodeId: FactNodeId(factNodeId), resolutionMode: "pinned" });

    const factRefs = await wiring.repos.blockRepo.listFactRefs(b.value.id);
    expect(factRefs).toHaveLength(1);
    expect(factRefs[0]?.factNodeId).toBe(factNodeId);

    const gate = await wiring.services.reviewService.assertEntry(`block:${b.value.id}`);
    expect(gate.failedCriteria).not.toContain("EN-4");
    expect(gate.passed).toBe(false); // EN-1/2/3/5/6/7 hâlâ doğrulanamaz (LO/Concept bağı bilerek eklenmedi)
  });

  it("EN-4 (B): Fact Node bağı HİÇ olmayan blok için de EN-4 failedCriteria'da DEĞİLDİR (icat edilmiş bir '≥1 fact-ref' kuralı YOK — M-06 zaten koşulsuz true)", async () => {
    if (!dbAvailable) return skipMessage("ReviewService.assertEntry EN-4 no bond");
    const b = await wiring.services.blockService.create(
      {
        type: "definition",
        plane: "knowledge",
        subject: "matematik",
        status: "draft",
        scope: "KPSS/tr-TR",
        supportsRef: null,
        unitOwnerId: UserId(randomUUID()),
        domainOwnerId: UserId(randomUUID()),
      },
      "author",
    );
    if (!isOk(b)) throw new Error("beklenmeyen ret");
    createdBlockIds.push(b.value.id);

    const factRefs = await wiring.repos.blockRepo.listFactRefs(b.value.id);
    expect(factRefs).toHaveLength(0);

    const gate = await wiring.services.reviewService.assertEntry(`block:${b.value.id}`);
    expect(gate.failedCriteria).not.toContain("EN-4");
    expect(gate.failedCriteria).toContain("EN-3"); // LO/Concept bağı yok — bu AYRI kriter, EN-4 ile karıştırılmaz
  });

  it("EN-4 (C): var olmayan (dangling) fact_node_id -> gerçek FK REDDİ (RESTRICT, DB seviyesi, mock YOK)", async () => {
    if (!dbAvailable) return skipMessage("block_fact_ref FK constraint");
    const b = await wiring.services.blockService.create(
      {
        type: "definition",
        plane: "knowledge",
        subject: "matematik",
        status: "draft",
        scope: "KPSS/tr-TR",
        supportsRef: null,
        unitOwnerId: UserId(randomUUID()),
        domainOwnerId: UserId(randomUUID()),
      },
      "author",
    );
    if (!isOk(b)) throw new Error("beklenmeyen ret");
    createdBlockIds.push(b.value.id);

    await expect(
      wiring.repos.blockRepo.linkFactRef({
        blockId: b.value.id,
        factNodeId: FactNodeId(randomUUID()),
        resolutionMode: "pinned",
      }),
    ).rejects.toThrow();

    const factRefs = await wiring.repos.blockRepo.listFactRefs(b.value.id);
    expect(factRefs).toHaveLength(0);
  });

  it("EN-4 (D): NULL fact_node_id -> gerçek NOT NULL REDDİ (DB seviyesi — TS tip sistemi zaten engeller, bu test ONU BYPASS EDİP gerçek Postgres kısıtını kanıtlar)", async () => {
    if (!dbAvailable) return skipMessage("block_fact_ref NOT NULL constraint");
    const b = await wiring.services.blockService.create(
      {
        type: "definition",
        plane: "knowledge",
        subject: "matematik",
        status: "draft",
        scope: "KPSS/tr-TR",
        supportsRef: null,
        unitOwnerId: UserId(randomUUID()),
        domainOwnerId: UserId(randomUUID()),
      },
      "author",
    );
    if (!isOk(b)) throw new Error("beklenmeyen ret");
    createdBlockIds.push(b.value.id);

    // Kasıtlı tip-bypass — `BlockFactRef.factNodeId` frozen tipte NON-NULL'dur,
    // bu yüzden normal repository yolundan `null` GEÇİRİLEMEZ; DB kısıtının
    // KENDİSİNİ (TS'in DEĞİL) kanıtlamak için doğrudan şema tablosuna,
    // kolonu bilerek `null` ile insert DENENİR.
    await expect(
      db.insert(blockFactRef).values({
        blockId: b.value.id,
        factNodeId: null as unknown as string,
        resolutionMode: "pinned",
      }),
    ).rejects.toThrow();

    const factRefs = await wiring.repos.blockRepo.listFactRefs(b.value.id);
    expect(factRefs).toHaveLength(0);
  });

  /**
   * P2-H.3 — EN-5 ("Duplicate Prevention Check geçildi", Review_Workflow.md
   * §8, kaynak M-10 / Content Spec §17.6). §17.6'nın KENDİSİ benzerlik/
   * yakın-kopya tespit ALGORİTMASINI tanımlamayı AÇIKÇA reddeder ("Semantic
   * Deduplication Engine... §1.4 gereği kapsam dışı... motorun teknik
   * gerçeklemesi AYRI bir uygulama belgesine aittir") — bu KALICI, spec'in
   * KENDİ kararıdır, "Validation Engine henüz inşa edilmedi" gibi geçici
   * bir boşluk DEĞİLDİR. Enjekte edilen tek gerçekleme `NoopDuplicateChecker`
   * hiçbir gerçek karşılaştırma yapmaz (bkz. `duplicate-checker.unit.test.ts`).
   * `assertEntry` bu yüzden EN-5'i HİÇBİR ZAMAN doğrulamaya ÇALIŞMAZ —
   * sabit olarak `failedCriteria`ya EKLENİR. Bu test, EN-3/EN-4/EN-4 için
   * "en iyi durum" kanıtının (LO+Concept+FactNode bağlarının HEPSİ mevcut)
   * bile EN-5'i AÇMADIĞINI kanıtlar — "tekrar kanıtı YOK" hiçbir zaman
   * sessizce "tekrar YOK" (PASS) olarak yorumlanmaz.
   */
  it("EN-5: LO+Concept+FactNode bağlarının HEPSİ mevcut olan 'en iyi durum' blokta bile EN-5 failedCriteria'da KALIR (duplicate kanıtı YOK = PASS DEĞİL)", async () => {
    if (!dbAvailable) return skipMessage("ReviewService.assertEntry EN-5");
    const conceptId = randomUUID();
    createdConceptIds.push(conceptId);
    await db.insert(concept).values({
      id: conceptId,
      unitOwnerId: randomUUID(),
      domainOwnerId: randomUUID(),
      canonicalName: `Test Kavram ${randomUUID()}`,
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
    const factNodeId = await seedFactNode(conceptId);

    const b = await wiring.services.blockService.create(
      {
        type: "definition",
        plane: "knowledge",
        subject: "matematik",
        status: "draft",
        scope: "KPSS/tr-TR",
        supportsRef: null,
        unitOwnerId: UserId(randomUUID()),
        domainOwnerId: UserId(randomUUID()),
      },
      "author",
    );
    if (!isOk(b)) throw new Error("beklenmeyen ret");
    createdBlockIds.push(b.value.id);
    await wiring.repos.blockRepo.linkLearningObjective({ blockId: b.value.id, learningObjectiveId: LearningObjectiveId(loId) });
    await wiring.repos.blockRepo.linkConcept({ blockId: b.value.id, conceptId: ConceptId(conceptId) });
    await wiring.repos.blockRepo.linkFactRef({ blockId: b.value.id, factNodeId: FactNodeId(factNodeId), resolutionMode: "pinned" });

    const gate = await wiring.services.reviewService.assertEntry(`block:${b.value.id}`);
    // EN-3/EN-4 en iyi durumda GEÇER (bağlar tam) — ama EN-5 hiçbir zaman
    // gerçekten denetlenmediği için HÂLÂ fail-closed kalır.
    expect(gate.failedCriteria).not.toContain("EN-3");
    expect(gate.failedCriteria).not.toContain("EN-4");
    expect(gate.failedCriteria).toContain("EN-5");
    expect(gate.passed).toBe(false);
  });

  it("assertExit: bu sprintte her zaman fail-closed döner (Validation Engine/DoD/AI yok)", async () => {
    if (!dbAvailable) return skipMessage("ReviewService.assertExit");
    const gate = await wiring.services.reviewService.assertExit("block:x");
    expect(gate.passed).toBe(false);
    expect(gate.failedCriteria.length).toBe(7);
  });

  it("submitOutcome: var olmayan block/sürüm için dört-göz İSPATLANAMAZ, author_unknown ile HER ZAMAN reddedilir (P2-D — dört-göz artık exit gate'ten ÖNCE denetlenir, bu yüzden 'block:x' artık exit_gate_not_passed DEĞİL)", async () => {
    if (!dbAvailable) return skipMessage("ReviewService.submitOutcome rejected");
    const result = await wiring.services.reviewService.submitOutcome(
      {
        contentRef: "block:x",
        contentVersion: "1.0.0",
        reviewerId: UserId(randomUUID()),
        outcome: "approve",
        violatedCodes: [],
        ruleVersions: "1.0.0",
      },
      "reviewer",
    );
    expect(isErr(result)).toBe(true);
    if (isErr(result)) expect(result.error.reason).toBe("author_unknown");
  });

  it("outcomeToNextStatus: approve->published, rework->draft, reject->rejected", () => {
    expect(wiring.services.reviewService.outcomeToNextStatus("approve")).toBe("published");
    expect(wiring.services.reviewService.outcomeToNextStatus("rework")).toBe("draft");
    expect(wiring.services.reviewService.outcomeToNextStatus("reject")).toBe("rejected");
  });

  it("openSourceDefectEscalation: hata fırlatmaz (yalnızca log — kalıcı tablo yok)", async () => {
    await expect(
      wiring.services.reviewService.openSourceDefectEscalation(
        { contentRef: "block:x", reason: "kaynak yanlış", escalatedTo: "domain_owner" },
        "reviewer",
      ),
    ).resolves.toBeUndefined();
  });
});

describe("DrizzleGovernanceService", () => {
  it("proposeRfc: draft aşamasıyla başlar; recordAdr rfc_id FK ile ilişkilendirilir", async () => {
    if (!dbAvailable) return skipMessage("GovernanceService.proposeRfc+recordAdr");
    const rfcEntity = await wiring.services.governanceService.proposeRfc({ proposedBy: UserId(randomUUID()) }, "governance_board");
    createdRfcIds.push(rfcEntity.id);
    expect(rfcEntity.stage).toBe("draft");

    const adrEntity = await wiring.services.governanceService.recordAdr({ rfcId: rfcEntity.id }, "governance_board");
    createdAdrIds.push(adrEntity.id);
    expect(adrEntity.rfcId).toBe(rfcEntity.id);
  });

  it("advanceRfcStage: geçerli sıradaki geçiş başarıyla kalıcı kılınır (P2-B)", async () => {
    if (!dbAvailable) return skipMessage("GovernanceService.advanceRfcStage");
    const rfcEntity = await wiring.services.governanceService.proposeRfc({ proposedBy: UserId(randomUUID()) }, "governance_board");
    createdRfcIds.push(rfcEntity.id);

    const result = await wiring.services.governanceService.advanceRfcStage(rfcEntity.id, "review", "governance_board");
    expect(isOk(result)).toBe(true);
    if (isOk(result)) expect(result.value.stage).toBe("review");
  });

  it("advanceRfcStage: sıra dışı geçiş (draft->release) reddedilir, DB'ye dokunmaz", async () => {
    if (!dbAvailable) return skipMessage("GovernanceService.advanceRfcStage invalid order");
    const rfcEntity = await wiring.services.governanceService.proposeRfc({ proposedBy: UserId(randomUUID()) }, "governance_board");
    createdRfcIds.push(rfcEntity.id);

    const result = await wiring.services.governanceService.advanceRfcStage(rfcEntity.id, "release", "governance_board");
    expect(isErr(result)).toBe(true);
    if (isErr(result)) expect(result.error.reason).toBe("invalid_stage_transition");
  });

  it("grantException/grantOverride: overridable kural için başarılı, non-overridable için reddedilir/throw eder (P2-B)", async () => {
    if (!dbAvailable) return skipMessage("GovernanceService.grantException/grantOverride");
    const overridableId = await createTestValidationRule({ overridable: true });
    const nonOverridableId = await createTestValidationRule({ overridable: false });
    createdValIds.push(overridableId, nonOverridableId);

    const exceptionResult = await wiring.services.governanceService.grantException(
      { rule: overridableId, scope: "block:*", reason: "r", approverId: UserId(randomUUID()), reviewDate: new Date() },
      "governance_board",
    );
    expect(isOk(exceptionResult)).toBe(true);

    const rejectedException = await wiring.services.governanceService.grantException(
      { rule: nonOverridableId, scope: "block:*", reason: "r", approverId: UserId(randomUUID()), reviewDate: new Date() },
      "governance_board",
    );
    expect(isErr(rejectedException)).toBe(true);
    if (isErr(rejectedException)) expect(rejectedException.error.reason).toBe("non_overridable_rule");

    const overrideEntity = await wiring.services.governanceService.grantOverride(
      { rule: overridableId, scope: "block:*", reason: "r", approverId: UserId(randomUUID()), reviewDate: new Date() },
      "governance_board",
    );
    expect(overrideEntity.rule).toBe(overridableId);

    await expect(
      wiring.services.governanceService.grantOverride(
        { rule: nonOverridableId, scope: "block:*", reason: "r", approverId: UserId(randomUUID()), reviewDate: new Date() },
        "governance_board",
      ),
    ).rejects.toThrow(/non-overridable/);
  });

  // `transferOwnership` P2-F'te implement edildi — kapsamlı testleri
  // (unit/domain/both devir, tüm ret tipleri, atomik rollback, eşzamanlılık)
  // ayrı bir dosyadadır: `governance-ownership.service.integration.test.ts`.

  it("recordAuditLog: rule_ref FK ile ilişkilendirilir", async () => {
    if (!dbAvailable) return skipMessage("GovernanceService.recordAuditLog");
    // P2-B — `sourceCode` KASITLI OLARAK "TEST-FIXTURE" (canonical bir
    // sourceCode DEĞİL, ör. "S-01" değil): `validation-registry.seed.
    // integration.test.ts`nin "non-overridable küme DB'de de false" testi
    // canonical sourceCode'ları SAYAR — bu fixture paralel çalışırken
    // canonical bir sourceCode'u taklit ederse o testte flaky bir sayım
    // hatası üretirdi (ampirik olarak keşfedildi, P2-B).
    const valId = await createTestValidationRule({ overridable: false, level: "L1_SYNTAX", category: "mandatory" });
    createdValIds.push(valId);

    const entry = await wiring.services.governanceService.recordAuditLog({
      ruleRef: valId,
      actorId: UserId(randomUUID()),
      action: "test-action",
    });
    createdAuditLogIds.push(entry.id);
    expect(entry.ruleRef).toBe(valId);
  });

  it("determineReleaseType: boş fan-out -> independent, aksi halde coordinated", () => {
    expect(wiring.services.governanceService.determineReleaseType([])).toBe("independent");
    expect(wiring.services.governanceService.determineReleaseType(["block:x"])).toBe("coordinated");
  });
});

import { randomUUID } from "node:crypto";
import { inArray, eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { block, concept, learningObjective, validationResult } from "@/db/schema";
import { ValidationPipeline } from "@/domain/knowledge-engine/validation/engine";
import { StaticRuleLoader } from "@/domain/knowledge-engine/validation/loader";
import { asSnapshot } from "@/domain/knowledge-engine/validation/snapshot";
import { keDbAvailable, skipMessage } from "@/repositories/knowledge-engine/drizzle/__tests__/ke-test-db";
import { DrizzleConceptRepository } from "@/repositories/knowledge-engine/drizzle/concept.repository";
import { DrizzleFactNodeRepository } from "@/repositories/knowledge-engine/drizzle/fact-node.repository";
import { DrizzleBlockRepository } from "@/repositories/knowledge-engine/drizzle/block.repository";
import { DrizzlePageRepository } from "@/repositories/knowledge-engine/drizzle/page.repository";
import { DrizzleEdgeRepository } from "@/repositories/knowledge-engine/drizzle/edge.repository";
import { DrizzleLearningObjectiveRepository } from "@/repositories/knowledge-engine/drizzle/learning-objective.repository";
import { DrizzleValidationResultRepository } from "@/repositories/knowledge-engine/drizzle/validation-result.repository";
import { ConsoleLogger } from "@/lib/knowledge-engine/logger";
import { DrizzleValidationService } from "../validation.service";
import { DrizzleReviewService } from "../review.service";
import { DrizzleReviewRepository } from "@/repositories/knowledge-engine/drizzle/review.repository";

/**
 * Sprint 4, Görev #50 — `DrizzleValidationService`e (Sprint 3, FROZEN)
 * GERÇEK `ValidationPipeline` + `RuleRegistry` bağlanır (Sprint 3'ün kendi
 * testi `lifecycle-validation.service.integration.test.ts` bilinçli bir
 * STUB motor kullanır çünkü Sprint 3 anında motor henüz yoktu — o dosya
 * frozen'dır, DEĞİŞTİRİLMEZ; bu YENİ dosya gerçek motoru enjekte eder).
 *
 * SNAPSHOT BOŞLUĞU — ARTIK KAPATILDI (Final Audit Finding 2): Sprint 4'te
 * keşfedilen bu boşlukta `loadEntityData` HAM entity (`kind` alanı YOK)
 * döndürüyor, `asSnapshot()` `null` veriyor ve tüm S/M/P/BT/EG/AI kuralları
 * "snapshot?.kind !== X → true/passthrough" dalıyla vacuous PASS üretiyordu.
 * `DrizzleValidationService.loadSnapshot` artık gerçek snapshot'ı MEVCUT
 * frozen repository metotlarıyla TOPLAR — boşluk serviste kapatıldı. Bu
 * dosya (a) gerçek motorun DI ile uçtan uca çalıştığını doğrular ve (b) bir
 * REGRESYON MUHAFIZI olarak, assembler'ı ATLAYAN ham veri yolunun HÂLÂ
 * vacuous olduğunu (yani assembly'nin NEDEN gerekli olduğunu) kanıtlamaya
 * devam eder.
 */
describe("DrizzleValidationService — gerçek ValidationPipeline + RuleRegistry ile kablolama", () => {
  let dbAvailable = false;
  const createdConceptIds: string[] = [];
  const createdBlockIds: string[] = [];
  const createdLearningObjectiveIds: string[] = [];
  const createdValidationResultEntityRefs: string[] = [];
  const infoCalls: Record<string, unknown>[] = [];

  const registry = new StaticRuleLoader().load();
  const engine = new ValidationPipeline();
  const logger = new ConsoleLogger({ module: "ke-validation-engine-wiring-test" }, {
    debug: () => {},
    info: (...args: unknown[]) => {
      infoCalls.push(JSON.parse(String(args[0])) as Record<string, unknown>);
    },
    warn: () => {},
    error: () => {},
  });

  const learningObjectiveRepo = new DrizzleLearningObjectiveRepository();
  const reviewRepo = new DrizzleReviewRepository();
  const validationService = new DrizzleValidationService(
    engine,
    registry,
    new DrizzleConceptRepository(),
    new DrizzleFactNodeRepository(),
    new DrizzleBlockRepository(),
    new DrizzlePageRepository(),
    new DrizzleEdgeRepository(),
    learningObjectiveRepo,
    reviewRepo,
    new DrizzleValidationResultRepository(),
    logger,
  );
  const reviewService = new DrizzleReviewService(
    reviewRepo,
    new DrizzleBlockRepository(),
    validationService,
    registry,
    logger,
  );

  beforeEach(async () => {
    dbAvailable = await keDbAvailable();
    infoCalls.length = 0;
  });

  afterEach(async () => {
    if (!dbAvailable) return;
    if (createdValidationResultEntityRefs.length > 0) {
      await db.delete(validationResult).where(inArray(validationResult.entityRef, createdValidationResultEntityRefs));
      createdValidationResultEntityRefs.length = 0;
    }
    if (createdBlockIds.length > 0) {
      await db.delete(block).where(inArray(block.id, createdBlockIds));
      createdBlockIds.length = 0;
    }
    if (createdLearningObjectiveIds.length > 0) {
      await db.delete(learningObjective).where(inArray(learningObjective.id, createdLearningObjectiveIds));
      createdLearningObjectiveIds.length = 0;
    }
    if (createdConceptIds.length > 0) {
      await db.delete(concept).where(inArray(concept.id, createdConceptIds));
      createdConceptIds.length = 0;
    }
  });

  async function insertConcept(): Promise<string> {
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
    return conceptId;
  }

  async function insertLearningObjective(actionVerb: string): Promise<string> {
    const conceptId = await insertConcept();
    const [row] = await db
      .insert(learningObjective)
      .values({
        conceptId,
        actionVerb,
        criterion: "test kriteri",
        unitOwnerId: randomUUID(),
        domainOwnerId: randomUUID(),
      })
      .returning({ id: learningObjective.id });
    createdLearningObjectiveIds.push(row!.id);
    return row!.id;
  }

  it("registry sürümü StaticRuleLoader'dan gelir ve 91 kural kaydı taşır", () => {
    expect(registry.version).toBe("validation-rules-1.1.1");
    expect(registry.listByLevel("L1_SYNTAX")).toHaveLength(5);
    expect(registry.listByLevel("L7_EDITORIAL")).toHaveLength(34);
  });

  it("gerçek motor DI ile UÇTAN UCA çalışır: sonuç döner ve persist edilir (eski Sprint 2 persist boşluğu migration 0012 ile çözüldü)", async () => {
    if (!dbAvailable) return skipMessage("ValidationService wiring test — DB yok");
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
    const entityRef = `concept:${conceptId}`;
    createdValidationResultEntityRefs.push(entityRef);

    const result = await validationService.runForPhase(entityRef, "draft");
    // Artık GERÇEK ConceptSnapshot toplanır (loadSnapshot); bir Concept'in
    // draft fazında (L1/L2/L8) block-özel Mandatory kuralı olmadığından
    // meşru biçimde PASS eder — bu, ham-veri-null-snapshot'ın vacuous
    // PASS'inden farklıdır (aşağıdaki regresyon muhafızı o farkı gösterir).
    expect(result.kind).toBe("pass");

    const persisted = await new DrizzleValidationResultRepository().findLatestForEntity(entityRef);
    expect(persisted?.kind).toBe("pass");
    expect(persisted?.registryVersion).toBe("validation-rules-1.1.1");

    expect(infoCalls).toHaveLength(1);
    expect(infoCalls[0]?.message).toBe("validation çalıştırıldı");
    expect(infoCalls[0]?.kind).toBeDefined();
  });

  async function insertBlock(type: string): Promise<string> {
    const blockId = randomUUID();
    createdBlockIds.push(blockId);
    createdValidationResultEntityRefs.push(`block:${blockId}`);
    await db.insert(block).values({
      id: blockId,
      unitOwnerId: randomUUID(),
      domainOwnerId: randomUUID(),
      type,
      plane: "knowledge",
      subject: "matematik",
      status: "draft",
      scope: "KPSS/tr-TR",
      latestPublishedVersion: null,
      supportsRef: null,
    });
    return blockId;
  }

  it("FINDING 2 KANITI (assembler çalışıyor): GEÇERLİ tipli draft Block gerçek snapshot ile doğrulanır → PASS (S-rules gerçek alanları denetler)", async () => {
    if (!dbAvailable) return skipMessage("block assembly pass — DB yok");
    const blockId = await insertBlock("definition");

    const result = await validationService.runForPhase(`block:${blockId}`, "draft");
    expect(result.kind).toBe("pass");
  });

  it("FINDING 2 KANITI (assembler çalışıyor): `prerequisite` tipli draft Block artık BT·PRJ-01'den FAIL alır — eski vacuous davranışta YANLIŞLIKLA PASS alırdı", async () => {
    if (!dbAvailable) return skipMessage("block assembly fail — DB yok");
    // `prerequisite` RATİFİYE bir tiptir (DB CHECK'ini geçer, insertable) ama
    // Block Types §5.15'e göre bu tipte bir Block'un VAR OLMASI ihlaldir
    // (BT·PRJ-01/02, L2 mandatory). Ham-entity (vacuous) davranışında PRJ-01
    // `snapshot?.kind !== "block"` dalına düşüp passthrough (PASS) verirdi;
    // gerçek BlockSnapshot ile `block.type` GERÇEKTEN denetlenir ve FAIL
    // üretir — Finding 2'nin kapatıldığının doğrudan, davranışsal kanıtı.
    const blockId = await insertBlock("prerequisite");

    const result = await validationService.runForPhase(`block:${blockId}`, "draft");
    expect(result.kind).toBe("fail");
    // BT·PRJ-01 → VAL-2003, BT·PRJ-02 → VAL-2004 (registry-data, L2_STRUCTURE).
    const failedCodes = result.violations.map((v) => v.code);
    expect(failedCodes).toContain("VAL-2003");
  });

  it("REGRESYON MUHAFIZI: assembler'ı ATLAYAN ham `Concept` entity'si asSnapshot() için `null` verir (bu yüzden loadSnapshot toplama YAPAR)", async () => {
    if (!dbAvailable) return skipMessage("snapshot gap proof — DB yok");
    const conceptId = randomUUID();
    createdConceptIds.push(conceptId);
    const rawConcept = {
      id: conceptId,
      unitOwnerId: randomUUID(),
      domainOwnerId: randomUUID(),
      canonicalName: `Test Kavram ${randomUUID()}`,
      shortDefinition: "Test.",
      subject: "matematik",
      lifecycleStatus: "draft",
    } as const;
    await db.insert(concept).values(rawConcept);

    const conceptRepo = new DrizzleConceptRepository();
    const { ConceptId } = await import("@/domain/knowledge-engine/shared/ids");
    const loaded = await conceptRepo.findById(ConceptId(conceptId));
    expect(loaded).not.toBeNull();

    // HAM entity (loadSnapshot'ı ATLAYARAK doğrudan motora verilen) — kind
    // YOK, dolayısıyla asSnapshot() null döner. Servis artık bu ham veriyi
    // motora VERMEZ (loadSnapshot toplama yapar); bu test yalnızca ham yolun
    // hâlâ vacuous olduğunu (assembly'nin gerekçesini) sabitler.
    expect(asSnapshot(loaded)).toBeNull();

    const result = engine.run({ entityRef: `concept:${conceptId}`, entityData: loaded }, "draft", registry);
    // Ham veriyle: S-01..S-05 (L1) `snapshot?.kind !== "block"` dalına düşer →
    // hepsi yapısal `true`; sonuç PASS'tir, içerik gerçekte doğrulanmamış
    // olsa bile (bu YÜZDEN loadSnapshot gerçek snapshot toplar).
    expect(result.kind).toBe("pass");
    expect(result.violations).toHaveLength(0);
  });

  /**
   * P2-G — `learning_objective` snapshot kablolaması. Kök neden ARTIK
   * yanlış: `LearningObjectiveRepository.findById` P2-F'te eklendi,
   * `LearningObjectiveSnapshot` `snapshot.ts`de zaten frozen olarak
   * tanımlıydı ama hiç DOLDURULMUYORDU — `runForPhase("learning_objective:
   * ...", ...)` her zaman IMPLEMENTATION BLOCKED fırlatırdı. P-06 (yasak
   * Bloom fiili, VAL-6006, L6_PEDAGOGICAL) `kind === "learning_objective"`e
   * dallanan TEK kuraldır (grep ile doğrulandı) — bu yüzden bu kural şimdiye
   * dek fiilen ERİŞİLEMEZDİ. L6_PEDAGOGICAL yalnızca `review`/`publish`/
   * `update` fazlarında çalışır (`engine.ts` `PHASE_LEVELS`), `draft`/
   * `deprecate`de DEĞİL — testler bu yüzden `"review"` fazını kullanır.
   *
   * ÖNEMLİ (ampirik olarak keşfedildi, debug script ile doğrulandı): L7
   * EDITORIAL üç KOŞULSUZ mandatory kural taşır — `EG · ED-10` (VAL-7034,
   * "insan reviewer onay kaydı yok, asla otomatik PASS verilmez", §6.3),
   * `EG · F8` (VAL-7008, "olgu-yorum karışımı makineyle deterministik
   * denetlenemez, Manual"), `EG · F10` (VAL-7010, `block.type ===
   * "common_mistake"` DIŞINDA her zaman false). Bunların HİÇBİRİ learning_
   * objective'e ÖZGÜ DEĞİLDİR — review/publish/update fazında HERHANGİ bir
   * entity (block dahil) için de aynı şekilde tetiklenir; bu üçü zaten
   * Category D/E (insan onayı/semantik, makine-denetlenemez) olarak
   * belgelidir (`review.service.ts`in "EX-2..EX-6 fail-closed kalır" notu).
   * Bu yüzden `runForPhase(..., "review")`in TOPLAM `result.kind`i learning_
   * objective içeriği ne olursa olsun HER ZAMAN "fail"dir — testler bu
   * yüzden toplam `kind` yerine SPESİFİK VAL-6006 kodunun varlığını/
   * yokluğunu denetler (P-06'nın GERÇEKTEN çalıştığının doğru kanıtı).
   */
  describe("learning_objective — P2-G snapshot kablolaması", () => {
    it("mutlu yol: izinli Bloom fiili (P-06 registry'de) → VAL-6006 YOK (P-06 PASS), sonuç kalıcı kılınır", async () => {
      if (!dbAvailable) return skipMessage("learning_objective happy path — DB yok");
      const loId = await insertLearningObjective("açıklar");
      const entityRef = `learning_objective:${loId}`;
      createdValidationResultEntityRefs.push(entityRef);

      const result = await validationService.runForPhase(entityRef, "review");
      const codes = result.violations.map((v) => v.code);
      expect(codes).not.toContain("VAL-6006");

      const persisted = await new DrizzleValidationResultRepository().findLatestForEntity(entityRef);
      expect(persisted?.registryVersion).toBe(registry.version);
      expect(persisted?.violations.map((v) => v.code)).not.toContain("VAL-6006");
    });

    it("gerçek kural ihlali: yasak Bloom fiili (bloom-verb.ts §5.3) → P-06 (VAL-6006) FAIL, review fazı FAIL", async () => {
      if (!dbAvailable) return skipMessage("learning_objective P-06 fail — DB yok");
      const loId = await insertLearningObjective("bilir");
      const entityRef = `learning_objective:${loId}`;
      createdValidationResultEntityRefs.push(entityRef);

      const result = await validationService.runForPhase(entityRef, "review");
      expect(result.kind).toBe("fail");
      const codes = result.violations.map((v) => v.code);
      expect(codes).toContain("VAL-6006");
    });

    it("entity bulunamadı: var olmayan learning_objective id'si → mevcut dört kind ile AYNI 'bulunamadı' hatası (ÖZEL bir IMPLEMENTATION BLOCKED mesajı DEĞİL)", async () => {
      if (!dbAvailable) return skipMessage("learning_objective not found — DB yok");
      const entityRef = `learning_objective:${randomUUID()}`;
      await expect(validationService.runForPhase(entityRef, "review")).rejects.toThrow(/bulunamadı/);
    });

    it("append-only / tekrar semantiği: AYNI entity için iki ardışık koşu İKİ ayrı validation_result satırı yazar (persist'in var olan sözleşmesi — üzerine yazma YOK), findLatestForEntity SONUNCUYU döner", async () => {
      if (!dbAvailable) return skipMessage("learning_objective idempotency — DB yok");
      const loId = await insertLearningObjective("bilir");
      const entityRef = `learning_objective:${loId}`;
      createdValidationResultEntityRefs.push(entityRef);

      const first = await validationService.runForPhase(entityRef, "review");
      const second = await validationService.runForPhase(entityRef, "review");
      expect(first.kind).toBe("fail");
      expect(second.kind).toBe("fail");

      const rows = await db.select().from(validationResult).where(eq(validationResult.entityRef, entityRef));
      expect(rows).toHaveLength(2);

      const latest = await new DrizzleValidationResultRepository().findLatestForEntity(entityRef);
      expect(latest?.kind).toBe("fail");
    });

    it("ReviewService.assertExit artık learning_objective contentRef'i için GERÇEKTEN değerlendirir (önceden HER ZAMAN throw+fail-closed idi, şimdi throw ETMEZ, EX-7 spesifik olarak PASS eder)", async () => {
      if (!dbAvailable) return skipMessage("learning_objective assertExit — DB yok");
      const loId = await insertLearningObjective("açıklar");
      const entityRef = `learning_objective:${loId}`;
      createdValidationResultEntityRefs.push(entityRef);

      const exitGate = await reviewService.assertExit(entityRef);
      // EX-1 önceki testte belgelenen ÜÇ önkoşulsuz L7 mandatory kuralı
      // (ED-10/F8/F10) yüzünden HER ZAMAN failedCriteria'dadır — bu learning_
      // objective'e özgü DEĞİLDİR, `assertExit`in ÖNCEKİ "her zaman throw"
      // davranışıyla KARIŞTIRILMAMALIDIR. Asıl kanıt: throw ARTIK olmaz
      // (`assertExit` normal döner, catch bloğuna hiç girmez) VE EX-7
      // (M-03..M-07 içerik-tutarlılığı, L7'den TAMAMEN bağımsız) GERÇEKTEN
      // PASS eder — önceki "her zaman throw → EX-1 VE EX-7 ikisi de otomatik
      // failed" davranışında EX-7 ASLA pass olamazdı.
      expect(exitGate.failedCriteria).toContain("EX-1");
      expect(exitGate.failedCriteria).not.toContain("EX-7");
      expect(exitGate.failedCriteria).toContain("EX-2");
    });
  });

  /**
   * P2-H.4 — EX-4 ("Editoryal DoD karşılandı", Review_Workflow.md §9,
   * kaynak Editorial_Guidelines.md §12 ED-1..10). Önceden `assertExit`
   * EX-4'ü KOŞULSUZ olarak `failedCriteria`ya EKLERDİ (sabit tohum) —
   * artık EX-1/EX-7 ile AYNI mekanizmayla, GERÇEK `runForPhase` sonucundan
   * hesaplanır: `EG · ED-1`..`ED-10` (hepsi zaten L7_EDITORIAL + mandatory,
   * `eg-rules.ts`) ihlallerinden. `ED-10` ("editoryal reviewer onayı
   * alındı") insan-onay-kaydı YOK olduğu için KALICI olarak `false`
   * döner — bu yüzden EX-4 bugün pratikte HER ZAMAN başarısız kalır, ama
   * bu test SPESİFİK OLARAK kanıtın GERÇEK olduğunu (VAL-7034'ün fiilen
   * `result.violations`de bulunduğunu) doğrular — sabit bir tohumla
   * KARIŞTIRILMAMASI için.
   */
  describe("EX-4 Editorial DoD — P2-H.4", () => {
    it("gerçek blok için EX-4, GERÇEK ED-10 (VAL-7034) kanıtından hesaplanır (sabit tohum DEĞİL)", async () => {
      if (!dbAvailable) return skipMessage("EX-4 real evidence — DB yok");
      const blockId = await insertBlock("definition");
      const entityRef = `block:${blockId}`;

      const runResult = await validationService.runForPhase(entityRef, "review");
      const violationCodes = runResult.violations.map((v) => v.code);
      expect(violationCodes).toContain("VAL-7034"); // EG · ED-10 — kalıcı olarak mandatory FAIL

      const exitGate = await reviewService.assertExit(entityRef);
      expect(exitGate.failedCriteria).toContain("EX-4");
    });

    it("assertExit'in throw yoluyla (geçersiz entityRef) fail-closed davranışı EX-4'ü de içerir (EX-1/EX-7 ile AYNI catch bloğu)", async () => {
      if (!dbAvailable) return skipMessage("EX-4 throw path — DB yok");
      const gate = await reviewService.assertExit("block:x");
      expect(gate.failedCriteria).toContain("EX-1");
      expect(gate.failedCriteria).toContain("EX-4");
      expect(gate.failedCriteria).toContain("EX-7");
    });
  });
});

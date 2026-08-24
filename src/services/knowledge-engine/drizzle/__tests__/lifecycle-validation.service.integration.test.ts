import { randomUUID } from "node:crypto";
import { inArray } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { block, blockVersion, concept, page, validationResult } from "@/db/schema";
import { BlockId, FactNodeId, LearningObjectiveId, PageId, UserId } from "@/domain/knowledge-engine/shared/ids";
import { isErr, isOk } from "@/domain/knowledge-engine/shared/result";
import type { ValidationEngine, ValidationRegistry } from "@/domain/knowledge-engine/validation/types";
import { formatEntityRef } from "../entity-ref";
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
import { createTestWiring } from "./wiring";

const wiring = createTestWiring();

describe("DrizzleLifecycleService", () => {
  let dbAvailable = false;
  const createdBlockIds: string[] = [];
  const createdPageIds: string[] = [];
  const createdConceptIds: string[] = [];

  beforeEach(async () => {
    dbAvailable = await keDbAvailable();
  });

  afterEach(async () => {
    if (!dbAvailable) return;
    if (createdBlockIds.length > 0) {
      // block_version.block_id -> block RESTRICT — block silinmeden ÖNCE bu satırlar silinmeli.
      await db.delete(blockVersion).where(inArray(blockVersion.blockId, createdBlockIds));
      await db.delete(block).where(inArray(block.id, createdBlockIds));
      createdBlockIds.length = 0;
    }
    if (createdPageIds.length > 0) {
      await db.delete(page).where(inArray(page.id, createdPageIds));
      createdPageIds.length = 0;
    }
    if (createdConceptIds.length > 0) {
      await db.delete(concept).where(inArray(concept.id, createdConceptIds));
      createdConceptIds.length = 0;
    }
  });

  async function seedBlock(status: "draft" | "review" | "approved" = "draft") {
    const id = BlockId(randomUUID());
    createdBlockIds.push(id);
    await wiring.repos.blockRepo.insert({
      id,
      type: "definition",
      plane: "knowledge",
      subject: "matematik",
      status,
      scope: "KPSS/tr-TR",
      latestPublishedVersion: null,
      supportsRef: null,
      unitOwnerId: UserId(randomUUID()),
      domainOwnerId: UserId(randomUUID()),
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    return id;
  }

  it("izin verilmeyen geçiş (durum atlama, AP-26) — DB'ye dokunmadan reddedilir", async () => {
    const result = await wiring.services.lifecycleService.transition("block:x", "draft", "published", "author");
    expect(isErr(result)).toBe(true);
    if (isErr(result)) expect(result.error.reason).toBe("state_skip_forbidden");
  });

  it("ileri sıçrama (review->published) reddedilir", async () => {
    const result = await wiring.services.lifecycleService.transition("block:x", "review", "published", "author");
    expect(isErr(result)).toBe(true);
  });

  it("geçerli geçiş (draft->review): GERÇEK DB — kalıcı kılınır (P2-C, Sprint 3 boşluğu kapatıldı)", async () => {
    if (!dbAvailable) return skipMessage("LifecycleService.transition block draft->review");
    const blockId = await seedBlock("draft");

    const result = await wiring.services.lifecycleService.transition(formatEntityRef("block", blockId), "draft", "review", "author");
    expect(result).toEqual({ ok: true, value: "review" });

    const persisted = await wiring.repos.blockRepo.findById(blockId);
    expect(persisted?.status).toBe("review");
  });

  it("geçerli geri-dönüş geçişi (review->draft, revizyon) de GERÇEKTEN kalıcı kılınır", async () => {
    if (!dbAvailable) return skipMessage("LifecycleService.transition block review->draft");
    const blockId = await seedBlock("review");

    const result = await wiring.services.lifecycleService.transition(formatEntityRef("block", blockId), "review", "draft", "author");
    expect(result).toEqual({ ok: true, value: "draft" });

    const persisted = await wiring.repos.blockRepo.findById(blockId);
    expect(persisted?.status).toBe("draft");
  });

  /**
   * P2-J — Architecture §3.4 audit: `approved->published` eskiden YALNIZCA
   * `status`u güncelliyordu, `latest_published_version` HİÇBİR ZAMAN
   * yazılmıyordu (her Block için kalıcı olarak `null`, gerçek yayın
   * durumundan BAĞIMSIZ). Aşağıdaki dört test bu pointer'ın artık GERÇEKTEN,
   * doğru sürüme, tek atomik UPDATE'te yazıldığını uçtan uca kanıtlar.
   */
  describe("approved->published: latest_published_version pointer (P2-J)", () => {
    it("tek sürüm varsa pointer GERÇEKTEN o sürüme ayarlanır", async () => {
      if (!dbAvailable) return skipMessage("publish pointer single version");
      const blockId = await seedBlock("approved");
      await wiring.repos.blockRepo.insertVersion({
        blockId,
        version: "1.0.0",
        body: { text: "İçerik" },
        createdAt: new Date(),
        createdBy: UserId(randomUUID()),
      });

      const result = await wiring.services.lifecycleService.transition(
        formatEntityRef("block", blockId),
        "approved",
        "published",
        "reviewer",
      );
      expect(result).toEqual({ ok: true, value: "published" });

      const persisted = await wiring.repos.blockRepo.findById(blockId);
      expect(persisted?.status).toBe("published");
      expect(persisted?.latestPublishedVersion).toBe("1.0.0");
    });

    it("birden fazla sürüm varsa EN SON oluşturulan (createdAt) sürüm işaretlenir, ilk sürüm DEĞİL", async () => {
      if (!dbAvailable) return skipMessage("publish pointer multi version");
      const blockId = await seedBlock("approved");
      await wiring.repos.blockRepo.insertVersion({
        blockId,
        version: "1.0.0",
        body: { text: "İlk" },
        createdAt: new Date(Date.now() - 1000),
        createdBy: UserId(randomUUID()),
      });
      await wiring.repos.blockRepo.insertVersion({
        blockId,
        version: "2.0.0",
        body: { text: "Düzeltilmiş" },
        createdAt: new Date(),
        createdBy: UserId(randomUUID()),
      });

      const result = await wiring.services.lifecycleService.transition(
        formatEntityRef("block", blockId),
        "approved",
        "published",
        "reviewer",
      );
      expect(result).toEqual({ ok: true, value: "published" });

      const persisted = await wiring.repos.blockRepo.findById(blockId);
      expect(persisted?.latestPublishedVersion).toBe("2.0.0");
    });

    it("hiç block_version yoksa pointer null KALIR — geçiş yine de başarılı olur (yeni bir onay kuralı İCAT EDİLMEDİ)", async () => {
      if (!dbAvailable) return skipMessage("publish pointer no version");
      const blockId = await seedBlock("approved");

      const result = await wiring.services.lifecycleService.transition(
        formatEntityRef("block", blockId),
        "approved",
        "published",
        "reviewer",
      );
      expect(result).toEqual({ ok: true, value: "published" });

      const persisted = await wiring.repos.blockRepo.findById(blockId);
      expect(persisted?.status).toBe("published");
      expect(persisted?.latestPublishedVersion).toBeNull();
    });

    it("eşzamanlılık: CAS kaybeden pointer'ı DEĞİŞTİRMEZ; kazanan status+pointer'ı BİRLİKTE, tek atomik UPDATE'te yazar", async () => {
      if (!dbAvailable) return skipMessage("publish pointer concurrency");
      const blockId = await seedBlock("approved");
      await wiring.repos.blockRepo.insertVersion({
        blockId,
        version: "1.0.0",
        body: { text: "İçerik" },
        createdAt: new Date(),
        createdBy: UserId(randomUUID()),
      });

      const [r1, r2] = await Promise.all([
        wiring.services.lifecycleService.transition(formatEntityRef("block", blockId), "approved", "published", "reviewer"),
        wiring.services.lifecycleService.transition(formatEntityRef("block", blockId), "approved", "published", "reviewer"),
      ]);
      const results = [r1, r2];
      expect(results.filter(isOk)).toHaveLength(1);
      expect(results.filter(isErr)).toHaveLength(1);

      const persisted = await wiring.repos.blockRepo.findById(blockId);
      expect(persisted?.status).toBe("published");
      expect(persisted?.latestPublishedVersion).toBe("1.0.0");
    });

    it("draft->review gibi 'yayın olmayan' geçişler pointer'a DOKUNMAZ (yalnızca approved->published özel işlenir)", async () => {
      if (!dbAvailable) return skipMessage("non-publish transition leaves pointer alone");
      const blockId = await seedBlock("draft");
      await wiring.repos.blockRepo.insertVersion({
        blockId,
        version: "1.0.0",
        body: { text: "İçerik" },
        createdAt: new Date(),
        createdBy: UserId(randomUUID()),
      });

      await wiring.services.lifecycleService.transition(formatEntityRef("block", blockId), "draft", "review", "author");

      const persisted = await wiring.repos.blockRepo.findById(blockId);
      expect(persisted?.status).toBe("review");
      expect(persisted?.latestPublishedVersion).toBeNull();
    });
  });

  it("concept: geçerli geçiş gerçekten kalıcı kılınır (aynı dispatch, P2-C)", async () => {
    if (!dbAvailable) return skipMessage("LifecycleService.transition concept");
    const c = await wiring.services.conceptService.create(
      { canonicalName: `Test Kavram ${randomUUID()}`, shortDefinition: "Test.", subject: "matematik", unitOwnerId: UserId(randomUUID()), domainOwnerId: UserId(randomUUID()) },
      "author",
    );
    createdConceptIds.push(c.id);

    const result = await wiring.services.lifecycleService.transition(formatEntityRef("concept", c.id), "draft", "review", "author");
    expect(result).toEqual({ ok: true, value: "review" });
    expect((await wiring.repos.conceptRepo.findById(c.id))?.lifecycleStatus).toBe("review");
  });

  it("page: geçerli geçiş gerçekten kalıcı kılınır (aynı dispatch, P2-C)", async () => {
    if (!dbAvailable) return skipMessage("LifecycleService.transition page");
    const pageId = PageId(randomUUID());
    createdPageIds.push(pageId);
    await wiring.repos.pageRepo.insert({
      id: pageId,
      status: "draft",
      scope: "KPSS/tr-TR",
      unitOwnerId: UserId(randomUUID()),
      domainOwnerId: UserId(randomUUID()),
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const result = await wiring.services.lifecycleService.transition(formatEntityRef("page", pageId), "draft", "review", "author");
    expect(result).toEqual({ ok: true, value: "review" });
    expect((await wiring.repos.pageRepo.findById(pageId))?.status).toBe("review");
  });

  it("fact_node: KASITLI OLARAK hâlâ IMPLEMENTATION BLOCKED — şemada status kolonu yok (Category B, uydurulmadı)", async () => {
    await expect(
      wiring.services.lifecycleService.transition(formatEntityRef("fact_node", FactNodeId(randomUUID())), "draft", "review", "author"),
    ).rejects.toThrow(/IMPLEMENTATION BLOCKED/);
  });

  it("learning_objective: KASITLI OLARAK hâlâ IMPLEMENTATION BLOCKED — şemada status kolonu yok (Category B, uydurulmadı)", async () => {
    await expect(
      wiring.services.lifecycleService.transition(
        formatEntityRef("learning_objective", LearningObjectiveId(randomUUID())),
        "draft",
        "review",
        "author",
      ),
    ).rejects.toThrow(/IMPLEMENTATION BLOCKED/);
  });

  it("eşzamanlılık (gerçek DB): iki eşzamanlı geçiş isteğinden yalnızca biri kazanır, kaybeden tipli stale_state alır, DB bozulmaz (P2-C — advanceRfcStage/P2-B.1 ile aynı desen)", async () => {
    if (!dbAvailable) return skipMessage("LifecycleService.transition concurrency");
    const blockId = await seedBlock("draft");

    // `transition`in `from`i çağırandan PARAMETRE olarak gelir (kendi
    // okumaz, `advanceRfcStage`in aksine) — bu yüzden iki eşzamanlı istek
    // AYNI (from,to) ile PURE doğrulamayı HER ZAMAN ikisi de geçer; tek
    // ayrım noktası koşullu `updateStatusIfCurrent`dir. Kaybedenin reddi bu
    // yüzden DETERMİNİSTİK olarak `stale_state`dir (RFC'nin aksine
    // `invalid_stage_transition` olasılığı burada YOKTUR).
    const [r1, r2] = await Promise.all([
      wiring.services.lifecycleService.transition(formatEntityRef("block", blockId), "draft", "review", "author"),
      wiring.services.lifecycleService.transition(formatEntityRef("block", blockId), "draft", "review", "author"),
    ]);

    const results = [r1, r2];
    expect(results.filter(isOk)).toHaveLength(1);
    const losses = results.filter(isErr);
    expect(losses).toHaveLength(1);
    expect(losses[0]).toMatchObject({ ok: false, error: { reason: "stale_state", expectedFrom: "draft", to: "review" } });

    expect((await wiring.repos.blockRepo.findById(blockId))?.status).toBe("review");
  });
});

describe("DrizzleValidationService", () => {
  let dbAvailable = false;
  const createdConceptIds: string[] = [];
  const createdValidationResultEntityRefs: string[] = [];
  const createdBlockIds: string[] = [];

  const stubRegistry: ValidationRegistry = { version: "test-1", resolve: () => undefined, listByLevel: () => [] };
  const stubEngine: ValidationEngine = {
    run: (_input, _phase, registry) => ({ kind: "pass", violations: [], notEvaluated: [], registryVersion: registry.version }),
  };
  const validationService = new DrizzleValidationService(
    stubEngine,
    stubRegistry,
    new DrizzleConceptRepository(),
    new DrizzleFactNodeRepository(),
    new DrizzleBlockRepository(),
    new DrizzlePageRepository(),
    new DrizzleEdgeRepository(),
    new DrizzleLearningObjectiveRepository(),
    new DrizzleValidationResultRepository(),
    new ConsoleLogger({ module: "ke-validation-service-test" }),
  );

  beforeEach(async () => {
    dbAvailable = await keDbAvailable();
  });

  afterEach(async () => {
    if (!dbAvailable) return;
    if (createdValidationResultEntityRefs.length > 0) {
      await db.delete(validationResult).where(inArray(validationResult.entityRef, createdValidationResultEntityRefs));
      createdValidationResultEntityRefs.length = 0;
    }
    if (createdBlockIds.length > 0) {
      // block_version.block_id -> block RESTRICT — block silinmeden ÖNCE bu satırlar silinmeli.
      await db.delete(blockVersion).where(inArray(blockVersion.blockId, createdBlockIds));
      await db.delete(block).where(inArray(block.id, createdBlockIds));
      createdBlockIds.length = 0;
    }
    if (createdConceptIds.length > 0) {
      await db.delete(concept).where(inArray(concept.id, createdConceptIds));
      createdConceptIds.length = 0;
    }
  });

  it("var olmayan entity için hata fırlatır", async () => {
    if (!dbAvailable) return skipMessage("ValidationService not found");
    await expect(validationService.runForPhase(`concept:${randomUUID()}`, "draft")).rejects.toThrow();
  });

  it("var olan entity: motor çalışır, sonuç GERÇEKTEN persist edilir ve döner (eski Sprint 2 blocker'ı migration 0012 ile çözüldü)", async () => {
    if (!dbAvailable) return skipMessage("ValidationService persist round-trip");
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
    expect(result).toMatchObject({ kind: "pass", violations: [], registryVersion: "test-1" });

    const persisted = await new DrizzleValidationResultRepository().findLatestForEntity(entityRef);
    expect(persisted).toMatchObject({ kind: "pass", registryVersion: "test-1" });
  });

  /**
   * P2-G — `learning_objective` artık IMPLEMENTATION BLOCKED DEĞİLDİR
   * (`LearningObjectiveRepository.findById` P2-F'te eklendi, snapshot
   * kablolaması P2-G'de tamamlandı — bkz. `validation-engine-wiring.
   * integration.test.ts`teki asıl kapsamlı testler). Bu dosya frozen
   * stub-engine testidir; burada yalnızca var-olmayan bir learning_objective
   * artık DİĞER dört kind ile AYNI "bulunamadı" sözleşmesine tabi olduğu
   * (ÖZEL bir IMPLEMENTATION BLOCKED mesajı DEĞİL) doğrulanır.
   */
  it("var olmayan learning_objective için de AYNI 'bulunamadı' hatasını fırlatır (artık özel bir blocked mesajı YOK)", async () => {
    if (!dbAvailable) return skipMessage("ValidationService learning_objective not found");
    await expect(validationService.runForPhase(`learning_objective:${randomUUID()}`, "draft")).rejects.toThrow(
      /bulunamadı/,
    );
  });

  /**
   * P2-J — GERÇEK tüketici kanıtı: `assembleBlockSnapshot` (bkz.
   * `validation.service.ts`) `block.latestPublishedVersion` üzerinden
   * `version`u çözer. Pointer hiçbir zaman yazılmadığından bu alan HER
   * Block için HER ZAMAN `null` DÖNÜYORDU — icat edilmiş bir tüketici değil,
   * zaten bağlı, frozen bir kod yoluydu. `LifecycleService.transition`in
   * `approved->published`i artık pointer'ı da yazdığından, bu snapshot
   * ARTIK gerçek sürüm içeriğini taşır.
   */
  it("block: approved->published SONRASI, snapshot'ın version alanı GERÇEK içeriği taşır (eskiden HER ZAMAN null'du)", async () => {
    if (!dbAvailable) return skipMessage("ValidationService block snapshot version pointer");
    const capturedInputs: unknown[] = [];
    const capturingEngine: ValidationEngine = {
      run: (input, _phase, registry) => {
        capturedInputs.push(input);
        return { kind: "pass", violations: [], notEvaluated: [], registryVersion: registry.version };
      },
    };
    const capturingService = new DrizzleValidationService(
      capturingEngine,
      stubRegistry,
      new DrizzleConceptRepository(),
      new DrizzleFactNodeRepository(),
      new DrizzleBlockRepository(),
      new DrizzlePageRepository(),
      new DrizzleEdgeRepository(),
      new DrizzleLearningObjectiveRepository(),
      new DrizzleValidationResultRepository(),
      new ConsoleLogger({ module: "ke-validation-service-test-capture" }),
    );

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
      body: { text: "Gerçek içerik" },
      createdAt: new Date(),
      createdBy: UserId(randomUUID()),
    });
    const published = await wiring.services.lifecycleService.transition(
      formatEntityRef("block", blockId),
      "approved",
      "published",
      "reviewer",
    );
    expect(isOk(published)).toBe(true);

    const entityRef = formatEntityRef("block", blockId);
    createdValidationResultEntityRefs.push(entityRef);
    await capturingService.runForPhase(entityRef, "publish");

    expect(capturedInputs).toHaveLength(1);
    const { entityData } = capturedInputs[0] as { entityData: { kind: string; version: { version: string; body: unknown } | null } };
    const snapshot = entityData;
    expect(snapshot.kind).toBe("block");
    expect(snapshot.version).not.toBeNull();
    expect(snapshot.version?.version).toBe("1.0.0");
    expect(snapshot.version?.body).toEqual({ text: "Gerçek içerik" });
  });
});

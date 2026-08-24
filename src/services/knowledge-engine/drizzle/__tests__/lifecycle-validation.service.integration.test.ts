import { randomUUID } from "node:crypto";
import { and, asc, eq, inArray } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { block, blockVersion, concept, factNode, factNodeVersion, page, reviewRecord, validationResult } from "@/db/schema";
import { BlockId, ConceptId, FactNodeId, LearningObjectiveId, PageId, UserId } from "@/domain/knowledge-engine/shared/ids";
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
import { DrizzleReviewRepository } from "@/repositories/knowledge-engine/drizzle/review.repository";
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

  /**
   * P2-J.1 — Block publish pointer concurrency audit.
   *
   * P2-J'nin gerçeklemesi İKİ AYRI ifadeydi: `listVersions()` SELECT'i,
   * ardından `publishVersionIfCurrent()` UPDATE'i. `BlockService.
   * createVersion` blok durumuna göre HİÇBİR ŞEKİLDE kısıtlı DEĞİLDİR
   * (Content Spec §9.3: yayınlanmış içeriğe yeni sürüm eklenmek "her
   * değişiklik yeni bir sürüm üretir" diyerek AÇIKÇA normal sayılır) — bu
   * yüzden SEÇİM (SELECT) ile YAZMA (UPDATE) arasına, o pencerede eklenen
   * bir sürümün pointer'a HİÇ yansımadan KALICI olarak (published'dan geri
   * dönüş yoktur, AP-26) bayatlaması mümkündü.
   *
   * Aşağıdaki ilk test bu İKİ-ADIMLI deseni (artık kaldırılmış — kod
   * `publishLatestVersionIfCurrent`in TEK atomik UPDATE'ine geçti) doğrudan
   * ham Drizzle çağrılarıyla YENİDEN ÜRETİR — kaldırılmış bir metodu geri
   * çağırmadan, kusurun SINIFININ gerçek olduğunu kanıtlar. İkinci test,
   * GÜNCEL `publishLatestVersionIfCurrent`in aynı senaryoda GÜVENLİ
   * olduğunu — commit OLMAMIŞ eşzamanlı bir yazımın pointer'ı asla
   * etkilemediğini (Postgres'in kendi READ COMMITTED görünürlüğü, bayat bir
   * SELECT DEĞİL) — gerçek, kontrollü (uyku YOK) eşzamanlılıkla kanıtlar.
   */
  describe("publish pointer concurrency (P2-J.1)", () => {
    it("REPRODUCTION — artık kaldırılmış iki-adımlı tasarım: SELECT sonrası eklenen sürüm UPDATE'e YANSIMAZ, pointer kalıcı olarak bayatlar", async () => {
      if (!dbAvailable) return skipMessage("two-step design reproduction");
      const blockId = await seedBlock("approved");
      await wiring.repos.blockRepo.insertVersion({
        blockId,
        version: "1.0.0",
        body: { text: "İlk" },
        createdAt: new Date(),
        createdBy: UserId(randomUUID()),
      });

      // Adım 1 (eski tasarım): "hangi sürüm en son" AYRI bir SELECT'le seçilir.
      const versionsBeforePublish = await db
        .select({ version: blockVersion.version })
        .from(blockVersion)
        .where(eq(blockVersion.blockId, blockId))
        .orderBy(asc(blockVersion.createdAt));
      const selectedVersion = versionsBeforePublish.at(-1)!.version;
      expect(selectedVersion).toBe("1.0.0");

      // Eşzamanlı yazar: SEÇİM tamamlandıktan SONRA, YAZMA'dan ÖNCE yeni bir sürüm ekler ve commit eder.
      await wiring.repos.blockRepo.insertVersion({
        blockId,
        version: "2.0.0",
        body: { text: "Eşzamanlı düzeltme" },
        createdAt: new Date(),
        createdBy: UserId(randomUUID()),
      });

      // Adım 2 (eski tasarım): AYRI bir UPDATE, adım 1'in BAYATLAMIŞ sonucunu kullanır.
      await db
        .update(block)
        .set({ status: "published", latestPublishedVersion: selectedVersion, updatedAt: new Date() })
        .where(and(eq(block.id, blockId), eq(block.status, "approved")));

      const persisted = await wiring.repos.blockRepo.findById(blockId);
      expect(persisted?.status).toBe("published");
      // KUSUR: pointer "1.0.0"da donar; "2.0.0" block_version'da GERÇEKTEN var
      // ama pointer'a HİÇ yansımaz — ve published'dan geri dönüş olmadığından
      // (AP-26) bu KALICIDIR.
      expect(persisted?.latestPublishedVersion).toBe("1.0.0");
      const allVersions = await db
        .select({ version: blockVersion.version })
        .from(blockVersion)
        .where(eq(blockVersion.blockId, blockId))
        .orderBy(asc(blockVersion.createdAt));
      expect(allVersions.map((v) => v.version)).toEqual(["1.0.0", "2.0.0"]);
    });

    it("GÜNCEL publishLatestVersionIfCurrent: commit OLMAMIŞ eşzamanlı bir sürüm pointer'ı ETKİLEMEZ (bayat SELECT değil, Postgres'in kendi görünürlüğü)", async () => {
      if (!dbAvailable) return skipMessage("concurrent uncommitted write visibility");
      const blockId = await seedBlock("approved");
      await wiring.repos.blockRepo.insertVersion({
        blockId,
        version: "1.0.0",
        body: { text: "İlk" },
        createdAt: new Date(),
        createdBy: UserId(randomUUID()),
      });

      let notifyInsertIssued!: () => void;
      const insertIssued = new Promise<void>((resolve) => {
        notifyInsertIssued = resolve;
      });
      let releaseWriter!: () => void;
      const writerCanCommit = new Promise<void>((resolve) => {
        releaseWriter = resolve;
      });

      const writerTxDone = db.transaction(async (tx) => {
        await tx.insert(blockVersion).values({
          blockId,
          version: "2.0.0",
          body: { text: "Commit edilmemiş eşzamanlı yazım" },
          createdAt: new Date(),
          createdBy: randomUUID(),
        });
        notifyInsertIssued();
        await writerCanCommit;
      });

      // V2 artık INSERT edilmiş ama HENÜZ commit edilmemiş durumda.
      await insertIssued;

      const published = await wiring.services.lifecycleService.transition(
        formatEntityRef("block", blockId),
        "approved",
        "published",
        "reviewer",
      );
      expect(published).toEqual({ ok: true, value: "published" });

      // Commit edilmemiş V2 GÖRÜNMEZ olmalı — pointer V1'i seçer, ASLA
      // "boş sonuç"/hata/askıda kalma değil (Postgres READ COMMITTED: her
      // ifade yalnızca KENDİ başlangıcından ÖNCE commit edilmiş satırları görür).
      let persisted = await wiring.repos.blockRepo.findById(blockId);
      expect(persisted?.status).toBe("published");
      expect(persisted?.latestPublishedVersion).toBe("1.0.0");

      // Yazar artık commit edebilir.
      releaseWriter();
      await writerTxDone;

      // V2 şimdi block_version'da GERÇEKTEN var — ama Block zaten "published"
      // olduğundan ve bu durumdan geri dönüş yoktur (AP-26), pointer "1.0.0"da
      // kalır. Bu, P2-J.1'in Category D bulgusunu belgeler (bkz. sohbet
      // raporu): yayın SONRASI yeni sürümün pointer'ı OTOMATİK güncelleyip
      // güncellemeyeceği Content Spec §9.3/Architecture §8.7 "Update" fazının
      // hiçbir yerde bağlı olmayan bir ürün/iş akışı kararıdır — bu görev
      // KASITLI OLARAK dokunmaz.
      const allVersions = await db
        .select({ version: blockVersion.version })
        .from(blockVersion)
        .where(eq(blockVersion.blockId, blockId))
        .orderBy(asc(blockVersion.createdAt));
      expect(allVersions.map((v) => v.version)).toEqual(["1.0.0", "2.0.0"]);
      persisted = await wiring.repos.blockRepo.findById(blockId);
      expect(persisted?.latestPublishedVersion).toBe("1.0.0");
    });

    it("GÜNCEL publishLatestVersionIfCurrent: publish BAŞLAMADAN ÖNCE commit edilen eşzamanlı sürüm DOĞRU şekilde seçilir (ayrı bir SELECT YOK — TEK ifade her zaman güncel commit edilmiş durumu okur)", async () => {
      if (!dbAvailable) return skipMessage("concurrent committed write visibility");
      const blockId = await seedBlock("approved");
      await wiring.repos.blockRepo.insertVersion({
        blockId,
        version: "1.0.0",
        body: { text: "İlk" },
        createdAt: new Date(),
        createdBy: UserId(randomUUID()),
      });

      // Eşzamanlı yazar: TAM commit edilir (barrier yok, gerçek bağımsız yazım).
      await wiring.repos.blockRepo.insertVersion({
        blockId,
        version: "2.0.0",
        body: { text: "Commit edilmiş eşzamanlı yazım" },
        createdAt: new Date(),
        createdBy: UserId(randomUUID()),
      });

      const published = await wiring.services.lifecycleService.transition(
        formatEntityRef("block", blockId),
        "approved",
        "published",
        "reviewer",
      );
      expect(published).toEqual({ ok: true, value: "published" });

      const persisted = await wiring.repos.blockRepo.findById(blockId);
      expect(persisted?.latestPublishedVersion).toBe("2.0.0");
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
  const createdFactNodeIds: string[] = [];

  const stubRegistry: ValidationRegistry = { version: "test-1", resolve: () => undefined, listByLevel: () => [] };
  const stubEngine: ValidationEngine = {
    run: (_input, _phase, registry) => ({ kind: "pass", violations: [], notEvaluated: [], registryVersion: registry.version }),
  };
  const reviewRepoForValidation = new DrizzleReviewRepository();
  const validationService = new DrizzleValidationService(
    stubEngine,
    stubRegistry,
    new DrizzleConceptRepository(),
    new DrizzleFactNodeRepository(),
    new DrizzleBlockRepository(),
    new DrizzlePageRepository(),
    new DrizzleEdgeRepository(),
    new DrizzleLearningObjectiveRepository(),
    reviewRepoForValidation,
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
      reviewRepoForValidation,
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

  /**
   * P2-L — `runForVersion` uçtan uca kanıt. `runForPhase` KASITLI OLARAK
   * hiçbir testte bir DAHA çağrılmaz beklentisiyle değişmez bırakılmadı;
   * aşağıdaki ilk test bunu doğrudan KANITLAR (P2-L Section 12.A) — aynı
   * fixture üzerinde `runForPhase("update")` hâlâ pointer'ın (V1) işaret
   * ettiği sürümü doğrular, YENİ aday sürüme (V2) HİÇ bakmaz.
   */
  describe("runForVersion — exact-version validation (P2-L)", () => {
    function capturingValidationService() {
      const capturedInputs: unknown[] = [];
      const capturingEngine: ValidationEngine = {
        run: (input, _phase, registry) => {
          capturedInputs.push(input);
          return { kind: "pass", violations: [], notEvaluated: [], registryVersion: registry.version };
        },
      };
      const service = new DrizzleValidationService(
        capturingEngine,
        stubRegistry,
        new DrizzleConceptRepository(),
        new DrizzleFactNodeRepository(),
        new DrizzleBlockRepository(),
        new DrizzlePageRepository(),
        new DrizzleEdgeRepository(),
        new DrizzleLearningObjectiveRepository(),
        reviewRepoForValidation,
        new DrizzleValidationResultRepository(),
        new ConsoleLogger({ module: "ke-validation-service-test-runforversion" }),
      );
      return { service, capturedInputs };
    }

    /** published Block (V1) + yayınlanmamış aday sürüm (V2) — Content Spec §9.3: published bir Block'a yeni sürüm eklenmesi normaldir. */
    async function seedPublishedBlockWithCandidate(): Promise<BlockId> {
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
      // V2 aday olarak eklenir — Block "published" KALIR (AP-26, Content Spec §9.3).
      await wiring.repos.blockRepo.insertVersion({
        blockId,
        version: "2.0.0",
        body: { text: "Yeni aday içerik" },
        createdAt: new Date(),
        createdBy: UserId(randomUUID()),
      });
      return blockId;
    }

    it("MEVCUT runForPhase(block:B,'update') DEĞİŞMEDİ: hâlâ latestPublishedVersion'ı (V1) doğrular, V2 adayına HİÇ bakmaz, version=NULL persist eder", async () => {
      if (!dbAvailable) return skipMessage("runForPhase unchanged proof");
      const blockId = await seedPublishedBlockWithCandidate();
      const { service, capturedInputs } = capturingValidationService();

      const entityRef = formatEntityRef("block", blockId);
      createdValidationResultEntityRefs.push(entityRef);
      await service.runForPhase(entityRef, "update");

      expect(capturedInputs).toHaveLength(1);
      const { entityData } = capturedInputs[0] as { entityData: { kind: string; version: { version: string } | null } };
      expect(entityData.kind).toBe("block");
      expect(entityData.version?.version).toBe("1.0.0");

      const rows = await db.select({ version: validationResult.version }).from(validationResult).where(eq(validationResult.entityRef, entityRef));
      expect(rows).toHaveLength(1);
      expect(rows[0]?.version).toBeNull();
    });

    it("YENİ runForVersion(block:B,'2.0.0','update') TAM V2'yi doğrular — V1'i DEĞİL, pointer'a HİÇ bakmaz, version='2.0.0' persist eder", async () => {
      if (!dbAvailable) return skipMessage("runForVersion targets exact candidate");
      const blockId = await seedPublishedBlockWithCandidate();
      const { service, capturedInputs } = capturingValidationService();

      const entityRef = formatEntityRef("block", blockId);
      createdValidationResultEntityRefs.push(entityRef);
      await service.runForVersion(entityRef, "2.0.0", "update");

      expect(capturedInputs).toHaveLength(1);
      const { entityData } = capturedInputs[0] as {
        entityData: { kind: string; version: { version: string; body: unknown } | null };
      };
      expect(entityData.kind).toBe("block");
      expect(entityData.version?.version).toBe("2.0.0");
      expect(entityData.version?.body).toEqual({ text: "Yeni aday içerik" });

      const persistedEvidence = await wiring.repos.validationResultRepo.findLatestForEntityVersion(entityRef, "2.0.0");
      expect(persistedEvidence).not.toBeNull();
      expect(persistedEvidence?.kind).toBe("pass");

      // Bu görev PROMOSYON yapmaz — pointer/status DOKUNULMADAN kalır.
      const persistedBlock = await wiring.repos.blockRepo.findById(blockId);
      expect(persistedBlock?.status).toBe("published");
      expect(persistedBlock?.latestPublishedVersion).toBe("1.0.0");
    });

    it("var olmayan aday sürüm (V99): FAIL-CLOSED fırlatır, en son yayınlanan/oluşturulan sürüme SESSİZCE geri düşmez, hiçbir kanıt kalıcı KILINMAZ", async () => {
      if (!dbAvailable) return skipMessage("runForVersion missing version fail-closed");
      const blockId = await seedPublishedBlockWithCandidate();
      const entityRef = formatEntityRef("block", blockId);

      await expect(validationService.runForVersion(entityRef, "9.9.9", "update")).rejects.toThrow(/bulunamadı/);

      const evidence = await wiring.repos.validationResultRepo.findLatestForEntityVersion(entityRef, "9.9.9");
      expect(evidence).toBeNull();
    });

    it("append-only: V1 ve V2 için AYRI AYRI çalıştırılan runForVersion, İKİ kanıt satırını da sürümle AYIRT EDİLEBİLİR bırakır (üzerine yazma YOK)", async () => {
      if (!dbAvailable) return skipMessage("append-only exact-version evidence");
      const blockId = await seedPublishedBlockWithCandidate();
      const entityRef = formatEntityRef("block", blockId);
      createdValidationResultEntityRefs.push(entityRef);

      await validationService.runForVersion(entityRef, "1.0.0", "update");
      await validationService.runForVersion(entityRef, "2.0.0", "update");

      const evidenceV1 = await wiring.repos.validationResultRepo.findLatestForEntityVersion(entityRef, "1.0.0");
      const evidenceV2 = await wiring.repos.validationResultRepo.findLatestForEntityVersion(entityRef, "2.0.0");
      expect(evidenceV1).not.toBeNull();
      expect(evidenceV2).not.toBeNull();

      const rows = await db.select({ version: validationResult.version }).from(validationResult).where(eq(validationResult.entityRef, entityRef));
      expect(rows.map((r) => r.version).sort()).toEqual(["1.0.0", "2.0.0"]);
    });

    it("desteklenmeyen varlık türleri (concept/page/learning_objective) için sürüm İCAT EDİLMEZ — açıkça fırlatır", async () => {
      await expect(validationService.runForVersion(`concept:${randomUUID()}`, "1.0.0", "draft")).rejects.toThrow(
        /sürüm kavramı taşımaz/,
      );
      await expect(validationService.runForVersion(`page:${randomUUID()}`, "1.0.0", "draft")).rejects.toThrow(
        /sürüm kavramı taşımaz/,
      );
      await expect(
        validationService.runForVersion(`learning_objective:${randomUUID()}`, "1.0.0", "draft"),
      ).rejects.toThrow(/sürüm kavramı taşımaz/);
    });

    it("FactNode: runForVersion TAM V2'yi doğrular (latestPublishedVersion HİÇ okunmaz/değiştirilmez); var olmayan sürüm FAIL-CLOSED kalır", async () => {
      if (!dbAvailable) return skipMessage("FactNode exact-version validation");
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

      const factNodeId = FactNodeId(randomUUID());
      createdFactNodeIds.push(factNodeId);
      await wiring.repos.factNodeRepo.insert({
        id: factNodeId,
        conceptId: ConceptId(conceptId),
        volatilityTier: "stable",
        latestPublishedVersion: null,
        unitOwnerId: UserId(randomUUID()),
        domainOwnerId: UserId(randomUUID()),
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      await wiring.repos.factNodeRepo.insertVersion({
        factNodeId,
        version: "1.0.0",
        canonicalValue: "İlk değer",
        createdAt: new Date(),
      });
      await wiring.repos.factNodeRepo.insertVersion({
        factNodeId,
        version: "2.0.0",
        canonicalValue: "Aday değer",
        createdAt: new Date(),
      });

      const { service, capturedInputs } = capturingValidationService();
      const entityRef = formatEntityRef("fact_node", factNodeId);
      createdValidationResultEntityRefs.push(entityRef);
      await service.runForVersion(entityRef, "2.0.0", "update");

      expect(capturedInputs).toHaveLength(1);
      const { entityData } = capturedInputs[0] as {
        entityData: { kind: string; version: { version: string; canonicalValue: string } | null };
      };
      expect(entityData.kind).toBe("fact_node");
      expect(entityData.version?.version).toBe("2.0.0");
      expect(entityData.version?.canonicalValue).toBe("Aday değer");

      const persistedEvidence = await wiring.repos.validationResultRepo.findLatestForEntityVersion(entityRef, "2.0.0");
      expect(persistedEvidence).not.toBeNull();

      const persistedFactNode = await wiring.repos.factNodeRepo.findById(factNodeId);
      expect(persistedFactNode?.latestPublishedVersion).toBeNull();

      await expect(validationService.runForVersion(entityRef, "9.9.9", "update")).rejects.toThrow(/bulunamadı/);
      const missingEvidence = await wiring.repos.validationResultRepo.findLatestForEntityVersion(entityRef, "9.9.9");
      expect(missingEvidence).toBeNull();
    });
  });
});

/**
 * P2-M/P2-M.1 — EG · ED-10 / VAL-7034 GERÇEK insan-onayı kanıtı, uçtan uca.
 * `wiring.services.validationService`/`reviewService` GERÇEK
 * `ValidationPipeline` + `StaticRuleLoader` registry + gerçek
 * `ReviewRepository`yle kurulur (stub motor DEĞİL) — ED-10'un GERÇEKTEN
 * `review_record`i okuduğunu kanıtlamak için motor sahte olamaz.
 *
 * P2-M.1 — onay fixture'ları artık GERÇEK `DrizzleReviewService.
 * submitOutcome` üzerinden kurulur (`ReviewRepository.append`e DOĞRUDAN
 * çağrı YOK): `submitOutcome`in `assertExit`e olan döngüsel bağımlılığı
 * kaldırıldı (bkz. `review.service.ts` doc'u) — dört-göz sonrası insan
 * kararı artık KOŞULSUZ kaydedilir.
 */
describe("ED-10 real human-approval evidence (P2-M/P2-M.1)", () => {
  let dbAvailable = false;
  const createdBlockIds: string[] = [];
  const createdReviewRecordIds: string[] = [];
  const createdValidationResultEntityRefs: string[] = [];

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
    if (createdBlockIds.length > 0) {
      await db.delete(blockVersion).where(inArray(blockVersion.blockId, createdBlockIds));
      await db.delete(block).where(inArray(block.id, createdBlockIds));
      createdBlockIds.length = 0;
    }
  });

  /** published Block (V1) + yayınlanmamış aday sürüm V2 (yazarı `authorId`). */
  async function seedPublishedBlockWithCandidate(authorId: string): Promise<BlockId> {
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
    // V2 aday olarak eklenir — Block "published" KALIR (Content Spec §9.3).
    await wiring.repos.blockRepo.insertVersion({
      blockId,
      version: "2.0.0",
      body: { text: "Yeni aday içerik" },
      createdAt: new Date(),
      createdBy: UserId(authorId),
    });
    return blockId;
  }

  /**
   * P2-M.1 — GERÇEK, production `DrizzleReviewService.submitOutcome`
   * çağrılır (artık `ReviewRepository.append`e doğrudan gerek YOK — P2-M.1
   * `submitOutcome`in `assertExit`e bağımlılığını KALDIRDI: insan kararı
   * dört-göz sonrası KOŞULSUZ kaydedilir, bkz. `review.service.ts` doc'u).
   */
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

  it("ONAY ÖNCESİ: runForVersion(B,'2.0.0','update') VAL-7034 (ED-10) ihlali İÇERİR", async () => {
    if (!dbAvailable) return skipMessage("ED-10 before approval");
    const authorA = randomUUID();
    const blockId = await seedPublishedBlockWithCandidate(authorA);
    const entityRef = formatEntityRef("block", blockId);
    createdValidationResultEntityRefs.push(entityRef);

    const result = await wiring.services.validationService.runForVersion(entityRef, "2.0.0", "update");
    expect(result.violations.some((v) => v.code === "VAL-7034")).toBe(true);
  });

  it("dört-göz GERÇEKTEN engeller: aynı yazar (authorA) kendi V2'sini onaylamaya çalışırsa GERÇEK submitOutcome REDDEDER, HİÇBİR review_record YAZILMAZ", async () => {
    if (!dbAvailable) return skipMessage("four-eyes real rejection");
    const authorA = randomUUID();
    const blockId = await seedPublishedBlockWithCandidate(authorA);
    const entityRef = formatEntityRef("block", blockId);
    createdValidationResultEntityRefs.push(entityRef);

    const result = await wiring.services.reviewService.submitOutcome(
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
    expect(isErr(result)).toBe(true);
    if (isErr(result)) expect(result.error).toEqual({ reason: "reviewer_is_author" });

    const rows = await db.select({ id: reviewRecord.id }).from(reviewRecord).where(eq(reviewRecord.contentRef, entityRef));
    expect(rows).toHaveLength(0);

    const validationResultAfter = await wiring.services.validationService.runForVersion(entityRef, "2.0.0", "update");
    expect(validationResultAfter.violations.some((v) => v.code === "VAL-7034")).toBe(true);
  });

  it("FARKLI reviewer, GERÇEK submitOutcome ile onaylayınca review_record'a yazılır, runForVersion(B,'2.0.0','update') artık VAL-7034 İÇERMEZ", async () => {
    if (!dbAvailable) return skipMessage("ED-10 after real approval");
    const authorA = randomUUID();
    const reviewerB = randomUUID();
    const blockId = await seedPublishedBlockWithCandidate(authorA);
    const entityRef = formatEntityRef("block", blockId);
    createdValidationResultEntityRefs.push(entityRef);

    const approved = await realApprove(entityRef, "2.0.0", reviewerB);
    expect(isOk(approved)).toBe(true);

    const rows = await db.select({ id: reviewRecord.id }).from(reviewRecord).where(eq(reviewRecord.contentRef, entityRef));
    expect(rows).toHaveLength(1);

    const result = await wiring.services.validationService.runForVersion(entityRef, "2.0.0", "update");
    expect(result.violations.some((v) => v.code === "VAL-7034")).toBe(false);
  });

  it("V1'in onayı V2'YE SIZMAZ: V1 GERÇEKTEN onaylı, V2 onaysızken runForVersion(B,'2.0.0','update') HÂLÂ VAL-7034 İÇERİR", async () => {
    if (!dbAvailable) return skipMessage("approval does not leak across versions");
    const authorA = randomUUID();
    const reviewerB = randomUUID();
    const blockId = await seedPublishedBlockWithCandidate(authorA);
    const entityRef = formatEntityRef("block", blockId);
    createdValidationResultEntityRefs.push(entityRef);

    const approved = await realApprove(entityRef, "1.0.0", reviewerB); // yalnızca V1 onaylı, V2 DEĞİL
    expect(isOk(approved)).toBe(true);

    const result = await wiring.services.validationService.runForVersion(entityRef, "2.0.0", "update");
    expect(result.violations.some((v) => v.code === "VAL-7034")).toBe(true);
  });

  it("MEVCUT runForPhase (güncel-durum) hâlâ pointer'ın (V1) GERÇEK onay kanıtını değerlendirir — P2-L'nin hedef semantiği DEĞİŞMEDİ", async () => {
    if (!dbAvailable) return skipMessage("runForPhase current-state approval");
    const authorA = randomUUID();
    const reviewerB = randomUUID();
    const blockId = await seedPublishedBlockWithCandidate(authorA);
    const entityRef = formatEntityRef("block", blockId);
    createdValidationResultEntityRefs.push(entityRef);

    const approved = await realApprove(entityRef, "1.0.0", reviewerB); // V1 (pointer) onaylı, V2 aday onaysız
    expect(isOk(approved)).toBe(true);

    const result = await wiring.services.validationService.runForPhase(entityRef, "update");
    expect(result.violations.some((v) => v.code === "VAL-7034")).toBe(false);
  });

  /**
   * P2-N — `assertExitForVersion` uçtan uca kanıt. `assertExit`in KENDİSİ
   * (mevcut-durum/pointer hedefli) DEĞİŞMEDİ (Section 14) — yalnızca EX-5
   * artık ED-10 ile AYNI gerçek `review_record` kanıtından hesaplanır.
   */
  it("assertExit (mevcut-durum) DEĞİŞMEDİ: EX-5 artık pointer'ın (V1) GERÇEK onay kanıtını yansıtır, genel kapı hâlâ EX-2/3/6 nedeniyle FAIL", async () => {
    if (!dbAvailable) return skipMessage("assertExit current-state EX-5");
    const authorA = randomUUID();
    const reviewerB = randomUUID();
    const blockId = await seedPublishedBlockWithCandidate(authorA);
    const entityRef = formatEntityRef("block", blockId);
    createdValidationResultEntityRefs.push(entityRef);

    const approved = await realApprove(entityRef, "1.0.0", reviewerB); // yalnızca V1 (pointer) onaylı
    expect(isOk(approved)).toBe(true);

    const gate = await wiring.services.reviewService.assertExit(entityRef);
    expect(gate.failedCriteria).not.toContain("EX-5");
    expect(gate.passed).toBe(false); // EX-2/EX-3/EX-6 hâlâ kalıcı fail-closed
  });

  it("assertExitForVersion: V1 onaylı ama V2 onaysızken, TAM V2 için EX-5 HÂLÂ başarısız (pointer'a sızma YOK)", async () => {
    if (!dbAvailable) return skipMessage("assertExitForVersion EX-5 no leak");
    const authorA = randomUUID();
    const reviewerB = randomUUID();
    const blockId = await seedPublishedBlockWithCandidate(authorA);
    const entityRef = formatEntityRef("block", blockId);
    createdValidationResultEntityRefs.push(entityRef);

    const approved = await realApprove(entityRef, "1.0.0", reviewerB); // yalnızca V1
    expect(isOk(approved)).toBe(true);

    const gate = await wiring.services.reviewService.assertExitForVersion(entityRef, "2.0.0", "update");
    expect(gate.failedCriteria).toContain("EX-5");
  });

  it("assertExitForVersion: FARKLI reviewer V2'yi GERÇEKTEN onaylayınca, TAM V2 için EX-5 artık BAŞARILI", async () => {
    if (!dbAvailable) return skipMessage("assertExitForVersion EX-5 satisfied");
    const authorA = randomUUID();
    const reviewerB = randomUUID();
    const blockId = await seedPublishedBlockWithCandidate(authorA);
    const entityRef = formatEntityRef("block", blockId);
    createdValidationResultEntityRefs.push(entityRef);

    const approved = await realApprove(entityRef, "2.0.0", reviewerB);
    expect(isOk(approved)).toBe(true);

    const gate = await wiring.services.reviewService.assertExitForVersion(entityRef, "2.0.0", "update");
    expect(gate.failedCriteria).not.toContain("EX-5");
    expect(gate.passed).toBe(false); // genel kapı hâlâ EX-2/3/6 nedeniyle FAIL — bu görev O'nu ONARMAZ

    // Pointer DOKUNULMADAN kalır — bu yalnızca DEĞERLENDİRMEdir, tanıtım DEĞİL.
    const persisted = await wiring.repos.blockRepo.findById(blockId);
    expect(persisted?.latestPublishedVersion).toBe("1.0.0");
    expect(persisted?.status).toBe("published");
  });

  it("assertExitForVersion: aynı yazar onay DENEMESİ review_record YAZMAZ, TAM V2 için EX-5 HÂLÂ başarısız", async () => {
    if (!dbAvailable) return skipMessage("assertExitForVersion same-author no record");
    const authorA = randomUUID();
    const blockId = await seedPublishedBlockWithCandidate(authorA);
    const entityRef = formatEntityRef("block", blockId);
    createdValidationResultEntityRefs.push(entityRef);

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

    const rows = await db.select({ id: reviewRecord.id }).from(reviewRecord).where(eq(reviewRecord.contentRef, entityRef));
    expect(rows).toHaveLength(0);

    const gate = await wiring.services.reviewService.assertExitForVersion(entityRef, "2.0.0", "update");
    expect(gate.failedCriteria).toContain("EX-5");
  });
});

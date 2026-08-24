import { randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { pgClient } from "@/db/pg-client";
import { withRlsDb } from "@/db/rls-client";
import { createTestAuthUser, deleteTestAuthUser } from "@/db/__tests__/test-db";
import {
  adr,
  auditLog,
  block,
  concept,
  exceptionRecord,
  factNode,
  governanceEvent,
  learningObjective,
  overrideRecord,
  page,
  rfc,
  validationRule,
} from "@/db/schema";
import { UserId } from "@/domain/knowledge-engine/shared/ids";
import { isOk } from "@/domain/knowledge-engine/shared/result";
import { createTestValidationRule, keDbAvailable, skipMessage } from "@/repositories/knowledge-engine/drizzle/__tests__/ke-test-db";
import { keServices } from "../wiring";
import {
  advanceRfcStageCore,
  determineReleaseTypeCore,
  grantExceptionCore,
  grantOverrideCore,
  proposeRfcCore,
  recordAdrCore,
  recordAuditLogCore,
  transferOwnershipCore,
} from "../governance.core";

describe("actions/knowledge-engine/governance (Architecture §7 'governance.*')", () => {
  let dbAvailable = false;
  const createdRfcIds: string[] = [];
  const createdAdrIds: string[] = [];
  const createdAuditLogIds: string[] = [];
  // Test-izolasyonu (P2-A doğrulaması sırasında bulunan gerçek cross-file
  // hatası) — `validation_rule` KALICI/paylaşılan katalog verisidir
  // (`validation-registry.seed.integration.test.ts`nin kendi yorumu: "bu
  // yüzden afterEach'te SİLİNMEZ"). Bu dosya artık paylaşılan `VAL-1001`e
  // (başka bir dosyanın `beforeAll`ının seed etmesine BAĞIMLI, dosyalar
  // paralel/sırasız çalıştığından güvenilmez) GÜVENMİYOR — kendi, benzersiz
  // kapsamlı fixture satırını (`VAL-99xx` — canonical registry'de HİÇ
  // kullanılmayan, `registry-data.ts` ile doğrulanmış boş aralık) yaratır
  // ve child (audit_log) önce, parent (validation_rule) sonra siler.
  const createdValidationRuleIds: string[] = [];
  // P2-F — sahiplik devri fixture'ları (beş sahiplenilen agregat + kalıcı
  // governance_event). `learningObjective`/`factNode` kendi `concept_id`
  // FK'sı için AYRICA bir concept fixture'ı gerektirir; bu concept'ler de
  // `createdConceptIds`e eklenir (parent, child'lardan SONRA silinir).
  const createdConceptIds: string[] = [];
  const createdFactNodeIds: string[] = [];
  const createdBlockIds: string[] = [];
  const createdPageIds: string[] = [];
  const createdLearningObjectiveIds: string[] = [];
  const createdEntityRefs: string[] = [];

  /** Benzersiz, kapsamlı bir `VAL-9xxx` fixture'ı DB sınırında rezerve eder ve izler (P2-B.2 — `createTestValidationRule`). */
  async function createFixtureRule(overridable: boolean): Promise<string> {
    const valId = await createTestValidationRule({ overridable });
    createdValidationRuleIds.push(valId);
    return valId;
  }

  interface OwnedFixture {
    readonly entityRef: string;
    readonly unitOwnerId: string;
    readonly domainOwnerId: string;
  }

  async function createFixtureConcept(overrides: { unitOwnerId?: string; domainOwnerId?: string } = {}): Promise<OwnedFixture> {
    const unitOwnerId = overrides.unitOwnerId ?? randomUUID();
    const domainOwnerId = overrides.domainOwnerId ?? randomUUID();
    const [row] = await db
      .insert(concept)
      .values({
        unitOwnerId,
        domainOwnerId,
        canonicalName: `Test Kavram ${randomUUID()}`,
        shortDefinition: "Test.",
        subject: "matematik",
        lifecycleStatus: "draft",
      })
      .returning({ id: concept.id });
    createdConceptIds.push(row!.id);
    return { entityRef: `concept:${row!.id}`, unitOwnerId, domainOwnerId };
  }

  async function createFixtureFactNode(overrides: { unitOwnerId?: string; domainOwnerId?: string } = {}): Promise<OwnedFixture> {
    const parentConcept = await createFixtureConcept();
    const unitOwnerId = overrides.unitOwnerId ?? randomUUID();
    const domainOwnerId = overrides.domainOwnerId ?? randomUUID();
    const [row] = await db
      .insert(factNode)
      .values({
        unitOwnerId,
        domainOwnerId,
        conceptId: parentConcept.entityRef.split(":")[1]!,
        volatilityTier: "stable",
        latestPublishedVersion: null,
      })
      .returning({ id: factNode.id });
    createdFactNodeIds.push(row!.id);
    return { entityRef: `fact_node:${row!.id}`, unitOwnerId, domainOwnerId };
  }

  async function createFixtureBlock(overrides: { unitOwnerId?: string; domainOwnerId?: string } = {}): Promise<OwnedFixture> {
    const unitOwnerId = overrides.unitOwnerId ?? randomUUID();
    const domainOwnerId = overrides.domainOwnerId ?? randomUUID();
    const created = await keServices.blockService.create(
      {
        type: "definition",
        plane: "knowledge",
        subject: "matematik",
        status: "draft",
        scope: "KPSS/tr-TR",
        supportsRef: null,
        unitOwnerId: UserId(unitOwnerId),
        domainOwnerId: UserId(domainOwnerId),
      },
      "author",
    );
    if (!isOk(created)) throw new Error("createFixtureBlock: beklenmeyen ret");
    createdBlockIds.push(created.value.id);
    return { entityRef: `block:${created.value.id}`, unitOwnerId, domainOwnerId };
  }

  async function createFixturePage(overrides: { unitOwnerId?: string; domainOwnerId?: string } = {}): Promise<OwnedFixture> {
    const unitOwnerId = overrides.unitOwnerId ?? randomUUID();
    const domainOwnerId = overrides.domainOwnerId ?? randomUUID();
    const created = await keServices.pageService.compose(
      { scope: "KPSS/tr-TR", unitOwnerId: UserId(unitOwnerId), domainOwnerId: UserId(domainOwnerId) },
      "author",
    );
    createdPageIds.push(created.id);
    return { entityRef: `page:${created.id}`, unitOwnerId, domainOwnerId };
  }

  async function createFixtureLearningObjective(overrides: { unitOwnerId?: string; domainOwnerId?: string } = {}): Promise<OwnedFixture> {
    const parentConcept = await createFixtureConcept();
    const unitOwnerId = overrides.unitOwnerId ?? randomUUID();
    const domainOwnerId = overrides.domainOwnerId ?? randomUUID();
    const [row] = await db
      .insert(learningObjective)
      .values({
        unitOwnerId,
        domainOwnerId,
        conceptId: parentConcept.entityRef.split(":")[1]!,
        actionVerb: "açıklar",
        criterion: "test kriteri",
      })
      .returning({ id: learningObjective.id });
    createdLearningObjectiveIds.push(row!.id);
    return { entityRef: `learning_objective:${row!.id}`, unitOwnerId, domainOwnerId };
  }

  beforeEach(async () => {
    dbAvailable = await keDbAvailable();
  });

  afterEach(async () => {
    if (!dbAvailable) return;
    if (createdEntityRefs.length > 0) {
      await db.delete(governanceEvent).where(inArray(governanceEvent.entityRef, createdEntityRefs));
      createdEntityRefs.length = 0;
    }
    if (createdLearningObjectiveIds.length > 0) {
      await db.delete(learningObjective).where(inArray(learningObjective.id, createdLearningObjectiveIds));
      createdLearningObjectiveIds.length = 0;
    }
    if (createdFactNodeIds.length > 0) {
      await db.delete(factNode).where(inArray(factNode.id, createdFactNodeIds));
      createdFactNodeIds.length = 0;
    }
    if (createdBlockIds.length > 0) {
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
    if (createdAdrIds.length > 0) {
      await db.delete(adr).where(inArray(adr.id, createdAdrIds));
      createdAdrIds.length = 0;
    }
    if (createdAuditLogIds.length > 0) {
      await db.delete(auditLog).where(inArray(auditLog.id, createdAuditLogIds));
      createdAuditLogIds.length = 0;
    }
    if (createdRfcIds.length > 0) {
      await db.delete(rfc).where(inArray(rfc.id, createdRfcIds));
      createdRfcIds.length = 0;
    }
    // P2-B — grantException/grantOverride artık YAN ETKİ olarak audit_log
    // + exception_record/override_record satırları da yaratır (`rule`/
    // `rule_ref` ile validation_rule'e FK). Bunlar tek tek ID izlenmez —
    // hepsi bu dosyanın YARATTIĞI (createdValidationRuleIds) fixture
    // kurallarına AİT olduğundan, parent'tan ÖNCE, rule kapsamıyla scoped
    // silinir (broad/tüm-tablo silme DEĞİL — yalnızca bu testlerin
    // sahiplendiği val_id'lere referans veren satırlar).
    if (createdValidationRuleIds.length > 0) {
      await db.delete(auditLog).where(inArray(auditLog.ruleRef, createdValidationRuleIds));
      await db.delete(exceptionRecord).where(inArray(exceptionRecord.rule, createdValidationRuleIds));
      await db.delete(overrideRecord).where(inArray(overrideRecord.rule, createdValidationRuleIds));
      await db.delete(validationRule).where(inArray(validationRule.valId, createdValidationRuleIds));
      createdValidationRuleIds.length = 0;
    }
  });

  it("Zod: geçersiz rule biçimi (VAL-#### değil) reddedilir", async () => {
    await expect(
      grantExceptionCore({
        rule: "not-a-val-id",
        scope: "block:x",
        reason: "test",
        approverId: randomUUID(),
        reviewDate: new Date(),
        actingAs: "governance_board",
      }),
    ).rejects.toThrow();
  });

  it("gerçek DB: RFC önerir (daima draft aşamasında başlar)", async () => {
    if (!dbAvailable) return skipMessage("governance action — DB yok");
    const created = await proposeRfcCore({ proposedBy: randomUUID(), actingAs: "knowledge_architect" });
    createdRfcIds.push(created.id);
    expect(created.stage).toBe("draft");
  });

  it("advanceRfcStage: geçerli sıradaki geçiş başarıyla kalıcı kılınır (P2-B — Sprint 3 boşluğu kapatıldı)", async () => {
    if (!dbAvailable) return skipMessage("governance action — DB yok");
    const created = await proposeRfcCore({ proposedBy: randomUUID(), actingAs: "knowledge_architect" });
    createdRfcIds.push(created.id);
    const result = await advanceRfcStageCore({ rfcId: created.id, toStage: "review", actingAs: "governance_board" });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.stage).toBe("review");
      expect(result.value.id).toBe(created.id);
    }
  });

  it("advanceRfcStage: sıra dışı geçiş reddedilir (draft->decision atlama)", async () => {
    if (!dbAvailable) return skipMessage("governance action — DB yok");
    const created = await proposeRfcCore({ proposedBy: randomUUID(), actingAs: "knowledge_architect" });
    createdRfcIds.push(created.id);
    const result = await advanceRfcStageCore({ rfcId: created.id, toStage: "decision", actingAs: "governance_board" });
    expect(result).toEqual({ ok: false, error: { reason: "invalid_stage_transition", from: "draft", to: "decision" } });
  });

  it("advanceRfcStage eşzamanlılık (gerçek DB): iki eşzamanlı geçiş isteğinden yalnızca biri kazanır, kaybeden stale/invalid ile reddedilir, DB bozulmaz (P2-B.1)", async () => {
    if (!dbAvailable) return skipMessage("governance action — DB yok");
    const created = await proposeRfcCore({ proposedBy: randomUUID(), actingAs: "knowledge_architect" });
    createdRfcIds.push(created.id);

    // AYNI "draft" başlangıç durumundan AYNI hedefe ("review") iki eşzamanlı
    // istek — gerçek Postgres bağlantı havuzu üzerinden Promise.all ile
    // GERÇEKTEN eşzamanlı gönderilir (uydurma sleep YOK).
    //
    // Kaybedenin ret nedeni ZAMANLAMAYA bağlı olarak İKİ farklı ama İKİSİ DE
    // GÜVENLİ şekilde ortaya çıkabilir (ampirik olarak gözlemlendi):
    //   - "stale_state": kaybeden `findRfcById`i kazanan COMMIT etmeden ÖNCE
    //     okur ("draft" görür, geçişi geçerli doğrular) ama koşullu yazımı
    //     (`updateRfcStage`) kazanan zaten commit ettiği için 0 satır etkiler.
    //   - "invalid_stage_transition": kaybeden `findRfcById`i kazanan COMMIT
    //     ettikten SONRA okur (artık "review" görür) — "review"→"review" sıra
    //     dışı bir geçiş olduğu için doğrulama adımında reddedilir.
    // Her iki durumda da kritik güvenlik değişmezi AYNI: tam olarak BİR
    // yazıcı kazanır, DB durumu asla sessizce üzerine yazılmaz/bozulmaz.
    const [r1, r2] = await Promise.all([
      advanceRfcStageCore({ rfcId: created.id, toStage: "review", actingAs: "governance_board" }),
      advanceRfcStageCore({ rfcId: created.id, toStage: "review", actingAs: "governance_board" }),
    ]);

    const results = [r1, r2];
    const wins = results.filter((r) => r.ok);
    const losses = results.filter((r) => !r.ok);
    expect(wins).toHaveLength(1);
    expect(losses).toHaveLength(1);
    const lossReason = !losses[0]?.ok ? losses[0].error.reason : undefined;
    expect(["stale_state", "invalid_stage_transition"]).toContain(lossReason);

    const finalRows = await db.select({ stage: rfc.stage }).from(rfc).where(eq(rfc.id, created.id)).limit(1);
    expect(finalRows[0]?.stage).toBe("review");
  });

  it("gerçek DB: ADR kaydeder", async () => {
    if (!dbAvailable) return skipMessage("governance action — DB yok");
    const rfcCreated = await proposeRfcCore({ proposedBy: randomUUID(), actingAs: "knowledge_architect" });
    createdRfcIds.push(rfcCreated.id);
    const adrCreated = await recordAdrCore({ rfcId: rfcCreated.id, actingAs: "governance_board" });
    createdAdrIds.push(adrCreated.id);
    expect(adrCreated.rfcId).toBe(rfcCreated.id);
  });

  it("grantException: overridable kural için başarıyla verilir + audit log yazılır (P2-B)", async () => {
    if (!dbAvailable) return skipMessage("governance action — DB yok");
    const valId = await createFixtureRule(true);
    const approverId = randomUUID();
    const result = await grantExceptionCore({
      rule: valId,
      scope: "block:x",
      reason: "test",
      approverId,
      reviewDate: new Date(),
      actingAs: "governance_board",
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.rule).toBe(valId);
      expect(result.value.approverId).toBe(approverId);
      const auditRows = await db.select().from(auditLog).where(inArray(auditLog.ruleRef, [valId]));
      createdAuditLogIds.push(...auditRows.map((r) => r.id));
      expect(auditRows.some((r) => r.action === "grant_exception")).toBe(true);
    }
  });

  it("grantException: non-overridable kural reddedilir (Validation §12.2.1, güvenlik-kritik)", async () => {
    if (!dbAvailable) return skipMessage("governance action — DB yok");
    const valId = await createFixtureRule(false);
    const result = await grantExceptionCore({
      rule: valId,
      scope: "block:x",
      reason: "test",
      approverId: randomUUID(),
      reviewDate: new Date(),
      actingAs: "governance_board",
    });
    expect(result).toEqual({ ok: false, error: { reason: "non_overridable_rule", rule: valId } });
  });

  it("grantException: var olmayan kural reddedilir (sessizce onaylanmaz)", async () => {
    if (!dbAvailable) return skipMessage("governance action — DB yok");
    const result = await grantExceptionCore({
      rule: "VAL-9999",
      scope: "block:x",
      reason: "test",
      approverId: randomUUID(),
      reviewDate: new Date(),
      actingAs: "governance_board",
    });
    // VAL-9999 bu testte fixture olarak YARATILMADI — bulunamama yolu.
    expect(result).toEqual({ ok: false, error: { reason: "rule_not_found", rule: "VAL-9999" } });
  });

  it("grantOverride: overridable kural için başarıyla verilir + audit log yazılır (P2-B)", async () => {
    if (!dbAvailable) return skipMessage("governance action — DB yok");
    const valId = await createFixtureRule(true);
    const approverId = randomUUID();
    const created = await grantOverrideCore({
      rule: valId,
      scope: "block:x",
      reason: "test",
      approverId,
      reviewDate: new Date(),
      actingAs: "governance_board",
    });
    expect(created.rule).toBe(valId);
    expect(created.approverId).toBe(approverId);
    const auditRows = await db.select().from(auditLog).where(inArray(auditLog.ruleRef, [valId]));
    createdAuditLogIds.push(...auditRows.map((r) => r.id));
    expect(auditRows.some((r) => r.action === "grant_override")).toBe(true);
  });

  it("grantOverride: non-overridable kural THROW eder (frozen dönüş tipi Result sarmalamaz)", async () => {
    if (!dbAvailable) return skipMessage("governance action — DB yok");
    const valId = await createFixtureRule(false);
    await expect(
      grantOverrideCore({
        rule: valId,
        scope: "block:x",
        reason: "test",
        approverId: randomUUID(),
        reviewDate: new Date(),
        actingAs: "governance_board",
      }),
    ).rejects.toThrow(/non-overridable/);
  });

  describe("transferOwnership (P2-F — gerçek DB)", () => {
    const ownedFixtureCreators: ReadonlyArray<
      readonly [string, (overrides: { unitOwnerId?: string; domainOwnerId?: string }) => Promise<OwnedFixture>]
    > = [
      ["concept", createFixtureConcept],
      ["fact_node", createFixtureFactNode],
      ["block", createFixtureBlock],
      ["page", createFixturePage],
      ["learning_objective", createFixtureLearningObjective],
    ];

    it.each(ownedFixtureCreators)("%s: both devri (fromOwnerId hem unit hem domain) gerçek DB'de kalıcı olur + governance_event yazılır", async (_label, createFixture) => {
      if (!dbAvailable) return skipMessage("transferOwnership — DB yok");
      const fromOwnerId = randomUUID();
      const fixture = await createFixture({ unitOwnerId: fromOwnerId, domainOwnerId: fromOwnerId });
      createdEntityRefs.push(fixture.entityRef);
      const toOwnerId = randomUUID();
      const actorId = randomUUID();

      const result = await transferOwnershipCore({
        entityRef: fixture.entityRef,
        fromOwnerId,
        toOwnerId,
        actorId,
        actingAs: "governance_board",
      });
      expect(result.ok).toBe(true);

      const [table, id] = fixture.entityRef.split(":");
      const rows =
        table === "concept"
          ? await db.select({ u: concept.unitOwnerId, d: concept.domainOwnerId }).from(concept).where(eq(concept.id, id!))
          : table === "fact_node"
            ? await db.select({ u: factNode.unitOwnerId, d: factNode.domainOwnerId }).from(factNode).where(eq(factNode.id, id!))
            : table === "block"
              ? await db.select({ u: block.unitOwnerId, d: block.domainOwnerId }).from(block).where(eq(block.id, id!))
              : table === "page"
                ? await db.select({ u: page.unitOwnerId, d: page.domainOwnerId }).from(page).where(eq(page.id, id!))
                : await db
                    .select({ u: learningObjective.unitOwnerId, d: learningObjective.domainOwnerId })
                    .from(learningObjective)
                    .where(eq(learningObjective.id, id!));
      expect(rows[0]?.u).toBe(toOwnerId);
      expect(rows[0]?.d).toBe(toOwnerId);

      const events = await db.select().from(governanceEvent).where(eq(governanceEvent.entityRef, fixture.entityRef));
      expect(events).toHaveLength(1);
      expect(events[0]?.eventType).toBe("transfer_ownership");
      expect(events[0]?.actorUserId).toBe(actorId);
      expect(events[0]?.actorRole).toBe("governance_board");
      expect(events[0]?.payload).toEqual({ fromOwnerId, toOwnerId, ownershipTarget: "both" });
    });

    it("unit devri: fromOwnerId yalnızca unitOwnerId ile eşleşir -> yalnızca unit_owner_id güncellenir (gerçek DB)", async () => {
      if (!dbAvailable) return skipMessage("transferOwnership unit — DB yok");
      const fromOwnerId = randomUUID();
      const fixture = await createFixtureConcept({ unitOwnerId: fromOwnerId });
      createdEntityRefs.push(fixture.entityRef);
      const toOwnerId = randomUUID();

      const result = await transferOwnershipCore({
        entityRef: fixture.entityRef,
        fromOwnerId,
        toOwnerId,
        actorId: randomUUID(),
        actingAs: "governance_board",
      });
      expect(result.ok).toBe(true);

      const id = fixture.entityRef.split(":")[1]!;
      const rows = await db.select({ u: concept.unitOwnerId, d: concept.domainOwnerId }).from(concept).where(eq(concept.id, id));
      expect(rows[0]?.u).toBe(toOwnerId);
      expect(rows[0]?.d).toBe(fixture.domainOwnerId);
    });

    it("domain devri: fromOwnerId yalnızca domainOwnerId ile eşleşir -> yalnızca domain_owner_id güncellenir (gerçek DB)", async () => {
      if (!dbAvailable) return skipMessage("transferOwnership domain — DB yok");
      const fromOwnerId = randomUUID();
      const fixture = await createFixtureConcept({ domainOwnerId: fromOwnerId });
      createdEntityRefs.push(fixture.entityRef);
      const toOwnerId = randomUUID();

      const result = await transferOwnershipCore({
        entityRef: fixture.entityRef,
        fromOwnerId,
        toOwnerId,
        actorId: randomUUID(),
        actingAs: "governance_board",
      });
      expect(result.ok).toBe(true);

      const id = fixture.entityRef.split(":")[1]!;
      const rows = await db.select({ u: concept.unitOwnerId, d: concept.domainOwnerId }).from(concept).where(eq(concept.id, id));
      expect(rows[0]?.d).toBe(toOwnerId);
      expect(rows[0]?.u).toBe(fixture.unitOwnerId);
    });

    it("same_owner: fromOwnerId === toOwnerId -> err(same_owner), entity DEĞİŞMEZ, event YAZILMAZ", async () => {
      if (!dbAvailable) return skipMessage("transferOwnership same_owner — DB yok");
      const owner = randomUUID();
      const fixture = await createFixtureConcept({ unitOwnerId: owner, domainOwnerId: owner });
      createdEntityRefs.push(fixture.entityRef);

      const result = await transferOwnershipCore({
        entityRef: fixture.entityRef,
        fromOwnerId: owner,
        toOwnerId: owner,
        actorId: randomUUID(),
        actingAs: "governance_board",
      });
      expect(result).toEqual({ ok: false, error: { reason: "same_owner" } });

      const events = await db.select().from(governanceEvent).where(eq(governanceEvent.entityRef, fixture.entityRef));
      expect(events).toHaveLength(0);
    });

    it("owner_mismatch: fromOwnerId ne unit ne domain sahibiyle eşleşir -> err(owner_mismatch), entity DEĞİŞMEZ, event YAZILMAZ", async () => {
      if (!dbAvailable) return skipMessage("transferOwnership owner_mismatch — DB yok");
      const fixture = await createFixtureConcept();
      createdEntityRefs.push(fixture.entityRef);

      const result = await transferOwnershipCore({
        entityRef: fixture.entityRef,
        fromOwnerId: randomUUID(),
        toOwnerId: randomUUID(),
        actorId: randomUUID(),
        actingAs: "governance_board",
      });
      expect(result).toEqual({ ok: false, error: { reason: "owner_mismatch" } });

      const id = fixture.entityRef.split(":")[1]!;
      const rows = await db.select({ u: concept.unitOwnerId, d: concept.domainOwnerId }).from(concept).where(eq(concept.id, id));
      expect(rows[0]?.u).toBe(fixture.unitOwnerId);
      expect(rows[0]?.d).toBe(fixture.domainOwnerId);
      const events = await db.select().from(governanceEvent).where(eq(governanceEvent.entityRef, fixture.entityRef));
      expect(events).toHaveLength(0);
    });

    it("unsupported_entity: tanınmayan tablo -> err(unsupported_entity), asla ham hata sızmaz", async () => {
      if (!dbAvailable) return skipMessage("transferOwnership unsupported_entity — DB yok");
      const result = await transferOwnershipCore({
        entityRef: "not-a-valid-ref",
        fromOwnerId: randomUUID(),
        toOwnerId: randomUUID(),
        actorId: randomUUID(),
        actingAs: "governance_board",
      });
      expect(result).toEqual({ ok: false, error: { reason: "unsupported_entity" } });
    });

    it("not_found: entity DB'de yok -> err(not_found)", async () => {
      if (!dbAvailable) return skipMessage("transferOwnership not_found — DB yok");
      const result = await transferOwnershipCore({
        entityRef: `concept:${randomUUID()}`,
        fromOwnerId: randomUUID(),
        toOwnerId: randomUUID(),
        actorId: randomUUID(),
        actingAs: "governance_board",
      });
      expect(result).toEqual({ ok: false, error: { reason: "not_found" } });
    });

    it("atomik rollback: governance_event yazımı BAŞARISIZ olursa CAS sahiplik güncellemesi de GERİ ALINIR (gerçek Postgres ROLLBACK, deterministik DB-seviyesi hata)", async () => {
      if (!dbAvailable) return skipMessage("transferOwnership rollback — DB yok");
      const fromOwnerId = randomUUID();
      const fixture = await createFixtureConcept({ unitOwnerId: fromOwnerId, domainOwnerId: fromOwnerId });
      createdEntityRefs.push(fixture.entityRef);
      const toOwnerId = randomUUID();

      // Kasıtlı ihlal: `actorId` geçerli bir UUID DEĞİL (`UserId` brand'i
      // yalnızca boş-olmama denetler, format denetlemez — bkz. `ids.ts`).
      // CAS sahiplik güncellemesi (unit/domain_owner_id — GEÇERLİ UUID'ler)
      // BAŞARIYLA uygulanır, ama `governance_event.actor_user_id uuid`
      // kolonu bu değeri KABUL ETMEZ — INSERT gerçek bir Postgres hatasıyla
      // BAŞARISIZ olur, `db.transaction()` TÜM işlemi (CAS dahil) rollback
      // eder. Zod doğrulaması bu senaryoyu Core sınırında YAKALARDI, bu
      // yüzden servis DOĞRUDAN çağrılır (bu, TEST'e özgü bir kısayoldur —
      // gerçek trafik her zaman Zod'dan geçer).
      await expect(
        keServices.governanceService.transferOwnership(
          fixture.entityRef,
          UserId(fromOwnerId),
          UserId(toOwnerId),
          UserId("not-a-valid-actor-uuid"),
          "governance_board",
        ),
      ).rejects.toThrow();

      const id = fixture.entityRef.split(":")[1]!;
      const rows = await db.select({ u: concept.unitOwnerId, d: concept.domainOwnerId }).from(concept).where(eq(concept.id, id));
      expect(rows[0]?.u).toBe(fromOwnerId);
      expect(rows[0]?.d).toBe(fromOwnerId);
      const events = await db.select().from(governanceEvent).where(eq(governanceEvent.entityRef, fixture.entityRef));
      expect(events).toHaveLength(0);
    });

    it("eşzamanlılık (gerçek DB): aynı entity/fromOwner, iki farklı toOwner eşzamanlı devir dener — TAM OLARAK biri kazanır, nihai sahiplik yalnızca kazanana ait, TAM OLARAK bir governance_event satırı yazılır", async () => {
      if (!dbAvailable) return skipMessage("transferOwnership eşzamanlılık — DB yok");
      const fromOwnerId = randomUUID();
      const fixture = await createFixtureConcept({ unitOwnerId: fromOwnerId, domainOwnerId: fromOwnerId });
      createdEntityRefs.push(fixture.entityRef);
      const toOwnerA = randomUUID();
      const toOwnerB = randomUUID();

      const [r1, r2] = await Promise.all([
        transferOwnershipCore({
          entityRef: fixture.entityRef,
          fromOwnerId,
          toOwnerId: toOwnerA,
          actorId: randomUUID(),
          actingAs: "governance_board",
        }),
        transferOwnershipCore({
          entityRef: fixture.entityRef,
          fromOwnerId,
          toOwnerId: toOwnerB,
          actorId: randomUUID(),
          actingAs: "governance_board",
        }),
      ]);

      const results = [r1, r2];
      const wins = results.filter((r) => r.ok);
      const losses = results.filter((r) => !r.ok);
      expect(wins).toHaveLength(1);
      expect(losses).toHaveLength(1);
      const lossReason = !losses[0]?.ok ? losses[0].error.reason : undefined;
      expect(["stale_state", "owner_mismatch"]).toContain(lossReason);

      // Kazananın KİMLİĞİ zamanlamaya bağlıdır (`Promise<Result<void, ...>>`
      // hangi `toOwnerId`nin uygulandığını taşımaz) — güvenlik değişmezi
      // KİMİN kazandığı DEĞİL, nihai durumun TUTARLI ve TEKİL olmasıdır:
      // unit/domain birlikte, iki adaydan TAM OLARAK birine eşit, ve TAM
      // OLARAK bir kalıcı event satırı (kazananın payload'ıyla).
      const id = fixture.entityRef.split(":")[1]!;
      const rows = await db.select({ u: concept.unitOwnerId, d: concept.domainOwnerId }).from(concept).where(eq(concept.id, id));
      expect([toOwnerA, toOwnerB]).toContain(rows[0]?.u);
      expect(rows[0]?.u).toBe(rows[0]?.d);

      const events = await db.select().from(governanceEvent).where(eq(governanceEvent.entityRef, fixture.entityRef));
      expect(events).toHaveLength(1);
      expect(events[0]?.payload).toEqual({ fromOwnerId, toOwnerId: rows[0]?.u, ownershipTarget: "both" });
    });
  });

  /**
   * GÜNCELLENDİ (Sprint 8): Sprint 7'de bu test `audit_log.rule_ref` →
   * `validation_rule.val_id` FK'sinin HER ZAMAN başarısız olduğunu kanıtlıyordu
   * çünkü `validation_rule` tablosu hiç seed edilmemişti (bkz. o zamanki not,
   * artık BAYAT). Sprint 8, Architecture §4.2'nin öngördüğü seed mekanizmasını
   * (`db/seed/knowledge-engine/validation-registry.seed.ts`) inşa edip GERÇEK
   * DB'ye karşı çalıştırdı — bu üç satırlık iddia artık YANLIŞ olduğundan
   * (kök neden gerçekten düzeldi), test GÜNCEL davranışı doğrular. Bu,
   * "Sprint 0-7 kodu yeniden tasarlama" yasağının ihlali DEĞİLDİR: hiçbir
   * servis/repository/domain mantığı değişmedi, yalnızca artık YANLIŞ olan
   * bir test BEKLENTİSİ, Sprint 8'in kasıtlı, onaylı düzeltmesine uyacak
   * şekilde güncellendi (bkz. Sprint 8 teslim raporu).
   */
  it("audit log: gerçek (kendi kapsamlı fixture'ı olan) bir VAL-#### ile başarıyla kaydedilir (Sprint 8 düzeltmesi + P2-A izolasyon düzeltmesi)", async () => {
    if (!dbAvailable) return skipMessage("governance action — DB yok");
    const valId = await createFixtureRule(true);
    const entry = await recordAuditLogCore({ ruleRef: valId, actorId: randomUUID(), action: "test_action" });
    createdAuditLogIds.push(entry.id);
    expect(entry.ruleRef).toBe(valId);
  });

  it("determineReleaseType: boş fan-out -> independent, aksi -> coordinated (§17.1)", async () => {
    expect(await determineReleaseTypeCore({ fanOutScope: [] })).toBe("independent");
    expect(await determineReleaseTypeCore({ fanOutScope: ["block:a"] })).toBe("coordinated");
  });

  describe("governance_event — RLS (P2-F.1 pre-production security preflight, migration 0037)", () => {
    let userA = "";
    let seededEventId = "";

    beforeAll(async () => {
      if (!(await keDbAvailable())) return;
      userA = await createTestAuthUser();
    });

    afterAll(async () => {
      if (userA) await deleteTestAuthUser(userA).catch(() => {});
    });

    beforeEach(async () => {
      if (!dbAvailable) return;
      const [row] = await db
        .insert(governanceEvent)
        .values({
          eventType: "test_fixture",
          entityRef: `concept:${randomUUID()}`,
          actorUserId: randomUUID(),
          actorRole: "governance_board",
          payload: { probe: true },
        })
        .returning({ id: governanceEvent.id });
      seededEventId = row!.id;
    });

    afterEach(async () => {
      if (!dbAvailable || !seededEventId) return;
      await db.delete(governanceEvent).where(eq(governanceEvent.id, seededEventId));
      seededEventId = "";
    });

    it("migration 0037: RLS ENABLED (0036'nın kendisi bunu içermiyordu — ampirik olarak bulunan boşluk)", async () => {
      if (!dbAvailable) return skipMessage("governance_event RLS — DB yok");
      const rows = await pgClient`
        select relrowsecurity from pg_class
        where relname = 'governance_event' and relnamespace = 'public'::regnamespace
      `;
      expect(rows[0]?.relrowsecurity).toBe(true);
    });

    it("authenticated kullanıcı governance_event'e INSERT yapamaz (policysiz RLS = WITH CHECK reddi, throw eder)", async () => {
      if (!dbAvailable) return skipMessage("governance_event RLS INSERT — DB yok");
      await expect(
        withRlsDb(userA, (tx) =>
          tx.insert(governanceEvent).values({
            eventType: "forged_transfer_ownership",
            entityRef: "concept:00000000-0000-0000-0000-000000000000",
            actorUserId: userA,
            actorRole: "governance_board",
            payload: { fromOwnerId: randomUUID(), toOwnerId: randomUUID(), ownershipTarget: "both" },
          }),
        ),
      ).rejects.toThrow();
    });

    it("authenticated kullanıcı governance_event'i UPDATE edemez (policysiz RLS USING=false, sessizce 0 satır)", async () => {
      if (!dbAvailable) return skipMessage("governance_event RLS UPDATE — DB yok");
      const updated = await withRlsDb(userA, (tx) =>
        tx.update(governanceEvent).set({ eventType: "ele_gecirildi" }).where(eq(governanceEvent.id, seededEventId)).returning(),
      );
      expect(updated).toHaveLength(0);
      const [unchanged] = await db.select({ eventType: governanceEvent.eventType }).from(governanceEvent).where(eq(governanceEvent.id, seededEventId));
      expect(unchanged?.eventType).toBe("test_fixture");
    });

    it("authenticated kullanıcı governance_event'i DELETE edemez (policysiz RLS USING=false, sessizce 0 satır, kayıt KALIR)", async () => {
      if (!dbAvailable) return skipMessage("governance_event RLS DELETE — DB yok");
      const deleted = await withRlsDb(userA, (tx) => tx.delete(governanceEvent).where(eq(governanceEvent.id, seededEventId)).returning());
      expect(deleted).toHaveLength(0);
      const [stillThere] = await db.select({ id: governanceEvent.id }).from(governanceEvent).where(eq(governanceEvent.id, seededEventId));
      expect(stillThere?.id).toBe(seededEventId);
    });

    it("service-role backend yolu (transferOwnershipCore) RLS'e RAĞMEN çalışmaya devam eder (bypassrls, gerçek P2-F akışı)", async () => {
      if (!dbAvailable) return skipMessage("governance_event RLS — backend yolu — DB yok");
      const fromOwnerId = randomUUID();
      const [row] = await db
        .insert(concept)
        .values({
          unitOwnerId: fromOwnerId,
          domainOwnerId: fromOwnerId,
          canonicalName: `RLS Sonrası Devir ${randomUUID()}`,
          shortDefinition: "Test.",
          subject: "matematik",
          lifecycleStatus: "draft",
        })
        .returning({ id: concept.id });
      const conceptId = row!.id;
      const entityRef = `concept:${conceptId}`;
      const toOwnerId = randomUUID();
      try {
        const result = await transferOwnershipCore({
          entityRef,
          fromOwnerId,
          toOwnerId,
          actorId: randomUUID(),
          actingAs: "governance_board",
        });
        expect(result.ok).toBe(true);
        const events = await db.select().from(governanceEvent).where(eq(governanceEvent.entityRef, entityRef));
        expect(events).toHaveLength(1);
        await db.delete(governanceEvent).where(eq(governanceEvent.entityRef, entityRef));
      } finally {
        await db.delete(concept).where(eq(concept.id, conceptId));
      }
    });
  });
});

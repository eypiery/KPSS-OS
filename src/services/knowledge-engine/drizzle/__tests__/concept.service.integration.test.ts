import { randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import {
  block,
  blockConcept,
  concept,
  conceptAlias,
  conceptLifecycleEvent,
  conceptRedirect,
  edge,
  factNode,
  glossaryEntry,
  learningObjective,
} from "@/db/schema";
import { ConceptId, EdgeId, FactNodeId, GlossaryEntryId, UserId } from "@/domain/knowledge-engine/shared/ids";
import type { Concept } from "@/domain/knowledge-engine/shared/entities";
import type { ConceptRepository } from "@/repositories/knowledge-engine/concept.repository";
import { isErr, isOk } from "@/domain/knowledge-engine/shared/result";
import { keDbAvailable, skipMessage } from "@/repositories/knowledge-engine/drizzle/__tests__/ke-test-db";
import { DrizzleConceptLifecycleService } from "../concept.service";
import { createTestWiring } from "./wiring";

const wiring = createTestWiring();
let dbAvailable = false;
const createdConceptIds: string[] = [];

beforeEach(async () => {
  dbAvailable = await keDbAvailable();
});

afterEach(async () => {
  if (!dbAvailable || createdConceptIds.length === 0) return;
  await db.delete(conceptAlias).where(inArray(conceptAlias.conceptId, createdConceptIds));
  await db.delete(conceptLifecycleEvent).where(inArray(conceptLifecycleEvent.conceptId, createdConceptIds));
  await db.delete(conceptRedirect).where(inArray(conceptRedirect.fromConceptId, createdConceptIds));
  await db.delete(conceptRedirect).where(inArray(conceptRedirect.toConceptId, createdConceptIds));
  await db.delete(concept).where(inArray(concept.id, createdConceptIds));
  createdConceptIds.length = 0;
});

describe("DrizzleConceptService", () => {
  it("create: draft statüsüyle kalıcı olur; addAlias eklenir", async () => {
    if (!dbAvailable) return skipMessage("ConceptService.create+addAlias");
    const entity = await wiring.services.conceptService.create(
      {
        canonicalName: `Test Kavram ${randomUUID()}`,
        shortDefinition: "Test.",
        subject: "matematik",
        unitOwnerId: UserId(randomUUID()),
        domainOwnerId: UserId(randomUUID()),
      },
      "author",
    );
    createdConceptIds.push(entity.id);
    expect(entity.lifecycleStatus).toBe("draft");

    await wiring.services.conceptService.addAlias(entity.id, "eş anlamlı", "author");
    const aliases = await wiring.repos.conceptRepo.listAliases(entity.id);
    expect(aliases.map((a) => a.alias)).toEqual(["eş anlamlı"]);
  });
});

describe("DrizzleConceptLifecycleService", () => {
  async function seedConcept() {
    return wiring.services.conceptService.create(
      {
        canonicalName: `Test Kavram ${randomUUID()}`,
        shortDefinition: "Test.",
        subject: "tarih",
        unitOwnerId: UserId(randomUUID()),
        domainOwnerId: UserId(randomUUID()),
      },
      "domain_owner",
    );
  }

  it("redirect: tam implement — upsert + lifecycle event", async () => {
    if (!dbAvailable) return skipMessage("ConceptLifecycleService.redirect");
    const from = await seedConcept();
    const to = await seedConcept();
    createdConceptIds.push(from.id, to.id);
    const actor = UserId(randomUUID());

    await wiring.services.conceptLifecycleService.redirect(from.id, to.id, actor, "TDK uyumu");

    const resolved = await wiring.repos.conceptRepo.resolveRedirect(from.id);
    expect(resolved?.toConceptId).toBe(to.id);
    const events = await wiring.repos.conceptRepo.listLifecycleEvents(from.id);
    expect(events.map((e) => e.op)).toEqual(["redirect"]);
  });

  it("redirect: atomik — lifecycle event yazımı başarısız olursa upsert de GERİ ALINIR (Full Red Team Finding 4)", async () => {
    if (!dbAvailable) return skipMessage("ConceptLifecycleService.redirect atomicity");
    const from = await seedConcept();
    const to = await seedConcept();
    createdConceptIds.push(from.id, to.id);
    // Kasıtlı ihlal: `actor` geçerli bir UUID değil → `concept_lifecycle_event`
    // INSERT'i (redirect'in İKİNCİ yazımı) reddedilir; transaction olmadan
    // `upsertRedirect` (BİRİNCİ yazım) kalıcı kalırdı — bu test onun artık
    // GERİ ALINDIĞINI kanıtlar.
    const invalidActor = UserId("not-a-uuid");

    await expect(wiring.services.conceptLifecycleService.redirect(from.id, to.id, invalidActor, "TDK uyumu")).rejects.toThrow();

    const resolved = await wiring.repos.conceptRepo.resolveRedirect(from.id);
    expect(resolved).toBeNull();
    const events = await wiring.repos.conceptRepo.listLifecycleEvents(from.id);
    expect(events).toEqual([]);
  });

  it("split: yalnızca append-only event (statü değişmez, Content Spec §7.5 opsiyonel)", async () => {
    if (!dbAvailable) return skipMessage("ConceptLifecycleService.split");
    const c = await seedConcept();
    createdConceptIds.push(c.id);
    const actor = UserId(randomUUID());

    const result = await wiring.services.conceptLifecycleService.split(c.id, actor, "iki farklı anlam");
    expect(result.originalConceptId).toBe(c.id);

    const events = await wiring.repos.conceptRepo.listLifecycleEvents(c.id);
    expect(events.map((e) => e.op)).toEqual(["split"]);
    const stillDraft = await wiring.repos.conceptRepo.findById(c.id);
    expect(stillDraft?.lifecycleStatus).toBe("draft");
  });

  it("rename: canonical_name güncellenir, eski ad otomatik alias olur, lifecycle event kaydedilir (P2-C)", async () => {
    if (!dbAvailable) return skipMessage("ConceptLifecycleService.rename");
    const c = await seedConcept();
    createdConceptIds.push(c.id);
    const actor = UserId(randomUUID());
    const oldName = c.canonicalName;
    const newName = `Yeniden Adlandırıldı ${randomUUID()}`;

    const renamed = await wiring.services.conceptLifecycleService.rename(c.id, newName, actor, "TDK uyumu");
    expect(renamed.id).toBe(c.id);
    expect(renamed.canonicalName).toBe(newName);

    const persisted = await wiring.repos.conceptRepo.findById(c.id);
    expect(persisted?.canonicalName).toBe(newName);
    const aliases = await wiring.repos.conceptRepo.listAliases(c.id);
    expect(aliases.map((a) => a.alias)).toContain(oldName);
    const events = await wiring.repos.conceptRepo.listLifecycleEvents(c.id);
    expect(events.map((e) => e.op)).toEqual(["rename"]);
  });

  it("rename: var olmayan concept için hata fırlatır (missing referenced entity)", async () => {
    if (!dbAvailable) return skipMessage("ConceptLifecycleService.rename missing");
    await expect(
      wiring.services.conceptLifecycleService.rename(ConceptId(randomUUID()), "x", UserId(randomUUID()), "r"),
    ).rejects.toThrow(/bulunamadı/);
  });

  it("rename: atomik — üçüncü yazım (lifecycle event) başarısız olursa alias VE canonical-name güncellemesi de GERİ ALINIR (P2-C rename atomicity check, D)", async () => {
    if (!dbAvailable) return skipMessage("ConceptLifecycleService.rename atomicity");
    const c = await seedConcept();
    createdConceptIds.push(c.id);
    const oldName = c.canonicalName;
    // Kasıtlı ihlal: `actor` geçerli bir UUID değil → `concept_lifecycle_event`
    // INSERT'i (rename'in ÜÇÜNCÜ/son yazımı) reddedilir; bu ana kadar alias
    // insert VE koşullu canonical-name update transaction içinde zaten
    // "gerçekleşmiş" olurdu — bu test TÜM transaction'ın geri alındığını
    // (kısmi kalıcılık YOK) kanıtlar.
    const invalidActor = UserId("not-a-uuid");

    await expect(
      wiring.services.conceptLifecycleService.rename(c.id, "Bu Ada Asla Ulaşmamalı", invalidActor, "r"),
    ).rejects.toThrow();

    const persisted = await wiring.repos.conceptRepo.findById(c.id);
    expect(persisted?.canonicalName).toBe(oldName);
    const aliases = await wiring.repos.conceptRepo.listAliases(c.id);
    expect(aliases).toEqual([]);
    const events = await wiring.repos.conceptRepo.listLifecycleEvents(c.id);
    expect(events).toEqual([]);
  });

  it("rename: CAS false (deterministik olarak zorlanmış, rastgele eşzamanlılığa GÜVENMEZ) → transaction TAMAMEN geri alınır — alias eklenmez, event yazılmaz, canonical_name harici müdahalenin değerinde KALIR (P2-C rename atomicity check, item 4)", async () => {
    if (!dbAvailable) return skipMessage("ConceptLifecycleService.rename CAS false");
    const c = await seedConcept();
    createdConceptIds.push(c.id);
    const actor = UserId(randomUUID());

    // `findById`i sarmalayıp servisin "eski ad" olarak okuduğu ANI simüle
    // ediyoruz: okuma ile transaction'ın koşullu yazımı arasına BAŞKA
    // (harici) bir yazıcının araya girdiğini DETERMİNİSTİK olarak taklit
    // ediyoruz — rastgele `Promise.all` zamanlamasına güvenmeden CAS'in
    // `false` dönmesini garanti eder (bkz. aşağıdaki barrier tabanlı
    // eşzamanlılık testi — o gerçek yarışı, bu test SADECE CAS-false yolunu
    // izole eder).
    const externallyChangedName = `Harici Müdahale ${randomUUID()}`;
    const realRepo = wiring.repos.conceptRepo;
    let intercepted = false;
    const interceptingRepo: ConceptRepository = {
      findById: async (id, tx) => {
        const result = await realRepo.findById(id, tx);
        if (!intercepted) {
          intercepted = true;
          await db.update(concept).set({ canonicalName: externallyChangedName }).where(eq(concept.id, id));
        }
        return result;
      },
      findByCanonicalName: realRepo.findByCanonicalName,
      listAliases: realRepo.listAliases,
      listLifecycleEvents: realRepo.listLifecycleEvents,
      resolveRedirect: realRepo.resolveRedirect,
      insert: realRepo.insert,
      insertAlias: realRepo.insertAlias,
      appendLifecycleEvent: realRepo.appendLifecycleEvent,
      upsertRedirect: realRepo.upsertRedirect,
      updateCanonicalNameIfCurrent: realRepo.updateCanonicalNameIfCurrent,
      updateStatusIfCurrent: realRepo.updateStatusIfCurrent,
      transferOwnershipIfCurrent: realRepo.transferOwnershipIfCurrent,
    };
    const interceptingService = new DrizzleConceptLifecycleService(
      interceptingRepo,
      wiring.repos.factNodeRepo,
      wiring.repos.blockRepo,
      wiring.repos.glossaryRepo,
      wiring.repos.learningObjectiveRepo,
      wiring.repos.edgeRepo,
      wiring.logger,
    );

    await expect(interceptingService.rename(c.id, "Bu Ada Asla Ulaşmamalı", actor, "r")).rejects.toThrow(
      /eşzamanlı bir yazıcı canonical_name'i zaten değiştirdi/,
    );

    const persisted = await wiring.repos.conceptRepo.findById(c.id);
    expect(persisted?.canonicalName).toBe(externallyChangedName);
    const aliases = await wiring.repos.conceptRepo.listAliases(c.id);
    expect(aliases).toEqual([]);
    const events = await wiring.repos.conceptRepo.listLifecycleEvents(c.id);
    expect(events).toEqual([]);
  });

  it("rename eşzamanlılık (gerçek DB): iki eşzamanlı rename AYNI eski adı okur, yalnızca biri kazanır, kaybeden tipli/açık ret alır, final ad DETERMİNİSTİK olarak kazananın adıdır (P2-C rename atomicity check, E+F)", async () => {
    if (!dbAvailable) return skipMessage("ConceptLifecycleService.rename concurrency");
    const c = await seedConcept();
    createdConceptIds.push(c.id);
    const actor = UserId(randomUUID());
    const newNameA = `Eşzamanlı Ad A ${randomUUID()}`;
    const newNameB = `Eşzamanlı Ad B ${randomUUID()}`;

    // `rename` kendi `oldName`ini KENDİSİ okur (RFC/lifecycle'ın aksine
    // çağırandan `from` almaz) — bu yüzden `Promise.all` TEK BAŞINA gerçek
    // örtüşmeyi GARANTİ ETMEZ: iki çağrı ardışık tamamlanırsa (havuz/event
    // loop zamanlamasına göre), ikinci çağrı BİRİNCİNİN YENİ adını "güncel"
    // olarak okur ve İKİSİ DE (ardışık, ama meşru) başarılı olur — bu,
    // ampirik olarak GÖZLEMLENDİ (ilk yazımda bu barrier YOKTU, test
    // aralıklı/flaky olarak `wins.length===2` üretti). Barrier, HER İKİ
    // çağrının KENDİ `findById` okumasını TAMAMLAMASINI bekleyip AYNI ANDA
    // devam etmelerini zorlar — böylece ikisi de GERÇEKTEN aynı orijinal
    // `oldName`i okur (TOCTOU penceresi deterministik olarak açık tutulur).
    const realRepo = wiring.repos.conceptRepo;
    let arrivals = 0;
    let releaseBarrier: () => void = () => {};
    const barrier = new Promise<void>((resolve) => {
      releaseBarrier = resolve;
    });
    const barrieredRepo: ConceptRepository = {
      findById: async (id, tx) => {
        const result = await realRepo.findById(id, tx);
        arrivals += 1;
        if (arrivals >= 2) releaseBarrier();
        await barrier;
        return result;
      },
      findByCanonicalName: realRepo.findByCanonicalName,
      listAliases: realRepo.listAliases,
      listLifecycleEvents: realRepo.listLifecycleEvents,
      resolveRedirect: realRepo.resolveRedirect,
      insert: realRepo.insert,
      insertAlias: realRepo.insertAlias,
      appendLifecycleEvent: realRepo.appendLifecycleEvent,
      upsertRedirect: realRepo.upsertRedirect,
      updateCanonicalNameIfCurrent: realRepo.updateCanonicalNameIfCurrent,
      updateStatusIfCurrent: realRepo.updateStatusIfCurrent,
      transferOwnershipIfCurrent: realRepo.transferOwnershipIfCurrent,
    };
    const racedService = new DrizzleConceptLifecycleService(
      barrieredRepo,
      wiring.repos.factNodeRepo,
      wiring.repos.blockRepo,
      wiring.repos.glossaryRepo,
      wiring.repos.learningObjectiveRepo,
      wiring.repos.edgeRepo,
      wiring.logger,
    );

    const results = await Promise.allSettled([
      racedService.rename(c.id, newNameA, actor, "A"),
      racedService.rename(c.id, newNameB, actor, "B"),
    ]);

    const wins = results.filter((r) => r.status === "fulfilled");
    const losses = results.filter((r) => r.status === "rejected");
    expect(wins).toHaveLength(1);
    expect(losses).toHaveLength(1);
    // Kaybedenin ret NEDENİ ZAMANLAMAYA göre iki farklı ama İKİSİ DE GÜVENLİ
    // mekanizmadan gelebilir (ampirik olarak gözlemlendi): yazım sırası
    // (alias insert → koşullu update, kullanıcı talebi) İKİ eşzamanlı
    // rename'in AYNI `oldName`i alias olarak eklemeye çalışmasına yol açar
    // — `concept_alias (concept_id, alias)` UNIQUE kısıtı bunu kazanan
    // COMMIT ettiği anda BAĞIMSIZ olarak yakalayabilir (kaybeden `insertAlias`
    // adımında bir "duplicate key" hatası alır, koşullu update'e hiç
    // ulaşmadan) — VEYA kaybeden alias insert'ini kazanandan ÖNCE
    // tamamlayıp koşullu `canonical_name` update'inde 0 satır bulabilir
    // (`eşzamanlı bir yazıcı canonical_name'i zaten değiştirdi`). Her iki
    // durumda da kritik güvenlik değişmezi AYNI: tam olarak BİR rename
    // kazanır, kaybedenin DENEMESİ hiçbir kalıcı iz bırakmaz.
    if (losses[0]!.status === "rejected") {
      const message = String(losses[0]!.reason);
      const isCasRejection = /eşzamanlı bir yazıcı canonical_name'i zaten değiştirdi/.test(message);
      const isAliasInsertConflict = /concept_alias/.test(message);
      expect(isCasRejection || isAliasInsertConflict).toBe(true);
    }

    // Final ad, "son yazan kazanır" belirsizliği DEĞİL — kazanan çağrının
    // ürettiği DETERMİNİSTİK değerdir (winner promise'ının kendi sonucu).
    const winnerName = wins[0]!.status === "fulfilled" ? (wins[0] as PromiseFulfilledResult<Concept>).value.canonicalName : null;
    expect([newNameA, newNameB]).toContain(winnerName);
    const persisted = await wiring.repos.conceptRepo.findById(c.id);
    expect(persisted?.canonicalName).toBe(winnerName);

    // Kaybedenin denemesi hiçbir iz BIRAKMAZ: yalnızca kazananın alias'ı
    // (eski ad) ve tek bir "rename" lifecycle event'i vardır.
    const aliases = await wiring.repos.conceptRepo.listAliases(c.id);
    expect(aliases).toHaveLength(1);
    const events = await wiring.repos.conceptRepo.listLifecycleEvents(c.id);
    expect(events.map((e) => e.op)).toEqual(["rename"]);
  });

  it("deprecate: lifecycle_status 'deprecated' olur, lifecycle event kaydedilir (P2-C)", async () => {
    if (!dbAvailable) return skipMessage("ConceptLifecycleService.deprecate");
    const c = await seedConcept();
    createdConceptIds.push(c.id);
    const actor = UserId(randomUUID());

    await wiring.services.conceptLifecycleService.deprecate(c.id, actor, "artık kullanılmıyor");

    const persisted = await wiring.repos.conceptRepo.findById(c.id);
    expect(persisted?.lifecycleStatus).toBe("deprecated");
    const events = await wiring.repos.conceptRepo.listLifecycleEvents(c.id);
    expect(events.map((e) => e.op)).toEqual(["deprecate"]);
  });

  it("deprecate: atomik — lifecycle event yazımı başarısız olursa durum güncellemesi de GERİ ALINIR (P2-C, Full Red Team Finding 4 ile aynı desen)", async () => {
    if (!dbAvailable) return skipMessage("ConceptLifecycleService.deprecate atomicity");
    const c = await seedConcept();
    createdConceptIds.push(c.id);
    // Kasıtlı ihlal: `actor` geçerli bir UUID değil → `concept_lifecycle_event`
    // INSERT'i (deprecate'in İKİNCİ yazımı) reddedilir; transaction olmasaydı
    // durum güncellemesi (BİRİNCİ yazım) kalıcı kalırdı.
    const invalidActor = UserId("not-a-uuid");

    await expect(wiring.services.conceptLifecycleService.deprecate(c.id, invalidActor, "r")).rejects.toThrow();

    const persisted = await wiring.repos.conceptRepo.findById(c.id);
    expect(persisted?.lifecycleStatus).toBe("draft");
    const events = await wiring.repos.conceptRepo.listLifecycleEvents(c.id);
    expect(events).toEqual([]);
  });

  it("redirect: döngü oluşturan öneri reddedilir (M-09), var olan redirect kaydı bozulmaz", async () => {
    if (!dbAvailable) return skipMessage("ConceptLifecycleService.redirect cycle");
    const a = await seedConcept();
    const b = await seedConcept();
    createdConceptIds.push(a.id, b.id);
    const actor = UserId(randomUUID());

    await wiring.services.conceptLifecycleService.redirect(a.id, b.id, actor, "ilk yönlendirme");
    // b -> a döngü yaratır (a zaten b'ye yönleniyor).
    await expect(wiring.services.conceptLifecycleService.redirect(b.id, a.id, actor, "döngü denemesi")).rejects.toThrow(
      /döngü/,
    );

    const stillResolved = await wiring.repos.conceptRepo.resolveRedirect(a.id);
    expect(stillResolved?.toConceptId).toBe(b.id);
    const bRedirect = await wiring.repos.conceptRepo.resolveRedirect(b.id);
    expect(bRedirect).toBeNull();
  });

  it("redirect: çok-sıçramalı zincir otomatik düzleştirilir (A→B, sonra C→A yazılırsa gerçekte C→B kaydedilir, §7.5)", async () => {
    if (!dbAvailable) return skipMessage("ConceptLifecycleService.redirect flatten");
    const a = await seedConcept();
    const b = await seedConcept();
    const c = await seedConcept();
    createdConceptIds.push(a.id, b.id, c.id);
    const actor = UserId(randomUUID());

    await wiring.services.conceptLifecycleService.redirect(a.id, b.id, actor, "a->b");
    await wiring.services.conceptLifecycleService.redirect(c.id, a.id, actor, "c->a, düzleştirilmeli");

    const resolved = await wiring.repos.conceptRepo.resolveRedirect(c.id);
    expect(resolved?.toConceptId).toBe(b.id);
  });

  it("merge interim workaround (P2-C'de dokümante edilmişti, P2-E'de merge() implement edildikten SONRA da hâlâ ayrı ayrı ÇALIŞIR — bu yolu bozmadık): deprecate + redirect ayrı ayrı çağrılarak aynı 'kaybeden deprecated + kazanana redirect' etkisi elle üretilebilir (referans taşıma HARİÇ)", async () => {
    if (!dbAvailable) return skipMessage("ConceptLifecycleService merge interim workaround");
    const losing = await seedConcept();
    createdConceptIds.push(losing.id);
    const winning = await seedConcept();
    createdConceptIds.push(winning.id);
    const actor = UserId(randomUUID());

    await wiring.services.conceptLifecycleService.deprecate(losing.id, actor, "merge interim: kaybeden");
    await wiring.services.conceptLifecycleService.redirect(losing.id, winning.id, actor, "merge interim: redirect");

    const persisted = await wiring.repos.conceptRepo.findById(losing.id);
    expect(persisted?.lifecycleStatus).toBe("deprecated");
    const resolved = await wiring.repos.conceptRepo.resolveRedirect(losing.id);
    expect(resolved?.toConceptId).toBe(winning.id);
  });

  describe("merge (P2-E, gerçek DB — tüm referans türleri + contradicts + eşzamanlılık)", () => {
    const createdBlockIds: string[] = [];
    const createdFactNodeIds: string[] = [];
    const createdGlossaryEntryIds: string[] = [];
    const createdLearningObjectiveIds: string[] = [];
    const createdEdgeIds: string[] = [];

    afterEach(async () => {
      if (!dbAvailable) return;
      // Çocuk satırlar ÖNCE (restrict FK'ler concept'e — dış describe'ın
      // afterEach'i concept'i SİLMEDEN önce bunlar temizlenmelidir; vitest
      // iç-önce sırasıyla çalıştırır, bu yeterlidir).
      if (createdEdgeIds.length > 0) {
        await db.delete(edge).where(inArray(edge.id, createdEdgeIds));
        createdEdgeIds.length = 0;
      }
      if (createdLearningObjectiveIds.length > 0) {
        await db.delete(learningObjective).where(inArray(learningObjective.id, createdLearningObjectiveIds));
        createdLearningObjectiveIds.length = 0;
      }
      if (createdGlossaryEntryIds.length > 0) {
        await db.delete(glossaryEntry).where(inArray(glossaryEntry.id, createdGlossaryEntryIds));
        createdGlossaryEntryIds.length = 0;
      }
      if (createdFactNodeIds.length > 0) {
        await db.delete(factNode).where(inArray(factNode.id, createdFactNodeIds));
        createdFactNodeIds.length = 0;
      }
      if (createdBlockIds.length > 0) {
        await db.delete(blockConcept).where(inArray(blockConcept.blockId, createdBlockIds));
        await db.delete(block).where(inArray(block.id, createdBlockIds));
        createdBlockIds.length = 0;
      }
    });

    async function seedFactNode(conceptId: ConceptId) {
      const id = FactNodeId(randomUUID());
      await wiring.repos.factNodeRepo.insert({
        id,
        conceptId,
        volatilityTier: "stable",
        latestPublishedVersion: null,
        unitOwnerId: UserId(randomUUID()),
        domainOwnerId: UserId(randomUUID()),
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      createdFactNodeIds.push(id);
      return id;
    }

    async function seedBlockLinkedTo(conceptId: ConceptId) {
      const created = await wiring.services.blockService.create(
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
      if (!isOk(created)) throw new Error("beklenmeyen ret");
      createdBlockIds.push(created.value.id);
      await wiring.repos.blockRepo.linkConcept({ blockId: created.value.id, conceptId });
      return created.value.id;
    }

    async function seedGlossaryEntry(conceptId: ConceptId) {
      const id = GlossaryEntryId(randomUUID());
      await wiring.repos.glossaryRepo.insert({
        id,
        surfaceTerm: `terim-${randomUUID()}`,
        conceptRef: conceptId,
        role: "canonical",
        scope: "KPSS/tr-TR",
        subjectContext: "matematik",
      });
      createdGlossaryEntryIds.push(id);
      return id;
    }

    /** `LearningObjectiveRepository`de (P2-E, kasıtlı minimal) `insert` YOK — doğrudan DB fixture'ı. */
    async function seedLearningObjective(conceptId: ConceptId) {
      const [row] = await db
        .insert(learningObjective)
        .values({
          conceptId,
          actionVerb: "açıklar",
          criterion: "test kriteri",
          unitOwnerId: randomUUID(),
          domainOwnerId: randomUUID(),
        })
        .returning({ id: learningObjective.id });
      createdLearningObjectiveIds.push(row!.id);
      return row!.id;
    }

    async function seedEdge(fromId: string, toId: string, edgeType = "requires") {
      const id = EdgeId(randomUUID());
      await wiring.repos.edgeRepo.insert({ id, fromId, toId, edgeType, taxonomyTier: "core" });
      createdEdgeIds.push(id);
      return id;
    }

    it("A) gerçek DB: BEŞ referans türü de (edge dahil, P2-E.2) kazanana taşınır, kaybeden deprecated, redirect var, event var, kaybedende hiçbir referans KALMAZ", async () => {
      if (!dbAvailable) return skipMessage("merge A — DB yok");
      const loser = await seedConcept();
      createdConceptIds.push(loser.id);
      const winner = await seedConcept();
      createdConceptIds.push(winner.id);
      const external = await seedConcept();
      createdConceptIds.push(external.id);
      const actor = UserId(randomUUID());

      const factNodeId = await seedFactNode(loser.id);
      const blockId = await seedBlockLinkedTo(loser.id);
      const glossaryEntryId = await seedGlossaryEntry(loser.id);
      const learningObjectiveId = await seedLearningObjective(loser.id);
      const edgeId = await seedEdge(loser.id, external.id, "requires");

      const result = await wiring.services.conceptLifecycleService.merge(loser.id, winner.id, actor, "test: tam merge");
      expect(isOk(result)).toBe(true);

      const persistedLoser = await wiring.repos.conceptRepo.findById(loser.id);
      expect(persistedLoser?.lifecycleStatus).toBe("deprecated");
      const resolved = await wiring.repos.conceptRepo.resolveRedirect(loser.id);
      expect(resolved?.toConceptId).toBe(winner.id);
      const events = await wiring.repos.conceptRepo.listLifecycleEvents(loser.id);
      expect(events.map((e) => e.op)).toEqual(["merge"]);

      // Kazananda TÜM referanslar var.
      const winnerFactNodes = await wiring.repos.factNodeRepo.findByConceptId(winner.id);
      expect(winnerFactNodes.map((n) => n.id)).toContain(factNodeId);
      const winnerBlockConcepts = await wiring.repos.blockRepo.listConcepts(blockId);
      expect(winnerBlockConcepts.map((bc) => bc.conceptId)).toEqual([winner.id]);
      const winnerGlossary = await wiring.repos.glossaryRepo.listByConceptId(winner.id);
      expect(winnerGlossary.map((g) => g.id)).toContain(glossaryEntryId);
      const winnerLOs = await wiring.repos.learningObjectiveRepo.findByConceptId(winner.id);
      expect(winnerLOs.map((lo) => lo.id)).toContain(learningObjectiveId);
      const persistedEdge = await wiring.repos.edgeRepo.findById(edgeId);
      expect(persistedEdge?.fromId).toBe(winner.id);
      expect(persistedEdge?.toId).toBe(external.id);

      // Kaybedende HİÇBİR referans kalmadı.
      expect(await wiring.repos.factNodeRepo.findByConceptId(loser.id)).toEqual([]);
      expect(await wiring.repos.glossaryRepo.listByConceptId(loser.id)).toEqual([]);
      expect(await wiring.repos.learningObjectiveRepo.findByConceptId(loser.id)).toEqual([]);
      expect(await wiring.repos.edgeRepo.outgoing(loser.id)).toEqual([]);
      expect(await wiring.repos.edgeRepo.incoming(loser.id)).toEqual([]);
    });

    it("B) gerçek DB: repoint sonrası (event yazımı) hata enjekte edilirse TÜM transaction — EDGE repoint dahil (P2-E.2) — geri alınır", async () => {
      if (!dbAvailable) return skipMessage("merge B — DB yok");
      const loser = await seedConcept();
      createdConceptIds.push(loser.id);
      const winner = await seedConcept();
      createdConceptIds.push(winner.id);
      const external = await seedConcept();
      createdConceptIds.push(external.id);
      const factNodeId = await seedFactNode(loser.id);
      const edgeId = await seedEdge(loser.id, external.id, "requires");
      // Kasıtlı ihlal: `actor` geçerli bir UUID değil → `concept_lifecycle_event`
      // INSERT'i (merge'in SON yazımı) reddedilir; bu ana kadar CAS-deprecate,
      // dört repoint VE edge repoint (P2-E.2, ondan HEMEN önceki adım) zaten
      // "gerçekleşmiş" olurdu transaction'sız — bu test TÜM transaction'ın
      // (edge repoint dahil) geri alındığını kanıtlar (aynı teknik: `rename`/
      // `deprecate` atomicity testleri, bu dosyada).
      const invalidActor = UserId("not-a-uuid");

      await expect(
        wiring.services.conceptLifecycleService.merge(loser.id, winner.id, invalidActor, "test: atomicity"),
      ).rejects.toThrow();

      const persistedLoser = await wiring.repos.conceptRepo.findById(loser.id);
      expect(persistedLoser?.lifecycleStatus).toBe("draft");
      const resolved = await wiring.repos.conceptRepo.resolveRedirect(loser.id);
      expect(resolved).toBeNull();
      const events = await wiring.repos.conceptRepo.listLifecycleEvents(loser.id);
      expect(events).toEqual([]);
      // fact_node REPOİNT edilmedi — hâlâ kaybedende.
      const stillOnLoser = await wiring.repos.factNodeRepo.findByConceptId(loser.id);
      expect(stillOnLoser.map((n) => n.id)).toEqual([factNodeId]);
      expect(await wiring.repos.factNodeRepo.findByConceptId(winner.id)).toEqual([]);
      // edge de REPOİNT edilmedi — hâlâ kaybedende (P2-E.2).
      const stillEdge = await wiring.repos.edgeRepo.findById(edgeId);
      expect(stillEdge?.fromId).toBe(loser.id);
      expect(stillEdge?.toId).toBe(external.id);
    });

    it("C) gerçek DB: kaybeden/kazanan arasında DOĞRUDAN contradicts kenarı varsa reddedilir, HİÇBİR satır değişmez", async () => {
      if (!dbAvailable) return skipMessage("merge C — DB yok");
      const loser = await seedConcept();
      createdConceptIds.push(loser.id);
      const winner = await seedConcept();
      createdConceptIds.push(winner.id);
      const factNodeId = await seedFactNode(loser.id);
      const contradictsEdgeId = EdgeId(randomUUID());
      createdEdgeIds.push(contradictsEdgeId);
      await wiring.repos.edgeRepo.insert({
        id: contradictsEdgeId,
        fromId: loser.id,
        toId: winner.id,
        edgeType: "contradicts",
        taxonomyTier: "core",
      });

      const result = await wiring.services.conceptLifecycleService.merge(loser.id, winner.id, UserId(randomUUID()), "test: contradicts");
      expect(isErr(result)).toBe(true);
      if (isErr(result)) expect(result.error).toEqual({ reason: "contradicts_conflict" });

      const persistedLoser = await wiring.repos.conceptRepo.findById(loser.id);
      expect(persistedLoser?.lifecycleStatus).toBe("draft");
      const resolved = await wiring.repos.conceptRepo.resolveRedirect(loser.id);
      expect(resolved).toBeNull();
      const stillOnLoser = await wiring.repos.factNodeRepo.findByConceptId(loser.id);
      expect(stillOnLoser.map((n) => n.id)).toEqual([factNodeId]);
    });

    it("D) gerçek DB: bir blok HEM kaybedene HEM kazanana bağlıysa (mükerrer aday) — merge sonrası kazanan için TAM OLARAK BİR (block, concept) satırı kalır, tekillik ihlali YOK", async () => {
      if (!dbAvailable) return skipMessage("merge D — DB yok");
      const loser = await seedConcept();
      createdConceptIds.push(loser.id);
      const winner = await seedConcept();
      createdConceptIds.push(winner.id);
      const sharedBlockId = await seedBlockLinkedTo(loser.id);
      await wiring.repos.blockRepo.linkConcept({ blockId: sharedBlockId, conceptId: winner.id });

      const result = await wiring.services.conceptLifecycleService.merge(loser.id, winner.id, UserId(randomUUID()), "test: dedup");
      expect(isOk(result)).toBe(true);

      const finalLinks = await wiring.repos.blockRepo.listConcepts(sharedBlockId);
      expect(finalLinks).toHaveLength(1);
      expect(finalLinks[0]?.conceptId).toBe(winner.id);
    });

    it("E) gerçek DB eşzamanlılık: AYNI kaybeden, İKİ FARKLI kazanan — tam olarak biri kazanır, TÜM referans yüzeyleri (edge dahil, P2-E.2) AYNI kazananı takip eder, diğeri tipli/açık ret alır", async () => {
      if (!dbAvailable) return skipMessage("merge E — DB yok");
      const loser = await seedConcept();
      createdConceptIds.push(loser.id);
      const winnerA = await seedConcept();
      createdConceptIds.push(winnerA.id);
      const winnerB = await seedConcept();
      createdConceptIds.push(winnerB.id);
      const external = await seedConcept();
      createdConceptIds.push(external.id);
      const factNodeId = await seedFactNode(loser.id);
      const edgeId = await seedEdge(loser.id, external.id, "requires");
      const actor = UserId(randomUUID());

      const [rA, rB] = await Promise.all([
        wiring.services.conceptLifecycleService.merge(loser.id, winnerA.id, actor, "eşzamanlı A"),
        wiring.services.conceptLifecycleService.merge(loser.id, winnerB.id, actor, "eşzamanlı B"),
      ]);

      const results = [rA, rB];
      const wins = results.filter((r) => r.ok);
      const losses = results.filter((r) => !r.ok);
      expect(wins).toHaveLength(1);
      expect(losses).toHaveLength(1);
      // Kaybedenin ret NEDENİ zamanlamaya göre değişebilir (stale_state /
      // invalid_lifecycle — retry sonrası loser artık "deprecated" görülebilir)
      // — kritik değişmez AYNI: tam olarak biri kazanır, DB asla bölünmez.
      const lossReason = !losses[0]!.ok ? losses[0]!.error.reason : undefined;
      expect(["stale_state", "invalid_lifecycle", "redirect_conflict"]).toContain(lossReason);

      const winnerId = wins[0]!.ok ? (rA.ok ? winnerA.id : winnerB.id) : null;
      expect(winnerId).not.toBeNull();

      const persistedLoser = await wiring.repos.conceptRepo.findById(loser.id);
      expect(persistedLoser?.lifecycleStatus).toBe("deprecated");
      const resolved = await wiring.repos.conceptRepo.resolveRedirect(loser.id);
      expect(resolved?.toConceptId).toBe(winnerId);
      // fact_node TAM OLARAK kazanan tarafta — bölünmüş/kayıp/mükerrer DEĞİL.
      const factNodesOnWinner = await wiring.repos.factNodeRepo.findByConceptId(ConceptId(winnerId!));
      expect(factNodesOnWinner.map((n) => n.id)).toEqual([factNodeId]);
      expect(await wiring.repos.factNodeRepo.findByConceptId(loser.id)).toEqual([]);
      // edge de fact_node ile AYNI kazananı takip eder — hiçbir senaryoda
      // "fact_node -> winner A ama edge -> winner B" olmaz (P2-E.2 §8).
      const persistedEdge = await wiring.repos.edgeRepo.findById(edgeId);
      expect(persistedEdge?.fromId).toBe(winnerId);
      expect(persistedEdge?.toId).toBe(external.id);
    });

    it("F) gerçek DB (P2-E.2): inbound edge (harici düğüm -> kaybeden) merge sonrası kazanana taşınır", async () => {
      if (!dbAvailable) return skipMessage("merge F — DB yok");
      const loser = await seedConcept();
      createdConceptIds.push(loser.id);
      const winner = await seedConcept();
      createdConceptIds.push(winner.id);
      const external = await seedConcept();
      createdConceptIds.push(external.id);
      const edgeId = await seedEdge(external.id, loser.id, "elaborates");

      const result = await wiring.services.conceptLifecycleService.merge(loser.id, winner.id, UserId(randomUUID()), "test: inbound edge");
      expect(isOk(result)).toBe(true);

      const persistedEdge = await wiring.repos.edgeRepo.findById(edgeId);
      expect(persistedEdge?.fromId).toBe(external.id);
      expect(persistedEdge?.toId).toBe(winner.id);
      expect(await wiring.repos.edgeRepo.incoming(loser.id)).toEqual([]);
    });

    it("G) gerçek DB (P2-E.2): kazanan ZATEN aynı mantıksal kenara (diğer-uç + tip) sahipse, kaybedenin mükerrer satırı SİLİNİR, kazananınki bozulmaz, tekillik ihlali oluşmaz", async () => {
      if (!dbAvailable) return skipMessage("merge G — DB yok");
      const loser = await seedConcept();
      createdConceptIds.push(loser.id);
      const winner = await seedConcept();
      createdConceptIds.push(winner.id);
      const external = await seedConcept();
      createdConceptIds.push(external.id);
      // Hem kaybeden HEM kazanan AYNI harici düğüme AYNI tipte outgoing kenara sahip.
      const loserDupId = await seedEdge(loser.id, external.id, "requires");
      const winnerEdgeId = await seedEdge(winner.id, external.id, "requires");
      // Yalnızca kaybedene bağlı, AYRIK bir incoming kenar — normal taşınmalı.
      const uniqueEdgeId = await seedEdge(external.id, loser.id, "elaborates");

      const result = await wiring.services.conceptLifecycleService.merge(loser.id, winner.id, UserId(randomUUID()), "test: edge dedup");
      expect(isOk(result)).toBe(true);

      // Kaybedenin mükerrer satırı GERÇEKTEN silindi (winner'ınki bozulmadı).
      expect(await wiring.repos.edgeRepo.findById(loserDupId)).toBeNull();
      const winnerRequires = await wiring.repos.edgeRepo.outgoing(winner.id, "requires");
      expect(winnerRequires.filter((e) => e.toId === external.id)).toHaveLength(1);
      expect(winnerRequires.find((e) => e.id === winnerEdgeId)).toBeDefined();
      // Ayrık kenar normal şekilde kazanana taşındı.
      const movedUnique = await wiring.repos.edgeRepo.findById(uniqueEdgeId);
      expect(movedUnique?.toId).toBe(winner.id);
      expect(movedUnique?.fromId).toBe(external.id);
    });

    it("H) gerçek DB (P2-E.2): kaybeden/kazanan arasında DOĞRUDAN, contradicts-DIŞI bir kenar varsa (self-edge üretecek) reddedilir — HİÇBİR mutasyon oluşmaz (beş referans yüzeyi + durum + redirect + event dahil)", async () => {
      if (!dbAvailable) return skipMessage("merge H — DB yok");
      const loser = await seedConcept();
      createdConceptIds.push(loser.id);
      const winner = await seedConcept();
      createdConceptIds.push(winner.id);
      const factNodeId = await seedFactNode(loser.id);
      const blockId = await seedBlockLinkedTo(loser.id);
      const glossaryEntryId = await seedGlossaryEntry(loser.id);
      const learningObjectiveId = await seedLearningObjective(loser.id);
      const edgeId = await seedEdge(loser.id, winner.id, "requires");

      const result = await wiring.services.conceptLifecycleService.merge(loser.id, winner.id, UserId(randomUUID()), "test: self-edge");
      expect(isErr(result)).toBe(true);
      if (isErr(result)) expect(result.error).toEqual({ reason: "graph_conflict" });

      const persistedLoser = await wiring.repos.conceptRepo.findById(loser.id);
      expect(persistedLoser?.lifecycleStatus).toBe("draft");
      const resolved = await wiring.repos.conceptRepo.resolveRedirect(loser.id);
      expect(resolved).toBeNull();
      const events = await wiring.repos.conceptRepo.listLifecycleEvents(loser.id);
      expect(events).toEqual([]);
      expect((await wiring.repos.factNodeRepo.findByConceptId(loser.id)).map((n) => n.id)).toEqual([factNodeId]);
      expect((await wiring.repos.blockRepo.listConcepts(blockId)).map((bc) => bc.conceptId)).toEqual([loser.id]);
      expect((await wiring.repos.glossaryRepo.listByConceptId(loser.id)).map((g) => g.id)).toEqual([glossaryEntryId]);
      expect((await wiring.repos.learningObjectiveRepo.findByConceptId(loser.id)).map((lo) => lo.id)).toEqual([
        learningObjectiveId,
      ]);
      const stillEdge = await wiring.repos.edgeRepo.findById(edgeId);
      expect(stillEdge?.fromId).toBe(loser.id);
      expect(stillEdge?.toId).toBe(winner.id);
    });
  });
});

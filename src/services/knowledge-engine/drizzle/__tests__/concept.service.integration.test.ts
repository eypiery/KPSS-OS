import { randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { concept, conceptAlias, conceptLifecycleEvent, conceptRedirect } from "@/db/schema";
import { ConceptId, UserId } from "@/domain/knowledge-engine/shared/ids";
import type { Concept } from "@/domain/knowledge-engine/shared/entities";
import type { ConceptRepository } from "@/repositories/knowledge-engine/concept.repository";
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
    };
    const interceptingService = new DrizzleConceptLifecycleService(interceptingRepo, wiring.logger);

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
    };
    const racedService = new DrizzleConceptLifecycleService(barrieredRepo, wiring.logger);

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

  it("merge: KASITLI OLARAK hâlâ IMPLEMENTATION BLOCKED (P2-C — learning_objective için repository yok, kısmi merge üretilmez)", async () => {
    if (!dbAvailable) return skipMessage("ConceptLifecycleService.merge blocked");
    const c = await seedConcept();
    createdConceptIds.push(c.id);
    const other = await seedConcept();
    createdConceptIds.push(other.id);
    const actor = UserId(randomUUID());

    await expect(wiring.services.conceptLifecycleService.merge(c.id, other.id, actor, "r")).rejects.toThrow(
      /IMPLEMENTATION BLOCKED/,
    );
  });

  it("merge interim workaround (dokümante edilen yol, blocked mesajında iddia edildiği gibi ÇALIŞTIĞI kanıtlanır): deprecate + redirect ayrı ayrı çağrılarak aynı 'kaybeden deprecated + kazanana redirect' etkisi elle üretilebilir (referans taşıma HARİÇ)", async () => {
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
});

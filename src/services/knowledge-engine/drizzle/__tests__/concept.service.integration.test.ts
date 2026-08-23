import { randomUUID } from "node:crypto";
import { inArray } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { concept, conceptAlias, conceptLifecycleEvent, conceptRedirect } from "@/db/schema";
import { ConceptId, UserId } from "@/domain/knowledge-engine/shared/ids";
import { keDbAvailable, skipMessage } from "@/repositories/knowledge-engine/drizzle/__tests__/ke-test-db";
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
});

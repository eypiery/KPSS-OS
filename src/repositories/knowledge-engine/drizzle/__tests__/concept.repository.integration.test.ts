import { randomUUID } from "node:crypto";
import { inArray } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { concept, conceptAlias, conceptLifecycleEvent, conceptRedirect } from "@/db/schema";
import { ConceptId, UserId } from "@/domain/knowledge-engine/shared/ids";
import type { Concept } from "@/domain/knowledge-engine/shared/entities";
import { DrizzleConceptRepository } from "../concept.repository";
import { keDbAvailable, skipMessage } from "./ke-test-db";

/**
 * `ConceptRepository` — gerçek DB entegrasyon testleri (mock yok).
 * Sprint 1 migration'ı (`0009_knowledge_engine_schema.sql`) henüz
 * uygulanmamışsa testler zarifçe atlanır (bkz. `ke-test-db.ts`).
 */
const repo = new DrizzleConceptRepository();
let dbAvailable = false;
const createdConceptIds: string[] = [];

function makeConcept(overrides: Partial<Concept> = {}): Concept {
  const now = new Date();
  return {
    id: ConceptId(randomUUID()),
    canonicalName: `Test Kavram ${randomUUID()}`,
    shortDefinition: "Test tanımı.",
    subject: "matematik",
    lifecycleStatus: "draft",
    unitOwnerId: UserId(randomUUID()),
    domainOwnerId: UserId(randomUUID()),
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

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

describe("DrizzleConceptRepository", () => {
  it("insert + findById round-trip", async () => {
    if (!dbAvailable) return skipMessage("ConceptRepository insert+findById");

    const entity = makeConcept();
    createdConceptIds.push(entity.id);
    await repo.insert(entity);

    const found = await repo.findById(entity.id);
    expect(found).toMatchObject({
      id: entity.id,
      canonicalName: entity.canonicalName,
      subject: "matematik",
      lifecycleStatus: "draft",
    });
  });

  it("var olmayan id için null döner", async () => {
    if (!dbAvailable) return skipMessage("ConceptRepository findById not found");
    const found = await repo.findById(ConceptId(randomUUID()));
    expect(found).toBeNull();
  });

  it("findByCanonicalName", async () => {
    if (!dbAvailable) return skipMessage("ConceptRepository findByCanonicalName");
    const entity = makeConcept();
    createdConceptIds.push(entity.id);
    await repo.insert(entity);

    const found = await repo.findByCanonicalName(entity.canonicalName);
    expect(found?.id).toBe(entity.id);
  });

  it("insertAlias + listAliases", async () => {
    if (!dbAvailable) return skipMessage("ConceptRepository aliases");
    const entity = makeConcept();
    createdConceptIds.push(entity.id);
    await repo.insert(entity);

    await repo.insertAlias({ conceptId: entity.id, alias: "eş anlamlı 1" });
    await repo.insertAlias({ conceptId: entity.id, alias: "eş anlamlı 2" });

    const aliases = await repo.listAliases(entity.id);
    expect(aliases.map((a) => a.alias).sort()).toEqual(["eş anlamlı 1", "eş anlamlı 2"]);
  });

  it("appendLifecycleEvent + listLifecycleEvents zamana göre sıralı döner", async () => {
    if (!dbAvailable) return skipMessage("ConceptRepository lifecycle events");
    const entity = makeConcept();
    createdConceptIds.push(entity.id);
    await repo.insert(entity);

    const actor = UserId(randomUUID());
    await repo.appendLifecycleEvent({
      conceptId: entity.id,
      op: "rename",
      payload: { from: "eski ad" },
      actor,
      reason: "TDK uyumu",
      createdAt: new Date(Date.now() - 1000),
    });
    await repo.appendLifecycleEvent({
      conceptId: entity.id,
      op: "alias",
      payload: { alias: "yeni eş anlamlı" },
      actor,
      reason: "arama iyileştirmesi",
      createdAt: new Date(),
    });

    const events = await repo.listLifecycleEvents(entity.id);
    expect(events.map((e) => e.op)).toEqual(["rename", "alias"]);
  });

  it("upsertRedirect: ilk çağrı ekler, ikinci çağrı hedefi günceller", async () => {
    if (!dbAvailable) return skipMessage("ConceptRepository upsertRedirect");
    const from = makeConcept();
    const toA = makeConcept();
    const toB = makeConcept();
    createdConceptIds.push(from.id, toA.id, toB.id);
    await repo.insert(from);
    await repo.insert(toA);
    await repo.insert(toB);

    await repo.upsertRedirect({ fromConceptId: from.id, toConceptId: toA.id });
    let resolved = await repo.resolveRedirect(from.id);
    expect(resolved?.toConceptId).toBe(toA.id);

    await repo.upsertRedirect({ fromConceptId: from.id, toConceptId: toB.id });
    resolved = await repo.resolveRedirect(from.id);
    expect(resolved?.toConceptId).toBe(toB.id);
  });

  it("resolveRedirect: redirect yoksa null döner", async () => {
    if (!dbAvailable) return skipMessage("ConceptRepository resolveRedirect none");
    const entity = makeConcept();
    createdConceptIds.push(entity.id);
    await repo.insert(entity);

    const resolved = await repo.resolveRedirect(entity.id);
    expect(resolved).toBeNull();
  });

  it("constraint ihlali: aynı (canonical_name, subject) çifti ikinci kez eklenemez", async () => {
    if (!dbAvailable) return skipMessage("ConceptRepository unique constraint");
    const name = `Çakışan Kavram ${randomUUID()}`;
    const first = makeConcept({ canonicalName: name, subject: "tarih" });
    const second = makeConcept({ canonicalName: name, subject: "tarih" });
    createdConceptIds.push(first.id, second.id);

    await repo.insert(first);
    await expect(repo.insert(second)).rejects.toThrow();
  });
});

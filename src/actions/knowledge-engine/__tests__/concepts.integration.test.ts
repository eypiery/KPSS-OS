import { randomUUID } from "node:crypto";
import { inArray } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { concept, conceptAlias, conceptLifecycleEvent, conceptRedirect } from "@/db/schema";
import { keDbAvailable, skipMessage } from "@/repositories/knowledge-engine/drizzle/__tests__/ke-test-db";
import {
  addConceptAliasCore,
  createConceptCore,
  deprecateConceptCore,
  mergeConceptsCore,
  redirectConceptCore,
  renameConceptCore,
  splitConceptCore,
} from "../concepts.core";

describe("actions/knowledge-engine/concepts (Architecture §7 'concepts.*')", () => {
  let dbAvailable = false;
  const createdConceptIds: string[] = [];

  beforeEach(async () => {
    dbAvailable = await keDbAvailable();
  });

  afterEach(async () => {
    if (!dbAvailable || createdConceptIds.length === 0) return;
    await db.delete(conceptAlias).where(inArray(conceptAlias.conceptId, createdConceptIds));
    await db.delete(conceptRedirect).where(inArray(conceptRedirect.fromConceptId, createdConceptIds));
    await db.delete(conceptLifecycleEvent).where(inArray(conceptLifecycleEvent.conceptId, createdConceptIds));
    await db.delete(concept).where(inArray(concept.id, createdConceptIds));
    createdConceptIds.length = 0;
  });

  async function insertConcept(): Promise<string> {
    const id = randomUUID();
    createdConceptIds.push(id);
    await db.insert(concept).values({
      id,
      unitOwnerId: randomUUID(),
      domainOwnerId: randomUUID(),
      canonicalName: `Test Kavram ${id}`,
      shortDefinition: "Test.",
      subject: "matematik",
      lifecycleStatus: "draft",
    });
    return id;
  }

  it("Zod: boş canonicalName reddedilir", async () => {
    await expect(
      createConceptCore({
        canonicalName: "",
        shortDefinition: "x",
        subject: "matematik",
        unitOwnerId: randomUUID(),
        domainOwnerId: randomUUID(),
        actingAs: "author",
      }),
    ).rejects.toThrow();
  });

  it("gerçek DB: yeni Concept oluşturur", async () => {
    if (!dbAvailable) return skipMessage("concepts action — DB yok");
    const created = await createConceptCore({
      canonicalName: `Enlem ${randomUUID()}`,
      shortDefinition: "Ekvatora paralel çizgiler.",
      subject: "cografya",
      unitOwnerId: randomUUID(),
      domainOwnerId: randomUUID(),
      actingAs: "author",
    });
    createdConceptIds.push(created.id);
    expect(created.lifecycleStatus).toBe("draft");
  });

  it("gerçek DB: alias ekler", async () => {
    if (!dbAvailable) return skipMessage("concepts action — DB yok");
    const conceptId = await insertConcept();
    await expect(addConceptAliasCore({ conceptId, alias: "Paralel", actingAs: "domain_owner" })).resolves.toBeUndefined();
  });

  it("split: gerçekten çalışır (Sprint 3 implement edilmiş)", async () => {
    if (!dbAvailable) return skipMessage("concepts action — DB yok");
    const conceptId = await insertConcept();
    const result = await splitConceptCore({ conceptId, actor: randomUUID(), reason: "iki ayrı kavram" });
    expect(result.originalConceptId).toBe(conceptId);
  });

  it("redirect: gerçekten çalışır (Sprint 3 implement edilmiş)", async () => {
    if (!dbAvailable) return skipMessage("concepts action — DB yok");
    const fromId = await insertConcept();
    const toId = await insertConcept();
    await expect(
      redirectConceptCore({ fromConceptId: fromId, toConceptId: toId, actor: randomUUID(), reason: "birleştirildi" }),
    ).resolves.toBeUndefined();
  });

  it("rename: gerçekten çalışır (P2-C — Sprint 3 boşluğu kapatıldı)", async () => {
    if (!dbAvailable) return skipMessage("concepts action — DB yok");
    const conceptId = await insertConcept();
    const newName = `Yeni Ad ${randomUUID()}`;
    const renamed = await renameConceptCore({ conceptId, newCanonicalName: newName, actor: randomUUID(), reason: "y" });
    expect(renamed.canonicalName).toBe(newName);
  });

  it("rename: var olmayan concept için hata fırlatır", async () => {
    await expect(
      renameConceptCore({ conceptId: randomUUID(), newCanonicalName: "x", actor: randomUUID(), reason: "y" }),
    ).rejects.toThrow(/bulunamadı/);
  });

  it("merge: gerçekten çalışır (P2-E — Sprint 3/P2-C boşluğu kapatıldı), Result döner", async () => {
    if (!dbAvailable) return skipMessage("concepts action — DB yok");
    const losingConceptId = await insertConcept();
    const winningConceptId = await insertConcept();
    const result = await mergeConceptsCore({ losingConceptId, winningConceptId, actor: randomUUID(), reason: "y" });
    expect(result).toEqual({ ok: true, value: undefined });
  });

  it("merge: var olmayan losingConceptId için tipli not_found reddi döner (throw etmez)", async () => {
    if (!dbAvailable) return skipMessage("concepts action — DB yok");
    const winningConceptId = await insertConcept();
    const result = await mergeConceptsCore({
      losingConceptId: randomUUID(),
      winningConceptId,
      actor: randomUUID(),
      reason: "y",
    });
    expect(result).toEqual({ ok: false, error: { reason: "not_found", which: "losing" } });
  });

  it("deprecate: gerçekten çalışır (P2-C — Sprint 3 boşluğu kapatıldı)", async () => {
    if (!dbAvailable) return skipMessage("concepts action — DB yok");
    const conceptId = await insertConcept();
    await expect(deprecateConceptCore({ conceptId, actor: randomUUID(), reason: "y" })).resolves.toBeUndefined();
  });

  it("deprecate: var olmayan concept için hata fırlatır", async () => {
    await expect(deprecateConceptCore({ conceptId: randomUUID(), actor: randomUUID(), reason: "y" })).rejects.toThrow(
      /bulunamadı/,
    );
  });
});

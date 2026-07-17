import { randomUUID } from "node:crypto";
import { inArray } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { concept, validationResult } from "@/db/schema";
import { keDbAvailable, skipMessage } from "@/repositories/knowledge-engine/drizzle/__tests__/ke-test-db";
import { runValidationCore } from "../validation.core";

describe("actions/knowledge-engine/validation (Architecture §7 'validation.run')", () => {
  let dbAvailable = false;
  const createdConceptIds: string[] = [];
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
    if (createdConceptIds.length > 0) {
      await db.delete(concept).where(inArray(concept.id, createdConceptIds));
      createdConceptIds.length = 0;
    }
  });

  it("Zod: geçersiz phase reddedilir", async () => {
    await expect(runValidationCore({ entityRef: "concept:x", phase: "invalid" as never })).rejects.toThrow();
  });

  it("Zod: boş entityRef reddedilir", async () => {
    await expect(runValidationCore({ entityRef: "", phase: "draft" })).rejects.toThrow();
  });

  it("gerçek entity: motor çalışır, sonuç persist edilir ve döner (persist blocker'ı migration 0012 ile çözüldü)", async () => {
    if (!dbAvailable) return skipMessage("validation action — DB yok");
    const conceptId = randomUUID();
    createdConceptIds.push(conceptId);
    await db.insert(concept).values({
      id: conceptId,
      unitOwnerId: randomUUID(),
      domainOwnerId: randomUUID(),
      canonicalName: `Test Kavram ${conceptId}`,
      shortDefinition: "Test.",
      subject: "matematik",
      lifecycleStatus: "draft",
    });
    const entityRef = `concept:${conceptId}`;
    createdValidationResultEntityRefs.push(entityRef);

    const result = await runValidationCore({ entityRef, phase: "draft" });
    // DİKKAT (bilinen, açıkça işaretli boşluk — bkz. DrizzleValidationService.
    // loadEntityData notu): entityData HAM entity olduğundan (`kind` alanı yok)
    // snapshot-bağımlı kurallar YAPISAL geçer — bu "pass", "içerik incelendi ve
    // temiz" demek DEĞİLDİR; buradaki assertion yalnızca ZİNCİRİN (action →
    // servis → motor → persist → dönüş) uçtan uca çalıştığını doğrular.
    expect(result.kind).toBe("pass");
    expect(result.violations).toEqual([]);
  });
});

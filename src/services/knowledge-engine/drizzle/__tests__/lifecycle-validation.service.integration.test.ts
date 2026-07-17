import { randomUUID } from "node:crypto";
import { inArray } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { concept, validationResult } from "@/db/schema";
import { isErr } from "@/domain/knowledge-engine/shared/result";
import type { ValidationEngine, ValidationRegistry } from "@/domain/knowledge-engine/validation/types";
import { keDbAvailable, skipMessage } from "@/repositories/knowledge-engine/drizzle/__tests__/ke-test-db";
import { DrizzleConceptRepository } from "@/repositories/knowledge-engine/drizzle/concept.repository";
import { DrizzleFactNodeRepository } from "@/repositories/knowledge-engine/drizzle/fact-node.repository";
import { DrizzleBlockRepository } from "@/repositories/knowledge-engine/drizzle/block.repository";
import { DrizzlePageRepository } from "@/repositories/knowledge-engine/drizzle/page.repository";
import { DrizzleEdgeRepository } from "@/repositories/knowledge-engine/drizzle/edge.repository";
import { DrizzleValidationResultRepository } from "@/repositories/knowledge-engine/drizzle/validation-result.repository";
import { ConsoleLogger } from "@/lib/knowledge-engine/logger";
import { DrizzleValidationService } from "../validation.service";
import { createTestWiring } from "./wiring";

const wiring = createTestWiring();

describe("DrizzleLifecycleService", () => {
  it("izin verilmeyen geçiş (durum atlama, AP-26) — DB'ye dokunmadan reddedilir", async () => {
    const result = await wiring.services.lifecycleService.transition("block:x", "draft", "published", "author");
    expect(isErr(result)).toBe(true);
    if (isErr(result)) expect(result.error.reason).toBe("state_skip_forbidden");
  });

  it("geçerli geçiş (draft->review): IMPLEMENTATION BLOCKED — hata fırlatır (repository update metodu yok)", async () => {
    await expect(wiring.services.lifecycleService.transition("block:x", "draft", "review", "author")).rejects.toThrow(
      /IMPLEMENTATION BLOCKED/,
    );
  });

  it("geçerli geri-dönüş geçişi (review->draft, revizyon) de aynı şekilde geçerli sayılır ama kalıcı kılınamaz", async () => {
    await expect(wiring.services.lifecycleService.transition("block:x", "review", "draft", "author")).rejects.toThrow(
      /IMPLEMENTATION BLOCKED/,
    );
  });

  it("ileri sıçrama (review->published) reddedilir", async () => {
    const result = await wiring.services.lifecycleService.transition("block:x", "review", "published", "author");
    expect(isErr(result)).toBe(true);
  });
});

describe("DrizzleValidationService", () => {
  let dbAvailable = false;
  const createdConceptIds: string[] = [];
  const createdValidationResultEntityRefs: string[] = [];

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

  it("learning_objective doğrulaması: IMPLEMENTATION BLOCKED (LearningObjectiveRepository yok)", async () => {
    if (!dbAvailable) return skipMessage("ValidationService learning_objective blocked");
    await expect(validationService.runForPhase(`learning_objective:${randomUUID()}`, "draft")).rejects.toThrow(
      /IMPLEMENTATION BLOCKED/,
    );
  });
});

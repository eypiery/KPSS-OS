import { randomUUID } from "node:crypto";
import { inArray } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db/client";
import { concept, glossaryEntry, staleDependencyQueue } from "@/db/schema";
import { ConceptId, GlossaryEntryId, StaleDependencyQueueId, UserId } from "@/domain/knowledge-engine/shared/ids";
import { DrizzleGlossaryRepository } from "../glossary.repository";
import { DrizzleStaleQueueRepository } from "../stale-queue.repository";
import { keDbAvailable, skipMessage } from "./ke-test-db";

const glossaryRepo = new DrizzleGlossaryRepository();
const staleQueueRepo = new DrizzleStaleQueueRepository();
let dbAvailable = false;
const createdConceptIds: string[] = [];
const createdGlossaryEntryIds: string[] = [];
const createdStaleQueueIds: string[] = [];

async function seedConcept(): Promise<ConceptId> {
  const id = ConceptId(randomUUID());
  createdConceptIds.push(id);
  await db.insert(concept).values({
    id,
    unitOwnerId: randomUUID(),
    domainOwnerId: randomUUID(),
    canonicalName: `Test Kavram ${randomUUID()}`,
    shortDefinition: "Test.",
    subject: "matematik",
    lifecycleStatus: "draft",
  });
  return id;
}

beforeEach(async () => {
  dbAvailable = await keDbAvailable();
});

afterEach(async () => {
  if (!dbAvailable) return;
  if (createdGlossaryEntryIds.length > 0) {
    await db.delete(glossaryEntry).where(inArray(glossaryEntry.id, createdGlossaryEntryIds));
    createdGlossaryEntryIds.length = 0;
  }
  if (createdConceptIds.length > 0) {
    await db.delete(concept).where(inArray(concept.id, createdConceptIds));
    createdConceptIds.length = 0;
  }
  if (createdStaleQueueIds.length > 0) {
    await db.delete(staleDependencyQueue).where(inArray(staleDependencyQueue.id, createdStaleQueueIds));
    createdStaleQueueIds.length = 0;
  }
});

describe("DrizzleGlossaryRepository", () => {
  it("insert + resolve (O(1) surface_term+scope+subject) + listByConceptId", async () => {
    if (!dbAvailable) return skipMessage("GlossaryRepository resolve");
    const conceptId = await seedConcept();
    const entry = {
      id: GlossaryEntryId(randomUUID()),
      surfaceTerm: `paralel-${randomUUID()}`,
      conceptRef: conceptId,
      role: "alias" as const,
      scope: "KPSS/tr-TR",
      subjectContext: "cografya" as const,
    };
    createdGlossaryEntryIds.push(entry.id);
    await glossaryRepo.insert(entry);

    const resolved = await glossaryRepo.resolve(entry.surfaceTerm, "KPSS/tr-TR", "cografya");
    expect(resolved?.conceptRef).toBe(conceptId);

    const byConceptId = await glossaryRepo.listByConceptId(conceptId);
    expect(byConceptId.map((e) => e.id)).toEqual([entry.id]);
  });

  it("resolve: eşleşme yoksa null döner", async () => {
    if (!dbAvailable) return skipMessage("GlossaryRepository resolve none");
    const resolved = await glossaryRepo.resolve(`yok-${randomUUID()}`, "KPSS/tr-TR", "matematik");
    expect(resolved).toBeNull();
  });

  it("constraint ihlali: aynı (surface_term, scope, subject_context) ikinci kez eklenemez", async () => {
    if (!dbAvailable) return skipMessage("GlossaryRepository unique constraint");
    const conceptId = await seedConcept();
    const surfaceTerm = `çakışan-${randomUUID()}`;
    const first = {
      id: GlossaryEntryId(randomUUID()),
      surfaceTerm,
      conceptRef: conceptId,
      role: "canonical" as const,
      scope: "KPSS/tr-TR",
      subjectContext: "turkce" as const,
    };
    const second = { ...first, id: GlossaryEntryId(randomUUID()) };
    createdGlossaryEntryIds.push(first.id, second.id);

    await glossaryRepo.insert(first);
    await expect(glossaryRepo.insert(second)).rejects.toThrow();
  });
});

describe("DrizzleStaleQueueRepository", () => {
  it("enqueue + findById + listByMagnitude + listByOwner + dequeue", async () => {
    if (!dbAvailable) return skipMessage("StaleQueueRepository CRUD");
    const ownerId = UserId(randomUUID());
    const entry = {
      id: StaleDependencyQueueId(randomUUID()),
      refSource: "block:test",
      target: "fact_node:test",
      pinnedVersion: "1.0.0",
      latestVersion: "2.0.0",
      changeMagnitude: "major" as const,
      ownerId,
      slaState: "pending",
    };
    createdStaleQueueIds.push(entry.id);
    await staleQueueRepo.enqueue(entry);

    expect((await staleQueueRepo.findById(entry.id))?.changeMagnitude).toBe("major");
    expect((await staleQueueRepo.listByMagnitude("major")).map((e) => e.id)).toContain(entry.id);
    expect((await staleQueueRepo.listByOwner(ownerId)).map((e) => e.id)).toEqual([entry.id]);

    await staleQueueRepo.dequeue(entry.id);
    expect(await staleQueueRepo.findById(entry.id)).toBeNull();
    createdStaleQueueIds.length = 0; // zaten dequeue edildi
  });
});

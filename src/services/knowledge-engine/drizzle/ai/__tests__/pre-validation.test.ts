import { describe, expect, it } from "vitest";
import { FactNodeId, UserId } from "@/domain/knowledge-engine/shared/ids";
import type { FactNode } from "@/domain/knowledge-engine/shared/entities";
import { DeterministicPreValidator } from "../pre-validation";
import type { GeneratedBlockDraft, GroundingSet } from "../../../ai/types";

const owner = UserId("00000000-0000-0000-0000-000000000001");
const now = new Date("2026-01-01T00:00:00.000Z");

function makeFactNode(id: string): FactNode {
  return {
    id: FactNodeId(id),
    conceptId: "c1" as never,
    volatilityTier: "stable",
    latestPublishedVersion: "1.0.0",
    unitOwnerId: owner,
    domainOwnerId: owner,
    createdAt: now,
    updatedAt: now,
  };
}

const fact1 = FactNodeId("11111111-1111-1111-1111-111111111111");
const fact2 = FactNodeId("22222222-2222-2222-2222-222222222222");

describe("DeterministicPreValidator (AI Contract §19)", () => {
  const validator = new DeterministicPreValidator();
  const groundingSet: GroundingSet = { factNodes: [makeFactNode(fact1)], concepts: [], learningObjectives: [] };

  it("sekiz kontrolün tümü rapor edilir", () => {
    const draft: GeneratedBlockDraft = { blockType: "definition", body: {}, factNodeRefs: [] };
    const report = validator.run(draft, groundingSet);
    expect(report.results.map((r) => r.code)).toEqual([
      "PRE-1",
      "PRE-2",
      "PRE-3",
      "PRE-4",
      "PRE-5",
      "PRE-6",
      "PRE-7",
      "PRE-8",
    ]);
  });

  it("PRE-1/PRE-7: tüm factNodeRefs Grounding Set'te varsa true", () => {
    const draft: GeneratedBlockDraft = { blockType: "definition", body: {}, factNodeRefs: [fact1] };
    const report = validator.run(draft, groundingSet);
    expect(report.results.find((r) => r.code === "PRE-1")?.passed).toBe(true);
    expect(report.results.find((r) => r.code === "PRE-7")?.passed).toBe(true);
  });

  it("PRE-1/PRE-7: izlenemeyen bir fact ref varsa false", () => {
    const draft: GeneratedBlockDraft = { blockType: "definition", body: {}, factNodeRefs: [fact1, fact2] };
    const report = validator.run(draft, groundingSet);
    expect(report.results.find((r) => r.code === "PRE-1")?.passed).toBe(false);
    expect(report.results.find((r) => r.code === "PRE-7")?.passed).toBe(false);
  });

  it("factNodeRefs boşsa PRE-1/PRE-7 vakum olarak true (izlenemeyen olgu yok)", () => {
    const draft: GeneratedBlockDraft = { blockType: "definition", body: {}, factNodeRefs: [] };
    const report = validator.run(draft, groundingSet);
    expect(report.results.find((r) => r.code === "PRE-1")?.passed).toBe(true);
  });

  it("PRE-2/3/4/5/6/8 daima false döner (opak body, uydurma PASS yok) — bu yüzden report.passed daima false", () => {
    const draft: GeneratedBlockDraft = { blockType: "definition", body: {}, factNodeRefs: [fact1] };
    const report = validator.run(draft, groundingSet);
    for (const code of ["PRE-2", "PRE-3", "PRE-4", "PRE-5", "PRE-6", "PRE-8"] as const) {
      expect(report.results.find((r) => r.code === code)?.passed).toBe(false);
    }
    expect(report.passed).toBe(false);
  });

  it("determinizm (§19.2): aynı girdi her zaman aynı sonucu verir", () => {
    const draft: GeneratedBlockDraft = { blockType: "definition", body: {}, factNodeRefs: [fact1] };
    const first = validator.run(draft, groundingSet);
    const second = validator.run(draft, groundingSet);
    expect(first).toEqual(second);
  });
});

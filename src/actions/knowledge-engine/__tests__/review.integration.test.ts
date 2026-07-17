import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { keDbAvailable, skipMessage } from "@/repositories/knowledge-engine/drizzle/__tests__/ke-test-db";
import {
  assertReviewEntryCore,
  assertReviewExitCore,
  openSourceDefectEscalationCore,
  submitReviewOutcomeCore,
} from "../review.core";

describe("actions/knowledge-engine/review (Architecture §7 'review.*')", () => {
  it("Zod: geçersiz outcome reddedilir", async () => {
    await expect(
      submitReviewOutcomeCore({
        contentRef: "block:x",
        contentVersion: "1.0.0",
        reviewerId: randomUUID(),
        outcome: "invalid" as never,
        violatedCodes: [],
        ruleVersions: "validation-rules-1.1.1",
        actingAs: "reviewer",
      }),
    ).rejects.toThrow();
  });

  it("assertEntry: bilinmeyen block için EN-3 dahil fail-closed (Sprint 3 alt-sistemleri yok)", async () => {
    const dbAvailable = await keDbAvailable();
    if (!dbAvailable) return skipMessage("review action — DB yok");
    const result = await assertReviewEntryCore({ contentRef: `block:${randomUUID()}` });
    expect(result.passed).toBe(false);
    expect(result.failedCriteria).toContain("EN-3");
  });

  it("assertExit: her zaman fail-closed (Sprint 3 — Validation Engine/DoD/AI alt-sistemleri kablolı değil)", async () => {
    const result = await assertReviewExitCore({ contentRef: "block:x" });
    expect(result.passed).toBe(false);
    expect(result.failedCriteria).toHaveLength(7);
  });

  it("submitOutcome: exit gate geçmediği için reddedilir (gizlenmez)", async () => {
    const result = await submitReviewOutcomeCore({
      contentRef: "block:x",
      contentVersion: "1.0.0",
      reviewerId: randomUUID(),
      outcome: "approve",
      violatedCodes: [],
      ruleVersions: "validation-rules-1.1.1",
      actingAs: "reviewer",
    });
    expect(result).toEqual({ ok: false, error: { reason: "exit_gate_not_passed" } });
  });

  it("openSourceDefectEscalation: yalnızca log — kalıcı kayıt YOK (Sprint 3 sınırı, gizlenmez)", async () => {
    await expect(
      openSourceDefectEscalationCore({
        contentRef: "fact_node:x",
        reason: "kaynak yanlış",
        escalatedTo: "unit_owner",
        actingAs: "reviewer",
      }),
    ).resolves.toBeUndefined();
  });
});

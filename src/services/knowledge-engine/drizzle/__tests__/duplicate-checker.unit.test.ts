import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { DUPLICATE_CHECK_OUTCOME_VALUES } from "@/domain/knowledge-engine/shared/enums";
import { NoopDuplicateChecker, type DuplicateChecker, type DuplicateCheckCandidate } from "../duplicate-checker";

/**
 * P2-H.3 — EN-5 audit (Review_Workflow.md §8, source `M-10`, Content Spec
 * §17.6). §17.6 itself explicitly REJECTS defining a similarity/near-copy
 * detection algorithm as in scope ("Semantic Deduplication Engine... bu
 * §1.4 gereği kapsam dışı... motorun teknik gerçeklemesi ayrı bir uygulama
 * belgesine aittir") — the frozen spec permanently defers the algorithm to
 * an undefined future document, not merely "Validation Engine hasn't been
 * built yet". `NoopDuplicateChecker` is the correct, honest placeholder:
 * it keeps the create-time call site alive without fabricating a real
 * comparison. This is a pure unit test (no DB, no network) proving it can
 * NEVER emit a fake positive-duplicate signal — the closed
 * `DuplicateCheckOutcome` set ("none" | "exact" | "semantic_soft_gate" |
 * "concept_alias") only has ONE member this class is capable of producing.
 */
describe("NoopDuplicateChecker (EN-5/M-10 audit, P2-H.3)", () => {
  const checker: DuplicateChecker = new NoopDuplicateChecker();

  it("her zaman 'none' döner — asla 'exact'/'semantic_soft_gate'/'concept_alias' (gerçek bir tekrar sinyali ÜRETEMEZ)", async () => {
    const candidates: readonly DuplicateCheckCandidate[] = [
      { kind: "block", type: "definition" },
      { kind: "fact_node", conceptId: randomUUID() },
    ];
    for (const candidate of candidates) {
      const outcome = await checker.check(candidate);
      expect(outcome).toBe("none");
      expect(DUPLICATE_CHECK_OUTCOME_VALUES).toContain(outcome);
    }
  });

  it("hiçbir I/O yapmaz — deterministik, girdi ne olursa olsun aynı sonuç (ağ/AI çağrısı YOK)", async () => {
    const first = await checker.check({ kind: "block", type: "definition" });
    const second = await checker.check({ kind: "block", type: "prerequisite" });
    expect(first).toBe(second);
    expect(first).toBe("none");
  });
});

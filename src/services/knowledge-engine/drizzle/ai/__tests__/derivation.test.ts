import { describe, expect, it } from "vitest";
import { FactNodeId } from "@/domain/knowledge-engine/shared/ids";
import { DeterministicDerivationGuardImpl } from "../derivation";
import type { DerivedValueCandidate } from "../../../ai/types";

describe("DeterministicDerivationGuardImpl (AI Contract §8.1)", () => {
  const guard = new DeterministicDerivationGuardImpl();
  const fact1 = FactNodeId("11111111-1111-1111-1111-111111111111");

  it("entailed: kaynak Fact Node yoksa false", () => {
    const candidate: DerivedValueCandidate = { expression: "2+2", sourceFactNodeIds: [], operation: "toplama" };
    const verdict = guard.evaluate(candidate);
    expect(verdict.satisfied.entailed).toBe(false);
  });

  it("entailed: en az 1 kaynak Fact Node varsa true", () => {
    const candidate: DerivedValueCandidate = { expression: "2+2", sourceFactNodeIds: [fact1], operation: "toplama" };
    const verdict = guard.evaluate(candidate);
    expect(verdict.satisfied.entailed).toBe(true);
  });

  it("marked: operation boşsa false", () => {
    const candidate: DerivedValueCandidate = { expression: "2+2", sourceFactNodeIds: [fact1], operation: "  " };
    expect(guard.evaluate(candidate).satisfied.marked).toBe(false);
  });

  it("marked: operation + kaynak doluysa true", () => {
    const candidate: DerivedValueCandidate = { expression: "2+2", sourceFactNodeIds: [fact1], operation: "toplama" };
    expect(guard.evaluate(candidate).satisfied.marked).toBe(true);
  });

  it("deterministic/verifiable HER ZAMAN false döner (gerçek bir yeniden-hesaplama motoru yok — uydurma PASS yok)", () => {
    const candidate: DerivedValueCandidate = { expression: "2+2", sourceFactNodeIds: [fact1], operation: "toplama" };
    const verdict = guard.evaluate(candidate);
    expect(verdict.satisfied.deterministic).toBe(false);
    expect(verdict.satisfied.verifiable).toBe(false);
  });

  it("allowed: dört koşuldan ikisi hiç sağlanamadığından HER ZAMAN false (non-overridable, güvenli varsayılan)", () => {
    const bestCase: DerivedValueCandidate = {
      expression: "taban * yükseklik / 2",
      sourceFactNodeIds: [fact1],
      operation: "alan_hesabı",
    };
    expect(guard.evaluate(bestCase).allowed).toBe(false);
  });
});

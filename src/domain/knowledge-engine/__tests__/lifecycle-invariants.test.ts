import { describe, expect, it } from "vitest";
import {
  allAllowedTransitions,
  allowedNextStates,
  classifyRedirectProposal,
  isAllowedTransition,
  isTerminalState,
  preservesConceptId,
  requiresManualReassignment,
  resolveRedirectChain,
  triggersRevalidation,
} from "../lifecycle-invariants";
import { CONCEPT_LIFECYCLE_OP_VALUES } from "../shared/enums";

describe("lifecycle-invariants — içerik durum makinesi (§17.1)", () => {
  it("yalnızca altı izinli geçiş vardır", () => {
    const pairs = allAllowedTransitions().map(([f, t]) => `${f}->${t}`).sort();
    expect(pairs).toEqual(
      [
        "approved->published",
        "deprecated->archived",
        "draft->review",
        "published->deprecated",
        "review->approved",
        "review->draft",
      ].sort(),
    );
  });

  it("izinli geçişler kabul edilir", () => {
    expect(isAllowedTransition("draft", "review")).toBe(true);
    expect(isAllowedTransition("review", "draft")).toBe(true); // revizyon geri dönüşü
    expect(isAllowedTransition("review", "approved")).toBe(true);
  });

  it("durum atlama/ileri sıçrama reddedilir (AP-26)", () => {
    expect(isAllowedTransition("draft", "published")).toBe(false);
    expect(isAllowedTransition("draft", "approved")).toBe(false);
    expect(isAllowedTransition("review", "published")).toBe(false);
    expect(isAllowedTransition("published", "draft")).toBe(false);
  });

  it("archived terminal durumdur", () => {
    expect(isTerminalState("archived")).toBe(true);
    expect(allowedNextStates("archived")).toEqual([]);
    expect(isTerminalState("draft")).toBe(false);
  });
});

describe("lifecycle-invariants — Concept lifecycle (§7.5)", () => {
  it("tüm operasyonlar Concept ID'yi korur (§7.5 genel kural 1)", () => {
    for (const op of CONCEPT_LIFECYCLE_OP_VALUES) {
      expect(preservesConceptId(op)).toBe(true);
    }
  });

  it("merge/split revalidation tetikler (§7.5 genel kural 3); diğerleri tetiklemez", () => {
    expect(triggersRevalidation("merge")).toBe(true);
    expect(triggersRevalidation("split")).toBe(true);
    expect(triggersRevalidation("rename")).toBe(false);
    expect(triggersRevalidation("alias")).toBe(false);
    expect(triggersRevalidation("deprecate")).toBe(false);
    expect(triggersRevalidation("redirect")).toBe(false);
  });

  it("yalnızca split elle yeniden atama gerektirir (otomatik atama YASAK)", () => {
    expect(requiresManualReassignment("split")).toBe(true);
    expect(requiresManualReassignment("merge")).toBe(false);
  });
});

describe("lifecycle-invariants — redirect bütünlüğü (§7.5 / M-09)", () => {
  const chain = (map: Record<string, string>) => (id: string): string | null => map[id] ?? null;

  it("redirect'i olmayan kavram için 'none' döner", () => {
    expect(resolveRedirectChain("A", chain({}))).toEqual({ kind: "none" });
  });

  it("tek sıçramalı zincir çözülür", () => {
    expect(resolveRedirectChain("A", chain({ A: "B" }))).toEqual({ kind: "resolved", target: "B", hops: 1 });
  });

  it("çok sıçramalı zincir hedefe kadar takip edilir (düzleştirme için)", () => {
    expect(resolveRedirectChain("A", chain({ A: "B", B: "C" }))).toEqual({ kind: "resolved", target: "C", hops: 2 });
  });

  it("döngü tespit edilir", () => {
    const res = resolveRedirectChain("A", chain({ A: "B", B: "A" }));
    expect(res.kind).toBe("cycle");
  });

  it("yeni redirect önerisi: temiz hedef -> ok", () => {
    expect(classifyRedirectProposal("A", "B", chain({}))).toEqual({ kind: "ok" });
  });

  it("yeni redirect önerisi: self-redirect -> cycle", () => {
    expect(classifyRedirectProposal("A", "A", chain({})).kind).toBe("cycle");
  });

  it("yeni redirect önerisi: hedef başka redirect kaynağı -> düzleştirme şart (A->C)", () => {
    expect(classifyRedirectProposal("A", "B", chain({ B: "C" }))).toEqual({ kind: "must_flatten", flattenTo: "C" });
  });

  it("yeni redirect önerisi: hedef zinciri kaynağa dönüyor -> cycle", () => {
    expect(classifyRedirectProposal("A", "B", chain({ B: "A" })).kind).toBe("cycle");
  });
});

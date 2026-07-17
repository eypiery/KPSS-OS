import { describe, expect, it } from "vitest";
import { OUTPUT_CONTRACT_ITEMS } from "../../../ai/types";
import type { GeneratedBlockDraft, PreValidationCode, PreValidationReport } from "../../../ai/types";
import { DeterministicOutputContractAssembler, deriveSatisfiedItems } from "../output-contract";

const ALL_PRE_CODES: readonly PreValidationCode[] = [
  "PRE-1",
  "PRE-2",
  "PRE-3",
  "PRE-4",
  "PRE-5",
  "PRE-6",
  "PRE-7",
  "PRE-8",
];

function makeReport(passed: Partial<Record<PreValidationCode, boolean>>): PreValidationReport {
  const results = ALL_PRE_CODES.map((code) => ({ code, passed: passed[code] ?? false }));
  return { results, passed: results.every((r) => r.passed) };
}

const draft: GeneratedBlockDraft = { blockType: "definition", body: {}, factNodeRefs: [] };

describe("deriveSatisfiedItems (AI Contract §26 türetim mantığı)", () => {
  it("hiçbir PRE geçmediğinde yalnızca OC-10 (yapısal, her zaman true)", () => {
    expect(deriveSatisfiedItems(makeReport({}))).toEqual(["OC-10"]);
  });

  it("PRE-1 -> OC-1 eklenir", () => {
    expect(deriveSatisfiedItems(makeReport({ "PRE-1": true }))).toEqual(["OC-1", "OC-10"]);
  });

  it("OC-2 yalnızca PRE-1 ∧ PRE-2 birlikte geçtiğinde eklenir (§10.1 birleşimi)", () => {
    expect(deriveSatisfiedItems(makeReport({ "PRE-1": true }))).not.toContain("OC-2");
    expect(deriveSatisfiedItems(makeReport({ "PRE-2": true }))).not.toContain("OC-2");
    expect(deriveSatisfiedItems(makeReport({ "PRE-1": true, "PRE-2": true }))).toContain("OC-2");
  });

  it("PRE-3 -> OC-4, PRE-5 -> OC-5, PRE-6 -> OC-6", () => {
    expect(deriveSatisfiedItems(makeReport({ "PRE-3": true }))).toContain("OC-4");
    expect(deriveSatisfiedItems(makeReport({ "PRE-5": true }))).toContain("OC-5");
    expect(deriveSatisfiedItems(makeReport({ "PRE-6": true }))).toContain("OC-6");
  });

  it("OC-3/OC-7/OC-8/OC-9 HİÇBİR girdide eklenmez (bu imzada değerlendirilemez — bkz. Sprint 6 teslim raporu §7)", () => {
    const allPrePassed = makeReport({
      "PRE-1": true,
      "PRE-2": true,
      "PRE-3": true,
      "PRE-4": true,
      "PRE-5": true,
      "PRE-6": true,
      "PRE-7": true,
      "PRE-8": true,
    });
    const items = deriveSatisfiedItems(allPrePassed);
    expect(items).not.toContain("OC-3");
    expect(items).not.toContain("OC-7");
    expect(items).not.toContain("OC-8");
    expect(items).not.toContain("OC-9");
  });
});

describe("DeterministicOutputContractAssembler.assemble (AI Contract §26 kapı)", () => {
  const assembler = new DeterministicOutputContractAssembler();

  it("hiçbir PRE geçmediğinde TYPE_CONSTRAINT_VIOLATION döner", () => {
    expect(assembler.assemble(draft, makeReport({}))).toEqual({ ok: false, error: "TYPE_CONSTRAINT_VIOLATION" });
  });

  it("OC-1/2/4/5/6/10'un dayandığı TÜM PRE'ler geçse bile OC-3/7/8/9 eksik olduğundan HER ZAMAN sinyal döner", () => {
    const report = makeReport({ "PRE-1": true, "PRE-2": true, "PRE-3": true, "PRE-5": true, "PRE-6": true });
    expect(assembler.assemble(draft, report)).toEqual({ ok: false, error: "TYPE_CONSTRAINT_VIOLATION" });
  });

  it("10 maddenin tamamı listelenir (Architecture §9.1 OC-1..10 birebir)", () => {
    expect(OUTPUT_CONTRACT_ITEMS).toHaveLength(10);
  });

  it("determinizm: aynı girdi her zaman aynı sonucu verir", () => {
    const report = makeReport({ "PRE-1": true, "PRE-2": true });
    expect(assembler.assemble(draft, report)).toEqual(assembler.assemble(draft, report));
  });
});

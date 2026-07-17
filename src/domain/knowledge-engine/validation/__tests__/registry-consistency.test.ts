import { describe, expect, it } from "vitest";
import { ALL_RULE_DESCRIPTORS } from "../registry-data";
import { ALL_RULE_FUNCTIONS } from "../rules";
import { RuleRegistry } from "../registry";

describe("Validation registry ↔ rule function consistency", () => {
  it("has exactly one RuleFn per descriptor sourceCode, and no orphan RuleFn", () => {
    const descCodes = new Set(ALL_RULE_DESCRIPTORS.map((d) => d.sourceCode));
    const fnCodes = new Set(ALL_RULE_FUNCTIONS.keys());

    const missingFn = [...descCodes].filter((c) => !fnCodes.has(c));
    const extraFn = [...fnCodes].filter((c) => !descCodes.has(c));

    expect(missingFn).toEqual([]);
    expect(extraFn).toEqual([]);
    expect(ALL_RULE_DESCRIPTORS.length).toBe(91);
    expect(ALL_RULE_FUNCTIONS.size).toBe(91);
  });

  it("has no duplicate valId or sourceCode across descriptors", () => {
    const valIds = ALL_RULE_DESCRIPTORS.map((d) => d.valId);
    const sourceCodes = ALL_RULE_DESCRIPTORS.map((d) => d.sourceCode);
    expect(new Set(valIds).size).toBe(valIds.length);
    expect(new Set(sourceCodes).size).toBe(sourceCodes.length);
  });

  it("constructs a RuleRegistry from the full descriptor set without error", () => {
    const registry = new RuleRegistry("validation-rules-1.1.1", ALL_RULE_DESCRIPTORS);
    expect(registry.resolve("VAL-1001")?.sourceCode).toBe("S-01");
    expect(registry.resolveBySourceCode("M-01")?.valId).toBe("VAL-5001");
    expect(registry.listByLevel("L7_EDITORIAL").length).toBe(34);
  });
});

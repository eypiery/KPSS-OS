import { describe, expect, it } from "vitest";
import { RuleExecutor } from "../executor";
import { RuleRegistry } from "../registry";
import { StaticRuleLoader } from "../loader";
import type { ValidationInput } from "../types";
import { makeBlockSnapshot } from "./fixtures";

describe("RuleExecutor", () => {
  const registry = new StaticRuleLoader().load();
  const executor = new RuleExecutor();

  it("§9.2 seviye-içi sıra: L1'in kuralları kanonik ID'ye (kaynak kod) göre sıralı çalışır", () => {
    const descriptors = registry.listByLevel("L1_SYNTAX");
    expect(descriptors.map((d) => d.sourceCode)).toEqual(["S-01", "S-02", "S-03", "S-04", "S-05"]);
  });

  it("iyi-biçimli girdi için bir seviye sıfır ihlalle, allMandatoryPassed=true ile döner", () => {
    const input: ValidationInput = { entityRef: "block:1", entityData: makeBlockSnapshot() };
    const result = executor.runLevel("L1_SYNTAX", input, registry);
    expect(result.violations).toEqual([]);
    expect(result.allMandatoryPassed).toBe(true);
    expect(result.firstMandatoryFailureCode).toBeNull();
  });

  it("Mandatory FAIL: violations, category ve locus'u doğru taşır; firstMandatoryFailureCode ilk (kaynak-kod sıralı) FAIL'i işaret eder", () => {
    const badBlock = makeBlockSnapshot({ block: { ...makeBlockSnapshot().block, status: "" as never } });
    const input: ValidationInput = { entityRef: "block:bad", entityData: badBlock };
    const result = executor.runLevel("L1_SYNTAX", input, registry);

    expect(result.allMandatoryPassed).toBe(false);
    expect(result.firstMandatoryFailureCode).toBe("VAL-1001"); // S-01, S-05'ten önce sıralanır
    const codes = result.violations.map((v) => v.code).sort();
    expect(codes).toEqual(["VAL-1001", "VAL-1005"]);
    for (const violation of result.violations) {
      expect(violation.level).toBe("L1_SYNTAX");
      expect(violation.category).toBe("mandatory");
      expect(violation.locus.startsWith("block:bad")).toBe(true);
    }
  });

  it("Warning kategorisindeki FAIL, violations'a girer ama allMandatoryPassed'i etkilemez", () => {
    // P-03 (VAL-6003, Warning): tek Block birden fazla YENİ concept'e bağlıysa FAIL.
    const input: ValidationInput = {
      entityRef: "block:1",
      entityData: makeBlockSnapshot({ conceptIds: ["c1", "c2"] }),
    };
    const result = executor.runLevel("L6_PEDAGOGICAL", input, registry);
    expect(result.violations.map((v) => v.code)).toContain("VAL-6003");
    expect(result.violations.find((v) => v.code === "VAL-6003")?.category).toBe("warning");
    expect(result.allMandatoryPassed).toBe(true);
    expect(result.firstMandatoryFailureCode).toBeNull();
  });

  it("registry'de kayıtlı ama rules/ altında implementasyonu OLMAYAN bir kural için IMPLEMENTATION BLOCKED fırlatır", () => {
    const brokenRegistry = new RuleRegistry("test-broken", [
      { valId: "VAL-9999", sourceCode: "GHOST-RULE", level: "L1_SYNTAX", category: "mandatory", overridable: true },
    ]);
    const input: ValidationInput = { entityRef: "block:1", entityData: makeBlockSnapshot() };
    expect(() => executor.runLevel("L1_SYNTAX", input, brokenRegistry)).toThrow(/IMPLEMENTATION BLOCKED/);
  });

  it("boş seviye (kayıtlı kural yok) sıfır ihlalle, allMandatoryPassed=true ile döner", () => {
    const input: ValidationInput = { entityRef: "block:1", entityData: makeBlockSnapshot() };
    // L9_GOVERNANCE bu sprintte kayıtsızdır (bkz. levels/l9-governance.ts).
    const result = executor.runLevel("L9_GOVERNANCE", input, registry);
    expect(result.violations).toEqual([]);
    expect(result.allMandatoryPassed).toBe(true);
  });
});

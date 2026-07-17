import { describe, expect, it } from "vitest";
import { buildValidationReport } from "../report";
import { ValidationPipeline } from "../engine";
import { StaticRuleLoader } from "../loader";
import type { ValidationInput } from "../types";
import { makeBlockSnapshot } from "./fixtures";

describe("buildValidationReport", () => {
  const registry = new StaticRuleLoader().load();
  const engine = new ValidationPipeline();

  it("PASS sonucu için sıfır mesaj/sıfır sayaçlı bir özet üretir", () => {
    const input: ValidationInput = { entityRef: "block:1", entityData: makeBlockSnapshot() };
    const result = engine.run(input, "draft", registry);
    const report = buildValidationReport(result, registry);

    expect(report.summary).toEqual({
      kind: "pass",
      totalViolations: 0,
      mandatoryFailCount: 0,
      warningCount: 0,
      informationalCount: 0,
      notEvaluatedCount: 0,
      violationCountByLevel: {},
    });
    expect(report.messages).toEqual([]);
  });

  it("FAIL sonucu için VAL-#### kodlarını kaynak koda (natural key) çevirir ve kategori bazlı sayar", () => {
    const badBlock = makeBlockSnapshot({ block: { ...makeBlockSnapshot().block, status: "" as never } });
    const input: ValidationInput = { entityRef: "block:bad", entityData: badBlock };
    const result = engine.run(input, "draft", registry);
    const report = buildValidationReport(result, registry);

    expect(report.summary.kind).toBe("fail");
    expect(report.summary.mandatoryFailCount).toBe(2);
    expect(report.summary.totalViolations).toBe(2);
    expect(report.summary.violationCountByLevel).toEqual({ L1_SYNTAX: 2 });

    const bySourceCode = new Map(report.messages.map((m) => [m.code, m.sourceCode]));
    expect(bySourceCode.get("VAL-1001")).toBe("S-01");
    expect(bySourceCode.get("VAL-1005")).toBe("S-05");
  });

  it("not-evaluated sayısını summary'ye yansıtır (kısa-devre)", () => {
    const badBlock = makeBlockSnapshot({ block: { ...makeBlockSnapshot().block, status: "" as never } });
    const input: ValidationInput = { entityRef: "block:bad", entityData: badBlock };
    const result = engine.run(input, "review", registry);
    const report = buildValidationReport(result, registry);

    expect(report.summary.notEvaluatedCount).toBe(result.notEvaluated.length);
    expect(report.summary.notEvaluatedCount).toBeGreaterThan(0);
  });
});

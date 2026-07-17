import { describe, expect, it } from "vitest";
import { runL2Structure } from "../levels/l2-structure";
import { runL3Semantic } from "../levels/l3-semantic";
import { runL5Graph } from "../levels/l5-graph";
import { runL6Pedagogical } from "../levels/l6-pedagogical";
import { StaticRuleLoader } from "../loader";
import type { ValidationInput } from "../types";
import { makeBlockSnapshot, makeEdge, makeLearningObjectiveSnapshot, makePageSnapshot } from "./fixtures";

/**
 * Sprint 4, Görev #51 — bireysel seviye/agregat-tipi kapsamı: `engine.test.ts`
 * çoğunlukla `block`/`concept` snapshot'larıyla çalışır; bu dosya `page` ve
 * `learning_objective` yollarını ve M/BT ailesindeki spesifik Mandatory
 * FAIL senaryolarını (M-01 çevrim, M-03 çelişki, BT·PLN-02 düzlem ihlali)
 * doğrudan seviye çalıştırıcıları üzerinden kapsar.
 */
describe("Seviye çalıştırıcıları — agregat-tipi ve kural-özel edge case'ler", () => {
  const registry = new StaticRuleLoader().load();

  it("M-01 (L5): `requires` self-loop çevrim ihlali FAIL verir", () => {
    const selfLoopEdge = makeEdge({ edgeType: "requires", fromId: "block:x", toId: "block:x" });
    const input: ValidationInput = {
      entityRef: "block:x",
      entityData: makeBlockSnapshot({ outgoingEdges: [selfLoopEdge] }),
    };
    const result = runL5Graph(input, registry);
    expect(result.violations.map((v) => v.code)).toContain("VAL-5001");
    expect(result.allMandatoryPassed).toBe(false);
  });

  it("M-08 (L5): rezerve/uydurma kenar tipi FAIL verir", () => {
    const input: ValidationInput = {
      entityRef: "block:x",
      entityData: makeBlockSnapshot({ outgoingEdges: [makeEdge({ edgeType: "invented_edge_type" })] }),
    };
    const result = runL5Graph(input, registry);
    expect(result.violations.map((v) => v.code)).toContain("VAL-5003");
  });

  it("M-02 (L5): hiç kenarı olmayan Block izolasyon yasağını ihlal eder", () => {
    const input: ValidationInput = {
      entityRef: "block:x",
      entityData: makeBlockSnapshot({ outgoingEdges: [], incomingEdges: [] }),
    };
    const result = runL5Graph(input, registry);
    expect(result.violations.map((v) => v.code)).toContain("VAL-5002");
  });

  it("M-03 (L3): `contradicts` bloklar aynı Page'de olamaz — Page snapshot üzerinden FAIL", () => {
    const base = makePageSnapshot();
    const snapshot = {
      ...base,
      blocks: [
        { pageId: base.page.id, blockId: "a" as never, blockVersion: "1.0.0", position: 0, resolutionMode: "pinned" as const },
        { pageId: base.page.id, blockId: "b" as never, blockVersion: "1.0.0", position: 1, resolutionMode: "pinned" as const },
      ],
      contradictsPairs: new Set(["a::b"]),
    };
    const input: ValidationInput = { entityRef: "page:1", entityData: snapshot };
    const result = runL3Semantic(input, registry);
    expect(result.violations.map((v) => v.code)).toContain("VAL-3001");
  });

  it("M-03 (L3): çelişkili blok çifti Page'de YOKSA PASS", () => {
    const input: ValidationInput = { entityRef: "page:1", entityData: makePageSnapshot() };
    const result = runL3Semantic(input, registry);
    expect(result.violations).toEqual([]);
  });

  it("BT · PLN-02 (L2): meta_content düzlemindeki Block, knowledge kompozisyonuna (concept) katılamaz", () => {
    const input: ValidationInput = {
      entityRef: "block:x",
      entityData: makeBlockSnapshot({
        block: { ...makeBlockSnapshot().block, plane: "meta_content" },
        conceptIds: ["c1"],
      }),
    };
    const result = runL2Structure(input, registry);
    expect(result.violations.map((v) => v.code)).toContain("VAL-2002");
  });

  it("BT · PRJ-01/02 (L2): `prerequisite` tipi Block'un VARLIĞININ KENDİSİ ihlaldir", () => {
    const input: ValidationInput = {
      entityRef: "block:x",
      entityData: makeBlockSnapshot({ block: { ...makeBlockSnapshot().block, type: "prerequisite" } }),
    };
    const result = runL2Structure(input, registry);
    expect(result.violations.map((v) => v.code).sort()).toEqual(["VAL-2003", "VAL-2004"]);
  });

  it("P-06 (L6): yasaklı fiil (\"bilir\") içeren Learning Objective FAIL verir", () => {
    const input: ValidationInput = {
      entityRef: "lo:1",
      entityData: makeLearningObjectiveSnapshot({
        learningObjective: { ...makeLearningObjectiveSnapshot().learningObjective, actionVerb: "bilir" },
      }),
    };
    const result = runL6Pedagogical(input, registry);
    expect(result.violations.map((v) => v.code)).toContain("VAL-6006");
  });

  it("P-06 (L6): izinli fiil (yasaklı listede değil) PASS verir", () => {
    const input: ValidationInput = { entityRef: "lo:1", entityData: makeLearningObjectiveSnapshot() };
    const result = runL6Pedagogical(input, registry);
    expect(result.violations.map((v) => v.code)).not.toContain("VAL-6006");
  });
});

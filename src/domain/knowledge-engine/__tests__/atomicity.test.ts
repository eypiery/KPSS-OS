import { describe, expect, it } from "vitest";
import {
  ATOMICITY_QUESTIONS,
  evaluateAtomicity,
  isStructurallyAtomic,
  pendingHumanJudgment,
} from "../atomicity";

describe("atomicity (Content Spec §4.2)", () => {
  it("beş ölçütün tümü sırayla döner", () => {
    const outcomes = evaluateAtomicity({ learningObjectiveCount: 1, canonicalSourceCount: 1 });
    expect(outcomes.map((o) => o.criterion)).toEqual(["A1", "A2", "A3", "A4", "A5"]);
  });

  it("A1/A2/A5 semantik → human_judgment (uydurma karar yok)", () => {
    const outcomes = evaluateAtomicity({ learningObjectiveCount: 1, canonicalSourceCount: 1 });
    const semantic = outcomes.filter((o) => ["A1", "A2", "A5"].includes(o.criterion));
    expect(semantic.every((o) => o.kind === "human_judgment")).toBe(true);
    expect(pendingHumanJudgment({ learningObjectiveCount: 1, canonicalSourceCount: 1 })).toEqual(["A1", "A2", "A5"]);
  });

  it("A3: tam olarak 1 LO -> pass, aksi -> fail", () => {
    const one = evaluateAtomicity({ learningObjectiveCount: 1, canonicalSourceCount: 1 });
    expect(one.find((o) => o.criterion === "A3")?.kind).toBe("pass");
    const zero = evaluateAtomicity({ learningObjectiveCount: 0, canonicalSourceCount: 1 });
    expect(zero.find((o) => o.criterion === "A3")?.kind).toBe("fail");
    const two = evaluateAtomicity({ learningObjectiveCount: 2, canonicalSourceCount: 1 });
    expect(two.find((o) => o.criterion === "A3")?.kind).toBe("fail");
  });

  it("A4: tam olarak 1 kanonik kaynak -> pass, aksi -> fail", () => {
    const one = evaluateAtomicity({ learningObjectiveCount: 1, canonicalSourceCount: 1 });
    expect(one.find((o) => o.criterion === "A4")?.kind).toBe("pass");
    const two = evaluateAtomicity({ learningObjectiveCount: 1, canonicalSourceCount: 2 });
    expect(two.find((o) => o.criterion === "A4")?.kind).toBe("fail");
  });

  it("isStructurallyAtomic yalnızca A3 ∧ A4 (gerek koşul)", () => {
    expect(isStructurallyAtomic({ learningObjectiveCount: 1, canonicalSourceCount: 1 })).toBe(true);
    expect(isStructurallyAtomic({ learningObjectiveCount: 2, canonicalSourceCount: 1 })).toBe(false);
    expect(isStructurallyAtomic({ learningObjectiveCount: 1, canonicalSourceCount: 0 })).toBe(false);
  });

  it("her ölçüt için soru metni vardır", () => {
    expect(Object.keys(ATOMICITY_QUESTIONS)).toEqual(["A1", "A2", "A3", "A4", "A5"]);
  });
});

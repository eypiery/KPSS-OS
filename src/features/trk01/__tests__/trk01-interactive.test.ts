import { describe, expect, it } from "vitest";
import {
  CONTEXT_WORDS,
  KOPMA_TEST_CASES,
  SESTESH_TRAPS,
  IDIOM_PROVERB_ITEMS,
  WORD_GROUPS,
  EXAM_TRAPS,
} from "../data/trk01-interactive-data";

describe("TRK-01 Interactive Data Integrity", () => {
  it("Bağlam Dönüşüm Odası en az 4 zengin sözcük ve tüm anlam kategorilerini içerir", () => {
    expect(CONTEXT_WORDS.length).toBeGreaterThanOrEqual(4);
    const words = CONTEXT_WORDS.map((w) => w.word);
    expect(words).toContain("GÖZ");
    expect(words).toContain("AĞIR");
    expect(words).toContain("TATLI");
    expect(words).toContain("KÖK");

    for (const w of CONTEXT_WORDS) {
      expect(w.examples.length).toBeGreaterThanOrEqual(3);
      for (const ex of w.examples) {
        expect(ex.sentence).toContain(ex.highlightedPart);
        expect(ex.explanation.length).toBeGreaterThan(10);
      }
    }
  });

  it("Kopma Testi Yan vs Mecaz anlam ayrımında doğru bağ durumlarını kodlar", () => {
    expect(KOPMA_TEST_CASES.length).toBeGreaterThanOrEqual(4);

    const yanCases = KOPMA_TEST_CASES.filter((c) => c.type === "yan");
    const mecazCases = KOPMA_TEST_CASES.filter((c) => c.type === "mecaz");

    expect(yanCases.length).toBeGreaterThanOrEqual(2);
    expect(mecazCases.length).toBeGreaterThanOrEqual(2);

    for (const yc of yanCases) {
      expect(yc.isBondIntact).toBe(true);
    }
    for (const mc of mecazCases) {
      expect(mc.isBondIntact).toBe(false);
    }
  });

  it("Sesteşlik Dedektörü kritik şapkalı (^) sözcük tuzaklarını ve nedenlerini içerir", () => {
    expect(SESTESH_TRAPS.length).toBeGreaterThanOrEqual(3);
    const plainWords = SESTESH_TRAPS.map((t) => t.plain);
    expect(plainWords).toContain("kar");
    expect(plainWords).toContain("hala");
    expect(plainWords).toContain("alem");

    for (const trap of SESTESH_TRAPS) {
      expect(trap.trapAlert).toContain("sesteş");
      expect(trap.reason.length).toBeGreaterThan(10);
    }
  });

  it("Deyim vs Atasözü Karar Motoru Yargı/Öğüt kuralına sadıktır", () => {
    expect(IDIOM_PROVERB_ITEMS.length).toBeGreaterThanOrEqual(6);

    const idioms = IDIOM_PROVERB_ITEMS.filter((i) => i.type === "deyim");
    const proverbs = IDIOM_PROVERB_ITEMS.filter((i) => i.type === "atasozu");

    expect(idioms.length).toBeGreaterThanOrEqual(3);
    expect(proverbs.length).toBeGreaterThanOrEqual(3);

    for (const idiom of idioms) {
      expect(idiom.givesJudgment).toBe(false);
      expect(idiom.isSituation).toBe(true);
    }

    for (const proverb of proverbs) {
      expect(proverb.givesJudgment).toBe(true);
      expect(proverb.givesAdvice).toBe(true);
    }
  });

  it("Söz Öbekleri Dolaylama, Güzel Adlandırma ve İkileme kategorilerini eksiksiz barındırır", () => {
    const categories = new Set(WORD_GROUPS.map((g) => g.category));
    expect(categories.has("dolaylama")).toBe(true);
    expect(categories.has("guzel-adlandirma")).toBe(true);
    expect(categories.has("ikileme")).toBe(true);
  });

  it("KPSS Sınav Tuzakları 5 kritik yanılgıyı ve çözüm refleksini kapsar", () => {
    expect(EXAM_TRAPS).toHaveLength(5);
    for (const trap of EXAM_TRAPS) {
      expect(trap.solutionReflex).toContain("REFLEKS");
      expect(trap.correctAnswerRule.length).toBeGreaterThan(5);
    }
  });
});

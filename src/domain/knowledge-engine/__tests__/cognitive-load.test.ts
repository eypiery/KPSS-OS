import { describe, expect, it } from "vitest";
import {
  countUnknownTerms,
  exceedsHardSentenceLength,
  exceedsNewConceptLimit,
  exceedsStepLimit,
  oversizedSentences,
  violatesParagraphOrSentenceLimits,
  withinRecommendedSentenceLength,
  MAX_PROCEDURE_STEPS,
  MAX_SENTENCES_PER_PARAGRAPH,
} from "../cognitive-load";

const words = (n: number) => Array.from({ length: n }, (_, i) => `kelime${i}`).join(" ") + ".";

describe("cognitive-load (Content Spec §11.3)", () => {
  it("§11.3 yeni kavram ≤ 1", () => {
    expect(exceedsNewConceptLimit(0)).toBe(false);
    expect(exceedsNewConceptLimit(1)).toBe(false);
    expect(exceedsNewConceptLimit(2)).toBe(true);
  });

  it("§11.3 procedure ≤ 7 adım", () => {
    expect(exceedsStepLimit(7)).toBe(false);
    expect(exceedsStepLimit(8)).toBe(true);
    expect(MAX_PROCEDURE_STEPS).toBe(7);
  });

  it("§11.3 ZORUNLU cümle ≤ 35 kelime", () => {
    expect(exceedsHardSentenceLength(words(35))).toBe(false);
    expect(exceedsHardSentenceLength(words(36))).toBe(true);
    expect(oversizedSentences(words(40))).toHaveLength(1);
  });

  it("§11.3 ÖNERİLİR cümle ≤ 25 kelime", () => {
    expect(withinRecommendedSentenceLength(words(25))).toBe(true);
    expect(withinRecommendedSentenceLength(words(26))).toBe(false);
  });

  it("§11.3 paragraf ≤ 5 cümle", () => {
    const sixSentences = "A bir. B iki. C üç. D dört. E beş. F altı.";
    expect(violatesParagraphOrSentenceLimits(sixSentences)).toBe(true);
    const fiveSentences = "A bir. B iki. C üç. D dört. E beş.";
    expect(violatesParagraphOrSentenceLimits(fiveSentences)).toBe(false);
    expect(MAX_SENTENCES_PER_PARAGRAPH).toBe(5);
  });

  it("paragraf ayrımı: her paragraf ayrı denetlenir", () => {
    const twoParagraphsEachOk = "A. B. C.\n\nD. E. F.";
    expect(violatesParagraphOrSentenceLimits(twoParagraphsEachOk)).toBe(false);
  });

  it("uzun cümle paragraf denetiminde de yakalanır", () => {
    expect(violatesParagraphOrSentenceLimits(words(40))).toBe(true);
  });

  it("countUnknownTerms enjekte edilen bilinen-terim yüklemini kullanır (birebir terim eşleşmesi; morfoloji yüklemin işi)", () => {
    const known = new Set(["ekvator", "enlem", "bir"]);
    const isKnown = (t: string) => known.has(t.toLocaleLowerCase("tr"));
    // "enlemdir" bare "enlem" değildir → bilinmeyen; noktalama soyulur.
    expect(countUnknownTerms("Ekvator bir enlemdir.", isKnown)).toBe(1);
    expect(countUnknownTerms("Ekvator bir enlem.", isKnown)).toBe(0);
  });
});

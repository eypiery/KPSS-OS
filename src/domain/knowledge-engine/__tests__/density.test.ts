import { describe, expect, it } from "vitest";
import {
  DENSITY_MIN_RATIO,
  hasExactRepeatedSentence,
  measureDensity,
  meetsDensityRatio,
  meetsDensityRequirements,
  meetsFillerLimit,
} from "../density";

describe("density (Content Spec §11.2)", () => {
  it("boş metin dolgu içermez (oran 1)", () => {
    expect(measureDensity("")).toEqual({
      totalSentences: 0,
      fillerSentences: 0,
      valueAddingSentences: 0,
      ratio: 1,
    });
  });

  it("değer katan tek cümle: oran 1, eşiği geçer", () => {
    const text = "Kesir, bir bütünün eşit parçalarından kaçının alındığını gösterir.";
    expect(measureDensity(text).ratio).toBe(1);
    expect(meetsDensityRatio(text)).toBe(true);
  });

  it("dolgu açıcılı cümleler dolgu sayılır", () => {
    const text = "Şimdi çok önemli bir konuya geçiyoruz. Kesir bir bütünün parçasıdır.";
    const m = measureDensity(text);
    expect(m.totalSentences).toBe(2);
    expect(m.fillerSentences).toBe(1);
    expect(m.ratio).toBe(0.5);
    expect(meetsDensityRatio(text)).toBe(false);
  });

  it("§11.2(3) meta öğrenme-vaadi cümlesi dolgudur", () => {
    const text = "Bu derste kesirleri öğreneceğiz. Kesir bir bütünün parçasıdır.";
    expect(measureDensity(text).fillerSentences).toBe(1);
  });

  it("§11.2(2) dolgu ≤1 sınırı", () => {
    const twoFiller = "Şimdi başlayalım. Hadi devam edelim. Kesir bir bütünün parçasıdır.";
    expect(meetsFillerLimit(twoFiller)).toBe(false);
    const oneFiller = "Şimdi başlayalım. Kesir bir bütünün parçasıdır.";
    expect(meetsFillerLimit(oneFiller)).toBe(true);
  });

  it("§11.2(4) birebir tekrar tespiti", () => {
    const repeated = "Ekvator 0° enlemdir. Başka bir olgu. Ekvator 0° enlemdir.";
    expect(hasExactRepeatedSentence(repeated)).toBe(true);
    const distinct = "Ekvator 0° enlemdir. Ekvator en uzun paraleldir.";
    expect(hasExactRepeatedSentence(distinct)).toBe(false);
  });

  it("meetsDensityRequirements üç ölçütü VE'ler", () => {
    const good = "Kesir bir bütünün parçasıdır. Payda parçaların toplam sayısıdır.";
    expect(meetsDensityRequirements(good)).toBe(true);
    const bad = "Şimdi başlayalım. Hadi devam edelim. Kesir bir bütünün parçasıdır.";
    expect(meetsDensityRequirements(bad)).toBe(false);
  });

  it("eşik sabiti %80", () => {
    expect(DENSITY_MIN_RATIO).toBe(0.8);
  });
});

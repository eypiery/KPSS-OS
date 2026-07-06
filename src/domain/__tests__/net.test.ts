import { describe, expect, it } from "vitest";
import { calculateNet } from "../net";

describe("calculateNet", () => {
  it("tümü doğru olduğunda net = doğru sayısına eşittir", () => {
    expect(calculateNet(30, 0)).toBe(30);
  });

  it("standart KPSS formülünü uygular: doğru − yanlış/4", () => {
    expect(calculateNet(20, 8)).toBe(18);
    expect(calculateNet(100, 20)).toBe(95);
  });

  it("boş cevap neti etkilemez (fonksiyona hiç girmez)", () => {
    // 30 soruda 20 doğru + 4 yanlış + 6 boş: net yalnızca doğru/yanlıştan hesaplanır.
    expect(calculateNet(20, 4)).toBe(19);
  });

  it("tamamı yanlışsa negatif net üretebilir", () => {
    expect(calculateNet(0, 8)).toBe(-2);
  });

  it("kesirli sonuç üretebilir (yuvarlama yapılmaz)", () => {
    expect(calculateNet(10, 1)).toBeCloseTo(9.75, 10);
  });
});

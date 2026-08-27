import { describe, expect, it } from "vitest";
import { createRng, sample, seedFromString, shuffle } from "./rng";

describe("oyun rng", () => {
  it("aynı tohum aynı diziyi üretir", () => {
    const a = Array.from({ length: 8 }, createRng(seedFromString("run-1")));
    const b = Array.from({ length: 8 }, createRng(seedFromString("run-1")));
    expect(a).toEqual(b);
  });

  it("farklı tohum farklı dizi üretir", () => {
    const a = Array.from({ length: 8 }, createRng(seedFromString("run-1")));
    const b = Array.from({ length: 8 }, createRng(seedFromString("run-2")));
    expect(a).not.toEqual(b);
  });

  it("[0, 1) aralığında kalır", () => {
    const rng = createRng(seedFromString("aralık"));
    for (let i = 0; i < 500; i += 1) {
      const value = rng();
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
    }
  });

  it("shuffle girdiyi değiştirmez ve hiçbir öğeyi kaybetmez", () => {
    const input = ["a", "b", "c", "d", "e"] as const;
    const copy = input.slice();
    const out = shuffle(input, createRng(seedFromString("karıştır")));

    expect(input).toEqual(copy);
    expect(out).toHaveLength(input.length);
    expect([...out].sort()).toEqual([...input].sort());
  });

  it("sample istenen sayıda benzersiz öğe döndürür", () => {
    const rng = createRng(seedFromString("örnek"));
    const out = sample([1, 2, 3, 4, 5, 6], 3, rng);

    expect(out).toHaveLength(3);
    expect(new Set(out).size).toBe(3);
  });

  it("sample kaynaktan fazlasını uydurmaz", () => {
    const out = sample([1, 2], 10, createRng(seedFromString("taşma")));
    expect(out).toHaveLength(2);
  });
});

import { describe, expect, it } from "vitest";
import { err, isErr, isOk, mapResult, ok, unwrap } from "../result";

describe("Result deseni", () => {
  it("ok() başarı değerini taşır", () => {
    const result = ok(42);
    expect(isOk(result)).toBe(true);
    expect(isErr(result)).toBe(false);
    if (isOk(result)) {
      expect(result.value).toBe(42);
    }
  });

  it("err() hata değerini taşır", () => {
    const result = err("boom");
    expect(isErr(result)).toBe(true);
    expect(isOk(result)).toBe(false);
  });

  it("mapResult yalnızca ok üzerinde dönüşüm uygular", () => {
    expect(mapResult(ok(2), (n) => n * 2)).toEqual(ok(4));
    expect(mapResult(err("boom"), (n: number) => n * 2)).toEqual(err("boom"));
  });

  it("unwrap ok değerini döner, err için fırlatır", () => {
    expect(unwrap(ok("value"))).toBe("value");
    expect(() => unwrap(err(new Error("kırık")))).toThrow("kırık");
    expect(() => unwrap(err("string-hata"))).toThrow("string-hata");
  });
});

import { describe, expect, it } from "vitest";
import { ConsoleLogger } from "@/lib/knowledge-engine/logger";
import { isSerializationFailure, withSerializationRetry } from "../serialization-retry";

/**
 * Final Audit Finding A — `withSerializationRetry` birim testleri.
 *
 * Gerçek bir 40001'i DB'ye karşı DETERMİNİSTİK üretmek zamanlamaya bağlıdır
 * (iki transaction'ın predicate-lock çakışması); retry MANTIĞININ kendisi
 * bu yüzden burada, 40001'i taklit eden stub operasyonlarla izole test
 * edilir. Gerçek-DB entegrasyonu zaten `block-page.service.integration.
 * test.ts`teki eşzamanlı contradicts testiyle (Finding 5) dolaylı kapsanır.
 */
const logger = new ConsoleLogger({ module: "serialization-retry-test" });

function serializationError(): Error {
  return Object.assign(new Error("could not serialize access"), { code: "40001" });
}

function wrappedSerializationError(): Error {
  return new Error("Failed query: insert into ...", { cause: serializationError() });
}

describe("isSerializationFailure", () => {
  it("üst seviyedeki code=40001'i tanır", () => {
    expect(isSerializationFailure(serializationError())).toBe(true);
  });

  it("cause zincirine sarılmış (Drizzle deseni) 40001'i tanır", () => {
    expect(isSerializationFailure(wrappedSerializationError())).toBe(true);
  });

  it("başka SQLSTATE'leri ve Error olmayan değerleri REDDEDER", () => {
    expect(isSerializationFailure(Object.assign(new Error("fk"), { code: "23503" }))).toBe(false);
    expect(isSerializationFailure(new Error("düz hata"))).toBe(false);
    expect(isSerializationFailure("40001")).toBe(false);
    expect(isSerializationFailure(null)).toBe(false);
  });
});

describe("withSerializationRetry", () => {
  it("40001'de yeniden dener ve operasyon sonunda başarılıysa sonucu döner", async () => {
    let attempts = 0;
    const result = await withSerializationRetry(logger, { test: "retry-then-ok" }, async () => {
      attempts += 1;
      if (attempts < 3) throw wrappedSerializationError();
      return "başarılı";
    });
    expect(result).toBe("başarılı");
    expect(attempts).toBe(3);
  });

  it("40001 OLMAYAN hata İLK denemede olduğu gibi fırlatılır (retry yok)", async () => {
    let attempts = 0;
    const fkError = Object.assign(new Error("fk ihlali"), { code: "23503" });
    await expect(
      withSerializationRetry(logger, { test: "no-retry" }, async () => {
        attempts += 1;
        throw fkError;
      }),
    ).rejects.toBe(fkError);
    expect(attempts).toBe(1);
  });

  it("kalıcı 40001'de TAM OLARAK 3 denemeden sonra pes eder ve son hatayı fırlatır", async () => {
    let attempts = 0;
    await expect(
      withSerializationRetry(logger, { test: "give-up" }, async () => {
        attempts += 1;
        throw serializationError();
      }),
    ).rejects.toMatchObject({ code: "40001" });
    expect(attempts).toBe(3);
  });

  it("ilk denemede başarı — operasyon yalnızca 1 kez çağrılır", async () => {
    let attempts = 0;
    const result = await withSerializationRetry(logger, { test: "first-try" }, async () => {
      attempts += 1;
      return 42;
    });
    expect(result).toBe(42);
    expect(attempts).toBe(1);
  });
});

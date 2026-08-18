import { describe, expect, it, vi } from "vitest";
import { DomainError, isDomainError, toSafeError } from "../safe-error";

/**
 * Red Team Wave 2 — C-08 (ERR-01). `toSafeError`, bir `catch` bloğundaki
 * bilinmeyen hatayı istemciye dönebilecek metne çeviren TEK karar noktasıdır.
 * Bu testler iki yönü de kanıtlar: altyapı hataları MASKELENİR, anlamlı
 * domain/validation mesajları KORUNUR (UX bozulmaz).
 */
describe("toSafeError — altyapı hatası maskeleme", () => {
  it("Postgres constraint ihlali mesajını istemciye SIZDIRMAZ", () => {
    const pgError = Object.assign(
      new Error(
        'duplicate key value violates unique constraint "tasks_initial_uniqueness"',
      ),
      { name: "PostgresError", code: "23505" },
    );
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const safe = toSafeError(pgError, "Kayıt başarısız.", "createTask");
    spy.mockRestore();

    expect(safe).toBe("Kayıt başarısız.");
    expect(safe).not.toContain("constraint");
    expect(safe).not.toContain("tasks_initial_uniqueness");
    expect(safe).not.toContain("23505");
  });

  it("uuid parse hatası gibi SQLSTATE metinlerini sızdırmaz", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const safe = toSafeError(
      new Error('invalid input syntax for type uuid: "not-a-uuid"'),
      "Silme başarısız.",
      "deleteExam",
    );
    spy.mockRestore();

    expect(safe).toBe("Silme başarısız.");
    expect(safe).not.toMatch(/uuid|syntax/i);
  });

  it("Supabase/Storage sağlayıcı metinlerini sızdırmaz", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const safe = toSafeError(
      new Error("StorageApiError: Bucket not found (statusCode 404)"),
      "Foto yükleme başarısız.",
      "uploadWrongAnswerPhoto",
    );
    spy.mockRestore();

    expect(safe).toBe("Foto yükleme başarısız.");
    expect(safe).not.toContain("StorageApiError");
    expect(safe).not.toContain("404");
  });

  it("Error olmayan bir throw değerini de maskeler", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const safe = toSafeError({ secret: "internal" }, "İşlem başarısız.", "someAction");
    spy.mockRestore();

    expect(safe).toBe("İşlem başarısız.");
  });

  it("maskelenen hatayı sunucuda TEŞHİS için loglar (istemciye gitmez)", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    toSafeError(new Error("internal boom"), "Kayıt başarısız.", "createExam");
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0][0]).toContain("createExam");
    spy.mockRestore();
  });
});

describe("toSafeError — anlamlı mesajlar korunur (UX regresyonu yok)", () => {
  it("DomainError mesajını olduğu gibi geçirir", () => {
    const safe = toSafeError(new DomainError("Bu gün zaten dinlenme günü."), "İşlem başarısız.", "x");
    expect(safe).toBe("Bu gün zaten dinlenme günü.");
  });

  it("allowlist'teki domain mesajlarını korur", () => {
    for (const msg of [
      "Kayıt bulunamadı.",
      "Oturum bulunamadı.",
      "Konu bulunamadı.",
      "İçe aktarım yalnızca tamamen boş bir hesapta yapılabilir; mevcut veri korunmak üzere reddedildi.",
    ]) {
      expect(toSafeError(new Error(msg), "FALLBACK", "x")).toBe(msg);
    }
  });

  it("sınır aşımı (C-04/C-14) mesajlarını önek eşleşmesiyle korur", () => {
    const importMsg = "İçe aktarım çok büyük: toplam 250000 satır, üst sınır 100000.";
    const exportMsg = "Dışa aktarım çok büyük: 250000 satır, üst sınır 100000.";
    expect(toSafeError(new Error(importMsg), "FALLBACK", "x")).toBe(importMsg);
    expect(toSafeError(new Error(exportMsg), "FALLBACK", "x")).toBe(exportMsg);
  });

  it("allowlist'e BENZEYEN ama tam eşleşmeyen bir sağlayıcı metnini geçirmez", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    // Fail-closed davranışının kanıtı: allowlist bir substring eşleşmesi DEĞİL.
    const safe = toSafeError(
      new Error('relation "wrong_answers" does not exist — Kayıt bulunamadı.'),
      "İşlem başarısız.",
      "x",
    );
    spy.mockRestore();
    expect(safe).toBe("İşlem başarısız.");
  });
});

describe("isDomainError", () => {
  it("DomainError'ı tanır, düz Error'ı tanımaz", () => {
    expect(isDomainError(new DomainError("x"))).toBe(true);
    expect(isDomainError(new Error("x"))).toBe(false);
    expect(isDomainError(null)).toBe(false);
  });
});

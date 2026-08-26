import { describe, expect, it } from "vitest";
import { normalizeUsername, RESERVED_USERNAMES, usernameValidationError } from "../username";

describe("normalizeUsername", () => {
  it("baştaki/sondaki boşluğu kırpar ve küçük harfe çevirir", () => {
    expect(normalizeUsername("  EyupEnsar  ")).toBe("eyupensar");
  });
});

describe("usernameValidationError", () => {
  it("geçerli bir kullanıcı adı için null döner", () => {
    expect(usernameValidationError("eyup.ensar_34")).toBeNull();
  });

  it("3 karakterden kısa kullanıcı adını reddeder", () => {
    expect(usernameValidationError("ab")).toMatch(/karakter/);
  });

  it("30 karakterden uzun kullanıcı adını reddeder", () => {
    expect(usernameValidationError("a".repeat(31))).toMatch(/karakter/);
  });

  it("normalize sonrası boş kalan girdiyi reddeder (min uzunluk kontrolüyle)", () => {
    expect(usernameValidationError(normalizeUsername("   "))).toMatch(/karakter/);
  });

  it("büyük harf içeren (normalize edilmemiş) girdiyi karakter seti ihlaliyle reddeder", () => {
    expect(usernameValidationError("Ahmet123")).toMatch(/küçük harf/);
  });

  it("boşluk içeren kullanıcı adını reddeder", () => {
    expect(usernameValidationError("ahmet yilmaz")).toMatch(/küçük harf/);
  });

  it("izin verilmeyen özel karakter içeren kullanıcı adını reddeder", () => {
    expect(usernameValidationError("ahmet@yilmaz")).toMatch(/küçük harf/);
  });

  it.each([...RESERVED_USERNAMES])("rezerve edilmiş kullanıcı adını reddeder: %s", (reserved) => {
    expect(usernameValidationError(reserved)).toMatch(/kullanılamaz/);
  });

  it("nokta ve alt çizgiye izin verir", () => {
    expect(usernameValidationError("a.b_c")).toBeNull();
  });
});

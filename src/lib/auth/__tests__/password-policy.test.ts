import { describe, expect, it } from "vitest";
import { changePasswordSchema, PASSWORD_MIN_LENGTH, passwordSchema, signUpSchema } from "../password-policy";

describe("passwordSchema", () => {
  it("PASSWORD_MIN_LENGTH karakterden kısa parolayı reddeder", () => {
    const result = passwordSchema.safeParse("Ab1!".repeat(1));
    expect(result.success).toBe(false);
  });

  it("küçük harf eksikse reddeder", () => {
    expect(passwordSchema.safeParse("ABCDEFGH1!").success).toBe(false);
  });

  it("büyük harf eksikse reddeder", () => {
    expect(passwordSchema.safeParse("abcdefgh1!").success).toBe(false);
  });

  it("rakam eksikse reddeder", () => {
    expect(passwordSchema.safeParse("Abcdefghi!").success).toBe(false);
  });

  it("sembol eksikse reddeder", () => {
    expect(passwordSchema.safeParse("Abcdefgh12").success).toBe(false);
  });

  it("tüm kuralları karşılayan parolayı kabul eder", () => {
    const result = passwordSchema.safeParse("Abcdefgh1!");
    expect(result.success).toBe(true);
    expect("Abcdefgh1!".length).toBeGreaterThanOrEqual(PASSWORD_MIN_LENGTH);
  });
});

describe("signUpSchema", () => {
  const validPassword = "Abcdefgh1!";

  it("geçerli email + eşleşen parolaları kabul eder", () => {
    const result = signUpSchema.safeParse({
      email: "user@example.com",
      password: validPassword,
      passwordConfirm: validPassword,
    });
    expect(result.success).toBe(true);
  });

  it("geçersiz email'i reddeder", () => {
    const result = signUpSchema.safeParse({
      email: "not-an-email",
      password: validPassword,
      passwordConfirm: validPassword,
    });
    expect(result.success).toBe(false);
  });

  it("eşleşmeyen parola tekrarını reddeder ve hatayı passwordConfirm alanına bağlar", () => {
    const result = signUpSchema.safeParse({
      email: "user@example.com",
      password: validPassword,
      passwordConfirm: "Different1!",
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0].path).toEqual(["passwordConfirm"]);
    }
  });
});

/**
 * Red Team Wave 1 — C-05. Eski `actions/settings.ts`teki `changePassword`
 * yalnızca `z.string().min(8)` uyguluyordu — `signUpSchema`nın kabul
 * ettiğinden ZAYIF bir politika. Bu testler eski zayıf akışın artık kabul
 * ETMEYECEĞİ parolaların (8-9 karakter, tek karakter sınıflı) `changePasswordSchema`
 * tarafından reddedildiğini kanıtlar.
 */
describe("changePasswordSchema", () => {
  const validPassword = "Abcdefgh1!";

  it("mevcut parola + politikaya uyan + eşleşen yeni parolayı kabul eder", () => {
    const result = changePasswordSchema.safeParse({
      currentPassword: "eski-parola",
      newPassword: validPassword,
      confirmNewPassword: validPassword,
    });
    expect(result.success).toBe(true);
  });

  it("mevcut parola boşsa reddeder", () => {
    const result = changePasswordSchema.safeParse({
      currentPassword: "",
      newPassword: validPassword,
      confirmNewPassword: validPassword,
    });
    expect(result.success).toBe(false);
  });

  it("eski (kırık) akışın kabul ettiği 8 karakterlik zayıf parolayı artık reddeder", () => {
    const weakButOldMinLength = "aaaaaaaa"; // 8 karakter, tek sınıf — eski `min(8)` şeması bunu kabul ediyordu
    const result = changePasswordSchema.safeParse({
      currentPassword: "eski-parola",
      newPassword: weakButOldMinLength,
      confirmNewPassword: weakButOldMinLength,
    });
    expect(result.success).toBe(false);
  });

  it("signUpSchema ile aynı minimum uzunluk/karakter-sınıfı kurallarını uygular", () => {
    expect(
      changePasswordSchema.safeParse({
        currentPassword: "eski-parola",
        newPassword: "Abcdefgh12", // sembol eksik
        confirmNewPassword: "Abcdefgh12",
      }).success,
    ).toBe(false);
  });

  it("eşleşmeyen yeni parola tekrarını reddeder ve hatayı confirmNewPassword alanına bağlar", () => {
    const result = changePasswordSchema.safeParse({
      currentPassword: "eski-parola",
      newPassword: validPassword,
      confirmNewPassword: "Different1!",
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0].path).toEqual(["confirmNewPassword"]);
    }
  });
});

import { describe, expect, it } from "vitest";
import { PASSWORD_MIN_LENGTH, passwordSchema, signUpSchema } from "../password-policy";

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

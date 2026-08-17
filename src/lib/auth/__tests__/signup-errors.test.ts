import { describe, expect, it } from "vitest";
import { classifySignUpError } from "../signup-errors";

describe("classifySignUpError — anti-enumeration sınıflandırması", () => {
  it("hata yoksa generic döner (gerçek başarı)", () => {
    expect(classifySignUpError(null)).toEqual({ kind: "generic" });
    expect(classifySignUpError(undefined)).toEqual({ kind: "generic" });
  });

  it.each(["user_already_exists", "email_exists", "identity_already_exists"])(
    "hesap VARLIĞINI açığa çıkarabilecek kod (%s) generic'e düşer — farklı mesaj göstermez",
    (code) => {
      const result = classifySignUpError({ code, status: 422 });
      expect(result).toEqual({ kind: "generic" });
    },
  );

  it("weak_password gerçek, kullanıcıya gösterilebilir bir mesaj döner", () => {
    const result = classifySignUpError({ code: "weak_password", status: 422 });
    expect(result.kind).toBe("operational");
    if (result.kind === "operational") {
      expect(result.message).toMatch(/güçlü/i);
    }
  });

  it("429 status'u kod ne olursa olsun rate-limit mesajına eşler", () => {
    const result = classifySignUpError({ code: "unexpected_failure", status: 429 });
    expect(result.kind).toBe("operational");
    if (result.kind === "operational") {
      expect(result.message).toMatch(/çok fazla/i);
    }
  });

  it("signup_disabled gerçek bir operasyonel mesajdır (var/yok bilgisi sızdırmaz)", () => {
    const result = classifySignUpError({ code: "signup_disabled", status: 422 });
    expect(result).toEqual({ kind: "operational", message: "Kayıt şu anda kapalı." });
  });

  it("bilinmeyen bir kod fail-safe olarak jenerik operasyonel mesaja düşer (enumeration'a değil, hataya yatkın)", () => {
    const result = classifySignUpError({ code: "some_future_code_not_in_list", status: 500 });
    expect(result.kind).toBe("operational");
  });

  it("kod yok ama status var (429 değil) → varsayılan operasyonel mesaj", () => {
    const result = classifySignUpError({ status: 500 });
    expect(result.kind).toBe("operational");
  });
});

"use server";

import { createSupabaseServerClient } from "@/lib/supabase/server";
import { signUpSchema } from "@/lib/auth/password-policy";
import { classifySignUpError } from "@/lib/auth/signup-errors";

/**
 * P1-Eb — public signup HÂLÂ KAPALI (Supabase Dashboard'da "Enable sign ups"
 * kapalı). Bu action'ı canlıda çağırmak `signup_disabled` hatası döndürür —
 * bu, `classifySignUpError`'ın ele aldığı gerçek bir operasyonel hata
 * kodudur (jenerik "e-postanızı kontrol edin" ekranına DÜŞMEZ), kullanıcıya
 * "Kayıt şu anda kapalı." olarak gösterilir.
 */

export type SignUpState = {
  status: "idle" | "check-email" | "error";
  error?: string;
  fieldErrors?: Partial<Record<"email" | "password" | "passwordConfirm", string>>;
};

export const initialSignUpState: SignUpState = { status: "idle" };

export async function signUp(_prevState: SignUpState, formData: FormData): Promise<SignUpState> {
  const parsed = signUpSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
    passwordConfirm: formData.get("passwordConfirm"),
  });

  if (!parsed.success) {
    const fieldErrors: NonNullable<SignUpState["fieldErrors"]> = {};
    for (const issue of parsed.error.issues) {
      const key = issue.path[0];
      if ((key === "email" || key === "password" || key === "passwordConfirm") && !fieldErrors[key]) {
        fieldErrors[key] = issue.message;
      }
    }
    return { status: "error", fieldErrors };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
  });

  if (!error) {
    return { status: "check-email" };
  }

  const classification = classifySignUpError(error);
  if (classification.kind === "generic") {
    // Anti-enumeration (Governance): var olan hesap da gerçekten yeni hesap
    // da kullanıcıya AYNI görünür — hesap varlığı asla sızdırılmaz.
    return { status: "check-email" };
  }

  return { status: "error", error: classification.message };
}

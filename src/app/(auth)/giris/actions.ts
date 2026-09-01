"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { checkAnonymousWriteRateLimit } from "@/lib/rate-limit";

/**
 * signIn/signOut. `signUp` burada DEĞİL — kayıt akışı `(auth)/kayit/actions.ts`'te
 * ayrı bir dosyada yaşar (P1-Eb). Supabase Dashboard'da "Enable sign ups"
 * hâlâ kapalı (public signup henüz açılmadı) — bu, kod tarafında bir
 * kısıtlama değil, ayrı bir ops adımıdır.
 */

const signInSchema = z.object({
  email: z.string().trim().email("Geçerli bir e-posta girin."),
  password: z.string().min(1, "Parola gerekli."),
});

export type SignInState = {
  ok: boolean;
  error?: string;
};

export async function signIn(_prevState: SignInState, formData: FormData): Promise<SignInState> {
  const parsed = signInSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });

  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Geçersiz form." };
  }

  const rateLimit = await checkAnonymousWriteRateLimit(parsed.data.email, "auth_attempt");
  if (!rateLimit.allowed) {
    return { ok: false, error: "Çok fazla deneme yapıldı. Lütfen bir süre sonra tekrar deneyin." };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);

  if (error) {
    return { ok: false, error: "E-posta veya parola hatalı." };
  }

  redirect("/");
}

export async function signOut() {
  const supabase = await createSupabaseServerClient();
  await supabase.auth.signOut();
  redirect("/giris");
}

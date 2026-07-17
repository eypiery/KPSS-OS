import { getAuthenticatedUser } from "@/lib/supabase/server";

/**
 * Knowledge Engine Server Actions — kimlik doğrulama.
 *
 * GERÇEK Supabase Auth oturumunu kullanır (Architecture §12.1: "the same
 * session mechanism as the student app is reused"). Bu, oturumun VAR
 * OLDUĞUNU doğrular — hangi Knowledge Engine ROLÜNÜ (Governance §4) taşıdığını
 * DEĞİL. Rol-kimlik bağı B-1 ile IMPLEMENTATION BLOCKED'dır (Architecture
 * "Implementation-Blocked & Deferred Register"); bu fonksiyon o boşluğu
 * KAPATMAZ, yalnızca "oturum açık mı" sorusuna gerçek bir cevap verir.
 */
export async function requireAuthenticatedUser(): Promise<{ id: string; email: string | null }> {
  const user = await getAuthenticatedUser();
  if (!user) throw new Error("Oturum bulunamadı.");
  return user;
}

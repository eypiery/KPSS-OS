import { createSupabaseAdminClient } from "@/lib/supabase/admin";

/**
 * Phase 1 Exit Gate #1 — hesap silmenin çekirdek mekaniği: Admin API
 * `deleteUser` çağrısı + hata durumunda yapılandırılmış log. Diğer
 * `application/*.ts` `*Core` fonksiyonlarından farklı olarak `tx`/Drizzle
 * KULLANMAZ — iş mantığı DB'de değil, Supabase Auth API'sinde yaşıyor;
 * sahipli verinin temizliği application kodunun DEĞİL, migration 0026/0027'nin
 * DB `ON DELETE CASCADE` FK zincirinin sorumluluğu (bkz.
 * `db/__tests__/referential-integrity.integration.test.ts`'in cascade entegrasyon kanıtı).
 * Buradan manuel bir tablo DELETE'i YAPILMAZ.
 *
 * `userId` parametre olarak alınır (`cookies()`'e bağımlı DEĞİL). Bu dosyada
 * `"use server"` YOK — yani `deleteAccountCore` bir Server Action DEĞİL,
 * client'tan asla doğrudan çağrılamaz; yalnızca `actions/account.ts`'in
 * cookie'den çözdüğü KENDİ kullanıcı kimliğiyle çağırdığı iç bir yardımcıdır.
 * Testler de doğrudan bunu çağırır — `next/headers` `cookies()`'in Vitest'te
 * çalışmaması nedeniyle (bu repodaki HİÇBİR action testi cookies()'e bağımlı
 * adapter katmanını doğrudan çağırmaz, yalnızca `*Core` fonksiyonlarını test
 * eder — aynı desen) gerçek üretim silme mekaniğini (auth.admin.deleteUser)
 * bu şekilde sınar.
 */
export async function deleteAccountCore(userId: string): Promise<void> {
  const admin = createSupabaseAdminClient();
  const { error } = await admin.auth.admin.deleteUser(userId);
  if (error) {
    console.error("[account] hesap silme başarısız", { userId, error: error.message });
    throw new Error("Hesap silinemedi. Lütfen tekrar deneyin.");
  }
}

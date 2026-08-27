import "server-only";
import { z } from "zod";

/**
 * Tek doğruluk kaynağı: tüm sunucu ortam değişkenleri burada doğrulanır.
 * Mimari Bölüm 23.1 — sırlar yalnızca sunucu tarafında yaşar;
 * `NEXT_PUBLIC_` yalnızca anon key için kullanılır.
 */
const envSchema = z.object({
  // Supabase — genel (istemci + sunucu)
  NEXT_PUBLIC_SUPABASE_URL: z.string().url(),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().min(1),
  NEXT_PUBLIC_SITE_URL: z.string().url().optional(),

  // Supabase — yalnızca sunucu
  SUPABASE_SERVICE_ROLE: z.string().min(1),

  // Postgres — Drizzle (Supabase pooled connection)
  DATABASE_URL: z.string().url(),

  // DB-SCALE-A — okuma-yolu (gelecekteki read replica) bağlantı dizesi.
  // OPSİYONEL: tanımlı değilse okuma yolu DATABASE_URL'e güvenle düşer
  // (bkz. `db/pg-client.ts`, `db/resolve-read-url.ts`). Bugün gerçek bir
  // replica YOK — bu yalnızca mimari sınırı hazırlar.
  DATABASE_READ_URL: z.string().url().optional(),

  // Cron güvenliği (Bölüm 21.1: CRON_SECRET header doğrulaması olmadan çalışmaz)
  CRON_SECRET: z.string().min(16),

  // Tek kullanıcı ilkesi — cron/service-role yazımlarında auth.uid() NULL
  // döner; bu nedenle user_id açıkça env.OWNER_USER_ID ile verilir (RT2-07).
  OWNER_USER_ID: z.string().uuid(),
});

export type Env = z.infer<typeof envSchema>;

function loadEnv(): Env {
  const parsed = envSchema.safeParse(process.env);

  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((issue) => `  - ${issue.path.join(".")}: ${issue.message}`)
      .join("\n");
    throw new Error(
      `Ortam değişkenleri doğrulanamadı. Eksik/hatalı değişkenler:\n${issues}\n\n.env.example dosyasına bakın.`,
    );
  }

  return parsed.data;
}

export const env = loadEnv();

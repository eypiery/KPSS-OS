import { config } from "dotenv";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";

/**
 * Tüm migration'ları (M-fn-app_today, M-schema/indexes, M-rls, M-trg-updated_at)
 * sırayla, tek bağlantı üzerinden uygular. `npm run db:migrate` ile çalıştırılır.
 */
async function main() {
  // Next.js .env.local'ı otomatik yükler; bağımsız script'lerde elle yapıyoruz.
  config({ path: ".env.local" });
  config({ path: ".env" });

  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error("DATABASE_URL tanımlı değil (.env.local kontrol edin).");
  }

  const migrationClient = postgres(databaseUrl, { max: 1, prepare: false });
  const db = drizzle(migrationClient);

  console.log("Migration'lar uygulanıyor...");
  await migrate(db, { migrationsFolder: "./src/db/migrations" });
  console.log("Migration'lar tamamlandı.");

  await migrationClient.end();
}

main().catch((err) => {
  console.error("Migration hatası:", err);
  process.exit(1);
});

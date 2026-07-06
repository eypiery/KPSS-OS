import postgres from "postgres";

/**
 * Bu dosyadaki testler gerçek bir Supabase/Postgres bağlantısı gerektirir
 * (migration'lar uygulanmış olmalı). CI/yerel ortamda `DATABASE_URL` gerçek
 * bir projeye işaret etmiyorsa (ör. placeholder veya erişilemez), testler
 * başarısız olmak yerine zarifçe atlanır — Implementation Plan S0'ın
 * entegrasyon testleri (Bölüm 26.1) yalnızca gerçek bir proje kurulduğunda
 * anlamlıdır.
 */
export async function tryConnect(): Promise<postgres.Sql | null> {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl || databaseUrl.includes("placeholder")) {
    return null;
  }

  const sql = postgres(databaseUrl, {
    prepare: false,
    connect_timeout: 5,
    max: 1,
  });

  try {
    await sql`select 1`;
    return sql;
  } catch {
    await sql.end({ timeout: 1 });
    return null;
  }
}

export function skipMessage(testName: string) {
  console.warn(
    `[skip] "${testName}" atlandı — DATABASE_URL gerçek bir Supabase projesine bağlanamadı. ` +
      "Bu testin çalışması için migration'ların uygulandığı gerçek bir proje gerekir.",
  );
}

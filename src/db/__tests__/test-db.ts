import postgres from "postgres";
import { asc } from "drizzle-orm";
import { db } from "@/db/client";
import { topics } from "@/db/schema";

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

export type TopicFixture = { id: string; subjectId: string };

/**
 * P1-B — `subjects`/`topics` global katalog olduğundan (Phase1_Multiuser_
 * Migration_Plan.md §6) testler artık kendi konu/ders satırlarını INSERT
 * ETMEZ (bu, paylaşılan kataloğu kalıcı test çöpüyle kirletirdi — P1-B
 * raporu "Repo Inspection" bölümünde belgelenen gerçek bulgu). Bunun yerine
 * gerçek, seed edilmiş kataloğdan `count` adet FARKLI konu seçilir. Global
 * katalog en az 104 konu içerdiğinden (6 ders), pratikte hiçbir test bu
 * sınırı aşmaz.
 */
export async function pickTopicFixtures(count: number): Promise<TopicFixture[]> {
  const rows = await db
    .select({ id: topics.id, subjectId: topics.subjectId })
    .from(topics)
    .orderBy(asc(topics.sortOrder), asc(topics.id))
    .limit(count);
  if (rows.length < count) {
    throw new Error(
      `pickTopicFixtures(${count}): global katalogda yalnızca ${rows.length} konu bulundu — seed eksik olabilir ("npm run db:seed && npm run db:seed:program").`,
    );
  }
  return rows;
}

export function skipMessage(testName: string) {
  console.warn(
    `[skip] "${testName}" atlandı — DATABASE_URL gerçek bir Supabase projesine bağlanamadı. ` +
      "Bu testin çalışması için migration'ların uygulandığı gerçek bir proje gerekir.",
  );
}

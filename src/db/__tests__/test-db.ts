import { randomUUID } from "node:crypto";
import postgres from "postgres";
import { asc } from "drizzle-orm";
import { createClient } from "@supabase/supabase-js";
import { CANONICAL_TOPICS } from "@kpss/curriculum";
import { db } from "@/db/client";
import { topics } from "@/db/schema";
import { assertNotProductionOwnerId, resolveTestEnvironment } from "./test-env";

/**
 * Red Team C-07 — bu dosyadaki testler artık YALNIZCA izole TEST Supabase
 * projesine bağlanır. `resolveTestEnvironment()` (bkz. `test-env.ts`)
 * merkezi guard'ı çalıştırır: `TEST_*` değişkenleri eksikse, `KPSS_TEST_ENV`
 * işareti yoksa veya çözülen proje PRODUCTION'a işaret ediyorsa throw eder.
 * Bu dosya artık `process.env.DATABASE_URL`/`NEXT_PUBLIC_SUPABASE_URL`/
 * `SUPABASE_SERVICE_ROLE`'i DOĞRUDAN OKUMAZ — bu adlar yalnızca (guard'dan
 * SONRA) `applyTestEnvironment()` tarafından doldurulmuş TEST değerleri
 * olarak `db` (`@/db/client`) gibi paylaşılan üretim istemcilerine ulaşır.
 *
 * Guard başarısız olursa (ör. `.env.test.local` hiç kurulmamışsa) testler
 * başarısız olmak yerine zarifçe atlanır — tıpkı eski "DATABASE_URL
 * erişilemez" davranışı gibi, ama artık PRODUCTION'a asla bağlanmadan.
 */
export async function tryConnect(): Promise<postgres.Sql | null> {
  let databaseUrl: string;
  try {
    databaseUrl = resolveTestEnvironment().databaseUrl;
  } catch {
    return null;
  }
  if (databaseUrl.includes("placeholder")) {
    return null;
  }

  // C-07 final closure — izole TEST projesi Nano/free-tier compute'ta
  // çalışıyor. 5sn `connect_timeout` bu pooler'a karşı ampirik olarak
  // aralıklı (flaky) zaman aşımına uğruyordu — bağlantı BAŞARISIZ oluyor
  // (üretim/test kodunda hata yok), test bu yüzden SESSİZCE skip ediliyordu
  // (bkz. yukarıdaki catch). 20sn ile 5/5 ardışık tam-suite koşusunda (hem
  // paralel hem sıralı dosya çalıştırmayla) hiç skip gözlenmedi.
  const sql = postgres(databaseUrl, {
    prepare: false,
    connect_timeout: 20,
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
 * ETMEZ; gerçek, seed edilmiş kataloğdan `count` adet FARKLI konu seçilir.
 *
 * Bu yardımcı Core `topics.id` / `subjects.id` UUID'lerini döndürür — hâlâ
 * Core tablolara doğrudan yazan legacy `*Core` yollarını (`tasks`,
 * `study_sessions`, `wrong_answers`, `user_topic_progress`, trigger'lar) ve
 * Core FK / RLS / trigger testlerini besler. Servis (canonical anahtar)
 * yollarını test eden suite'ler `pickCanonicalTopicFixtures` kullanır
 * (CURRICULUM-IDENTITY-NORMALIZE-A).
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

/**
 * CURRICULUM-IDENTITY-NORMALIZE-A — canonical @kpss/curriculum kimliği (`id` =
 * `topicKey`, `subjectId` = `subjectKey`). Progress / Planner / Analytics
 * SERVİS yollarını uçtan uca test eden suite'ler için — bu servisler Core UUID
 * değil kanonik anahtar bekler/saklar. Core sorgusu yok.
 */
export async function pickCanonicalTopicFixtures(count: number): Promise<TopicFixture[]> {
  const rows: TopicFixture[] = CANONICAL_TOPICS.slice(0, count).map((t) => ({
    id: t.key,
    subjectId: t.subjectKey,
  }));
  if (rows.length < count) {
    throw new Error(
      `pickCanonicalTopicFixtures(${count}): kanonik katalogda yalnızca ${rows.length} konu var (toplam ${CANONICAL_TOPICS.length}).`,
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

/**
 * P1-G Exit Gate #1 pre-migration hazırlığı — canonical test-auth-user
 * helper'ı. Gelecek `auth.users` FK migration'ından SONRA, entegrasyon
 * testlerinin `user_id` olarak kullandığı kimlik GERÇEK bir `auth.users`
 * satırına karşılık gelmek ZORUNDA (aksi halde her INSERT FK ihlaliyle
 * reddedilir). Bu yüzden testler artık `randomUUID()` DEĞİL, bu helper'ı
 * kullanır.
 *
 * BİLEREK Admin API (`auth.admin.createUser`/`deleteUser`) — ham
 * `INSERT/DELETE INTO auth.users` YOK (`profiles-lifecycle.integration.test.ts`
 * ve `provisioning-sentinel.integration.test.ts`'in eski deseni buraya
 * konsolide edildi, tek canonical strateji). `email_confirm: true` —
 * gerçek e-posta GÖNDERİLMEZ (SMTP/Mailtrap rate-limit'e hiç girilmez).
 * Service-role istemcisi yalnızca BU dosyada, test fixture bağlamında
 * kullanılır (üretim kodu asla bunu import etmez).
 *
 * Lifecycle DOSYA-SCOPE'tur (`beforeAll`/`afterAll`) — TEST-scope DEĞİL:
 * mevcut dosyaların büyük çoğunluğu zaten TEK kimliği modül/describe
 * scope'ta üretip `afterEach`in VERİ temizliğiyle testler arası izolasyonu
 * sağlıyordu (kimliğin kendisiyle değil) — bu davranış korunuyor, yalnızca
 * "kimlik" artık ucuz bir `randomUUID()` değil, dosya başına bir kez
 * oluşturulup sonunda silinen gerçek bir Supabase Auth kullanıcısı.
 */
let cachedAdminClient: ReturnType<typeof createClient> | null = null;

function getAdminClient() {
  if (cachedAdminClient) return cachedAdminClient;
  const { url, serviceRole } = resolveTestEnvironment();
  cachedAdminClient = createClient(url, serviceRole, { auth: { autoRefreshToken: false, persistSession: false } });
  return cachedAdminClient;
}

/** Rastgele, policy-uyumlu (min 10, büyük/küçük/rakam/sembol) tek-kullanımlık test parolası — asla loglanmaz/gerçekte kullanılmaz. */
function randomTestPassword(): string {
  return `Aa1!${randomUUID()}`;
}

/**
 * Gerçek bir `auth.users` satırı oluşturur (Admin API, e-posta gönderilmez)
 * ve `id`'sini döndürür — mevcut `randomUUID()` çağrı yerlerinin doğrudan
 * yerine geçer (`const userId = await createTestAuthUser();`). E-posta
 * `.test` TLD'de (IANA ayrılmış, gerçek bir alan adına asla çözülmez).
 */
export async function createTestAuthUser(): Promise<string> {
  const admin = getAdminClient();
  const email = `test-${randomUUID()}@kpss-os.test`;
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password: randomTestPassword(),
    email_confirm: true,
  });
  if (error || !data.user) {
    throw new Error(`createTestAuthUser başarısız: ${error?.message ?? "bilinmeyen hata"}`);
  }
  return data.user.id;
}

/**
 * W0-C3 — gerçek bir `auth.users` satırı oluşturur VE anon istemciyle
 * `signInWithPassword` yaparak GERÇEK, Supabase tarafından imzalanmış bir
 * erişim token'ı (ES256 JWT) döndürür. Üretim JWKS doğrulayıcı yolunun
 * (`SupabaseTokenVerifier`) uçtan uca kanıtlanması için — `TestTokenVerifier`
 * semantiğine bağlı KALMAYAN temsili izolasyon testi.
 *
 * Parola bu fonksiyonun İÇİNDE üretilir, yalnızca sign-in için kullanılır ve
 * ASLA döndürülmez/loglanmaz. `email_confirm: true` olduğundan e-posta akışı
 * gerekmez. Admin + anon istemcileri yalnızca izole TEST projesine bağlanır
 * (`resolveTestEnvironment` guard'ı bunu doğrular).
 */
export async function createTestAuthUserWithAccessToken(): Promise<{
  id: string;
  email: string;
  accessToken: string;
}> {
  const admin = getAdminClient();
  const email = `test-${randomUUID()}@kpss-os.test`;
  const password = randomTestPassword();
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error || !data.user) {
    throw new Error(`createTestAuthUserWithAccessToken (create) başarısız: ${error?.message ?? "bilinmeyen hata"}`);
  }

  const { url, anonKey } = resolveTestEnvironment();
  const anon = createClient(url, anonKey, { auth: { autoRefreshToken: false, persistSession: false } });
  const signIn = await anon.auth.signInWithPassword({ email, password });
  if (signIn.error || !signIn.data.session?.access_token) {
    // Kimliği geri al ve yeniden fırlat — yarım kalmış kayıt bırakma.
    await admin.auth.admin.deleteUser(data.user.id).catch(() => {});
    throw new Error(
      `createTestAuthUserWithAccessToken (sign-in) başarısız: ${signIn.error?.message ?? "session yok"}`,
    );
  }

  return { id: data.user.id, email, accessToken: signIn.data.session.access_token };
}

/**
 * Test kullanıcısını siler (Admin API). Çağıran, uygulama-verisi temizliğini
 * (`afterEach`) BUNDAN ÖNCE tamamlamış olmalı (Bölüm 6 — auth.users → app
 * tabloları FK'leri henüz yokken bile, ileride kurulacak disiplinle
 * tutarlı sıra: önce veri, sonra kimlik). Best-effort — çağıran isterse
 * `.catch(() => {})` ile sarmalayabilir (`provisioning-sentinel`'deki
 * mevcut desenle aynı).
 */
export async function deleteTestAuthUser(userId: string): Promise<void> {
  assertNotProductionOwnerId(userId, "deleteTestAuthUser");
  const admin = getAdminClient();
  const { error } = await admin.auth.admin.deleteUser(userId);
  if (error) {
    throw new Error(`deleteTestAuthUser(${userId}) başarısız: ${error.message}`);
  }
}

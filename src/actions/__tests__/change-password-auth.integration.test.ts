import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { skipMessage, tryConnect } from "@/db/__tests__/test-db";

/**
 * Red Team Wave 1 — C-05. `changePassword`in kendisi (`actions/settings.ts`)
 * çerez-tabanlı `createSupabaseServerClient()`e bağımlı olduğundan Vitest'te
 * DOĞRUDAN çağrılamaz (bkz. `wrong-answer-photo.integration.test.ts`teki AYNI
 * kısıt — `cookies() bağlamı dışında` hatası). Bu dosya, action'ın kullandığı
 * GERÇEK Supabase Auth SDK mekanizmalarını (yüklü sürüm, `@supabase/supabase-js`
 * `^2.110.0`) ayrı, çerez-bağımsız client'larla doğrudan doğrular — "mevcut
 * SDK'nın desteklediği mekanizma" iddiasının kod okuyarak değil, ÇALIŞTIRARAK
 * kanıtlanması için.
 *
 * Kendi disposable test kullanıcısını (Admin API, BİLİNEN bir parolayla)
 * yaratır — `db/__tests__/test-db.ts`teki `createTestAuthUser()` parolayı
 * dışarı vermediğinden burada KULLANILMAZ (paylaşılan test fixture'ı
 * değiştirilmedi — bu dosyaya özgü, aynı Admin API deseniyle, minimal bir
 * ikinci client).
 */
let dbAvailable = false;
let userId: string | undefined;
let userEmail: string;
let currentPassword: string;

const INITIAL_PASSWORD = `Aa1!${randomUUID()}`;
const NEW_PASSWORD = `Bb2#${randomUUID()}`;

function getEnv() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const serviceRole = process.env.SUPABASE_SERVICE_ROLE;
  return { url, anonKey, serviceRole };
}

beforeAll(async () => {
  dbAvailable = (await tryConnect()) !== null;
  if (!dbAvailable) return;
  const { url, serviceRole } = getEnv();
  if (!url || !serviceRole) {
    dbAvailable = false;
    return;
  }

  const admin = createClient(url, serviceRole, { auth: { autoRefreshToken: false, persistSession: false } });
  userEmail = `test-changepw-${randomUUID()}@kpss-os.test`;
  currentPassword = INITIAL_PASSWORD;
  const { data, error } = await admin.auth.admin.createUser({
    email: userEmail,
    password: currentPassword,
    email_confirm: true,
  });
  if (error || !data.user) {
    throw new Error(`test kullanıcısı oluşturulamadı: ${error?.message ?? "bilinmeyen hata"}`);
  }
  userId = data.user.id;
});

afterAll(async () => {
  if (!dbAvailable || !userId) return;
  const { url, serviceRole } = getEnv();
  const admin = createClient(url!, serviceRole!, { auth: { autoRefreshToken: false, persistSession: false } });
  await admin.auth.admin.deleteUser(userId).catch(() => {});
});

describe("changePassword — re-auth + yeni parola (gerçek Supabase Auth SDK)", () => {
  it("yanlış mevcut parolayla signInWithPassword (re-auth) başarısız olur", async () => {
    if (!dbAvailable) {
      skipMessage("changePassword re-auth — yanlış parola");
      return;
    }
    const { url, anonKey } = getEnv();
    const client = createClient(url!, anonKey!, { auth: { autoRefreshToken: false, persistSession: false } });

    const { error } = await client.auth.signInWithPassword({
      email: userEmail,
      password: "kesinlikle-yanlis-bir-parola",
    });
    expect(error).not.toBeNull();
  });

  it("doğru mevcut parolayla re-auth başarılı olur, ardından updateUser yeni parolayı uygular", async () => {
    if (!dbAvailable) {
      skipMessage("changePassword re-auth + updateUser");
      return;
    }
    const { url, anonKey } = getEnv();
    const client = createClient(url!, anonKey!, { auth: { autoRefreshToken: false, persistSession: false } });

    // 1) Re-auth — action'ın `signInWithPassword` adımıyla birebir aynı çağrı.
    const { error: reauthError } = await client.auth.signInWithPassword({
      email: userEmail,
      password: currentPassword,
    });
    expect(reauthError).toBeNull();

    // 2) updateUser — action'ın ikinci adımıyla birebir aynı.
    const { error: updateError } = await client.auth.updateUser({ password: NEW_PASSWORD });
    expect(updateError).toBeNull();
    currentPassword = NEW_PASSWORD;

    // 3) Eski parola artık ÇALIŞMAMALI.
    const oldClient = createClient(url!, anonKey!, { auth: { autoRefreshToken: false, persistSession: false } });
    const { error: oldPasswordError } = await oldClient.auth.signInWithPassword({
      email: userEmail,
      password: INITIAL_PASSWORD,
    });
    expect(oldPasswordError).not.toBeNull();

    // 4) Yeni parola ÇALIŞMALI.
    const newClient = createClient(url!, anonKey!, { auth: { autoRefreshToken: false, persistSession: false } });
    const { error: newPasswordError } = await newClient.auth.signInWithPassword({
      email: userEmail,
      password: NEW_PASSWORD,
    });
    expect(newPasswordError).toBeNull();
  });

  it("signOut({scope:'others'}) diğer oturumun refresh token'ını iptal eder, çağıran oturumu canlı bırakır", async () => {
    if (!dbAvailable) {
      skipMessage("changePassword — signOut(others) session revocation");
      return;
    }
    const { url, anonKey } = getEnv();

    // İki BAĞIMSIZ client = iki gerçek, ayrı session/refresh-token (aynı hesap).
    const sessionA = createClient(url!, anonKey!, { auth: { autoRefreshToken: false, persistSession: false } });
    const sessionB = createClient(url!, anonKey!, { auth: { autoRefreshToken: false, persistSession: false } });

    const { error: errA } = await sessionA.auth.signInWithPassword({
      email: userEmail,
      password: currentPassword,
    });
    expect(errA).toBeNull();
    const { data: dataB, error: errB } = await sessionB.auth.signInWithPassword({
      email: userEmail,
      password: currentPassword,
    });
    expect(errB).toBeNull();

    const refreshTokenB = dataB.session?.refresh_token;
    expect(refreshTokenB).toBeTruthy();

    // A'dan, action'ın parola-değişikliği-sonrası adımıyla birebir aynı çağrı.
    const { error: signOutError } = await sessionA.auth.signOut({ scope: "others" });
    expect(signOutError).toBeNull();

    // B'nin refresh token'ı artık KULLANILAMAZ — bu, `others` scope'unun
    // gerçekte DB seviyesinde (auth.refresh_tokens) iptal ettiğinin kanıtı
    // (kısa-ömürlü access-token'ın kendisi hâlâ süresi dolana kadar
    // kriptografik olarak geçerli görünebilir — bu proje `getClaims()`i
    // TAM OLARAK bu yüzden yerel doğruluyor, bkz. C-06 — ama refresh
    // ROTASYONU DB'de anında iptal edilir, bu yüzden asıl kanıt burada).
    const { error: refreshError } = await sessionB.auth.refreshSession({ refresh_token: refreshTokenB! });
    expect(refreshError).not.toBeNull();

    // A'nın KENDİ oturumu hâlâ geçerli — `others` scope'u çağıranı signOut ETMEZ.
    const { data: userDataA, error: getUserErrorA } = await sessionA.auth.getUser();
    expect(getUserErrorA).toBeNull();
    expect(userDataA.user?.id).toBe(userId);
  });
});

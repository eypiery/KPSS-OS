import { expect, test } from "@playwright/test";

/**
 * Mutlu yol 1/4 (Bölüm 26.1): Giriş → Dashboard yükleniyor.
 * Kayıt kapalı (Bölüm 12.1) — tek hesap Supabase'de elle oluşturulur.
 * Gerçek kimlik bilgileri olmadan bu test anlamlı biçimde çalışamaz;
 * E2E_TEST_EMAIL / E2E_TEST_PASSWORD tanımlı değilse zarifçe atlanır.
 *
 * Dashboard v1 (S2-D) gerçek widget'larla dolduğundan (Bölüm 6.1), sabit bir
 * "Dashboard" başlığı yerine her zaman render edilen ilk widget'ın
 * ("Bugünün Emri") görünürlüğü doğrulanır.
 */
const email = process.env.E2E_TEST_EMAIL;
const password = process.env.E2E_TEST_PASSWORD;

test("giriş yapınca Dashboard yükleniyor", async ({ page }) => {
  test.skip(
    !email || !password,
    "E2E_TEST_EMAIL / E2E_TEST_PASSWORD tanımlı değil — gerçek Supabase test hesabı gerekir.",
  );

  await page.goto("/giris");

  await page.getByLabel("E-posta").fill(email!);
  await page.getByLabel("Parola", { exact: true }).fill(password!);
  await page.getByRole("button", { name: "Giriş yap" }).click();

  await expect(page).toHaveURL("/");
  // `CardTitle` stilize bir <div>'dir (heading rolü değil) — metin varlığı doğrulanır.
  await expect(page.getByText("Bugünün Emri")).toBeVisible();
});

test("giriş yapmadan (app) rotasına gidince /giris'e yönlendiriliyor", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/giris/);
});

import { expect, test } from "@playwright/test";

/**
 * Mutlu yol 1/4 (Bölüm 26.1): Giriş → boş Dashboard yükleniyor.
 * Kayıt kapalı (Bölüm 12.1) — tek hesap Supabase'de elle oluşturulur.
 * Gerçek kimlik bilgileri olmadan bu test anlamlı biçimde çalışamaz;
 * E2E_TEST_EMAIL / E2E_TEST_PASSWORD tanımlı değilse zarifçe atlanır.
 */
const email = process.env.E2E_TEST_EMAIL;
const password = process.env.E2E_TEST_PASSWORD;

test("giriş yapınca boş Dashboard yükleniyor", async ({ page }) => {
  test.skip(
    !email || !password,
    "E2E_TEST_EMAIL / E2E_TEST_PASSWORD tanımlı değil — gerçek Supabase test hesabı gerekir.",
  );

  await page.goto("/giris");

  await page.getByLabel("E-posta").fill(email!);
  await page.getByLabel("Parola").fill(password!);
  await page.getByRole("button", { name: "Giriş yap" }).click();

  await expect(page).toHaveURL("/");
  await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
});

test("giriş yapmadan (app) rotasına gidince /giris'e yönlendiriliyor", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/giris/);
});

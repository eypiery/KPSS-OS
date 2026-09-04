import { expect, test } from "@playwright/test";

/**
 * Mutlu yol 2/4 (Bölüm 26.1): "Quick Log kaydı + Geri Al." Ders/konu seçilir,
 * doğru/yanlış/boş sayaçları artırılır, kaydedilir; ardından Geri Al ile
 * kayıt geri alınır ve "son giriş" özeti kaybolur. Ayrıca R-3 süre kriterini
 * (< 10 sn) yaklaşık ölçer: sayaç etkileşiminden kayıt onayına kadar geçen
 * gerçek zaman.
 *
 * E2E_TEST_EMAIL / E2E_TEST_PASSWORD tanımlı değilse zarifçe atlanır (login
 * testiyle aynı desen — Bölüm 12.1, kayıt kapalı, tek elle oluşturulmuş hesap).
 */
const email = process.env.E2E_TEST_EMAIL;
const password = process.env.E2E_TEST_PASSWORD;

test("Quick Log kaydı + Geri Al (mutlu yol 2/4)", async ({ page }) => {
  test.skip(
    !email || !password,
    "E2E_TEST_EMAIL / E2E_TEST_PASSWORD tanımlı değil — gerçek Supabase test hesabı gerekir.",
  );

  await page.goto("/giris");
  await page.getByLabel("E-posta").fill(email!);
  await page.getByLabel("Parola", { exact: true }).fill(password!);
  await page.getByRole("button", { name: "Giriş yap" }).click();
  await expect(page).toHaveURL("/");

  await page.goto("/gunluk");
  await expect(page.getByRole("heading", { name: "Hızlı Soru Girişi" })).toBeVisible();

  const startedAt = Date.now();

  // Ders seç (ilk mevcut ders çubuğu)
  const subjectButtons = page.locator("div.flex.flex-wrap.gap-1\\.5 > button");
  await expect(subjectButtons.first()).toBeVisible();
  await subjectButtons.first().click();

  // Konu ara/seç (Base UI Combobox — girişe tıklamak listeyi açar)
  const topicInput = page.getByPlaceholder("Konu ara…");
  await topicInput.click();
  const firstTopicOption = page.getByRole("option").first();
  await expect(firstTopicOption).toBeVisible();
  await firstTopicOption.click();

  // Doğru sayaç: 5 artır
  const increaseCorrect = page.getByRole("button", { name: "Doğru artır" });
  for (let i = 0; i < 5; i++) {
    await increaseCorrect.click();
  }

  await page.getByRole("button", { name: "Kaydet" }).click();

  const lastEntry = page.getByText(/Son giriş:/);
  await expect(lastEntry).toBeVisible();

  const elapsedMs = Date.now() - startedAt;
  expect(elapsedMs).toBeLessThan(10_000);

  // Geri Al — kayıt silinir, "son giriş" özeti kaybolur
  await page.getByRole("button", { name: "Geri Al" }).click();
  await expect(lastEntry).not.toBeVisible();
});

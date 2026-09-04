import { expect, test } from "@playwright/test";

/**
 * Mutlu yol 4/4 (Bölüm 26.1): "Deneme → Analiz." Deneme kaydedilir, kayıt
 * sonrası otomatik olarak türetilmiş analiz sayfasına yönlendirilir ve hero
 * net görünür. Test verisi sonunda temizlenir (Sil).
 *
 * E2E_TEST_EMAIL / E2E_TEST_PASSWORD tanımlı değilse zarifçe atlanır (diğer
 * E2E testleriyle aynı desen — Bölüm 12.1, kayıt kapalı, tek elle oluşturulmuş hesap).
 */
const email = process.env.E2E_TEST_EMAIL;
const password = process.env.E2E_TEST_PASSWORD;

test("Deneme kaydı → Analiz (mutlu yol 4/4)", async ({ page }) => {
  test.skip(
    !email || !password,
    "E2E_TEST_EMAIL / E2E_TEST_PASSWORD tanımlı değil — gerçek Supabase test hesabı gerekir.",
  );

  const examName = `E2E Test Denemesi ${Date.now()}`;

  await page.goto("/giris");
  await page.getByLabel("E-posta").fill(email!);
  await page.getByLabel("Parola", { exact: true }).fill(password!);
  await page.getByRole("button", { name: "Giriş yap" }).click();
  await expect(page).toHaveURL("/");

  await page.goto("/denemeler/yeni");
  await expect(page.getByRole("heading", { name: "Deneme Ekle" })).toBeVisible();

  await page.locator("#exam-name").fill(examName);

  // İlk ders kartının "D" (doğru) sayacını artır — en az bir sonuç girilmiş olsun.
  const increaseCorrect = page.getByRole("button", { name: "D artır" }).first();
  await increaseCorrect.click();
  await increaseCorrect.click();

  await page.getByRole("button", { name: "Kaydet" }).click();

  // Kayıt + yönlendirme gerçek Supabase'e karşı birkaç sorgu içerir (analiz
  // sayfası türetilmiş RSC'dir); varsayılan 5 sn yerine daha geniş bir
  // pencere tanınır.
  await expect(page).toHaveURL(/\/denemeler\/.+\/analiz/, { timeout: 15_000 });
  await expect(page.getByRole("heading", { name: examName })).toBeVisible();
  await expect(page.getByText("Toplam Net")).toBeVisible();
  // `CardTitle` stilize bir <div>'dir (heading rolü değil) — metin varlığı doğrulanır.
  await expect(page.getByText("Boş/Yanlış Dengesi")).toBeVisible();
  await expect(page.getByText(/Doğru: \d+ \(\d+%\) · Yanlış: \d+ \(\d+%\) · Boş: \d+ \(\d+%\)/)).toBeVisible();
  await expect(page.getByText("Aksiyon Bloğu")).toBeVisible();

  // Temizlik — test denemesini sil.
  await page.goto("/denemeler");
  const card = page.locator('[data-slot="card"]').filter({ hasText: examName });
  await card.getByRole("button", { name: "Sil" }).click();
  await expect(page.getByText(examName)).not.toBeVisible();
});

import { expect, test } from "@playwright/test";
import { loginAsStubLearner, blockMapTilerRequests } from "../support/login";

const STUB_ANNOTATIONS = [
  { type: "authEnvironment", description: "LOCAL_IDENTITY_STUB" },
  { type: "journeyId", description: "CJ-AUTH-LOGIN" },
  { type: "maxVerdict", description: "PARTIAL_LOCAL" },
] as const;

const PROTECTED_ROUTES = [
  "/",
  "/gunluk",
  "/program",
  "/tekrarlar",
  "/yanlislar",
  "/notlar",
  "/ayarlar",
  "/denemeler",
  "/sosyal",
  "/koc",
  "/oyun",
] as const;

test.describe("FP-J3 [CJ-AUTH-LOGIN] Stub-mode authentication & session establishment", () => {
  test.beforeEach(async ({ page }) => {
    await blockMapTilerRequests(page);
  });

  test(
    '[CJ-AUTH-LOGIN] (mirrors e2e/login.spec.ts: "giriş yapmadan (app) rotasına gidince /giris\'e yönlendiriliyor" & e2e/migration-critical-journeys.spec.ts: "unauthenticated <path> is redirected to /giris")',
    {
      annotation: [
        ...STUB_ANNOTATIONS,
        {
          type: "frozenSpec",
          description:
            'e2e/login.spec.ts :: "giriş yapmadan (app) rotasına gidince /giris\'e yönlendiriliyor"; e2e/migration-critical-journeys.spec.ts :: "[CJ-AUTH-LOGIN] unauthenticated <path> is redirected to /giris"',
        },
        { type: "stubDisposition", description: "PARTIAL_LOCAL" },
      ],
    },
    async ({ page }) => {
      for (const routePath of PROTECTED_ROUTES) {
        await page.goto(routePath, { waitUntil: "domcontentloaded" });
        await expect(page).toHaveURL(/\/giris/);
        await expect(page.getByLabel("E-posta")).toBeVisible();
      }
    },
  );

  test(
    '[CJ-AUTH-LOGIN] (mirrors e2e/migration-critical-journeys.spec.ts: "the /giris password field is an unambiguous locator (visibility toggle stays independent)")',
    {
      annotation: [
        ...STUB_ANNOTATIONS,
        {
          type: "frozenSpec",
          description:
            'e2e/migration-critical-journeys.spec.ts :: "[CJ-AUTH-LOGIN] the /giris password field is an unambiguous locator (visibility toggle stays independent)"',
        },
        { type: "stubDisposition", description: "PARTIAL_LOCAL" },
      ],
    },
    async ({ page }) => {
      await page.goto("/giris", { waitUntil: "domcontentloaded" });
      await expect(page.getByLabel("Parola", { exact: true })).toHaveCount(1);
      await expect(page.getByLabel("Parola", { exact: true })).toHaveAttribute("type", "password");
      await expect(page.getByRole("button", { name: /Parolayı (göster|gizle)/ })).toBeVisible();
    },
  );

  test(
    '[CJ-AUTH-LOGIN] (mirrors e2e/login.spec.ts: "giriş yapınca Dashboard yükleniyor" & e2e/migration-critical-journeys.spec.ts: "real credential login establishes a session that authorises protected reads")',
    {
      annotation: [
        ...STUB_ANNOTATIONS,
        {
          type: "frozenSpec",
          description:
            'e2e/login.spec.ts :: "giriş yapınca Dashboard yükleniyor"; e2e/migration-critical-journeys.spec.ts :: "[CJ-AUTH-LOGIN] real credential login establishes a session that authorises protected reads"',
        },
        { type: "stubDisposition", description: "PARTIAL_LOCAL" },
      ],
    },
    async ({ page, context }) => {
      await loginAsStubLearner(page);

      await test.step("stub-authenticated identity reads protected dashboard and settings surfaces", async () => {
        await page.goto("/", { waitUntil: "domcontentloaded" });
        await expect(page).toHaveURL("/");
        await expect(
          page.getByRole("heading", { name: /Çalışma alanın hazır\.|Bugünkü çalışma akışı/ }).first(),
        ).toBeVisible();

        await page.goto("/ayarlar", { waitUntil: "domcontentloaded" });
        await expect(page).toHaveURL(/\/ayarlar/);
        await expect(page.getByRole("button", { name: "Hesabımı Sil" })).toBeVisible();
      });

      await test.step("parallel anonymous browser context without session cookies is redirected to /giris", async () => {
        const anon = await context.browser()!.newContext({ baseURL: new URL(page.url()).origin });
        const anonPage = await anon.newPage();
        await blockMapTilerRequests(anonPage);
        await anonPage.goto("/ayarlar", { waitUntil: "domcontentloaded" });
        await expect(anonPage).toHaveURL(/\/giris/);
        await anon.close();
      });
    },
  );

  test(
    '[CJ-AUTH-LOGIN] (mirrors e2e/login.spec.ts & e2e/migration-critical-journeys.spec.ts: real GoTrue password policy, OAuth authorize/callback, and email OTP verification)',
    {
      annotation: [
        { type: "authEnvironment", description: "LOCAL_IDENTITY_STUB" },
        { type: "journeyId", description: "CJ-AUTH-LOGIN" },
        { type: "maxVerdict", description: "BLOCKED" },
        { type: "stubDisposition", description: "BLOCKED" },
        {
          type: "frozenSpec",
          description:
            'e2e/login.spec.ts :: "giriş yapınca Dashboard yükleniyor"; e2e/migration-critical-journeys.spec.ts :: "[CJ-AUTH-LOGIN] real credential login establishes a session that authorises protected reads"',
        },
        {
          type: "blockerReason",
          description:
            "BLOCKED under LOCAL_IDENTITY_STUB (D-FP-1 Rule 3): OAuth (/auth/v1/authorize, PKCE exchangeCodeForSession -> NOT_SUPPORTED_UNDER_STUB), email OTP (/auth/confirm), and real Supabase GoTrue password policy/grant require OA-1 hosted Supabase TEST project.",
        },
      ],
    },
    async () => {
      test.fixme(
        true,
        "BLOCKED under LOCAL_IDENTITY_STUB: real GoTrue password policy/grant, OAuth (NOT_SUPPORTED_UNDER_STUB), and email OTP (/auth/confirm) require OA-1 hosted Supabase TEST project.",
      );
    },
  );
});

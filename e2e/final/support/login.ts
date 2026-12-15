import type { Page } from "@playwright/test";
import { FINAL_STUB_LEARNERS } from "./global-setup.final";
import { loadSeedManifest } from "./routes";
import { blockMapTilerRequests } from "./screenshot";

export interface StubLoginCredentials {
  readonly email: string;
  readonly password: string;
}

export function resolveStubLoginCredentials(overrides?: Partial<StubLoginCredentials>): StubLoginCredentials {
  const manifest = loadSeedManifest();
  const seeded = manifest?.learners?.learnerA;
  const fallback = FINAL_STUB_LEARNERS[0];

  return {
    email:
      overrides?.email ??
      process.env.KPSS_FINAL_LEARNER_EMAIL ??
      seeded?.email ??
      fallback.email,
    password:
      overrides?.password ??
      process.env.KPSS_FINAL_LEARNER_PASSWORD ??
      seeded?.password ??
      fallback.password,
  };
}

/**
 * Installs `api.maptiler.com` request blocking and signs in via `/giris`
 * against the local identity stub.
 */
export async function loginAsStubLearner(
  page: Page,
  overrides?: Partial<StubLoginCredentials>,
): Promise<StubLoginCredentials> {
  await blockMapTilerRequests(page);
  const credentials = resolveStubLoginCredentials(overrides);

  await page.goto("/giris", { waitUntil: "domcontentloaded" });
  await page.getByLabel("E-posta").fill(credentials.email);
  await page.getByLabel("Parola", { exact: true }).fill(credentials.password);
  await page.getByRole("button", { name: "Giriş yap" }).click();

  await page.waitForURL((url) => !url.pathname.startsWith("/giris"), {
    timeout: 20_000,
  });
  await page.waitForLoadState("networkidle").catch(() => {});

  return credentials;
}

export { blockMapTilerRequests };

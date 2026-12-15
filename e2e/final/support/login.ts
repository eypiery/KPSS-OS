import fs from "node:fs";
import path from "node:path";
import type { Page } from "@playwright/test";
import { FINAL_STUB_LEARNERS } from "./global-setup.final";
import { loadSeedManifest } from "./routes";
import { blockMapTilerRequests } from "./screenshot";

const STUB_AUTH_STATE_CACHE_PATH = path.resolve(process.cwd(), ".final-stack", "stub-auth-state.json");
const STUB_AUTH_CACHE_TTL_MS = 15 * 60_000;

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
 * against the local identity stub. Reuses cached cookies across default-learner
 * specs so Playwright runs do not trip the production 5/min auth rate limit.
 */
export async function loginAsStubLearner(
  page: Page,
  overrides?: Partial<StubLoginCredentials>,
): Promise<StubLoginCredentials> {
  await blockMapTilerRequests(page);
  const credentials = resolveStubLoginCredentials(overrides);
  const hasCustomOverrides = Boolean(overrides?.email || overrides?.password);

  if (!hasCustomOverrides && fs.existsSync(STUB_AUTH_STATE_CACHE_PATH)) {
    try {
      const stat = fs.statSync(STUB_AUTH_STATE_CACHE_PATH);
      if (Date.now() - stat.mtimeMs < STUB_AUTH_CACHE_TTL_MS) {
        const cached = JSON.parse(fs.readFileSync(STUB_AUTH_STATE_CACHE_PATH, "utf8")) as {
          cookies?: Parameters<ReturnType<Page["context"]>["addCookies"]>[0];
        };
        if (Array.isArray(cached.cookies) && cached.cookies.length > 0) {
          await page.context().addCookies(cached.cookies);
          return credentials;
        }
      }
    } catch {
      // Fall back to fresh /giris login if cache file is unreadable
    }
  }

  await page.goto("/giris", { waitUntil: "domcontentloaded" });
  await page.getByLabel("E-posta").fill(credentials.email);
  await page.getByLabel("Parola", { exact: true }).fill(credentials.password);
  await page.getByRole("button", { name: "Giriş yap" }).click();

  await page.waitForURL((url) => !url.pathname.startsWith("/giris"), {
    timeout: 20_000,
  });
  await page.waitForLoadState("networkidle").catch(() => {});

  if (!hasCustomOverrides) {
    fs.mkdirSync(path.dirname(STUB_AUTH_STATE_CACHE_PATH), { recursive: true });
    await page.context().storageState({ path: STUB_AUTH_STATE_CACHE_PATH });
  }

  return credentials;
}

export { blockMapTilerRequests };

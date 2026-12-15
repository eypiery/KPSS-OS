/**
 * @fileoverview D-FP-2 — Final Phase Playwright globalSetup.
 *
 * Refuses to run without `KPSS_FINAL_LOCAL=1` and ensures the two local stub
 * learners exist via the local identity stub's admin API (loopback only).
 */

export interface StubLearnerSpec {
  readonly id: string;
  readonly email: string;
  readonly password: string;
  readonly displayName: string;
}

export const FINAL_STUB_LEARNERS: readonly StubLearnerSpec[] = Object.freeze([
  {
    id: "11111111-1111-4111-8111-111111111111",
    email: "aday1@kpss.local",
    password: "KpssFinal!2026A",
    displayName: "Aday Bir",
  },
  {
    id: "22222222-2222-4222-8222-222222222222",
    email: "aday2@kpss.local",
    password: "KpssFinal!2026B",
    displayName: "Aday Iki",
  },
]);

const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "::1", "[::1]"]);
const DEFAULT_STUB_URL = "http://127.0.0.1:43101";
const DEFAULT_STUB_ADMIN_CREDENTIAL = "local-dev-only-stub-service-role-token";

export function assertLoopbackStubUrl(rawUrl: string): string {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error(`[final-e2e] Invalid identity-stub URL: "${rawUrl}"`);
  }
  if (!LOOPBACK_HOSTS.has(parsed.hostname.toLowerCase())) {
    throw new Error(
      `[final-e2e] Refusing non-loopback identity-stub URL "${rawUrl}" (D-FP-1 / D-FP-2).`,
    );
  }
  return rawUrl.replace(/\/+$/, "");
}

export function assertFinalLocalEnv(env: Record<string, string | undefined> = process.env): {
  stubUrl: string;
  adminCredential: string;
} {
  if (env.KPSS_FINAL_LOCAL !== "1") {
    throw new Error(
      "[final-e2e] global-setup.final.ts refused to run: KPSS_FINAL_LOCAL=1 is required (D-FP-2).",
    );
  }
  const rawStubUrl =
    env.KPSS_FINAL_SUPABASE_URL ??
    env.NEXT_PUBLIC_SUPABASE_URL ??
    DEFAULT_STUB_URL;
  const stubUrl = assertLoopbackStubUrl(rawStubUrl);
  const adminCredential =
    env.KPSS_FINAL_STUB_SERVICE_ROLE_TOKEN ??
    env.SUPABASE_SERVICE_ROLE ??
    DEFAULT_STUB_ADMIN_CREDENTIAL;

  return { stubUrl, adminCredential };
}

export async function ensureStubLearnerViaAdminApi(options: {
  stubUrl: string;
  adminCredential: string;
  learner: StubLearnerSpec;
  fetchImpl?: typeof fetch;
}): Promise<void> {
  const fetchFn = options.fetchImpl ?? fetch;
  const { stubUrl, adminCredential, learner } = options;
  const headers: Record<string, string> = {
    "content-type": "application/json",
    authorization: `Bearer ${adminCredential}`,
    apikey: adminCredential,
  };

  const getRes = await fetchFn(`${stubUrl}/auth/v1/admin/users/${encodeURIComponent(learner.id)}`, {
    method: "GET",
    headers,
  });

  if (getRes.status === 200) {
    return;
  }

  if (getRes.status !== 404) {
    const body = await getRes.text().catch(() => "");
    throw new Error(
      `[final-e2e] Stub admin GET user ${learner.id} failed (${getRes.status}): ${body}`,
    );
  }

  const createRes = await fetchFn(`${stubUrl}/auth/v1/admin/users`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      id: learner.id,
      email: learner.email,
      password: learner.password,
      email_confirm: true,
      user_metadata: { display_name: learner.displayName },
    }),
  });

  if (!createRes.ok) {
    const body = await createRes.text().catch(() => "");
    throw new Error(
      `[final-e2e] Stub admin POST user ${learner.email} failed (${createRes.status}): ${body}`,
    );
  }
}

export default async function globalSetupFinal(): Promise<void> {
  const { stubUrl, adminCredential } = assertFinalLocalEnv(process.env);

  const jwksRes = await fetch(`${stubUrl}/auth/v1/.well-known/jwks.json`, {
    method: "GET",
  });
  if (!jwksRes.ok) {
    throw new Error(
      `[final-e2e] Identity stub JWKS unreachable at ${stubUrl} (status ${jwksRes.status}).`,
    );
  }
  const stubHeader = jwksRes.headers.get("x-kpss-identity");
  if (stubHeader !== "LOCAL_IDENTITY_STUB") {
    throw new Error(
      `[final-e2e] Refusing target at ${stubUrl}: expected x-kpss-identity=LOCAL_IDENTITY_STUB, got "${stubHeader ?? "none"}".`,
    );
  }

  for (const learner of FINAL_STUB_LEARNERS) {
    await ensureStubLearnerViaAdminApi({
      stubUrl,
      adminCredential,
      learner,
    });
  }
}

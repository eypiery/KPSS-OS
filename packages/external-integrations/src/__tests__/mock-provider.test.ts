/**
 * W11-I — provider adapter port + MockProvider: a full local OAuth round trip (state + PKCE S256 → consent → code
 * exchange) and a local webhook delivery, with no network. PKCE, redirect and one-time-code checks fail closed.
 */

import { describe, expect, it } from "vitest";
import { MOCK_PROVIDER_AUTHORIZE_URL, MockProvider } from "../mock-provider.js";
import { InMemoryOAuthStateStore, OAuthStateService } from "../oauth-state.js";
import type { ProviderAdapter } from "../provider-adapter.js";
import { InMemoryReplayNonceStore, computeWebhookSignature } from "../webhook-verifier.js";

const USER = "11111111-aaaa-4000-8000-000000000001";
const REDIRECT = "https://app.example/integrations/mock/callback";
const SECRET = "whsec_w11i_mock_provider_secret_01";

function setup() {
  const now = () => Date.UTC(2026, 10, 20, 12, 0, 0);
  const provider = new MockProvider({ webhookSecret: SECRET, nonceStore: new InMemoryReplayNonceStore(now), now });
  const port: ProviderAdapter = provider;
  const states = new OAuthStateService({ store: new InMemoryOAuthStateStore(), now });
  return { provider, port, states, now };
}

describe("W11-I MockProvider", () => {
  it("completes a local OAuth round trip with state + PKCE", async () => {
    const { provider, port, states } = setup();
    const begun = await states.begin({ userId: USER, provider: port.providerId, redirectUri: REDIRECT });
    const authUrl = port.buildAuthorizationUrl({
      state: begun.state,
      codeChallenge: begun.codeChallenge,
      codeChallengeMethod: "S256",
      redirectUri: REDIRECT,
      scopes: ["read", "calendar"],
    });
    expect(authUrl.startsWith(MOCK_PROVIDER_AUTHORIZE_URL)).toBe(true);
    expect(new URL(authUrl).searchParams.get("code_challenge")).toBe(begun.codeChallenge);

    const { code, state } = provider.simulateConsent(authUrl);
    const completed = await states.complete({ state, userId: USER, provider: port.providerId });
    expect(completed.ok).toBe(true);
    if (!completed.ok) return;
    const exchanged = await port.exchangeCode({ code, codeVerifier: completed.codeVerifier, redirectUri: REDIRECT });
    expect(exchanged.ok).toBe(true);
    if (exchanged.ok) {
      expect(exchanged.tokens.accessToken.startsWith("mock-access-")).toBe(true);
      expect(exchanged.tokens.scopes).toEqual(["read", "calendar"]);
    }
    // One-time code.
    expect(await port.exchangeCode({ code, codeVerifier: completed.codeVerifier, redirectUri: REDIRECT })).toEqual({
      ok: false,
      reason: "INVALID_GRANT",
    });
  });

  it("rejects a wrong PKCE verifier and a wrong redirect URI", async () => {
    const { provider, port, states } = setup();
    const begun = await states.begin({ userId: USER, provider: port.providerId });
    const authUrl = port.buildAuthorizationUrl({
      state: begun.state,
      codeChallenge: begun.codeChallenge,
      codeChallengeMethod: "S256",
      redirectUri: REDIRECT,
      scopes: [],
    });
    const first = provider.simulateConsent(authUrl);
    expect(await port.exchangeCode({ code: first.code, codeVerifier: `${begun.codeVerifier}x`, redirectUri: REDIRECT })).toEqual({
      ok: false,
      reason: "PKCE_MISMATCH",
    });
    const second = provider.simulateConsent(authUrl);
    expect(await port.exchangeCode({ code: second.code, codeVerifier: begun.codeVerifier, redirectUri: "https://evil.example/cb" })).toEqual({
      ok: false,
      reason: "REDIRECT_MISMATCH",
    });
  });

  it("verifies a local webhook delivery through the real verifier", async () => {
    const { port, now } = setup();
    const ts = String(Math.floor(now() / 1000));
    const body = JSON.stringify({ event: "token.revoked" });
    const nonce = "mock-nonce-000001";
    const req = { rawBody: body, timestamp: ts, nonce, signature: computeWebhookSignature(SECRET, ts, nonce, body) };
    expect(await port.verifyWebhook(req)).toEqual({ ok: true });
    expect(await port.verifyWebhook(req)).toEqual({ ok: false, reason: "REPLAYED_NONCE" });
  });
});

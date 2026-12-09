/**
 * @fileoverview In-process mock provider (W11-I, WAVE11 §4). No network, no real credentials.
 *
 * `simulateConsent` plays the provider's consent screen: it records the PKCE challenge for a one-time code bound to
 * the redirect URI. `exchangeCode` accepts that code once, only with the matching code verifier (S256) and redirect
 * URI, and returns clearly fake tokens. Webhooks are verified with the real `WebhookVerifier`.
 */

import { randomBytes } from "node:crypto";
import { pkceS256Challenge } from "./oauth-state.js";
import type {
  AuthorizationUrlInput,
  CodeExchangeInput,
  CodeExchangeResult,
  ProviderAdapter,
} from "./provider-adapter.js";
import { WebhookVerifier, type ReplayNonceStore, type WebhookRequest, type WebhookVerificationResult } from "./webhook-verifier.js";

export const MOCK_PROVIDER_AUTHORIZE_URL = "https://mock-provider.invalid/oauth/authorize";

export interface MockProviderOptions {
  providerId?: string;
  clientId?: string;
  webhookSecret: string | Buffer;
  nonceStore: ReplayNonceStore;
  webhookToleranceSeconds?: number;
  now?: () => number;
}

interface PendingGrant {
  readonly codeChallenge: string;
  readonly redirectUri: string;
  readonly scopes: readonly string[];
}

export class MockProvider implements ProviderAdapter {
  readonly providerId: string;
  private readonly clientId: string;
  private readonly grants = new Map<string, PendingGrant>();
  private readonly verifier: WebhookVerifier;

  constructor(options: MockProviderOptions) {
    this.providerId = options.providerId ?? "mock";
    this.clientId = options.clientId ?? "mock-client";
    this.verifier = new WebhookVerifier({
      provider: this.providerId,
      secret: options.webhookSecret,
      toleranceSeconds: options.webhookToleranceSeconds,
      nonceStore: options.nonceStore,
      now: options.now,
    });
  }

  buildAuthorizationUrl(input: AuthorizationUrlInput): string {
    const url = new URL(MOCK_PROVIDER_AUTHORIZE_URL);
    url.searchParams.set("response_type", "code");
    url.searchParams.set("client_id", this.clientId);
    url.searchParams.set("redirect_uri", input.redirectUri);
    url.searchParams.set("scope", input.scopes.join(" "));
    url.searchParams.set("state", input.state);
    url.searchParams.set("code_challenge", input.codeChallenge);
    url.searchParams.set("code_challenge_method", input.codeChallengeMethod);
    return url.toString();
  }

  /** Test helper: the user approves the request described by `authorizationUrl`; returns the one-time code. */
  simulateConsent(authorizationUrl: string): { code: string; state: string } {
    const url = new URL(authorizationUrl);
    const challenge = url.searchParams.get("code_challenge");
    const method = url.searchParams.get("code_challenge_method");
    const redirectUri = url.searchParams.get("redirect_uri");
    const state = url.searchParams.get("state");
    if (!challenge || method !== "S256" || !redirectUri || !state) throw new Error("invalid authorization request");
    const code = `mock-code-${randomBytes(16).toString("base64url")}`;
    this.grants.set(code, { codeChallenge: challenge, redirectUri, scopes: (url.searchParams.get("scope") ?? "").split(" ").filter(Boolean) });
    return { code, state };
  }

  async exchangeCode(input: CodeExchangeInput): Promise<CodeExchangeResult> {
    const grant = this.grants.get(input.code);
    this.grants.delete(input.code); // one-time code, consumed on any attempt
    if (!grant) return { ok: false, reason: "INVALID_GRANT" };
    if (grant.redirectUri !== input.redirectUri) return { ok: false, reason: "REDIRECT_MISMATCH" };
    if (pkceS256Challenge(input.codeVerifier) !== grant.codeChallenge) return { ok: false, reason: "PKCE_MISMATCH" };
    return {
      ok: true,
      tokens: {
        accessToken: `mock-access-${randomBytes(16).toString("base64url")}`,
        refreshToken: `mock-refresh-${randomBytes(16).toString("base64url")}`,
        tokenType: "Bearer",
        expiresInSeconds: 3600,
        scopes: grant.scopes,
      },
    };
  }

  verifyWebhook(request: WebhookRequest): Promise<WebhookVerificationResult> {
    return this.verifier.verify(request);
  }
}

/**
 * @fileoverview Provider-neutral adapter port (W11-I, WAVE11 §4).
 *
 * Every external provider (OAuth + webhooks) sits behind this port. Wave 11 ships only `MockProvider`; real
 * providers, their credentials and a reachable callback endpoint are the deferred gate
 * `W11-EXT-OAUTH-WEBHOOK-LIVE`. Nothing in the repository consumes this port yet (no runtime consumer).
 */

import type { WebhookRequest, WebhookVerificationResult } from "./webhook-verifier.js";

export interface AuthorizationUrlInput {
  readonly state: string;
  readonly codeChallenge: string;
  readonly codeChallengeMethod: "S256";
  readonly redirectUri: string;
  readonly scopes: readonly string[];
}

export interface CodeExchangeInput {
  readonly code: string;
  readonly codeVerifier: string;
  readonly redirectUri: string;
}

export interface ProviderTokenSet {
  readonly accessToken: string;
  readonly refreshToken?: string;
  readonly tokenType: "Bearer";
  readonly expiresInSeconds: number;
  readonly scopes: readonly string[];
}

export type CodeExchangeResult =
  | { ok: true; tokens: ProviderTokenSet }
  | { ok: false; reason: "INVALID_GRANT" | "PKCE_MISMATCH" | "REDIRECT_MISMATCH" };

export interface ProviderAdapter {
  readonly providerId: string;
  buildAuthorizationUrl(input: AuthorizationUrlInput): string;
  exchangeCode(input: CodeExchangeInput): Promise<CodeExchangeResult>;
  verifyWebhook(request: WebhookRequest): Promise<WebhookVerificationResult>;
}

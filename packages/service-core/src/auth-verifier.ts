/**
 * @fileoverview JWT Token verification adapter against centralized identity authority (Supabase Auth).
 * Security Invariant: NEVER trust unverified client-provided user IDs.
 */

import type { TokenVerifier, TokenVerificationResult, AuthUserClaims } from "@kpss/contracts";

export interface SupabaseTokenVerifierConfig {
  supabaseUrl?: string;
  supabaseAnonKey?: string;
}

/**
 * Token verifier implementation for services communicating with Supabase Auth.
 */
export class SupabaseTokenVerifier implements TokenVerifier {
  private readonly supabaseUrl?: string;
  private readonly supabaseAnonKey?: string;

  constructor(config?: SupabaseTokenVerifierConfig) {
    this.supabaseUrl = config?.supabaseUrl;
    this.supabaseAnonKey = config?.supabaseAnonKey;
  }

  public async verifyToken(token: string): Promise<TokenVerificationResult> {
    if (!token || typeof token !== "string" || token.trim().length === 0) {
      return { valid: false, error: "Empty or invalid token format" };
    }

    if (!this.supabaseUrl || !this.supabaseAnonKey) {
      return {
        valid: false,
        error: "Supabase authentication client not configured on this service instance",
      };
    }

    try {
      // Calls Supabase Auth getUser endpoint with Bearer token
      const res = await fetch(`${this.supabaseUrl}/auth/v1/user`, {
        method: "GET",
        headers: {
          Authorization: `Bearer ${token}`,
          apikey: this.supabaseAnonKey,
        },
      });

      if (!res.ok) {
        return {
          valid: false,
          error: `Token verification failed with status ${res.status}`,
        };
      }

      const userData = (await res.json()) as {
        id: string;
        email?: string;
        role?: string;
        app_metadata?: Record<string, unknown>;
        user_metadata?: Record<string, unknown>;
      };

      if (!userData || !userData.id) {
        return {
          valid: false,
          error: "Token verification did not yield a valid user identity",
        };
      }

      const claims: AuthUserClaims = {
        sub: userData.id,
        email: userData.email ?? null,
        role: userData.role ?? "authenticated",
        app_metadata: userData.app_metadata,
        user_metadata: userData.user_metadata,
      };

      return {
        valid: true,
        claims,
      };
    } catch (err) {
      return {
        valid: false,
        error: err instanceof Error ? err.message : "Internal token verification error",
      };
    }
  }
}

/**
 * In-memory test token verifier for deterministic offline testing.
 */
export class TestTokenVerifier implements TokenVerifier {
  private readonly mockTokens: Map<string, AuthUserClaims> = new Map();

  public registerMockToken(token: string, claims: AuthUserClaims): void {
    this.mockTokens.set(token, claims);
  }

  public async verifyToken(token: string): Promise<TokenVerificationResult> {
    const claims = this.mockTokens.get(token);
    if (claims) {
      return { valid: true, claims };
    }
    return { valid: false, error: "Invalid mock token" };
  }
}

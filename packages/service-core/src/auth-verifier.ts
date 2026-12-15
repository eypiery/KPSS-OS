/**
 * @fileoverview Cryptographic JWT Token verification against centralized identity authority (Supabase Auth).
 * Implements JWKS caching, asymmetric signature validation (ES256/RS256), issuer & expiry validation,
 * and fail-closed security.
 * Security Invariant: NEVER trust unverified client-provided user IDs.
 */

import {
  type TokenVerifier,
  type TokenVerificationResult,
  type AuthUserClaims,
} from "@kpss/contracts";
import {
  createRemoteJWKSet,
  createLocalJWKSet,
  jwtVerify,
  type JWTVerifyGetKey,
  type JSONWebKeySet,
} from "jose";

export interface SupabaseTokenVerifierConfig {
  supabaseUrl?: string;
  supabaseAnonKey?: string;
  expectedIssuer?: string;
  expectedAudience?: string;
  jwksUrl?: string;
  localJwks?: JSONWebKeySet;
  algorithms?: string[];
  clockToleranceSec?: number;
}

/**
 * Token verifier implementation for services communicating with Supabase Auth.
 */
export class SupabaseTokenVerifier implements TokenVerifier {
  private readonly supabaseUrl?: string;
  private readonly supabaseAnonKey?: string;
  private readonly expectedIssuer?: string;
  private readonly expectedAudience: string;
  private readonly algorithms: string[];
  private readonly clockToleranceSec: number;
  private readonly jwksGetter?: JWTVerifyGetKey;

  constructor(config?: SupabaseTokenVerifierConfig) {
    this.supabaseUrl = config?.supabaseUrl?.replace(/\/+$/, "");
    this.supabaseAnonKey = config?.supabaseAnonKey;
    this.expectedAudience = config?.expectedAudience ?? "authenticated";
    this.algorithms = config?.algorithms ?? ["ES256", "RS256", "HS256"];
    this.clockToleranceSec = config?.clockToleranceSec ?? 5;

    const envIssuer = process.env.SUPABASE_EXPECTED_ISSUER?.trim() || undefined;
    if (this.supabaseUrl) {
      this.expectedIssuer = config?.expectedIssuer ?? envIssuer ?? `${this.supabaseUrl}/auth/v1`;
    } else {
      this.expectedIssuer = config?.expectedIssuer ?? envIssuer;
    }

    if (config?.localJwks) {
      this.jwksGetter = createLocalJWKSet(config.localJwks);
    } else if (this.supabaseUrl) {
      const jwksEndpoint = config?.jwksUrl ?? `${this.supabaseUrl}/auth/v1/.well-known/jwks.json`;
      try {
        this.jwksGetter = createRemoteJWKSet(new URL(jwksEndpoint), {
          cooldownDuration: 30_000,
          timeoutDuration: 5_000,
        });
      } catch {
        this.jwksGetter = undefined;
      }
    }
  }

  public async verifyToken(token: string): Promise<TokenVerificationResult> {
    if (!token || typeof token !== "string") {
      return { valid: false, error: "Empty or invalid token format" };
    }

    const trimmedToken = token.trim();
    if (trimmedToken.length === 0) {
      return { valid: false, error: "Empty or invalid token format" };
    }

    const parts = trimmedToken.split(".");
    if (parts.length !== 3) {
      return { valid: false, error: "Malformed JWT compact serialization" };
    }

    // Path 1: Cryptographic JWKS local verification with key caching
    if (this.jwksGetter) {
      try {
        const verifyOptions: Parameters<typeof jwtVerify>[2] = {
          algorithms: this.algorithms,
          clockTolerance: this.clockToleranceSec,
          audience: this.expectedAudience,
        };

        if (this.expectedIssuer) {
          verifyOptions.issuer = this.expectedIssuer;
        }

        const { payload } = await jwtVerify(trimmedToken, this.jwksGetter, verifyOptions);

        if (!payload.sub || typeof payload.sub !== "string" || payload.sub.trim().length === 0) {
          return { valid: false, error: "Token payload missing required 'sub' claim" };
        }

        const claims: AuthUserClaims = {
          sub: payload.sub,
          email: typeof payload.email === "string" ? payload.email : null,
          role: typeof payload.role === "string" ? payload.role : "authenticated",
          aud: typeof payload.aud === "string" ? payload.aud : undefined,
          exp: typeof payload.exp === "number" ? payload.exp : undefined,
          app_metadata: (payload.app_metadata as Record<string, unknown>) ?? undefined,
          user_metadata: (payload.user_metadata as Record<string, unknown>) ?? undefined,
        };

        return {
          valid: true,
          claims,
        };
      } catch (jwksErr) {
        const errMsg = jwksErr instanceof Error ? jwksErr.message : String(jwksErr);
        
        // If server-side fallback is not configured, or if this is a definitive token rejection, return failure
        if (!this.supabaseUrl || !this.supabaseAnonKey || !(errMsg.includes("fetch") || errMsg.includes("network") || errMsg.includes("timeout"))) {
          return { valid: false, error: `JWT validation failed: ${errMsg}` };
        }
        // Otherwise continue to server-side endpoint fallback
      }
    }

    // Path 2: Supabase Auth server-side verification (e.g. for symmetric tokens or network JWKS failover)
    if (this.supabaseUrl && this.supabaseAnonKey) {
      try {
        const res = await fetch(`${this.supabaseUrl}/auth/v1/user`, {
          method: "GET",
          headers: {
            Authorization: `Bearer ${trimmedToken}`,
            apikey: this.supabaseAnonKey,
          },
        });

        if (!res.ok) {
          return {
            valid: false,
            error: `Supabase Auth server rejected token with HTTP ${res.status}`,
          };
        }

        const userData = (await res.json()) as {
          id?: string;
          email?: string;
          role?: string;
          app_metadata?: Record<string, unknown>;
          user_metadata?: Record<string, unknown>;
        };

        if (!userData || !userData.id) {
          return {
            valid: false,
            error: "Token verification did not yield a valid subject identity",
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
          error: err instanceof Error ? err.message : "Supabase Auth server communication failed",
        };
      }
    }

    return {
      valid: false,
      error: "No valid JWKS or Supabase Auth endpoint configured for cryptographic verification",
    };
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

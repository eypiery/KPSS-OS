/**
 * @fileoverview Authentication & authorization contracts across services.
 * Invariant: Centralized identity from Supabase Auth; never trust client userId.
 */

export interface AuthUserClaims {
  /** Subject identifier (UUID of the user) */
  sub: string;
  /** Verified email of the user if present */
  email?: string | null;
  /** Role claim, typically 'authenticated' or 'anon' */
  role?: string;
  /** Audience claim */
  aud?: string;
  /** Session expiration time (epoch seconds) */
  exp?: number;
  /** Application metadata */
  app_metadata?: Record<string, unknown>;
  /** User metadata */
  user_metadata?: Record<string, unknown>;
}

export interface ServiceIdentity {
  serviceId: string;
  role: "service" | "worker" | "gateway";
  permissions: string[];
}

export interface TokenVerificationResult {
  valid: boolean;
  claims?: AuthUserClaims;
  error?: string;
}

export interface TokenVerifier {
  /**
   * Cryptographically verifies a Bearer JWT against the identity authority.
   * Returns verified claims or an error. NEVER trusts unverified client claims.
   */
  verifyToken(token: string): Promise<TokenVerificationResult>;
}

/**
 * Extracts Bearer token string from an Authorization header safely.
 */
export function extractBearerToken(authHeader: string | undefined | null): string | null {
  if (!authHeader || typeof authHeader !== "string") return null;
  const parts = authHeader.trim().split(/\s+/);
  if (parts.length === 2 && parts[0].toLowerCase() === "bearer") {
    return parts[1];
  }
  return null;
}

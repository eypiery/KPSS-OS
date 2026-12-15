import { describe, it, expect, beforeAll, afterEach } from "vitest";
import { SupabaseTokenVerifier, TestTokenVerifier } from "../auth-verifier.js";
import {
  generateKeyPair,
  exportJWK,
  SignJWT,
  type GenerateKeyPairResult,
  type JWK,
  type JSONWebKeySet,
} from "jose";

describe("Service Core: Cryptographic JWT Verification (JWKS & Claims)", () => {
  let keyPair: GenerateKeyPairResult;
  let publicJwk: JWK;
  let localJwks: JSONWebKeySet;
  const testIssuer = "https://phdjqdsylbouexulzbjj.supabase.co/auth/v1";
  const testAudience = "authenticated";

  const originalEnvExpectedIssuer = process.env.SUPABASE_EXPECTED_ISSUER;

  afterEach(() => {
    if (originalEnvExpectedIssuer === undefined) {
      delete process.env.SUPABASE_EXPECTED_ISSUER;
    } else {
      process.env.SUPABASE_EXPECTED_ISSUER = originalEnvExpectedIssuer;
    }
  });

  beforeAll(async () => {
    // Generate an asymmetric ES256 keypair for deterministic local cryptographic testing
    keyPair = await generateKeyPair("ES256");
    publicJwk = await exportJWK(keyPair.publicKey);
    publicJwk.kid = "test-key-id-1";
    publicJwk.alg = "ES256";
    publicJwk.use = "sig";

    localJwks = {
      keys: [publicJwk],
    };
  });

  async function createSignedToken(payload: Record<string, unknown>, options?: {
    expiresIn?: string;
    issuer?: string;
    audience?: string;
    subject?: string;
    keyId?: string;
  }): Promise<string> {
    const builder = new SignJWT(payload)
      .setProtectedHeader({ alg: "ES256", kid: options?.keyId ?? "test-key-id-1" })
      .setIssuedAt();

    if (options?.subject !== undefined) {
      builder.setSubject(options.subject);
    } else {
      builder.setSubject("user-uuid-12345");
    }

    if (options?.issuer !== undefined) {
      builder.setIssuer(options.issuer);
    } else {
      builder.setIssuer(testIssuer);
    }

    if (options?.audience !== undefined) {
      builder.setAudience(options.audience);
    } else {
      builder.setAudience(testAudience);
    }

    if (options?.expiresIn !== undefined) {
      builder.setExpirationTime(options.expiresIn);
    } else {
      builder.setExpirationTime("1h");
    }

    return await builder.sign(keyPair.privateKey);
  }

  it("successfully verifies a valid cryptographic JWT and derives subject identity", async () => {
    const token = await createSignedToken({
      email: "student@kpss-os.test",
      role: "authenticated",
    }, { subject: "user-uuid-777" });

    const verifier = new SupabaseTokenVerifier({
      localJwks,
      expectedIssuer: testIssuer,
      expectedAudience: testAudience,
    });

    const result = await verifier.verifyToken(token);
    expect(result.valid).toBe(true);
    expect(result.claims).toBeDefined();
    expect(result.claims?.sub).toBe("user-uuid-777");
    expect(result.claims?.email).toBe("student@kpss-os.test");
    expect(result.claims?.role).toBe("authenticated");
  });

  it("fails closed on expired token", async () => {
    const expiredToken = await createSignedToken({}, { expiresIn: "-10s" });

    const verifier = new SupabaseTokenVerifier({
      localJwks,
      expectedIssuer: testIssuer,
      expectedAudience: testAudience,
    });

    const result = await verifier.verifyToken(expiredToken);
    expect(result.valid).toBe(false);
    expect(result.claims).toBeUndefined();
    expect(result.error).toMatch(/expired|validation failed/i);
  });

  it("fails closed on tampered token signature", async () => {
    const validToken = await createSignedToken({ email: "student@test.com" });
    const parts = validToken.split(".");
    // Tamper with the payload (middle part)
    const tamperedPayload = Buffer.from(JSON.stringify({ sub: "hacked-user-id" })).toString("base64url");
    const tamperedToken = `${parts[0]}.${tamperedPayload}.${parts[2]}`;

    const verifier = new SupabaseTokenVerifier({
      localJwks,
      expectedIssuer: testIssuer,
      expectedAudience: testAudience,
    });

    const result = await verifier.verifyToken(tamperedToken);
    expect(result.valid).toBe(false);
    expect(result.claims).toBeUndefined();
    expect(result.error).toMatch(/signature|validation failed/i);
  });

  it("fails closed on wrong issuer", async () => {
    const wrongIssuerToken = await createSignedToken({}, {
      issuer: "https://evil-issuer.com/auth/v1",
    });

    const verifier = new SupabaseTokenVerifier({
      localJwks,
      expectedIssuer: testIssuer,
      expectedAudience: testAudience,
    });

    const result = await verifier.verifyToken(wrongIssuerToken);
    expect(result.valid).toBe(false);
    expect(result.claims).toBeUndefined();
    expect(result.error).toMatch(/issuer|validation failed/i);
  });

  it("fails closed on wrong audience", async () => {
    const wrongAudienceToken = await createSignedToken({}, {
      audience: "admin-only",
    });

    const verifier = new SupabaseTokenVerifier({
      localJwks,
      expectedIssuer: testIssuer,
      expectedAudience: testAudience,
    });

    const result = await verifier.verifyToken(wrongAudienceToken);
    expect(result.valid).toBe(false);
    expect(result.claims).toBeUndefined();
    expect(result.error).toMatch(/audience|validation failed/i);
  });

  it("fails closed on missing subject (sub claim)", async () => {
    // Generate token without sub
    const noSubToken = await new SignJWT({ email: "nosub@test.com" })
      .setProtectedHeader({ alg: "ES256", kid: "test-key-id-1" })
      .setIssuer(testIssuer)
      .setAudience(testAudience)
      .setExpirationTime("1h")
      .sign(keyPair.privateKey);

    const verifier = new SupabaseTokenVerifier({
      localJwks,
      expectedIssuer: testIssuer,
      expectedAudience: testAudience,
    });

    const result = await verifier.verifyToken(noSubToken);
    expect(result.valid).toBe(false);
    expect(result.claims).toBeUndefined();
    expect(result.error).toContain("missing required 'sub' claim");
  });

  it("fails closed on token signed by untrusted/different key", async () => {
    const otherKeyPair = await generateKeyPair("ES256");
    const untrustedToken = await new SignJWT({ sub: "user-123" })
      .setProtectedHeader({ alg: "ES256", kid: "unknown-kid" })
      .setIssuer(testIssuer)
      .setAudience(testAudience)
      .setExpirationTime("1h")
      .sign(otherKeyPair.privateKey);

    const verifier = new SupabaseTokenVerifier({
      localJwks,
      expectedIssuer: testIssuer,
      expectedAudience: testAudience,
    });

    const result = await verifier.verifyToken(untrustedToken);
    expect(result.valid).toBe(false);
    expect(result.claims).toBeUndefined();
  });

  it("fails closed on malformed compact JWT format", async () => {
    const verifier = new SupabaseTokenVerifier({
      localJwks,
      expectedIssuer: testIssuer,
    });

    expect((await verifier.verifyToken("not.a.valid.jwt")).valid).toBe(false);
    expect((await verifier.verifyToken("just-a-string")).valid).toBe(false);
    expect((await verifier.verifyToken("")).valid).toBe(false);
  });

  it("uses SUPABASE_EXPECTED_ISSUER env fallback only when config.expectedIssuer is omitted", async () => {
    const envIssuer = "http://127.0.0.1:43101/auth/v1";
    const token = await createSignedToken({}, { issuer: envIssuer });
    const prev = process.env.SUPABASE_EXPECTED_ISSUER;

    try {
      process.env.SUPABASE_EXPECTED_ISSUER = envIssuer;

      const envFallbackVerifier = new SupabaseTokenVerifier({
        localJwks,
        supabaseUrl: "http://host.docker.internal:43101",
        expectedAudience: testAudience,
      });
      const fallbackResult = await envFallbackVerifier.verifyToken(token);
      expect(fallbackResult.valid).toBe(true);
      expect(fallbackResult.claims?.sub).toBe("user-uuid-12345");

      const explicitConfigVerifier = new SupabaseTokenVerifier({
        localJwks,
        supabaseUrl: "http://host.docker.internal:43101",
        expectedIssuer: testIssuer,
        expectedAudience: testAudience,
      });
      const explicitMismatch = await explicitConfigVerifier.verifyToken(token);
      expect(explicitMismatch.valid).toBe(false);
      expect(explicitMismatch.claims).toBeUndefined();

      const explicitToken = await createSignedToken({}, { issuer: testIssuer });
      const explicitMatch = await explicitConfigVerifier.verifyToken(explicitToken);
      expect(explicitMatch.valid).toBe(true);
    } finally {
      if (prev === undefined) {
        delete process.env.SUPABASE_EXPECTED_ISSUER;
      } else {
        process.env.SUPABASE_EXPECTED_ISSUER = prev;
      }
    }
  });

  it("fails closed on mismatching iss when SUPABASE_EXPECTED_ISSUER env fallback is active", async () => {
    const prev = process.env.SUPABASE_EXPECTED_ISSUER;

    try {
      process.env.SUPABASE_EXPECTED_ISSUER = "http://127.0.0.1:43101/auth/v1";

      const verifier = new SupabaseTokenVerifier({
        localJwks,
        supabaseUrl: "http://host.docker.internal:43101",
        expectedAudience: testAudience,
      });

      const mismatchToken = await createSignedToken({}, {
        issuer: "http://host.docker.internal:43101/auth/v1",
      });
      const result = await verifier.verifyToken(mismatchToken);
      expect(result.valid).toBe(false);
      expect(result.claims).toBeUndefined();
      expect(result.error).toMatch(/issuer|validation failed/i);
    } finally {
      if (prev === undefined) {
        delete process.env.SUPABASE_EXPECTED_ISSUER;
      } else {
        process.env.SUPABASE_EXPECTED_ISSUER = prev;
      }
    }
  });
});

describe("Service Core: TestTokenVerifier In-Memory Mock", () => {
  it("authenticates registered tokens and derives sub identity", async () => {
    const verifier = new TestTokenVerifier();
    verifier.registerMockToken("mock-token-abc", {
      sub: "mock-user-999",
      email: "mock@example.com",
    });

    const res = await verifier.verifyToken("mock-token-abc");
    expect(res.valid).toBe(true);
    expect(res.claims?.sub).toBe("mock-user-999");

    const failed = await verifier.verifyToken("unknown-token");
    expect(failed.valid).toBe(false);
  });
});

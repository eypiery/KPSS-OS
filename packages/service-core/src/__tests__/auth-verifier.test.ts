import { describe, it, expect } from "vitest";
import { SupabaseTokenVerifier, TestTokenVerifier } from "../auth-verifier.js";

describe("Service Core: Auth Token Verification & Identity Invariant", () => {
  it("rejects empty or whitespace-only tokens", async () => {
    const verifier = new SupabaseTokenVerifier();
    const result1 = await verifier.verifyToken("");
    expect(result1.valid).toBe(false);
    expect(result1.error).toContain("invalid token format");

    const result2 = await verifier.verifyToken("   ");
    expect(result2.valid).toBe(false);
  });

  it("fails safely if Supabase auth client is not configured", async () => {
    const verifier = new SupabaseTokenVerifier();
    const result = await verifier.verifyToken("some.jwt.token");
    expect(result.valid).toBe(false);
    expect(result.error).toContain("not configured");
  });

  it("TestTokenVerifier correctly validates registered mock claims and derives identity from sub", async () => {
    const testVerifier = new TestTokenVerifier();
    testVerifier.registerMockToken("valid-token-123", {
      sub: "user-uuid-456",
      email: "student@example.com",
      role: "authenticated",
    });

    const success = await testVerifier.verifyToken("valid-token-123");
    expect(success.valid).toBe(true);
    expect(success.claims?.sub).toBe("user-uuid-456");
    expect(success.claims?.email).toBe("student@example.com");

    const failed = await testVerifier.verifyToken("invalid-token-999");
    expect(failed.valid).toBe(false);
    expect(failed.error).toBe("Invalid mock token");
  });
});

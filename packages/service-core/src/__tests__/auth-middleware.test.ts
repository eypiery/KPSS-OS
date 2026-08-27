import { describe, it, expect } from "vitest";
import type { IncomingMessage } from "node:http";
import {
  createAuthMiddleware,
  requireAuthenticatedUser,
} from "../auth-middleware.js";
import { TestTokenVerifier } from "../auth-verifier.js";
import { isServiceError, type AuthUserClaims } from "@kpss/contracts";
import type { RequestContext } from "../http-server.js";

function createMockRequestContext(overrides: Partial<RequestContext> = {}): RequestContext {
  return {
    req: { headers: {} } as unknown as IncomingMessage,
    res: {} as unknown as RequestContext["res"],
    url: new URL("http://localhost/test"),
    pathname: "/test",
    query: {},
    params: {},
    method: "GET",
    requestId: "req-test-1",
    user: null,
    logger: {} as unknown as RequestContext["logger"],
    body: undefined,
    ...overrides,
  };
}

describe("Service Core: Auth Middleware & Identity Primitive", () => {
  it("rejects request without Authorization header (throws 401)", async () => {
    const verifier = new TestTokenVerifier();
    const middleware = createAuthMiddleware(verifier);

    const mockCtx = createMockRequestContext();

    let nextCalled = false;
    try {
      await middleware(mockCtx, async () => {
        nextCalled = true;
      });
      expect.unreachable("Should have thrown 401");
    } catch (err) {
      expect(isServiceError(err)).toBe(true);
      if (isServiceError(err)) {
        expect(err.statusCode).toBe(401);
        expect(err.code).toBe("UNAUTHORIZED");
        expect(err.message).toContain("Missing or malformed Authorization header");
      }
    }
    expect(nextCalled).toBe(false);
  });

  it("rejects request with malformed Authorization header (non-Bearer)", async () => {
    const verifier = new TestTokenVerifier();
    const middleware = createAuthMiddleware(verifier);

    const mockCtx = createMockRequestContext({
      req: { headers: { authorization: "Basic dXNlcjpwYXNz" } } as unknown as IncomingMessage,
      requestId: "req-2",
    });

    await expect(
      middleware(mockCtx, async () => {})
    ).rejects.toThrow(/Missing or malformed Authorization header/);
  });

  it("rejects request with invalid Bearer token (throws 401)", async () => {
    const verifier = new TestTokenVerifier();
    const middleware = createAuthMiddleware(verifier);

    const mockCtx = createMockRequestContext({
      req: { headers: { authorization: "Bearer invalid-token-xyz" } } as unknown as IncomingMessage,
      requestId: "req-3",
    });

    await expect(
      middleware(mockCtx, async () => {})
    ).rejects.toThrow(/Invalid or expired authentication token|Invalid mock token/);
  });

  it("accepts valid Bearer token and assigns ctx.user", async () => {
    const verifier = new TestTokenVerifier();
    verifier.registerMockToken("valid-token-123", {
      sub: "verified-user-sub-888",
      email: "valid@kpss.test",
      role: "authenticated",
    });

    const middleware = createAuthMiddleware(verifier);

    const mockCtx = createMockRequestContext({
      req: { headers: { authorization: "Bearer valid-token-123" } } as unknown as IncomingMessage,
      requestId: "req-4",
    });

    let nextCalled = false;
    await middleware(mockCtx, async () => {
      nextCalled = true;
    });

    expect(nextCalled).toBe(true);
    expect(mockCtx.user).toBeDefined();
    expect(mockCtx.user?.sub).toBe("verified-user-sub-888");

    // requireAuthenticatedUser primitive extracts verified sub as userId
    const userContext = requireAuthenticatedUser(mockCtx);
    expect(userContext.userId).toBe("verified-user-sub-888");
    expect(userContext.claims.email).toBe("valid@kpss.test");
  });

  it("requireAuthenticatedUser throws 401 when ctx.user is absent or lacks sub", () => {
    const mockCtxWithoutUser = createMockRequestContext({
      user: null,
      requestId: "req-no-user",
    });

    expect(() => requireAuthenticatedUser(mockCtxWithoutUser)).toThrow(
      /User authentication required/
    );

    const mockCtxEmptySub = createMockRequestContext({
      user: { sub: "" } as unknown as AuthUserClaims,
      requestId: "req-empty-sub",
    });

    expect(() => requireAuthenticatedUser(mockCtxEmptySub)).toThrow(
      /User authentication required/
    );
  });
});

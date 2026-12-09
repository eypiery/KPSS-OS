/**
 * W11-I — OAuth state + PKCE (WAVE11_EXECUTION_BRIEF §4 "W11-I", test (5)): reuse → rejected, expired → rejected,
 * other user → rejected. Plus provider binding, the S256 challenge (RFC 7636 appendix B vector) and the raw state
 * never being stored.
 */

import { describe, expect, it } from "vitest";
import { InMemoryOAuthStateStore, OAuthStateService, pkceS256Challenge } from "../oauth-state.js";

const USER_A = "11111111-aaaa-4000-8000-000000000001";
const USER_B = "22222222-bbbb-4000-8000-000000000002";

function setup(ttlMs = 60_000) {
  let now = Date.UTC(2026, 10, 20, 12, 0, 0);
  const store = new InMemoryOAuthStateStore();
  const service = new OAuthStateService({ store, ttlMs, now: () => now });
  return {
    service,
    store,
    advance: (ms: number) => {
      now += ms;
    },
  };
}

describe("W11-I (5) OAuth state", () => {
  it("a valid state completes once and returns the PKCE verifier", async () => {
    const { service } = setup();
    const begun = await service.begin({ userId: USER_A, provider: "mock", redirectUri: "https://app.example/cb" });
    expect(begun.codeChallengeMethod).toBe("S256");
    expect(begun.codeVerifier).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(begun.codeChallenge).toBe(pkceS256Challenge(begun.codeVerifier));
    const done = await service.complete({ state: begun.state, userId: USER_A, provider: "mock" });
    expect(done).toEqual({ ok: true, codeVerifier: begun.codeVerifier, redirectUri: "https://app.example/cb" });
  });

  it("reuse → rejected", async () => {
    const { service } = setup();
    const begun = await service.begin({ userId: USER_A, provider: "mock" });
    expect((await service.complete({ state: begun.state, userId: USER_A, provider: "mock" })).ok).toBe(true);
    expect(await service.complete({ state: begun.state, userId: USER_A, provider: "mock" })).toEqual({ ok: false, reason: "UNKNOWN_OR_USED" });
  });

  it("expired → rejected", async () => {
    const { service, advance } = setup(60_000);
    const begun = await service.begin({ userId: USER_A, provider: "mock" });
    advance(60_000);
    expect(await service.complete({ state: begun.state, userId: USER_A, provider: "mock" })).toEqual({ ok: false, reason: "EXPIRED" });
  });

  it("other user → rejected, and the state is burnt (no retry by the rightful user)", async () => {
    const { service } = setup();
    const begun = await service.begin({ userId: USER_A, provider: "mock" });
    expect(await service.complete({ state: begun.state, userId: USER_B, provider: "mock" })).toEqual({ ok: false, reason: "BINDING_MISMATCH" });
    expect(await service.complete({ state: begun.state, userId: USER_A, provider: "mock" })).toEqual({ ok: false, reason: "UNKNOWN_OR_USED" });
  });

  it("other provider → rejected; unknown or empty state → rejected", async () => {
    const { service } = setup();
    const begun = await service.begin({ userId: USER_A, provider: "mock" });
    expect(await service.complete({ state: begun.state, userId: USER_A, provider: "other" })).toEqual({ ok: false, reason: "BINDING_MISMATCH" });
    expect(await service.complete({ state: "never-issued", userId: USER_A, provider: "mock" })).toEqual({ ok: false, reason: "UNKNOWN_OR_USED" });
    expect(await service.complete({ state: "", userId: USER_A, provider: "mock" })).toEqual({ ok: false, reason: "UNKNOWN_OR_USED" });
  });

  it("stores only sha256(state), never the raw state", async () => {
    const { service, store } = setup();
    const begun = await service.begin({ userId: USER_A, provider: "mock" });
    expect(store.size).toBe(1);
    expect(await store.take(begun.state)).toBeNull();
  });

  it("S256 matches the RFC 7636 appendix B test vector", () => {
    expect(pkceS256Challenge("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk")).toBe("E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
  });
});

import { describe, it, expect } from "vitest";
import { withTimeout, InMemoryCircuitBreaker } from "../resilience.js";
import { isServiceError } from "@kpss/contracts";

describe("Service Core: Resilience & Circuit Breaker", () => {
  it("withTimeout resolves when the promise finishes within deadline", async () => {
    const fastPromise = new Promise<string>((res) => setTimeout(() => res("success"), 10));
    const result = await withTimeout(fastPromise, 100, "FastOp");
    expect(result).toBe("success");
  });

  it("withTimeout throws GATEWAY_TIMEOUT (504) when deadline is exceeded", async () => {
    const slowPromise = new Promise<string>((res) => setTimeout(() => res("too slow"), 150));
    try {
      await withTimeout(slowPromise, 20, "SlowOp");
      expect.unreachable("Should have timed out");
    } catch (err) {
      expect(isServiceError(err)).toBe(true);
      if (isServiceError(err)) {
        expect(err.code).toBe("GATEWAY_TIMEOUT");
        expect(err.statusCode).toBe(504);
        expect(err.message).toContain("SlowOp timed out after 20ms");
      }
    }
  });

  it("Circuit Breaker transitions from CLOSED to OPEN after failure threshold", async () => {
    const breaker = new InMemoryCircuitBreaker({
      failureThreshold: 3,
      cooldownMs: 50,
      halfOpenMaxProbes: 1,
    });

    expect(breaker.getState()).toBe("CLOSED");

    // 1st failure
    await expect(breaker.execute(async () => { throw new Error("fail 1"); })).rejects.toThrow();
    expect(breaker.getState()).toBe("CLOSED");

    // 2nd failure
    await expect(breaker.execute(async () => { throw new Error("fail 2"); })).rejects.toThrow();
    expect(breaker.getState()).toBe("CLOSED");

    // 3rd failure -> trips to OPEN
    await expect(breaker.execute(async () => { throw new Error("fail 3"); })).rejects.toThrow();
    expect(breaker.getState()).toBe("OPEN");

    // Next call is blocked immediately without calling target function
    let called = false;
    await expect(
      breaker.execute(async () => {
        called = true;
        return "not called";
      })
    ).rejects.toThrow(/Circuit breaker is OPEN/);
    expect(called).toBe(false);

    // Fallback is executed when circuit is OPEN
    const fallbackResult = await breaker.execute(
      async () => "ignored",
      async () => "fallback-executed"
    );
    expect(fallbackResult).toBe("fallback-executed");
  });

  it("Circuit Breaker transitions to HALF_OPEN after cooldown and resets to CLOSED on probe success", async () => {
    const breaker = new InMemoryCircuitBreaker({
      failureThreshold: 1,
      cooldownMs: 20,
      halfOpenMaxProbes: 1,
    });

    await expect(breaker.execute(async () => { throw new Error("fail"); })).rejects.toThrow();
    expect(breaker.getState()).toBe("OPEN");

    // Wait for cooldown
    await new Promise((r) => setTimeout(r, 30));

    expect(breaker.getState()).toBe("HALF_OPEN");

    // Probe success
    const res = await breaker.execute(async () => "probe-ok");
    expect(res).toBe("probe-ok");
    expect(breaker.getState()).toBe("CLOSED");
  });
});

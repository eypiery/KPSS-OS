/**
 * @fileoverview Resilience utilities: bounded timeouts, circuit breaker, and graceful shutdown.
 */

import {
  ServiceError,
  type CircuitBreakerPolicy,
  type CircuitBreakerState,
  DEFAULT_CIRCUIT_BREAKER_POLICY,
} from "@kpss/contracts";

/**
 * Wraps a promise with an explicit bounded timeout.
 * Rejects with a ServiceError(GATEWAY_TIMEOUT) if timeout expires.
 */
export async function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  operationName = "Operation"
): Promise<T> {
  let timer: NodeJS.Timeout | undefined;

  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(
        new ServiceError({
          code: "GATEWAY_TIMEOUT",
          message: `${operationName} timed out after ${timeoutMs}ms`,
          statusCode: 504,
          isOperational: true,
        })
      );
    }, timeoutMs);
  });

  try {
    return await Promise.race([promise, timeoutPromise]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export class InMemoryCircuitBreaker {
  private state: CircuitBreakerState = "CLOSED";
  private consecutiveFailures = 0;
  private lastStateChangeTimestamp = Date.now();
  private successfulHalfOpenProbes = 0;
  private readonly policy: CircuitBreakerPolicy;

  constructor(policy?: Partial<CircuitBreakerPolicy>) {
    this.policy = {
      ...DEFAULT_CIRCUIT_BREAKER_POLICY,
      ...policy,
    };
  }

  public getState(): CircuitBreakerState {
    if (this.state === "OPEN") {
      const now = Date.now();
      if (now - this.lastStateChangeTimestamp >= this.policy.cooldownMs) {
        this.transitionTo("HALF_OPEN");
      }
    }
    return this.state;
  }

  private transitionTo(newState: CircuitBreakerState): void {
    this.state = newState;
    this.lastStateChangeTimestamp = Date.now();
    if (newState === "HALF_OPEN") {
      this.successfulHalfOpenProbes = 0;
    } else if (newState === "CLOSED") {
      this.consecutiveFailures = 0;
      this.successfulHalfOpenProbes = 0;
    }
  }

  public async execute<T>(fn: () => Promise<T>, fallback?: () => Promise<T>): Promise<T> {
    const currentState = this.getState();

    if (currentState === "OPEN") {
      if (fallback) {
        return fallback();
      }
      throw new ServiceError({
        code: "SERVICE_UNAVAILABLE",
        message: "Circuit breaker is OPEN. Service unavailable.",
        statusCode: 503,
      });
    }

    try {
      const result = await fn();
      this.onSuccess();
      return result;
    } catch (err) {
      this.onFailure();
      if (fallback) {
        return fallback();
      }
      throw err;
    }
  }

  private onSuccess(): void {
    if (this.state === "HALF_OPEN") {
      this.successfulHalfOpenProbes += 1;
      if (this.successfulHalfOpenProbes >= this.policy.halfOpenMaxProbes) {
        this.transitionTo("CLOSED");
      }
    } else if (this.state === "CLOSED") {
      this.consecutiveFailures = 0;
    }
  }

  private onFailure(): void {
    if (this.state === "HALF_OPEN") {
      this.transitionTo("OPEN");
    } else if (this.state === "CLOSED") {
      this.consecutiveFailures += 1;
      if (this.consecutiveFailures >= this.policy.failureThreshold) {
        this.transitionTo("OPEN");
      }
    }
  }
}

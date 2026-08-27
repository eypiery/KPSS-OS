/**
 * @fileoverview Resilience policies and interfaces (Timeouts, Circuit Breakers, Retries).
 */

export interface TimeoutPolicy {
  /** Default timeout for general requests in milliseconds */
  defaultMs: number;
  /** Fast interactive synchronous calls between services */
  interactiveMs: number;
  /** AI streaming or inference timeout */
  aiStreamMs: number;
  /** Asynchronous background worker job timeout */
  workerMs: number;
}

export const DEFAULT_TIMEOUT_POLICY: TimeoutPolicy = {
  defaultMs: 5000,
  interactiveMs: 2000,
  aiStreamMs: 15000,
  workerMs: 30000,
};

export type CircuitBreakerState = "CLOSED" | "OPEN" | "HALF_OPEN";

export interface CircuitBreakerPolicy {
  /** Number of consecutive failures to open the circuit */
  failureThreshold: number;
  /** Time to wait in milliseconds before trying a probe call */
  cooldownMs: number;
  /** Number of successful probe calls in HALF_OPEN to close the circuit */
  halfOpenMaxProbes: number;
}

export const DEFAULT_CIRCUIT_BREAKER_POLICY: CircuitBreakerPolicy = {
  failureThreshold: 5,
  cooldownMs: 10000,
  halfOpenMaxProbes: 2,
};

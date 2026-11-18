/**
 * @fileoverview W11-N — the channel adapter port (D-W11-14). v1 has the two mock adapters only; real channels and
 * vendors are TBD (§FTA48) and deferred (`W11-EXT-NOTIFICATION-PROVIDERS`).
 *
 * Contract: `send` resolves when the channel accepted the message and throws on failure. The SAME idempotency key
 * (`<record_id>:<channel>`) is passed on every attempt of one delivery, so a provider that dedupes on it never
 * delivers twice even when a crash replays an attempt (the queue is at-least-once, §J7).
 */

import type { ChannelMessage, NotificationChannel } from "../domain/types.js";

export interface ChannelSendResult {
  /** Provider-side message id (mock: a deterministic value). */
  providerMessageId: string;
}

export interface ChannelAdapter {
  readonly channel: NotificationChannel;
  send(idempotencyKey: string, message: ChannelMessage): Promise<ChannelSendResult>;
}

/**
 * Injectable failure mode of a mock adapter:
 * - `"never"`: every send succeeds;
 * - `"always"`: every send throws;
 * - `{ failFirst: n }`: the first n calls throw, later calls succeed;
 * - a predicate: throw when it returns true for (idempotencyKey, message, callIndex).
 */
export type MockFailureMode =
  | "never"
  | "always"
  | { failFirst: number }
  | ((idempotencyKey: string, message: ChannelMessage, callIndex: number) => boolean);

export interface MockChannelCall {
  idempotencyKey: string;
  message: ChannelMessage;
  outcome: "accepted" | "failed";
}

export class MockChannelFailure extends Error {
  constructor(channel: NotificationChannel, callIndex: number) {
    super(`${channel} mock failure (injected) on call ${callIndex}`);
    this.name = "MockChannelFailure";
  }
}

/**
 * A provider-free in-process channel: it records every call and never opens a socket. Accepted messages are kept per
 * idempotency key (a repeated key is acknowledged without a second "delivery", like a deduping provider).
 */
export class MockChannelAdapter implements ChannelAdapter {
  readonly calls: MockChannelCall[] = [];
  private readonly delivered = new Map<string, ChannelMessage>();
  private failureMode: MockFailureMode;

  constructor(readonly channel: NotificationChannel, failureMode: MockFailureMode = "never") {
    this.failureMode = failureMode;
  }

  setFailureMode(mode: MockFailureMode): void {
    this.failureMode = mode;
  }

  /** Distinct idempotency keys accepted so far (what a deduping provider would have delivered). */
  deliveredKeys(): string[] {
    return [...this.delivered.keys()];
  }

  async send(idempotencyKey: string, message: ChannelMessage): Promise<ChannelSendResult> {
    const callIndex = this.calls.length;
    if (this.shouldFail(idempotencyKey, message, callIndex)) {
      this.calls.push({ idempotencyKey, message, outcome: "failed" });
      throw new MockChannelFailure(this.channel, callIndex);
    }
    this.calls.push({ idempotencyKey, message, outcome: "accepted" });
    if (!this.delivered.has(idempotencyKey)) this.delivered.set(idempotencyKey, message);
    return { providerMessageId: `${this.channel}:${idempotencyKey}` };
  }

  private shouldFail(idempotencyKey: string, message: ChannelMessage, callIndex: number): boolean {
    const mode = this.failureMode;
    if (mode === "never") return false;
    if (mode === "always") return true;
    if (typeof mode === "function") return mode(idempotencyKey, message, callIndex);
    return callIndex < mode.failFirst;
  }
}

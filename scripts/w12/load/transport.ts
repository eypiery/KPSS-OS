/**
 * @fileoverview W12-L transport abstraction: Node 24 built-in global `WebSocket` client + deterministic in-memory
 * protocol adapter (WAVE12_EXECUTION_BRIEF §2 D-W12-11, §4 "W12-L").
 *
 * Zero external npm dependencies (`ws` is never used).
 */

import { randomUUID } from "node:crypto";
import {
  REALTIME_GAME_MAX_MESSAGE_BYTES,
  type RealtimeGameClientMessage,
  type RealtimeGameQuestionItem,
  type RealtimeGameServerMessage,
} from "../../../packages/contracts/src/realtime-game-protocol.js";

const FORBIDDEN_QUERY_PARAM_RE = /^(token|access_token|auth|authorization|bearer|jwt|session_token|id_token)$/i;

/**
 * Validates a realtime-game WebSocket endpoint URL (§RT14):
 *  - must use `ws:` or `wss:`
 *  - must NOT embed userinfo (`user:pass@`)
 *  - must NOT carry a bearer/token parameter in its query string
 */
export function assertSafeWebSocketUrl(rawUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch (err) {
    throw new Error(`Invalid WebSocket URL: ${(err as Error).message}`);
  }
  if (parsed.protocol !== "ws:" && parsed.protocol !== "wss:") {
    throw new Error(`WebSocket URL must use ws: or wss: protocol, got ${parsed.protocol}`);
  }
  if (parsed.username !== "" || parsed.password !== "") {
    throw new Error("WebSocket URL must not embed credentials in userinfo");
  }
  for (const [key] of parsed.searchParams.entries()) {
    if (FORBIDDEN_QUERY_PARAM_RE.test(key)) {
      throw new Error(`WebSocket URL must not carry token parameter "${key}" in query string (§RT14)`);
    }
  }
  return parsed;
}

export interface RealtimeClientConnection {
  send(message: RealtimeGameClientMessage): void;
  nextMessage(timeoutMs?: number): Promise<RealtimeGameServerMessage>;
  close(): Promise<void>;
}

export interface RealtimeLoadTransport {
  readonly kind: "websocket" | "in-memory";
  connect(url: string): Promise<RealtimeClientConnection>;
  /** Optional node control hook (supported by in-memory engine for drain/cap scenarios). */
  beginDrain?(): void;
  getStateSnapshot?(): { activeSessions: number; draining: boolean; completedCount: number };
}

export interface WebSocketTransportOptions {
  connectTimeoutMs?: number;
}

/**
 * Node 24 built-in global `WebSocket` adapter. Refuses any URL carrying a token in the query string (§RT14).
 */
export function createWebSocketTransport(options: WebSocketTransportOptions = {}): RealtimeLoadTransport {
  const connectTimeoutMs = options.connectTimeoutMs ?? 5000;
  const WebSocketCtor = globalThis.WebSocket;
  if (typeof WebSocketCtor !== "function") {
    throw new Error("Node 24 global WebSocket client is unavailable in this runtime");
  }

  return {
    kind: "websocket",
    async connect(rawUrl: string): Promise<RealtimeClientConnection> {
      const safeUrl = assertSafeWebSocketUrl(rawUrl);
      const ws = new WebSocketCtor(safeUrl.toString());

      const queue: RealtimeGameServerMessage[] = [];
      const waiters: Array<{
        resolve: (msg: RealtimeGameServerMessage) => void;
        reject: (err: Error) => void;
        timer: ReturnType<typeof setTimeout>;
      }> = [];
      let closedError: Error | null = null;

      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => {
          reject(new Error(`WebSocket connect timeout after ${connectTimeoutMs}ms`));
        }, connectTimeoutMs);

        ws.addEventListener("open", () => {
          clearTimeout(timer);
          resolve();
        });
        ws.addEventListener("error", () => {
          clearTimeout(timer);
          reject(new Error(`WebSocket connection error to ${safeUrl.origin}${safeUrl.pathname}`));
        });
      });

      ws.addEventListener("message", (event) => {
        const raw = typeof event.data === "string" ? event.data : String(event.data);
        if (Buffer.byteLength(raw, "utf8") > REALTIME_GAME_MAX_MESSAGE_BYTES) {
          const err = new Error(`Received frame exceeding REALTIME_GAME_MAX_MESSAGE_BYTES (${REALTIME_GAME_MAX_MESSAGE_BYTES})`);
          closedError = err;
          while (waiters.length > 0) {
            const w = waiters.shift()!;
            clearTimeout(w.timer);
            w.reject(err);
          }
          ws.close();
          return;
        }
        let parsed: RealtimeGameServerMessage;
        try {
          parsed = JSON.parse(raw) as RealtimeGameServerMessage;
        } catch (err) {
          const parseErr = new Error(`Malformed server JSON frame: ${(err as Error).message}`);
          closedError = parseErr;
          while (waiters.length > 0) {
            const w = waiters.shift()!;
            clearTimeout(w.timer);
            w.reject(parseErr);
          }
          return;
        }
        const waiter = waiters.shift();
        if (waiter) {
          clearTimeout(waiter.timer);
          waiter.resolve(parsed);
        } else {
          queue.push(parsed);
        }
      });

      ws.addEventListener("close", () => {
        closedError = closedError ?? new Error("WebSocket closed before expected message");
        while (waiters.length > 0) {
          const w = waiters.shift()!;
          clearTimeout(w.timer);
          w.reject(closedError);
        }
      });

      return {
        send(message: RealtimeGameClientMessage): void {
          const encoded = JSON.stringify(message);
          if (Buffer.byteLength(encoded, "utf8") > REALTIME_GAME_MAX_MESSAGE_BYTES) {
            throw new Error(`Outgoing message exceeds REALTIME_GAME_MAX_MESSAGE_BYTES (${REALTIME_GAME_MAX_MESSAGE_BYTES})`);
          }
          ws.send(encoded);
        },
        nextMessage(timeoutMs = 5000): Promise<RealtimeGameServerMessage> {
          if (queue.length > 0) {
            return Promise.resolve(queue.shift()!);
          }
          if (closedError) {
            return Promise.reject(closedError);
          }
          return new Promise<RealtimeGameServerMessage>((resolve, reject) => {
            const timer = setTimeout(() => {
              const idx = waiters.findIndex((w) => w.resolve === resolve);
              if (idx >= 0) waiters.splice(idx, 1);
              reject(new Error(`Timed out waiting for WebSocket server message after ${timeoutMs}ms`));
            }, timeoutMs);
            waiters.push({ resolve, reject, timer });
          });
        },
        async close(): Promise<void> {
          if (ws.readyState === WebSocketCtor.CLOSED || ws.readyState === WebSocketCtor.CLOSING) return;
          await new Promise<void>((resolve) => {
            ws.addEventListener("close", () => resolve(), { once: true });
            ws.close();
          });
        },
      };
    },
  };
}

/**
 * Pure session-step port compatible with W12-S's model (`step(state, input, now)`).
 */
export interface InMemoryModelAdapter {
  onClientMessage(
    connectionId: string,
    message: RealtimeGameClientMessage,
  ): RealtimeGameServerMessage[];
  onDisconnect?(connectionId: string): void;
  beginDrain?(): void;
  getStateSnapshot?(): { activeSessions: number; draining: boolean; completedCount: number };
}

export interface InMemoryTransportOptions {
  perNodeCap?: number;
  itemsPerSession?: number;
  answerDelayMs?: number;
  finalizeDelayMs?: number;
  /** Optional external W12-S model adapter; when omitted, uses the built-in deterministic protocol engine. */
  modelAdapter?: InMemoryModelAdapter;
}

interface InternalSession {
  sessionId: string;
  itemIds: string[];
  nextIndex: number;
  combo: number;
}

function buildSyntheticItems(count: number): RealtimeGameQuestionItem[] {
  return Array.from({ length: count }, (_, idx) => ({
    itemId: `load-item-${idx + 1}`,
    questionId: `q-load-${idx + 1}`,
    subjectSlug: "tarih",
    subjectLabel: "Tarih",
    topicSlug: "tbmm",
    topicTitle: "I. TBMM Dönemi",
    sectionTitle: "Load Test",
    prompt: `Load scenario sample question #${idx + 1}`,
    options: ["A", "B", "C", "D"],
    shape: "metin",
    timeLimitMs: 15000,
    href: "/notlar/tarih/tbmm",
  }));
}

/**
 * Deterministic in-memory protocol engine implementing W12-C's message flow, per-node cap, and graceful drain.
 */
export function createBuiltInInMemoryModel(options: Omit<InMemoryTransportOptions, "modelAdapter"> = {}): InMemoryModelAdapter {
  const cap = options.perNodeCap ?? 100;
  const itemsPerSession = options.itemsPerSession ?? 3;
  const active = new Map<string, InternalSession>();
  let draining = false;
  let completedCount = 0;

  return {
    onClientMessage(connectionId: string, message: RealtimeGameClientMessage): RealtimeGameServerMessage[] {
      if (message.type === "ping") {
        return [{ type: "pong" }];
      }

      if (message.type === "hello") {
        if (draining) {
          return [{ type: "terminated", outcome: "draining" }];
        }
        if (active.size >= cap) {
          return [{ type: "terminated", outcome: "overloaded" }];
        }
        const items = buildSyntheticItems(itemsPerSession);
        const sessionId = randomUUID();
        active.set(connectionId, {
          sessionId,
          itemIds: items.map((i) => i.itemId),
          nextIndex: 0,
          combo: 0,
        });
        return [
          {
            type: "welcome",
            sessionId,
            resumeToken: `rtok_${randomUUID().replace(/-/g, "")}`,
            expiresAt: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
            itemCount: items.length,
          },
          {
            type: "question",
            index: 0,
            item: items[0]!,
          },
        ];
      }

      if (message.type === "answer") {
        const session = active.get(connectionId);
        if (!session) {
          return [{ type: "error", code: "NO_ACTIVE_SESSION", message: "No active session on connection." }];
        }
        const expectedItemId = session.itemIds[session.nextIndex];
        if (message.itemId !== expectedItemId) {
          return [{ type: "error", code: "INVALID_ITEM", message: "Unexpected itemId for current step." }];
        }

        const isTimeout = message.choiceIndex === null;
        const isRight = !isTimeout && message.choiceIndex === 1;
        session.combo = isRight ? session.combo + 1 : 0;
        const points = isRight ? 100 + Math.min(200, Math.max(0, session.combo - 1) * 25) : 0;

        const out: RealtimeGameServerMessage[] = [
          {
            type: "answer-result",
            itemId: message.itemId,
            verdict: isTimeout ? "timeout" : isRight ? "right" : "wrong",
            points,
            comboAfter: session.combo,
            advisory: true,
          },
        ];

        session.nextIndex += 1;
        if (session.nextIndex < session.itemIds.length) {
          const items = buildSyntheticItems(itemsPerSession);
          out.push({
            type: "question",
            index: session.nextIndex,
            item: items[session.nextIndex]!,
          });
        } else {
          active.delete(connectionId);
          completedCount += 1;
          out.push({ type: "finalize-status", state: "pending_confirmation" });
          out.push({ type: "finalize-status", state: "confirmed" });
          out.push({ type: "terminated", outcome: "finished" });
        }
        return out;
      }

      if (message.type === "leave") {
        active.delete(connectionId);
        return [{ type: "terminated", outcome: "finished" }];
      }

      return [{ type: "terminated", outcome: "protocol-error" }];
    },
    onDisconnect(connectionId: string): void {
      active.delete(connectionId);
    },
    beginDrain(): void {
      draining = true;
    },
    getStateSnapshot(): { activeSessions: number; draining: boolean; completedCount: number } {
      return { activeSessions: active.size, draining, completedCount };
    },
  };
}

/**
 * In-memory `RealtimeLoadTransport` bound to an `InMemoryModelAdapter` (default: built-in deterministic model).
 */
export function createInMemoryTransport(options: InMemoryTransportOptions = {}): RealtimeLoadTransport {
  const model = options.modelAdapter ?? createBuiltInInMemoryModel(options);
  const answerDelayMs = options.answerDelayMs ?? 0;
  const finalizeDelayMs = options.finalizeDelayMs ?? 0;

  return {
    kind: "in-memory",
    async connect(rawUrl: string): Promise<RealtimeClientConnection> {
      assertSafeWebSocketUrl(rawUrl);
      const connectionId = randomUUID();
      const queue: RealtimeGameServerMessage[] = [];
      const waiters: Array<(msg: RealtimeGameServerMessage) => void> = [];
      let isClosed = false;

      const enqueue = (msg: RealtimeGameServerMessage) => {
        if (isClosed) return;
        const w = waiters.shift();
        if (w) w(msg);
        else queue.push(msg);
      };

      return {
        send(message: RealtimeGameClientMessage): void {
          if (isClosed) throw new Error("In-memory connection is closed");
          const replies = model.onClientMessage(connectionId, message);
          const delay =
            message.type === "answer" && replies.some((r) => r.type === "finalize-status")
              ? finalizeDelayMs
              : message.type === "answer"
                ? answerDelayMs
                : 0;
          if (delay > 0) {
            setTimeout(() => {
              for (const r of replies) enqueue(r);
            }, delay);
          } else {
            queueMicrotask(() => {
              for (const r of replies) enqueue(r);
            });
          }
        },
        nextMessage(timeoutMs = 5000): Promise<RealtimeGameServerMessage> {
          if (queue.length > 0) return Promise.resolve(queue.shift()!);
          if (isClosed) return Promise.reject(new Error("In-memory connection closed"));
          return new Promise<RealtimeGameServerMessage>((resolve, reject) => {
            const timer = setTimeout(() => {
              reject(new Error(`Timed out waiting for in-memory server message after ${timeoutMs}ms`));
            }, timeoutMs);
            waiters.push((msg) => {
              clearTimeout(timer);
              resolve(msg);
            });
          });
        },
        async close(): Promise<void> {
          if (isClosed) return;
          isClosed = true;
          model.onDisconnect?.(connectionId);
        },
      };
    },
    beginDrain(): void {
      model.beginDrain?.();
    },
    getStateSnapshot() {
      return model.getStateSnapshot?.() ?? { activeSessions: 0, draining: false, completedCount: 0 };
    },
  };
}

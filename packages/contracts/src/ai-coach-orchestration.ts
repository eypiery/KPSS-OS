/**
 * @fileoverview W10-C — the Core → ai-api coach-ask transport contract (WAVE10_EXECUTION_BRIEF §4 "W10-C", D-W10-5;
 * shared by W10-A2's `POST /v1/internal/ai/coach/ask` route and W10-B's `aiServiceClient.systemCoachAskStream`).
 *
 * TS-only (no neutral schema): `@kpss/contracts` exports only `.` and `./generated`, so it goes through the barrel.
 *
 * Transport (D-W10-5): `POST /v1/internal/ai/coach/ask`, `x-service-auth` caller `core` (allowlist of exactly that
 * caller; every other caller gets the same 403 as an invalid credential); no bearer forwarding. The learner is the
 * session user Core authenticated (`getAuthenticatedUser()`), sent as `userId` in the body by Core only — a browser body's
 * `userId` is never forwarded (W10-B). The body is CLOSED: exactly `userId`, `threadId?`, `message`, `image?`.
 *
 * The response is NDJSON, one event per line, mapping one-to-one onto today's browser stream
 * (`src/app/api/ai-coach/ask/route.ts`): zero or more `token`, then EXACTLY ONE terminal `done` (success) or `error`
 * (failure, instead of `done`). No assistant message is persisted on failure.
 */

/** The internal coach route (ai-api) and the only caller allowed to use it. */
export const AI_COACH_ASK_ROUTE_PATH = "/v1/internal/ai/coach/ask" as const;
export const AI_COACH_ASK_CALLER = "core" as const;
/** The NDJSON response content type (the browser stream's). */
export const AI_COACH_ASK_STREAM_CONTENT_TYPE = "application/x-ndjson; charset=utf-8" as const;

/** The message bound — Core's `MAX_AI_MESSAGE_LENGTH` (UTF-16 code units, the zod `string().max()` measure). */
export const AI_COACH_ASK_MESSAGE_MAX_LENGTH = 1_000 as const;

/** The body fields, in order (closed). */
export const AI_COACH_ASK_REQUEST_FIELDS = ["userId", "threadId", "message", "image"] as const;

/** The coach-ask request body. */
export interface AiCoachAskRequest {
  /** The session learner Core authenticated (UUID). */
  userId: string;
  /** An existing thread of that learner (UUID); omitted for a new thread. */
  threadId?: string;
  /** The learner's message, 1–1000 UTF-16 code units. */
  message: string;
  /**
   * Optional question photo — the same value as Core's `imageDataUrl` (`data:image/jpeg|png;base64,...`). Only
   * non-emptiness is checked here (Core route parity); the server's image validation decides the content.
   */
  image?: string;
}

/** A persisted coach message as serialized on the wire (`createdAt` is the ISO-8601 form of Core's `Date`). */
export interface AiCoachAskMessage {
  id: string;
  threadId: string;
  userId: string;
  role: "user" | "assistant";
  content: string;
  createdAt: string;
}

export interface AiCoachAskUsage {
  totalTokens?: number;
}

export interface AiCoachAskTokenEvent {
  type: "token";
  text: string;
}

export interface AiCoachAskDoneEvent {
  type: "done";
  threadId: string;
  message: AiCoachAskMessage;
  usage?: AiCoachAskUsage;
}

export interface AiCoachAskErrorEvent {
  type: "error";
  /** A safe, user-facing message (never a provider error, stack or credential). */
  message: string;
}

/** One NDJSON line of the coach-ask stream. */
export type AiCoachAskStreamEvent = AiCoachAskTokenEvent | AiCoachAskDoneEvent | AiCoachAskErrorEvent;
export const AI_COACH_ASK_STREAM_EVENT_TYPES = ["token", "done", "error"] as const satisfies readonly AiCoachAskStreamEvent["type"][];

const UUID_RE = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function onlyKeys(o: Record<string, unknown>, allowed: readonly string[]): boolean {
  return Object.keys(o).every((k) => allowed.includes(k));
}

function isUuid(v: unknown): v is string {
  return typeof v === "string" && UUID_RE.test(v);
}

/** True iff `value` is a valid coach-ask body (closed; UUID `userId` / `threadId`; bounded non-empty `message`). */
export function isAiCoachAskRequest(value: unknown): value is AiCoachAskRequest {
  if (!isRecord(value) || !onlyKeys(value, AI_COACH_ASK_REQUEST_FIELDS)) return false;
  if (!isUuid(value.userId)) return false;
  if (value.threadId !== undefined && !isUuid(value.threadId)) return false;
  if (typeof value.message !== "string" || value.message.length < 1 || value.message.length > AI_COACH_ASK_MESSAGE_MAX_LENGTH) return false;
  if (value.image !== undefined && (typeof value.image !== "string" || value.image.length < 1)) return false;
  return true;
}

function isAiCoachAskMessage(value: unknown): value is AiCoachAskMessage {
  if (!isRecord(value) || !onlyKeys(value, ["id", "threadId", "userId", "role", "content", "createdAt"])) return false;
  return (
    isUuid(value.id) &&
    isUuid(value.threadId) &&
    isUuid(value.userId) &&
    (value.role === "user" || value.role === "assistant") &&
    typeof value.content === "string" &&
    typeof value.createdAt === "string" &&
    !Number.isNaN(Date.parse(value.createdAt))
  );
}

function isAiCoachAskUsage(value: unknown): value is AiCoachAskUsage {
  if (!isRecord(value) || !onlyKeys(value, ["totalTokens"])) return false;
  return value.totalTokens === undefined || (typeof value.totalTokens === "number" && Number.isSafeInteger(value.totalTokens) && value.totalTokens >= 0);
}

/** True iff `value` is one valid NDJSON event of the coach-ask stream. */
export function isAiCoachAskStreamEvent(value: unknown): value is AiCoachAskStreamEvent {
  if (!isRecord(value)) return false;
  switch (value.type) {
    case "token":
      return onlyKeys(value, ["type", "text"]) && typeof value.text === "string";
    case "done":
      return (
        onlyKeys(value, ["type", "threadId", "message", "usage"]) &&
        isUuid(value.threadId) &&
        isAiCoachAskMessage(value.message) &&
        value.message.threadId === value.threadId &&
        value.message.role === "assistant" &&
        (value.usage === undefined || isAiCoachAskUsage(value.usage))
      );
    case "error":
      return onlyKeys(value, ["type", "message"]) && typeof value.message === "string" && value.message.length > 0;
    default:
      return false;
  }
}

/** True iff `events` is a complete stream: valid events, zero or more `token`, then exactly one terminal `done` / `error`. */
export function isAiCoachAskStreamSequence(events: readonly unknown[]): events is AiCoachAskStreamEvent[] {
  if (events.length === 0 || !events.every(isAiCoachAskStreamEvent)) return false;
  const typed = events as AiCoachAskStreamEvent[];
  const last = typed[typed.length - 1]!;
  if (last.type === "token") return false;
  return typed.slice(0, -1).every((e) => e.type === "token");
}

/** Serializes one event as an NDJSON line (`JSON.stringify` + `\n`, the browser stream's framing). */
export function toAiCoachAskNdjsonLine(event: AiCoachAskStreamEvent): string {
  return `${JSON.stringify(event)}\n`;
}

/**
 * @fileoverview Canonical runtime surface of the W10-C `ai.toolInvocation` v1 shared contract
 * (`contracts/schema/shared/ai-tool-invocation.v1.json`; WAVE10_EXECUTION_BRIEF §4 "W10-C" / "W10-T", D-W10-8,
 * D-W10-10; PLATFORM_ARCHITECTURE §AI4, §AI18, §AI19, §AI28).
 *
 * The ONE document the ai-api tool gateway (W10-T) hands to an owner Command (`OwnerCommandPort.execute`): the
 * versioned tool, the stable `operationId` the owner deduplicates by, the SERVER-DERIVED `scope` (model-supplied scope
 * keys are rejected before an invocation exists, §AI19), the validated `args` and the confirmation record.
 *
 * The neutral JSON Schema is the source of truth; this hand-written surface is parity-locked in
 * `src/__tests__/ai-tool-invocation-contract.test.ts` (Ajv vs predicate over the golden) and `neutral-parity.ts`.
 * Every object is CLOSED except the `args` slot (a JSON object whose shape is the owner Command's).
 */

/** The shared contract name (`x-contract.name`) and its version. */
export const AI_TOOL_INVOCATION_CONTRACT_NAME = "ai.toolInvocation" as const;
export const AI_TOOL_INVOCATION_CONTRACT_VERSION = 1 as const;

/** The tool-name domain: 3–64 characters, lowercase ASCII letter first, then `[a-z0-9_.-]`. */
export const AI_TOOL_NAME_PATTERN = /^[a-z][a-z0-9_.-]{2,63}$/;
/** The smallest tool version. */
export const AI_TOOL_MIN_VERSION = 1 as const;

/** The confirmation modes, in schema order. `confirm_required` is the default (D-W10-10). */
export const AI_TOOL_CONFIRMATION_MODES = ["confirm_required", "suggest_only"] as const;
export type AiToolConfirmationMode = (typeof AI_TOOL_CONFIRMATION_MODES)[number];
export const AI_TOOL_DEFAULT_CONFIRMATION_MODE: AiToolConfirmationMode = "confirm_required";

/**
 * The scope keys a MODEL may never supply in `args` (§AI19): the gateway rejects each of them — and any undeclared
 * UUID-valued key — with `FOREIGN_SCOPE_REJECTED`, even when the value equals the caller's own id.
 */
export const AI_TOOL_FORBIDDEN_SCOPE_ARG_KEYS = ["userId", "user_id", "preparationId", "preparation_id"] as const;

/** Exact property lists of every closed object, in schema order. */
export const AI_TOOL_INVOCATION_FIELDS = ["toolName", "toolVersion", "operationId", "scope", "args", "confirmation"] as const;
export const AI_TOOL_INVOCATION_SCOPE_FIELDS = ["userId", "preparationId"] as const;
export const AI_TOOL_INVOCATION_CONFIRMATION_FIELDS = ["mode", "confirmedAt"] as const;

export interface AiToolInvocationScope {
  /** The authenticated learner (server-derived, never model-supplied). */
  userId: string;
  /** The resolved Preparation, or `null`. */
  preparationId: string | null;
}

export interface AiToolInvocationConfirmation {
  mode: AiToolConfirmationMode;
  /** RFC 3339 UTC instant of the same principal's confirmation, or `null` while unconfirmed (always for `suggest_only`). */
  confirmedAt: string | null;
}

export interface AiToolInvocation {
  toolName: string;
  toolVersion: number;
  /** RFC 9562 v5 UUID of `threadId:assistantTurnId:callIndex`. */
  operationId: string;
  scope: AiToolInvocationScope;
  args: { [key: string]: unknown };
  confirmation: AiToolInvocationConfirmation;
}

/** An invocation the gateway may EXECUTE: `confirm_required` with a recorded confirmation instant. */
export type ExecutableAiToolInvocation = AiToolInvocation & {
  confirmation: { mode: "confirm_required"; confirmedAt: string };
};

const UUID_RE = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
const UTC_TIMESTAMP_RE = /^(\d{4})-(\d{2})-(\d{2})T([01]\d|2[0-3]):[0-5]\d:[0-5]\d(\.\d{1,6})?Z$/;
const MODE_SET: ReadonlySet<unknown> = new Set(AI_TOOL_CONFIRMATION_MODES);

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function hasExactlyKeys(o: Record<string, unknown>, fields: readonly string[]): boolean {
  const keys = Object.keys(o);
  return keys.length === fields.length && fields.every((f) => Object.prototype.hasOwnProperty.call(o, f));
}

function isUuid(v: unknown): v is string {
  return typeof v === "string" && UUID_RE.test(v);
}

function isCalendarDate(year: number, month: number, day: number): boolean {
  if (month < 1 || month > 12 || day < 1) return false;
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const daysInMonth = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1]!;
  return day <= daysInMonth;
}

/** True iff `value` is an RFC 3339 UTC timestamp `YYYY-MM-DDTHH:MM:SS[.f{1,6}]Z` on a real calendar date. */
export function isAiToolUtcTimestamp(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const m = UTC_TIMESTAMP_RE.exec(value);
  return m !== null && isCalendarDate(Number(m[1]), Number(m[2]), Number(m[3]));
}

/** True iff `value` is a registered-name-shaped tool name. */
export function isAiToolName(value: unknown): value is string {
  return typeof value === "string" && AI_TOOL_NAME_PATTERN.test(value);
}

/** True iff `value` is a valid `AiToolInvocationScope` (closed; both keys required). */
export function isAiToolInvocationScope(value: unknown): value is AiToolInvocationScope {
  if (!isRecord(value) || !hasExactlyKeys(value, AI_TOOL_INVOCATION_SCOPE_FIELDS)) return false;
  return isUuid(value.userId) && (value.preparationId === null || isUuid(value.preparationId));
}

/** True iff `value` is a valid `AiToolInvocationConfirmation` (`suggest_only` ⇒ `confirmedAt` null). */
export function isAiToolInvocationConfirmation(value: unknown): value is AiToolInvocationConfirmation {
  if (!isRecord(value) || !hasExactlyKeys(value, AI_TOOL_INVOCATION_CONFIRMATION_FIELDS)) return false;
  if (!MODE_SET.has(value.mode)) return false;
  if (value.confirmedAt !== null && !isAiToolUtcTimestamp(value.confirmedAt)) return false;
  return !(value.mode === "suggest_only" && value.confirmedAt !== null);
}

/** True iff `value` is a valid `AiToolInvocation` (the schema domain, closed except `args`). */
export function isAiToolInvocation(value: unknown): value is AiToolInvocation {
  if (!isRecord(value) || !hasExactlyKeys(value, AI_TOOL_INVOCATION_FIELDS)) return false;
  return (
    isAiToolName(value.toolName) &&
    typeof value.toolVersion === "number" &&
    Number.isSafeInteger(value.toolVersion) &&
    value.toolVersion >= AI_TOOL_MIN_VERSION &&
    isUuid(value.operationId) &&
    isAiToolInvocationScope(value.scope) &&
    isRecord(value.args) &&
    isAiToolInvocationConfirmation(value.confirmation)
  );
}

/**
 * True iff `value` is an invocation the gateway may send to an owner: valid, `confirm_required`, confirmed, and its
 * `args` carry none of the {@link AI_TOOL_FORBIDDEN_SCOPE_ARG_KEYS} (defence in depth behind the gateway's scope guard).
 */
export function isExecutableAiToolInvocation(value: unknown): value is ExecutableAiToolInvocation {
  if (!isAiToolInvocation(value)) return false;
  if (value.confirmation.mode !== "confirm_required" || value.confirmation.confirmedAt === null) return false;
  return AI_TOOL_FORBIDDEN_SCOPE_ARG_KEYS.every((k) => !Object.prototype.hasOwnProperty.call(value.args, k));
}

/**
 * The server scope of a learner whose Preparation is not resolved: `{ userId, preparationId: null }`. The ai-api tool
 * gateway uses it as its default scope (no Preparation is resolved for tool scope in Wave 10, W10-OWN-2), so ai-api
 * source never spells the scope key itself (the W4-C A3 fence, `src/test/preparation-baseline-fence.test.ts`).
 */
export function unresolvedAiToolScope(userId: string): AiToolInvocationScope {
  return { userId, preparationId: null };
}

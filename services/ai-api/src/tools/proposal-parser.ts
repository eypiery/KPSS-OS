/**
 * @fileoverview W10-T — the provider-neutral tool-call parser (WAVE10 §4 W10-T, D-W10-14; NEEDS_HUMAN
 * `W10-HUM-PROVIDER-TOOL-CALLING`).
 *
 * No provider tool-calling is wired: a model proposes a tool by emitting structured output, and this parser turns it
 * into the `(toolName, toolVersion?, args)` triple the gateway's `propose` takes. Accepted forms, nothing else:
 *  - the whole (trimmed) output is ONE JSON object `{"tool": "<name>", "args": { ... }}`, optionally with
 *    `"version": <integer >= 1>`;
 *  - the same object as the only content of one fenced block (```json ... ``` or ``` ... ```).
 * A call is never extracted from surrounding prose. Any other key (including any scope key at the top level) refuses the
 * whole output; `args` must be a JSON object. The output is bounded in size and nesting depth, and the depth check stops
 * at the bound, so no output (however deeply nested) makes the parser throw.
 */

import { isAiToolName } from "@kpss/contracts";

import { exceedsDepth, MAX_TOOL_ARGS_DEPTH } from "./scope-guard.js";

/** Upper bound on the model output a tool call is parsed from (UTF-16 code units). */
export const MAX_TOOL_CALL_OUTPUT_LENGTH = 16_384;
/** Upper bound on the nesting depth of `args` (the gateway's bound; checked without an unbounded walk). */
export const MAX_TOOL_CALL_ARGS_DEPTH = MAX_TOOL_ARGS_DEPTH;

export interface ParsedToolCall {
  readonly toolName: string;
  readonly toolVersion?: number;
  readonly args: Readonly<Record<string, unknown>>;
}

export type ToolCallParseResult =
  | { readonly ok: true; readonly call: ParsedToolCall }
  /** `NOT_A_TOOL_CALL`: the output is not a tool-call object at all (ordinary text). */
  | { readonly ok: false; readonly code: "NOT_A_TOOL_CALL" }
  /** `MALFORMED_TOOL_CALL`: it is shaped like a tool call but violates the format; nothing is proposed. */
  | { readonly ok: false; readonly code: "MALFORMED_TOOL_CALL" };

const FENCED_RE = /^```(?:json)?[ \t]*\r?\n([\s\S]*?)\r?\n```$/;
const ALLOWED_KEYS: ReadonlySet<string> = new Set(["tool", "args", "version"]);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Parses an already-decoded structured output value. */
export function parseToolCallValue(value: unknown): ToolCallParseResult {
  if (!isPlainObject(value) || !Object.prototype.hasOwnProperty.call(value, "tool")) return { ok: false, code: "NOT_A_TOOL_CALL" };
  if (Object.keys(value).some((k) => !ALLOWED_KEYS.has(k))) return { ok: false, code: "MALFORMED_TOOL_CALL" };
  if (!isAiToolName(value.tool)) return { ok: false, code: "MALFORMED_TOOL_CALL" };
  if (!isPlainObject(value.args) || exceedsDepth(value.args, MAX_TOOL_CALL_ARGS_DEPTH)) return { ok: false, code: "MALFORMED_TOOL_CALL" };
  if (value.version !== undefined && (typeof value.version !== "number" || !Number.isSafeInteger(value.version) || value.version < 1)) {
    return { ok: false, code: "MALFORMED_TOOL_CALL" };
  }
  const call: ParsedToolCall =
    value.version === undefined
      ? { toolName: value.tool, args: value.args }
      : { toolName: value.tool, toolVersion: value.version as number, args: value.args };
  return { ok: true, call };
}

/** Parses model output text into a tool call, or reports that it is not (or not a well-formed) one. */
export function parseToolCallOutput(output: string): ToolCallParseResult {
  if (typeof output !== "string") return { ok: false, code: "NOT_A_TOOL_CALL" };
  if (output.length > MAX_TOOL_CALL_OUTPUT_LENGTH) return { ok: false, code: "MALFORMED_TOOL_CALL" };
  const trimmed = output.trim();
  const fenced = FENCED_RE.exec(trimmed);
  const body = (fenced ? fenced[1]! : trimmed).trim();
  if (!body.startsWith("{")) return { ok: false, code: "NOT_A_TOOL_CALL" };
  let value: unknown;
  try {
    value = JSON.parse(body);
  } catch {
    return { ok: false, code: /"tool"\s*:/.test(body) ? "MALFORMED_TOOL_CALL" : "NOT_A_TOOL_CALL" };
  }
  try {
    return parseToolCallValue(value);
  } catch {
    // Defence in depth: whatever the model wrote, the parser answers, it never throws (every walk is bounded anyway).
    return { ok: false, code: "MALFORMED_TOOL_CALL" };
  }
}

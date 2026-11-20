/**
 * @fileoverview W10-T — the tool-argument scope guard (WAVE10 §4 W10-T; PLATFORM_ARCHITECTURE §AI19).
 *
 * Scope is SERVER-DERIVED. A model can never name whose data a tool acts on, so model-proposed `args` are refused with
 * `FOREIGN_SCOPE_REJECTED` when, at ANY depth:
 *  - a key names a scope identity — one of the contract's `AI_TOOL_FORBIDDEN_SCOPE_ARG_KEYS` (the learner and the
 *    Preparation keys, camel and snake case) — matched after lower-casing and dropping `_` / `-`, so any case or
 *    separator variant of them is refused too;
 *  - a string value CONTAINS a UUID in any spelling an owner might cast (canonical, hyphenless, hyphens in other
 *    places, braced, `urn:uuid:`, padded or embedded in text: any run of 32 hex digits once hyphens are ignored) and it
 *    does not sit directly under a top-level key the tool DECLARES as a UUID argument (as the value itself or as an
 *    element of an array value). A longer hex run (a hash, say) is refused too; that false positive is accepted.
 * The walk is bounded: `args` nested deeper than {@link MAX_TOOL_ARGS_DEPTH} are refused (`ARGS_TOO_DEEP`) without
 * being walked further, so hostile nesting can never exhaust the stack. A scope key or UUID found anywhere within the
 * bound still wins over the depth refusal.
 * Object KEYS are held to the same rules: a key that names a scope identity or contains a UUID is refused.
 * The refusal holds even when the value equals the caller's own id: the guard never compares values with the server
 * context, it refuses the shape. It runs before the tool's own argument validation, so a scope smuggle is always
 * reported as a scope refusal, never as a plain validation error.
 */

import { AI_TOOL_FORBIDDEN_SCOPE_ARG_KEYS } from "@kpss/contracts";

/** 32 hex digits in a row, searched after every hyphen is dropped (so every hyphen placement a database UUID cast accepts matches). */
const UUID_HEX_RUN_RE = /[0-9a-f]{32}/i;

/** True when `value` carries a UUID in any common textual form (see the file header). */
export function containsUuidLike(value: string): boolean {
  return UUID_HEX_RUN_RE.test(value.replace(/-/g, ""));
}

/** Upper bound on the nesting depth of tool `args` (an object or array counts one level; a primitive none). */
export const MAX_TOOL_ARGS_DEPTH = 8;

/**
 * True when `value` nests deeper than `maxDepth` (same measure as {@link MAX_TOOL_ARGS_DEPTH}). The recursion stops as
 * soon as the bound is crossed, so its own depth never exceeds `maxDepth + 1` frames (cycles are cut the same way).
 */
export function exceedsDepth(value: unknown, maxDepth: number = MAX_TOOL_ARGS_DEPTH): boolean {
  if (value === null || typeof value !== "object") return false;
  if (maxDepth < 1) return true;
  const children = Array.isArray(value) ? value : Object.values(value as Record<string, unknown>);
  for (const child of children) if (exceedsDepth(child, maxDepth - 1)) return true;
  return false;
}

const normalizeKey = (key: string): string => key.toLowerCase().replace(/[_-]/g, "");

/** The normalized forbidden scope key names (the contract's scope keys, lower-cased, separators dropped). */
export const FORBIDDEN_SCOPE_KEY_FORMS: ReadonlySet<string> = new Set(AI_TOOL_FORBIDDEN_SCOPE_ARG_KEYS.map(normalizeKey));

export type ScopeGuardResult =
  | { readonly ok: true }
  /** `path` is a JSON path of the first offending key or value (`$.filters[0].owner`); it never carries the value. */
  | { readonly ok: false; readonly code: "FOREIGN_SCOPE_REJECTED"; readonly path: string }
  /** Nested deeper than {@link MAX_TOOL_ARGS_DEPTH} and no scope offence within the bound; `path` is the first too-deep node. */
  | { readonly ok: false; readonly code: "ARGS_TOO_DEEP"; readonly path: string };

/** True when `key` names a scope identity (after normalization). */
export function isForbiddenScopeKey(key: string): boolean {
  return FORBIDDEN_SCOPE_KEY_FORMS.has(normalizeKey(key));
}

/**
 * Checks model-proposed `args` against the scope rules. `declaredUuidArgKeys` are the top-level argument names the tool
 * definition allows to carry UUID values (a target task id, for instance); none of them may be a scope key.
 */
export function guardToolArgsScope(args: unknown, declaredUuidArgKeys: readonly string[]): ScopeGuardResult {
  const declared = new Set(declaredUuidArgKeys);
  let offending: string | null = null;
  let tooDeep: string | null = null;

  // `level` is the nesting level `node` sits in: the top-level args object is entered at level 1.
  const visit = (node: unknown, where: string, uuidAllowed: boolean, level: number): void => {
    if (offending !== null) return;
    if (typeof node === "string") {
      if (!uuidAllowed && containsUuidLike(node)) offending = where;
      return;
    }
    if (node !== null && typeof node === "object" && level > MAX_TOOL_ARGS_DEPTH) {
      // Not descended into; siblings within the bound are still checked so a scope offence keeps priority.
      if (tooDeep === null) tooDeep = where;
      return;
    }
    if (Array.isArray(node)) {
      node.forEach((child, i) => visit(child, `${where}[${i}]`, uuidAllowed, level + 1));
      return;
    }
    if (node !== null && typeof node === "object") {
      for (const [key, child] of Object.entries(node as Record<string, unknown>)) {
        const childPath = `${where}.${key}`;
        // A key may not carry an identity either (a record keyed by learner id, say).
        if (isForbiddenScopeKey(key) || containsUuidLike(key)) {
          offending = childPath;
          return;
        }
        // A declared UUID argument admits a UUID as its own value or as an element of an array value — never deeper.
        const childAllowsUuid = where === "$" && declared.has(key) && !isForbiddenScopeKey(key);
        if (childAllowsUuid && Array.isArray(child)) {
          child.forEach((element, i) => visit(element, `${childPath}[${i}]`, typeof element === "string", level + 2));
        } else {
          visit(child, childPath, childAllowsUuid && typeof child === "string", level + 1);
        }
        if (offending !== null) return;
      }
    }
  };

  visit(args, "$", false, 1);
  if (offending !== null) return { ok: false, code: "FOREIGN_SCOPE_REJECTED", path: offending };
  if (tooDeep !== null) return { ok: false, code: "ARGS_TOO_DEEP", path: tooDeep };
  return { ok: true };
}

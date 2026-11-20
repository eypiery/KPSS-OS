/**
 * @fileoverview W10-T — the versioned AI tool registry (WAVE10 §4 W10-T, D-W10-10).
 *
 * A tool is `(name, version)` with a STRICT zod argument schema, the owner Command it targets and its confirmation
 * mode (`confirm_required` by default). The registry is EMPTY in every shipped configuration
 * ({@link SHIPPED_TOOL_DEFINITIONS}) until a real owner Command exists (W10-K binds one, if Wave 8 ships it). Building a
 * registry fails closed on a malformed or duplicate definition, on a definition whose argument schema or declared UUID
 * arguments name a scope key (scope is server-derived, §AI19), and on an owner target that is not an internal route.
 */

import { AI_TOOL_CONFIRMATION_MODES, AI_TOOL_DEFAULT_CONFIRMATION_MODE, isAiToolName, type AiToolConfirmationMode } from "@kpss/contracts";
import { z } from "zod";

import { isForbiddenScopeKey } from "./scope-guard.js";

/** The owner Command a tool calls: which owner client, and the POST route on it. */
export interface OwnerCommandTarget {
  /** The owner name the owner Command port routes by (e.g. `planner`). */
  readonly owner: string;
  /** The owner's internal Command route (`/v1/internal/...`). */
  readonly path: string;
}

export interface ToolDefinition {
  readonly name: string;
  readonly version: number;
  /** A STRICT object schema: an undeclared argument is `INVALID_ARGS`. */
  readonly argsSchema: z.AnyZodObject;
  /** Top-level argument names allowed to carry a UUID value (anything else UUID-valued is a scope refusal). */
  readonly uuidArgKeys: readonly string[];
  readonly target: OwnerCommandTarget;
  readonly confirmation: AiToolConfirmationMode;
}

export interface ToolDefinitionInput extends Omit<ToolDefinition, "confirmation" | "uuidArgKeys"> {
  readonly confirmation?: AiToolConfirmationMode;
  readonly uuidArgKeys?: readonly string[];
}

export type ToolLookupResult =
  | { readonly ok: true; readonly tool: ToolDefinition }
  | { readonly ok: false; readonly code: "UNKNOWN_TOOL" | "UNKNOWN_TOOL_VERSION" };

export interface ToolRegistry {
  /** Every registered definition, ordered by name then version. */
  readonly definitions: readonly ToolDefinition[];
  /** Resolves a proposal; an omitted version resolves to the highest registered version of that tool. */
  lookup(name: string, version?: number): ToolLookupResult;
}

/** A malformed registry (a programming / configuration error). Never carries user content. */
export class ToolRegistryError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ToolRegistryError";
  }
}

/** The tools shipped in every configuration: NONE until a real owner Command exists (D-W10-10). */
export const SHIPPED_TOOL_DEFINITIONS: readonly ToolDefinitionInput[] = Object.freeze([]);

const OWNER_NAME_RE = /^[a-z][a-z0-9-]{1,31}$/;
const OWNER_COMMAND_PATH_RE = /^\/v1\/internal\/[a-z0-9][a-z0-9/_-]*$/;

function freezeDefinition(input: ToolDefinitionInput): ToolDefinition {
  const where = `tool ${JSON.stringify(input.name)} v${String(input.version)}`;
  if (!isAiToolName(input.name)) throw new ToolRegistryError(`${where}: the name must match the ai.toolInvocation tool-name pattern.`);
  if (!Number.isSafeInteger(input.version) || input.version < 1) throw new ToolRegistryError(`${where}: the version must be an integer >= 1.`);
  if (!(input.argsSchema instanceof z.ZodObject) || input.argsSchema._def.unknownKeys !== "strict") {
    throw new ToolRegistryError(`${where}: the argument schema must be a strict zod object.`);
  }
  const argNames = Object.keys(input.argsSchema.shape);
  const scopeArg = argNames.find(isForbiddenScopeKey);
  if (scopeArg !== undefined) throw new ToolRegistryError(`${where}: an argument may not name a scope key (${scopeArg}); scope is server-derived.`);
  const uuidArgKeys = [...(input.uuidArgKeys ?? [])];
  for (const key of uuidArgKeys) {
    if (isForbiddenScopeKey(key)) throw new ToolRegistryError(`${where}: a declared UUID argument may not be a scope key (${key}).`);
    if (!argNames.includes(key)) throw new ToolRegistryError(`${where}: the declared UUID argument ${key} is not in the argument schema.`);
  }
  const confirmation = input.confirmation ?? AI_TOOL_DEFAULT_CONFIRMATION_MODE;
  if (!(AI_TOOL_CONFIRMATION_MODES as readonly string[]).includes(confirmation)) {
    throw new ToolRegistryError(`${where}: unknown confirmation mode.`);
  }
  if (!OWNER_NAME_RE.test(input.target.owner)) throw new ToolRegistryError(`${where}: the owner name is malformed.`);
  if (!OWNER_COMMAND_PATH_RE.test(input.target.path)) throw new ToolRegistryError(`${where}: the owner Command must be an internal route.`);
  return Object.freeze({
    name: input.name,
    version: input.version,
    argsSchema: input.argsSchema,
    uuidArgKeys: Object.freeze(uuidArgKeys),
    target: Object.freeze({ owner: input.target.owner, path: input.target.path }),
    confirmation,
  });
}

/** Builds an immutable registry; fails closed on any malformed or duplicate definition. */
export function createToolRegistry(inputs: readonly ToolDefinitionInput[]): ToolRegistry {
  const byName = new Map<string, Map<number, ToolDefinition>>();
  for (const input of inputs) {
    const tool = freezeDefinition(input);
    const versions = byName.get(tool.name) ?? new Map<number, ToolDefinition>();
    if (versions.has(tool.version)) throw new ToolRegistryError(`tool ${JSON.stringify(tool.name)} v${tool.version} is registered twice.`);
    versions.set(tool.version, tool);
    byName.set(tool.name, versions);
  }
  const definitions = Object.freeze(
    [...byName.values()].flatMap((versions) => [...versions.values()]).sort((a, b) => a.name.localeCompare(b.name) || a.version - b.version),
  );
  return Object.freeze({
    definitions,
    lookup(name: string, version?: number): ToolLookupResult {
      const versions = byName.get(name);
      if (!versions) return { ok: false, code: "UNKNOWN_TOOL" } as const;
      if (version === undefined) {
        const highest = Math.max(...versions.keys());
        return { ok: true, tool: versions.get(highest)! } as const;
      }
      const tool = versions.get(version);
      return tool ? ({ ok: true, tool } as const) : ({ ok: false, code: "UNKNOWN_TOOL_VERSION" } as const);
    },
  });
}

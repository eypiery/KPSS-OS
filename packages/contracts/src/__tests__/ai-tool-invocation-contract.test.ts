/**
 * @fileoverview W10-C — the `ai.toolInvocation` v1 shared contract (WAVE10_EXECUTION_BRIEF §4 "W10-C" / "W10-T",
 * D-W10-8, D-W10-10; §AI4, §AI19).
 *
 *   (a) registration — manifest entry (shared, v1, milestone W10-C), the §AI19 note, MODULE_ORDER, index.json;
 *   (b) golden vectors — valid invocations pass the Ajv-compiled RESOLVED schema AND `isAiToolInvocation`, the
 *       `executable` flag matches `isExecutableAiToolInvocation`; rejected ones fail both; the brief's named rejections
 *       (an extra property, a non-UUID `operationId`, a missing `confirmation`) are among them;
 *   (c) TS mirror parity — field lists, the tool-name pattern and the confirmation modes equal the schema, with a bite;
 *   (d) defence in depth — an executable invocation never carries a model-supplied scope key in `args`.
 *
 * Hermetic: no network, no DB, synthetic identifiers only.
 */

import { readFile } from "node:fs/promises";
import path from "node:path";

import { beforeAll, describe, expect, it } from "vitest";

import { MODULE_ORDER } from "../../../../contracts/codegen/bundle.mjs";
import { REPO_ROOT } from "../../../../contracts/codegen/generate.mjs";
import { SCHEMA_ROOT } from "../../../../contracts/codegen/registry.mjs";
import { resolveGraph } from "../../../../contracts/codegen/resolve.mjs";
import {
  AI_TOOL_CONFIRMATION_MODES,
  AI_TOOL_DEFAULT_CONFIRMATION_MODE,
  AI_TOOL_FORBIDDEN_SCOPE_ARG_KEYS,
  AI_TOOL_INVOCATION_CONFIRMATION_FIELDS,
  AI_TOOL_INVOCATION_CONTRACT_NAME,
  AI_TOOL_INVOCATION_CONTRACT_VERSION,
  AI_TOOL_INVOCATION_FIELDS,
  AI_TOOL_INVOCATION_SCOPE_FIELDS,
  AI_TOOL_NAME_PATTERN,
  isAiToolInvocation,
  isAiToolName,
  isAiToolInvocationScope,
  isExecutableAiToolInvocation,
  unresolvedAiToolScope,
} from "../ai-tool-invocation.js";
import { NEUTRAL_CONTRACT_MANIFEST } from "../generated/index.js";

const MODULE = "shared/ai-tool-invocation.v1.json";
const BASE = "https://contracts.kpss-os.dev/schema/";
type Json = Record<string, unknown>;
interface SchemaNode {
  type?: string | string[];
  enum?: unknown[];
  pattern?: string;
  properties?: Record<string, SchemaNode>;
  required?: string[];
  additionalProperties?: boolean;
}
interface SchemaDoc {
  "x-contract": Record<string, unknown>;
  $defs: Record<string, SchemaNode>;
}
interface Golden {
  contract: string;
  contractVersion: number;
  valid: Array<{ name: string; executable: boolean; invocation: Json }>;
  rejected: Array<{ name: string; invocation: Json }>;
}
type Validate = ((v: unknown) => boolean) & { errors?: unknown };

let schema: SchemaDoc;
let golden: Golden;
let v: Validate;

beforeAll(async () => {
  schema = JSON.parse(await readFile(path.join(SCHEMA_ROOT, MODULE), "utf8")) as SchemaDoc;
  golden = JSON.parse(await readFile(path.join(REPO_ROOT, "contracts/conformance/ai-tool-invocation.v1.golden.json"), "utf8")) as Golden;
  v = (await resolveGraph()).def(MODULE, "AiToolInvocation") as Validate;
});

const clone = <T>(o: T): T => JSON.parse(JSON.stringify(o)) as T;

describe("W10-C ai.toolInvocation v1 — (a) registration", () => {
  it("is a v1 shared contract in the manifest with the §AI19 note, ordered, and reachable from index.json", async () => {
    const entry = NEUTRAL_CONTRACT_MANIFEST.find((e) => e.module === MODULE);
    expect(entry).toMatchObject({
      kind: "shared",
      name: AI_TOOL_INVOCATION_CONTRACT_NAME,
      version: AI_TOOL_INVOCATION_CONTRACT_VERSION,
      milestone: "W10-C",
      transport: null,
    });
    expect(schema["x-contract"].note).toBe("scope is server-derived; model-supplied scope keys are rejected (§AI19)");
    expect(MODULE_ORDER).toContain(MODULE);
    expect(MODULE_ORDER.slice(-2)).not.toContain(MODULE);
    const index = JSON.parse(await readFile(path.join(SCHEMA_ROOT, "index.json"), "utf8")) as {
      properties: Record<string, { $ref: string }>;
      required: string[];
    };
    expect(index.properties.aiToolInvocation?.$ref).toBe(`${BASE}${MODULE}#/$defs/AiToolInvocation`);
    expect(index.required).toContain("aiToolInvocation");
  });
});

describe("W10-C ai.toolInvocation v1 — (b) golden vectors: resolved schema and predicate agree", () => {
  it("the golden names the contract and version", () => {
    expect(golden.contract).toBe(AI_TOOL_INVOCATION_CONTRACT_NAME);
    expect(golden.contractVersion).toBe(AI_TOOL_INVOCATION_CONTRACT_VERSION);
  });

  it("every valid invocation passes both, and `executable` matches isExecutableAiToolInvocation", () => {
    expect(golden.valid.some((x) => x.executable)).toBe(true);
    expect(golden.valid.some((x) => !x.executable)).toBe(true);
    for (const x of golden.valid) {
      expect(v(x.invocation), `${x.name}: ${JSON.stringify(v.errors)}`).toBe(true);
      expect(isAiToolInvocation(x.invocation), x.name).toBe(true);
      expect(isExecutableAiToolInvocation(x.invocation), x.name).toBe(x.executable);
    }
  });

  it("every rejected invocation fails both", () => {
    for (const x of golden.rejected) {
      expect(v(x.invocation), x.name).toBe(false);
      expect(isAiToolInvocation(x.invocation), x.name).toBe(false);
      expect(isExecutableAiToolInvocation(x.invocation), x.name).toBe(false);
    }
  });

  it("the brief's named rejections are covered: an extra property, a non-UUID operationId, a missing confirmation", () => {
    const names = golden.rejected.map((x) => x.name);
    for (const required of ["extra-property", "non-uuid-operation-id", "missing-confirmation", "extra-scope-key", "suggest-only-with-confirmation"]) {
      expect(names, required).toContain(required);
    }
  });
});

describe("W10-C ai.toolInvocation v1 — (c) TS mirror parity", () => {
  it("every object is closed and its field list equals the TS list; the only open slot is `args`", () => {
    const pairs: Array<[string, readonly string[]]> = [
      ["AiToolInvocation", AI_TOOL_INVOCATION_FIELDS],
      ["AiToolInvocationScope", AI_TOOL_INVOCATION_SCOPE_FIELDS],
      ["AiToolInvocationConfirmation", AI_TOOL_INVOCATION_CONFIRMATION_FIELDS],
    ];
    expect(Object.entries(schema.$defs).filter(([, d]) => d.type === "object").map(([n]) => n).sort()).toEqual(pairs.map(([n]) => n).sort());
    for (const [name, fields] of pairs) {
      expect(schema.$defs[name]!.additionalProperties, name).toBe(false);
      expect(Object.keys(schema.$defs[name]!.properties ?? {}), name).toEqual([...fields]);
      expect(schema.$defs[name]!.required, name).toEqual([...fields]);
    }
    expect(schema.$defs.AiToolInvocation!.properties!.args!.properties).toBeUndefined();
  });

  it("the tool-name pattern and the confirmation modes equal the schema; the default mode is confirm_required", () => {
    expect(schema.$defs.AiToolInvocation!.properties!.toolName!.pattern).toBe(AI_TOOL_NAME_PATTERN.source);
    expect(schema.$defs.AiToolConfirmationMode!.enum).toEqual([...AI_TOOL_CONFIRMATION_MODES]);
    expect(AI_TOOL_DEFAULT_CONFIRMATION_MODE).toBe("confirm_required");
    for (const ok of ["abc", "planner.reschedule_task", "a-b.c_d9", `a${"b".repeat(63)}`]) expect(isAiToolName(ok), ok).toBe(true);
    for (const bad of ["ab", "1abc", "Abc", "a b c", `a${"b".repeat(64)}`, "planner/reschedule"]) expect(isAiToolName(bad), bad).toBe(false);
  });

  it("BITE: an added scope key or an extra invocation field is refused by schema and predicate alike", () => {
    const base = golden.valid.find((x) => x.name === "confirmed")!.invocation;
    const extraScope = clone(base) as { scope: Json };
    extraScope.scope.tenantId = "10a00000-0000-4000-8000-00000000f001";
    expect(v(extraScope)).toBe(false);
    expect(isAiToolInvocation(extraScope)).toBe(false);
    const extraField = { ...clone(base), modelScope: {} };
    expect(v(extraField)).toBe(false);
    expect(isAiToolInvocation(extraField)).toBe(false);
  });
});

describe("W10-C ai.toolInvocation v1 — (d) no model-supplied scope key is executable", () => {
  it("each forbidden scope key in `args` makes a confirmed invocation non-executable, even with the caller's own id", () => {
    expect([...AI_TOOL_FORBIDDEN_SCOPE_ARG_KEYS]).toEqual(["userId", "user_id", "preparationId", "preparation_id"]);
    const base = golden.valid.find((x) => x.name === "confirmed")!.invocation as { scope: { userId: string }; args: Json };
    expect(isExecutableAiToolInvocation(base)).toBe(true);
    for (const key of AI_TOOL_FORBIDDEN_SCOPE_ARG_KEYS) {
      const planted = clone(base);
      planted.args[key] = base.scope.userId;
      expect(isAiToolInvocation(planted), key).toBe(true);
      expect(isExecutableAiToolInvocation(planted), key).toBe(false);
    }
  });
});

describe("W10-C ai.toolInvocation v1 — (e) the unresolved server scope", () => {
  it("names the learner with a null Preparation and is a valid scope", () => {
    const scope = unresolvedAiToolScope("10a00000-0000-4000-8000-00000000c001");
    expect(scope).toEqual({ userId: "10a00000-0000-4000-8000-00000000c001", preparationId: null });
    expect(isAiToolInvocationScope(scope)).toBe(true);
    expect(isAiToolInvocationScope(unresolvedAiToolScope("not-a-uuid"))).toBe(false);
  });
});

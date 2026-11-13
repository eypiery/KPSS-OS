import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

/**
 * W5-D1b (Wave 5 brief §7 W2-5) — STATIC actor-attribution gate for the KE Server Actions.
 *
 * Every authoring fact must carry the authenticated actor, never the sentinel
 * (`00000000-0000-0000-0000-000000000000`, `generated.actorSource = "unresolved"`). The frozen service signatures carry
 * only `actingAs` OR a user id, so the Server Action layer binds the full `{ userId, role }` with `withKeActor` around
 * its `*Core(...)` call. This test parses every `"use server"` file in `src/actions/knowledge-engine/` and fails when:
 *
 *  1. an exported action calls a `*Core(` function outside a `withKeActor(...)` / `withKeActorIfAssigned(...)` callback
 *     (unless the action is in the explicit READ-ONLY list below — its core emits no authoring fact);
 *  2. a `requireKeRole()` / `requireKeRoleAmong()`-gated action binds anything but that resolved actor, or uses the
 *     optional `withKeActorIfAssigned` instead of the strict `withKeActor`;
 *  3. a role-less action uses `withKeActorIfAssigned` with anything but the `resolveKeActorIfAssigned(...)` result;
 *  4. the READ-ONLY list is stale (lists an action that no longer exists, or that is now wrapped / role-gated).
 */

const ACTIONS_DIR = path.resolve(__dirname, "..");

/**
 * Exported actions whose `*Core` call is a pure read: none of them maps to a `KE_AUTHORING_OPS` op
 * (`packages/contracts/src/knowledge-engine-contracts.ts`), so they emit no fact and need no actor binding.
 */
const READ_ONLY_ACTIONS = new Set([
  "edges.ts#getLearningPath",
  "edges.ts#getFactFanOut",
  "edges.ts#getPrerequisitesOf",
  "governance.ts#determineReleaseType",
  "review.ts#assertReviewEntry",
]);

/**
 * The fact-emitting actions that carry NO KE-role gate by design (Architecture §7): they bind the actor only when the
 * caller holds a KE role (`withKeActorIfAssigned`), so their authorization behaviour is unchanged.
 */
const ROLE_LESS_FACT_ACTIONS = new Set([
  "validation.ts#runValidation",
  "review.ts#assertReviewExit",
  "governance.ts#recordAuditLog",
]);

const STRICT_WRAPPER = "withKeActor";
const OPTIONAL_WRAPPER = "withKeActorIfAssigned";
const ROLE_GATES = new Set(["requireKeRole", "requireKeRoleAmong"]);
const OPTIONAL_RESOLVER = "resolveKeActorIfAssigned";

interface ActionReport {
  readonly id: string;
  readonly coreCalls: number;
  readonly violations: string[];
  readonly roleGated: boolean;
  readonly wrappers: Set<string>;
}

function calleeName(call: ts.CallExpression): string | undefined {
  return ts.isIdentifier(call.expression) ? call.expression.text : undefined;
}

function unwrapAwait(expr: ts.Expression | undefined): ts.Expression | undefined {
  let e = expr;
  while (e && (ts.isAwaitExpression(e) || ts.isParenthesizedExpression(e))) e = e.expression;
  return e;
}

/** `const <name> = await <fn>(...)` declarations in a function body: name → the called function. */
function actorDeclarations(body: ts.Node): Map<string, string> {
  const out = new Map<string, string>();
  const visit = (node: ts.Node): void => {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name)) {
      const init = unwrapAwait(node.initializer);
      if (init && ts.isCallExpression(init)) {
        const name = calleeName(init);
        if (name) out.set(node.name.text, name);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(body);
  return out;
}

/** The `withKeActor(...)` / `withKeActorIfAssigned(...)` call whose callback (2nd argument) lexically contains `node`. */
function enclosingWrapper(node: ts.Node, stopAt: ts.Node): ts.CallExpression | undefined {
  let child: ts.Node = node;
  let parent = node.parent;
  while (parent && parent !== stopAt) {
    if (ts.isCallExpression(parent)) {
      const name = calleeName(parent);
      if ((name === STRICT_WRAPPER || name === OPTIONAL_WRAPPER) && parent.arguments[1] === child) return parent;
    }
    child = parent;
    parent = parent.parent;
  }
  return undefined;
}

function analyseAction(file: string, name: string, fn: ts.FunctionLikeDeclaration & { body?: ts.Node }): ActionReport {
  const id = `${file}#${name}`;
  const violations: string[] = [];
  const wrappers = new Set<string>();
  let coreCalls = 0;
  let roleGated = false;
  const body = fn.body;
  if (!body) return { id, coreCalls, violations: [`${id}: no body`], roleGated, wrappers };
  const decls = actorDeclarations(body);

  const visit = (node: ts.Node): void => {
    if (ts.isCallExpression(node)) {
      const callee = calleeName(node);
      if (callee && ROLE_GATES.has(callee)) roleGated = true;
      if (callee && /Core$/.test(callee)) {
        coreCalls += 1;
        const wrapper = enclosingWrapper(node, fn);
        if (!wrapper) {
          if (!READ_ONLY_ACTIONS.has(id)) violations.push(`${id}: ${callee}(...) is called outside withKeActor`);
        } else {
          const wrapperName = calleeName(wrapper)!;
          wrappers.add(wrapperName);
          const actorArg = wrapper.arguments[0];
          const boundFrom = actorArg && ts.isIdentifier(actorArg) ? decls.get(actorArg.text) : undefined;
          if (wrapperName === STRICT_WRAPPER && !(boundFrom && ROLE_GATES.has(boundFrom))) {
            violations.push(`${id}: withKeActor must bind the actor returned by requireKeRole()/requireKeRoleAmong()`);
          }
          if (wrapperName === OPTIONAL_WRAPPER && boundFrom !== OPTIONAL_RESOLVER) {
            violations.push(`${id}: withKeActorIfAssigned must bind the result of resolveKeActorIfAssigned(user.id)`);
          }
        }
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(body);

  if (roleGated && wrappers.has(OPTIONAL_WRAPPER)) {
    violations.push(`${id}: a role-gated action must bind its actor with withKeActor, not withKeActorIfAssigned`);
  }
  if (!roleGated && wrappers.has(STRICT_WRAPPER)) {
    violations.push(`${id}: withKeActor used without a requireKeRole() actor`);
  }
  if (wrappers.has(OPTIONAL_WRAPPER) && !ROLE_LESS_FACT_ACTIONS.has(id)) {
    violations.push(`${id}: withKeActorIfAssigned is reserved for the role-less fact actions`);
  }
  if (ROLE_LESS_FACT_ACTIONS.has(id) && !wrappers.has(OPTIONAL_WRAPPER)) {
    violations.push(`${id}: a role-less fact action must bind its actor with withKeActorIfAssigned`);
  }
  if (READ_ONLY_ACTIONS.has(id) && (roleGated || wrappers.size > 0)) {
    violations.push(`${id}: listed READ-ONLY but is role-gated or actor-bound (stale READ_ONLY_ACTIONS entry)`);
  }
  return { id, coreCalls, violations, roleGated, wrappers };
}

function isExported(node: ts.Node): boolean {
  return (ts.getCombinedModifierFlags(node as ts.Declaration) & ts.ModifierFlags.Export) !== 0;
}

/** Every exported action (function declaration or `export const x = async (...) => ...`) of one source text. */
function analyseSource(file: string, text: string): ActionReport[] {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const reports: ActionReport[] = [];
  for (const statement of source.statements) {
    if (ts.isFunctionDeclaration(statement) && statement.name && isExported(statement)) {
      reports.push(analyseAction(file, statement.name.text, statement));
    } else if (ts.isVariableStatement(statement) && isExported(statement)) {
      for (const decl of statement.declarationList.declarations) {
        const init = decl.initializer;
        if (ts.isIdentifier(decl.name) && init && (ts.isArrowFunction(init) || ts.isFunctionExpression(init))) {
          reports.push(analyseAction(file, decl.name.text, init));
        }
      }
    }
  }
  return reports;
}

function isUseServer(text: string): boolean {
  return /^\s*["']use server["'];?/.test(text);
}

function scanActions(): ActionReport[] {
  const reports: ActionReport[] = [];
  for (const file of fs.readdirSync(ACTIONS_DIR).sort()) {
    if (!file.endsWith(".ts")) continue;
    const text = fs.readFileSync(path.join(ACTIONS_DIR, file), "utf8");
    if (!isUseServer(text)) continue;
    reports.push(...analyseSource(file, text));
  }
  return reports;
}

describe("KE Server Actions — actor attribution (W5-D1b, brief §7 W2-5)", () => {
  const reports = scanActions();

  it("scans the expected action surface", () => {
    const files = new Set(reports.map((r) => r.id.split("#")[0]));
    for (const f of ["blocks.ts", "concepts.ts", "edges.ts", "facts.ts", "governance.ts", "pages.ts", "review.ts", "validation.ts"]) {
      expect(files, `missing "use server" action file ${f}`).toContain(f);
    }
    // 26 requireKeRole-gated mutations + 3 role-less fact actions + 5 reads (fails loudly if the surface changes).
    expect(reports.filter((r) => r.roleGated)).toHaveLength(26);
    expect(reports).toHaveLength(26 + ROLE_LESS_FACT_ACTIONS.size + READ_ONLY_ACTIONS.size);
  });

  it("no exported mutation action calls a KE *Core( function outside withKeActor", () => {
    const violations = reports.flatMap((r) => r.violations);
    expect(violations).toEqual([]);
  });

  it("every role-gated action binds its requireKeRole() actor with withKeActor around each Core call", () => {
    for (const r of reports.filter((x) => x.roleGated)) {
      expect(r.coreCalls, r.id).toBeGreaterThan(0);
      expect([...r.wrappers], r.id).toEqual([STRICT_WRAPPER]);
    }
  });

  it("the READ-ONLY and role-less lists are not stale", () => {
    const ids = new Set(reports.map((r) => r.id));
    for (const id of [...READ_ONLY_ACTIONS, ...ROLE_LESS_FACT_ACTIONS]) expect(ids, `stale entry ${id}`).toContain(id);
  });

  describe("the scanner itself (negative cases)", () => {
    const header = `"use server";\n`;

    it("flags an unwrapped Core call in a mutation action", () => {
      const [r] = analyseSource(
        "x.ts",
        `${header}export async function createThing(i: unknown) { const actor = await requireKeRole(); return createThingCore({ actingAs: actor.role }); }`,
      );
      expect(r.violations).toEqual(["x.ts#createThing: createThingCore(...) is called outside withKeActor"]);
    });

    it("flags a Core call next to (not inside) the withKeActor callback", () => {
      const [r] = analyseSource(
        "x.ts",
        `${header}export async function f() { const actor = await requireKeRole(); await withKeActor(actor, async () => 1); return fCore({}); }`,
      );
      expect(r.violations).toContain("x.ts#f: fCore(...) is called outside withKeActor");
    });

    it("flags a Core call passed as the ACTOR argument rather than inside the callback", () => {
      const [r] = analyseSource(
        "x.ts",
        `${header}export async function f() { const actor = await requireKeRole(); return withKeActor(fCore({}), async () => 1); }`,
      );
      expect(r.violations).toContain("x.ts#f: fCore(...) is called outside withKeActor");
    });

    it("flags a withKeActor bound to something other than the requireKeRole() actor", () => {
      const [r] = analyseSource(
        "x.ts",
        `${header}export async function f(i: { userId: string }) { const actor = await requireKeRole(); return withKeActor({ userId: i.userId, role: "governance_board" }, () => fCore({ actingAs: actor.role })); }`,
      );
      expect(r.violations).toContain("x.ts#f: withKeActor must bind the actor returned by requireKeRole()/requireKeRoleAmong()");
    });

    it("flags an exported arrow action", () => {
      const [r] = analyseSource("x.ts", `${header}export const g = async () => { const actor = await requireKeRoleAmong(["reviewer"]); return gCore({}); };`);
      expect(r.violations).toEqual(["x.ts#g: gCore(...) is called outside withKeActor"]);
    });

    it("accepts the wrapped form", () => {
      const [r] = analyseSource(
        "x.ts",
        `${header}export async function f() { const actor = await requireKeRoleAmong(["reviewer"]); return withKeActor(actor, () => fCore({ reviewerId: actor.userId })); }`,
      );
      expect(r.violations).toEqual([]);
    });
  });
});

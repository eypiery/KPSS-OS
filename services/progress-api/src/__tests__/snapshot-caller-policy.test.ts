/**
 * @fileoverview W4-E — the snapshot caller policy (`routes/snapshot-caller-policy.ts`): unit proofs of the decision, and
 * STRUCTURAL guards that keep the route from quietly going back to "any authenticated workload".
 *
 * The HTTP behaviour (real server, real repositories, a source spy) is proven in `snapshot-caller-authorization.test.ts`;
 * nothing here needs a database.
 */

import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { ServiceError } from "@kpss/contracts";
import { createServiceAuthHeaders, createServiceAuthPolicy, type RequestContext, type ServiceAuthPolicy } from "@kpss/service-core";
import { PROGRESS_SNAPSHOT_READ_API_CALLER_ID, requireProgressSnapshotCaller } from "../routes/snapshot-caller-policy.js";

// ---------------------------------------------------------------------------------------------------------
// the decision
// ---------------------------------------------------------------------------------------------------------

const CRED = {
  "read-api": "synthetic-w4e-unit-read-api-credential",
  "planner-api": "synthetic-w4e-unit-planner-credential",
  core: "synthetic-w4e-unit-core-credential",
} as const;
const LEGACY = "synthetic-w4e-unit-legacy-secret";
const NAME = "PROGRESS_SERVICE_AUTH_CALLERS_JSON";

const stage1: ServiceAuthPolicy = createServiceAuthPolicy({ registryJson: JSON.stringify(CRED), legacySecret: LEGACY, configName: NAME });
const stage0: ServiceAuthPolicy = createServiceAuthPolicy({ registryJson: undefined, legacySecret: LEGACY, configName: NAME });
const unavailable: ServiceAuthPolicy = createServiceAuthPolicy({ registryJson: undefined, legacySecret: undefined, configName: NAME });

const ctx = (headers: Record<string, string>): RequestContext =>
  ({ req: { headers: Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v])) }, requestId: "unit-req" }) as unknown as RequestContext;

function denial(policy: ServiceAuthPolicy, headers: Record<string, string>): ServiceError {
  try {
    requireProgressSnapshotCaller(ctx(headers), policy);
  } catch (e) {
    expect(e).toBeInstanceOf(ServiceError);
    return e as ServiceError;
  }
  throw new Error("expected a denial");
}

describe("W4-E policy — the decision is on the AUTHENTICATED principal's caller id", () => {
  it("the one allowlisted caller is read-api, and it is served", () => {
    expect(PROGRESS_SNAPSHOT_READ_API_CALLER_ID).toBe("read-api");
    const principal = requireProgressSnapshotCaller(ctx(createServiceAuthHeaders({ callerId: "read-api", credential: CRED["read-api"] })), stage1);
    expect(principal).toEqual({ type: "service", callerId: "read-api" });
  });

  it("every other registered workload is authenticated by the unchanged guard but refused here (403 FORBIDDEN)", () => {
    for (const caller of ["planner-api", "core"] as const) {
      const e = denial(stage1, createServiceAuthHeaders({ callerId: caller, credential: CRED[caller] }));
      expect(e.statusCode).toBe(403);
      expect(e.code).toBe("FORBIDDEN");
    }
  });

  it("the Stage-0 universal secret is refused, including with a spoofed read-api caller header (the header is NOT the authority)", () => {
    const attempts: Array<Record<string, string>> = [
      { "x-service-auth": LEGACY },
      { authorization: `Bearer ${LEGACY}` },
      { "x-service-auth": LEGACY, "x-service-caller": "read-api" },
    ];
    for (const headers of attempts) {
      expect(denial(stage0, headers).statusCode, JSON.stringify(Object.keys(headers))).toBe(403);
    }
  });

  it("crossed credentials, a bare caller header, an end-user bearer and no headers are all refused", () => {
    const refusals: Array<Record<string, string>> = [
      createServiceAuthHeaders({ callerId: "read-api", credential: CRED["planner-api"] }),
      createServiceAuthHeaders({ callerId: "read-api", credential: CRED.core }),
      createServiceAuthHeaders({ callerId: "planner-api", credential: CRED["read-api"] }),
      { "x-service-caller": "read-api" },
      { authorization: "Bearer some.user.jwt" },
      {},
    ];
    for (const headers of refusals) expect(denial(stage1, headers).statusCode).toBe(403);
  });

  it("the policy denial and the authentication denial are the SAME message (a caller cannot tell them apart)", () => {
    const authFailure = denial(stage1, {});
    const policyFailure = denial(stage1, createServiceAuthHeaders({ callerId: "planner-api", credential: CRED["planner-api"] }));
    expect(policyFailure.message).toBe(authFailure.message);
    expect(policyFailure.code).toBe(authFailure.code);
    expect(policyFailure.statusCode).toBe(authFailure.statusCode);
    expect(policyFailure.message).not.toMatch(/read-api|planner|allow|polic/i);
  });

  it("an unconfigured service-auth policy stays fail-closed (the existing distinct 'not configured' denial)", () => {
    expect(denial(unavailable, createServiceAuthHeaders({ callerId: "read-api", credential: CRED["read-api"] })).statusCode).toBe(403);
  });
});

// ---------------------------------------------------------------------------------------------------------
// structural guards
// ---------------------------------------------------------------------------------------------------------

const here = dirname(fileURLToPath(import.meta.url));
const srcRoot = resolve(here, "..");
const SNAPSHOT_PATH = "/v1/internal/progress/study-sessions/snapshot";
/** W4-N — the second Progress snapshot route (review items), under the SAME caller policy. */
const REVIEW_ITEM_SNAPSHOT_PATH = "/v1/internal/progress/review-items/snapshot";
const INTERNAL = "routes/internal.ts";

/** One snapshot route: its path, its query parser and its source read — each checked by the same detector. */
interface SnapshotRouteSpec {
  path: string;
  parse: string;
  read: string;
}
const STUDY_SESSION_ROUTE: SnapshotRouteSpec = {
  path: SNAPSHOT_PATH,
  parse: "parseStudySessionSnapshotQuery(",
  read: "getStudySessionSnapshot(",
};
const REVIEW_ITEM_ROUTE: SnapshotRouteSpec = {
  path: REVIEW_ITEM_SNAPSHOT_PATH,
  parse: "parseReviewItemSnapshotQuery(",
  read: "getReviewItemSnapshot(",
};
/** The EXACT set of snapshot routes the Progress service may register (evolved by exact entry, W4-N). */
const ALLOWED_SNAPSHOT_ROUTES: readonly string[] = [SNAPSHOT_PATH, REVIEW_ITEM_SNAPSHOT_PATH];
const POLICY = "routes/snapshot-caller-policy.ts";

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name === "dist" || name === "__tests__") continue;
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (full.endsWith(".ts")) out.push(full);
  }
  return out;
}

const stripComments = (code: string): string => code.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

const production = walk(srcRoot).map((file) => ({ file: relative(srcRoot, file).replace(/\\/g, "/"), code: stripComments(readFileSync(file, "utf8")) }));
const sourceOf = (file: string) => production.find((p) => p.file === file)!.code;

/** The text of the `server.get( … )` call that registers `path`, found by paren matching (string literals skipped). */
function routeBlock(code: string, path: string): string | null {
  const at = code.indexOf(`"${path}"`);
  if (at < 0) return null;
  const start = code.lastIndexOf("server.get(", at);
  if (start < 0) return null;
  let depth = 0;
  for (let i = start + "server.get".length; i < code.length; i += 1) {
    const ch = code[i];
    if (ch === '"' || ch === "'" || ch === "`") {
      const quote = ch;
      i += 1;
      while (i < code.length && code[i] !== quote) i += code[i] === "\\" ? 2 : 1;
      continue;
    }
    if (ch === "(") depth += 1;
    if (ch === ")") {
      depth -= 1;
      if (depth === 0) return code.slice(start, i + 1);
    }
  }
  return null;
}

/** Everything the snapshot handler must satisfy; each violation is a readable sentence. */
function checkSnapshotRoute(internalCode: string, route: SnapshotRouteSpec = STUDY_SESSION_ROUTE): string[] {
  const violations: string[] = [];
  const block = routeBlock(internalCode, route.path);
  if (!block) return ["the snapshot route is not registered in routes/internal.ts"];
  const policyAt = block.indexOf("requireProgressSnapshotCaller(");
  const parseAt = block.indexOf(route.parse);
  const readAt = block.indexOf(route.read);
  if (policyAt < 0) violations.push("the snapshot handler does not call the route-specific caller policy");
  if (readAt < 0) violations.push("the snapshot handler does not read the snapshot (guard would be vacuous)");
  if (policyAt >= 0 && parseAt >= 0 && policyAt > parseAt) violations.push("the policy runs AFTER the query is parsed");
  if (policyAt >= 0 && readAt >= 0 && policyAt > readAt) violations.push("the policy runs AFTER the snapshot is read");
  for (const forbidden of ["requireServiceAuth(", "hasValidServiceAuth(", "requireAuthenticatedUser(", "resolveActor(", "requireSystemCaller("]) {
    if (block.includes(forbidden)) violations.push(`the snapshot handler uses ${forbidden} instead of (or besides) the route policy`);
  }
  // a bare authenticate-and-discard anywhere in the file is how this regresses
  if (/requireServiceAuth\(/.test(internalCode)) violations.push("routes/internal.ts calls bare requireServiceAuth( — authenticate-and-ignore-the-principal");
  return violations;
}

/** Every `server.<verb>("…snapshot…")` registration in the given sources, as `file: path`. */
function snapshotRegistrations(sources: ReadonlyArray<{ file: string; code: string }>): string[] {
  const found: string[] = [];
  for (const p of sources) {
    for (const m of p.code.matchAll(/server\.(?:get|post|put|patch|delete)\(\s*["'`]([^"'`]+)["'`]/g)) {
      if (/snapshot/i.test(m[1])) found.push(`${p.file}: ${m[1]}`);
    }
  }
  return found.sort();
}

/** The policy must stay a tiny exact-match allowlist of exactly read-api. */
function checkPolicy(policyCode: string): string[] {
  const violations: string[] = [];
  if (!/PROGRESS_SNAPSHOT_READ_API_CALLER_ID\s*=\s*"read-api"/.test(policyCode)) violations.push("the allowed caller id constant is not exactly read-api");
  if (!/new Set\(\[PROGRESS_SNAPSHOT_READ_API_CALLER_ID\]\)/.test(policyCode)) violations.push("the allowlist is not exactly [read-api]");
  // W4-N D10 — the unchanged authentication, with the explicit projection-read-caller opt-in (the ONLY place it may appear)
  if (!/requireServiceAuth\(ctx, policy, \{ allowProjectionReadCaller: true \}\)/.test(policyCode)) violations.push("the policy does not run the unchanged authentication (with the projection snapshot opt-in) first");
  if (!/\.callerId\b/.test(policyCode) || /headers/.test(policyCode)) violations.push("the policy must decide on principal.callerId, never on raw headers");
  if (/stage0-legacy/.test(policyCode)) violations.push("the policy names stage0-legacy (it must simply not be allowlisted)");
  if (/\*|startsWith|endsWith|RegExp|\.test\(|\.includes\(|\.match\(|process\.env|return\s+true|\|\|\s*true/.test(policyCode)) {
    violations.push("the policy contains a wildcard / pattern / environment / allow-all construct");
  }
  return violations;
}

describe("W4-E structural guard — the snapshot route cannot silently revert to 'any authenticated workload'", () => {
  it("scans the real Progress production sources (not vacuous)", () => {
    expect(production.length).toBeGreaterThan(30);
    expect(production.map((p) => p.file)).toEqual(expect.arrayContaining([INTERNAL, POLICY]));
    const block = routeBlock(sourceOf(INTERNAL), SNAPSHOT_PATH);
    expect(block).not.toBeNull();
    expect(block!.length).toBeGreaterThan(100);
    expect(block).toContain("getStudySessionSnapshot(");
  });

  it("A — exactly ONE production registration of the snapshot route exists, in routes/internal.ts", () => {
    const registrations = production.flatMap((p) => (p.code.split(`"${SNAPSHOT_PATH}"`).length - 1 > 0 ? [`${p.file} x${p.code.split(`"${SNAPSHOT_PATH}"`).length - 1}`] : []));
    expect(registrations).toEqual([`${INTERNAL} x1`]);
  });

  it("B/C — the snapshot handler authorizes the caller (policy → parse → read), with no bare requireServiceAuth anywhere in the file", () => {
    expect(checkSnapshotRoute(sourceOf(INTERNAL))).toEqual([]);
  });

  it("D/E/F — the policy is an exact-match allowlist of exactly read-api: no wildcard, no pattern, no env, no stage0-legacy", () => {
    expect(checkPolicy(sourceOf(POLICY))).toEqual([]);
  });

  it("G — no alternate snapshot endpoint exists: the ONLY snapshot registrations are the exact allowed routes in routes/internal.ts, and each source is read only by its one handler", () => {
    expect(snapshotRegistrations(production)).toEqual(ALLOWED_SNAPSHOT_ROUTES.map((path) => `${INTERNAL}: ${path}`).sort());
    const readers = production.filter((p) => p.code.includes(".getStudySessionSnapshot(")).map((p) => p.file);
    expect(readers).toEqual([INTERNAL]);
    expect(sourceOf(INTERNAL).match(/\.getStudySessionSnapshot\(/g)).toHaveLength(1);
    // W4-N — the review-item source likewise
    const reviewReaders = production.filter((p) => p.code.includes(".getReviewItemSnapshot(")).map((p) => p.file);
    expect(reviewReaders).toEqual([INTERNAL]);
    expect(sourceOf(INTERNAL).match(/\.getReviewItemSnapshot\(/g)).toHaveLength(1);
  });

  it("W4-N — the review-item snapshot handler obeys the SAME rules (policy → parse → read, nothing else), exactly once", () => {
    const registrations = production.flatMap((p) =>
      p.code.split(`"${REVIEW_ITEM_SNAPSHOT_PATH}"`).length - 1 > 0 ? [`${p.file} x${p.code.split(`"${REVIEW_ITEM_SNAPSHOT_PATH}"`).length - 1}`] : [],
    );
    expect(registrations).toEqual([`${INTERNAL} x1`]);
    expect(checkSnapshotRoute(sourceOf(INTERNAL), REVIEW_ITEM_ROUTE)).toEqual([]);
  });

  describe("the detectors BITE (each fires on a synthetic regression, none on the real code)", () => {
    const handler = (body: string) =>
      `server.get("${SNAPSHOT_PATH}", async (ctx) => {\n${body}\n});`;
    const good = handler("requireProgressSnapshotCaller(ctx, policy);\nconst request = parseStudySessionSnapshotQuery(ctx.query);\nreturn await source.getStudySessionSnapshot(request);");

    it("passes the well-formed handler", () => {
      expect(checkSnapshotRoute(good)).toEqual([]);
    });

    it("flags authenticate-and-ignore, a missing policy call, a policy after parse, a policy after read, and the mixed user-or-service actor", () => {
      expect(checkSnapshotRoute(handler("requireServiceAuth(ctx, policy);\nconst request = parseStudySessionSnapshotQuery(ctx.query);\nreturn await source.getStudySessionSnapshot(request);")).length).toBeGreaterThan(0);
      expect(checkSnapshotRoute(handler("const request = parseStudySessionSnapshotQuery(ctx.query);\nreturn await source.getStudySessionSnapshot(request);")).join()).toMatch(/does not call the route-specific caller policy/);
      expect(checkSnapshotRoute(handler("const request = parseStudySessionSnapshotQuery(ctx.query);\nrequireProgressSnapshotCaller(ctx, policy);\nreturn await source.getStudySessionSnapshot(request);")).join()).toMatch(/AFTER the query is parsed/);
      expect(checkSnapshotRoute(handler("const r = await source.getStudySessionSnapshot({ userId: 'x' });\nrequireProgressSnapshotCaller(ctx, policy);\nconst request = parseStudySessionSnapshotQuery(ctx.query);\nreturn r;")).join()).toMatch(/AFTER the snapshot is read/);
      expect(checkSnapshotRoute(handler("const u = resolveActor(ctx, 'x');\nrequireProgressSnapshotCaller(ctx, policy);\nreturn await source.getStudySessionSnapshot({ userId: u });")).join()).toMatch(/resolveActor\(/);
      expect(checkSnapshotRoute("// nothing registered here\n")).toEqual(["the snapshot route is not registered in routes/internal.ts"]);
    });

    it("W4-N — flags a review-item handler with a missing policy / policy after parse, and an unexpected extra snapshot route", () => {
      const reviewHandler = (body: string) => `server.get("${REVIEW_ITEM_SNAPSHOT_PATH}", async (ctx) => {\n${body}\n});`;
      const goodReview = reviewHandler("requireProgressSnapshotCaller(ctx, policy);\nconst request = parseReviewItemSnapshotQuery(ctx.query);\nreturn await source.getReviewItemSnapshot(request);");
      expect(checkSnapshotRoute(goodReview, REVIEW_ITEM_ROUTE)).toEqual([]);
      expect(checkSnapshotRoute(reviewHandler("const request = parseReviewItemSnapshotQuery(ctx.query);\nreturn await source.getReviewItemSnapshot(request);"), REVIEW_ITEM_ROUTE).join()).toMatch(/does not call the route-specific caller policy/);
      expect(checkSnapshotRoute(reviewHandler("const request = parseReviewItemSnapshotQuery(ctx.query);\nrequireProgressSnapshotCaller(ctx, policy);\nreturn await source.getReviewItemSnapshot(request);"), REVIEW_ITEM_ROUTE).join()).toMatch(/AFTER the query is parsed/);
      expect(checkSnapshotRoute(reviewHandler("requireServiceAuth(ctx, policy);\nreturn await source.getReviewItemSnapshot({ userId: 'x' });"), REVIEW_ITEM_ROUTE).length).toBeGreaterThan(0);
      const extra = [...production, { file: "routes/extra.ts", code: 'server.get("/v1/internal/progress/insights/snapshot", h);' }];
      expect(snapshotRegistrations(extra)).not.toEqual(ALLOWED_SNAPSHOT_ROUTES.map((path) => `${INTERNAL}: ${path}`).sort());
      expect(snapshotRegistrations(extra)).toContain("routes/extra.ts: /v1/internal/progress/insights/snapshot");
    });

    it("flags a bare requireServiceAuth( elsewhere in the file even when the handler itself looks fine", () => {
      expect(checkSnapshotRoute(`${good}\nrequireServiceAuth(ctx, policy);`).join()).toMatch(/bare requireServiceAuth/);
    });

    const goodPolicy = [
      'export const PROGRESS_SNAPSHOT_READ_API_CALLER_ID = "read-api";',
      "const ALLOWED_PROGRESS_SNAPSHOT_CALLERS = new Set([PROGRESS_SNAPSHOT_READ_API_CALLER_ID]);",
      "export function requireProgressSnapshotCaller(ctx, policy) {",
      "  const principal = requireServiceAuth(ctx, policy, { allowProjectionReadCaller: true });",
      "  if (!ALLOWED_PROGRESS_SNAPSHOT_CALLERS.has(principal.callerId)) throw createForbiddenError(DENIAL_MESSAGE, ctx.requestId);",
      "  return principal;",
      "}",
    ].join("\n");

    it("passes the well-formed policy", () => {
      expect(checkPolicy(goodPolicy)).toEqual([]);
    });

    it("flags an extra caller, a wildcard / prefix / pattern match, an environment allowlist, stage0-legacy, an allow-all and a header-based decision", () => {
      const flagged = (mutated: string) => expect(checkPolicy(mutated).length, mutated.split("\n")[1]).toBeGreaterThan(0);
      flagged(goodPolicy.replace("new Set([PROGRESS_SNAPSHOT_READ_API_CALLER_ID])", 'new Set([PROGRESS_SNAPSHOT_READ_API_CALLER_ID, "planner-api"])'));
      flagged(goodPolicy.replace("ALLOWED_PROGRESS_SNAPSHOT_CALLERS.has(principal.callerId)", 'principal.callerId.startsWith("read-api")'));
      flagged(goodPolicy.replace("ALLOWED_PROGRESS_SNAPSHOT_CALLERS.has(principal.callerId)", "/^read-api/.test(principal.callerId)"));
      flagged(goodPolicy.replace("new Set([PROGRESS_SNAPSHOT_READ_API_CALLER_ID])", "new Set(process.env.CALLERS.split(','))"));
      flagged(goodPolicy.replace('"read-api";', '"read-api"; // allowed\nconst STAGE0 = "stage0-legacy";'));
      flagged(goodPolicy.replace("if (!ALLOWED_PROGRESS_SNAPSHOT_CALLERS.has(principal.callerId))", "if (false)").replace("return principal;", "return true;"));
      flagged(goodPolicy.replace("principal.callerId", 'String(ctx.req.headers["x-service-caller"])'));
      flagged(goodPolicy.replace("requireServiceAuth(ctx, policy, { allowProjectionReadCaller: true })", "undefined"));
      // W4-N D10 — dropping the opt-in (read-api would then be refused centrally) is flagged too
      flagged(goodPolicy.replace("requireServiceAuth(ctx, policy, { allowProjectionReadCaller: true })", "requireServiceAuth(ctx, policy)"));
    });
  });
});

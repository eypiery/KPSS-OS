/**
 * W10-A2 — the ai-api scope fence (WAVE10 §4 W10-A2 item 5; §M44 "no foreign-domain DB access", §AI18).
 *
 * Static, hermetic (file reads only). Every non-test source file under `services/ai-api/src` is scanned with comments
 * stripped, and every detector is proven to BITE on planted text:
 *
 *  1. OUTBOUND HTTP: the one owner/content `fetch(` lives in `sources/owner-http.ts`. The only other `fetch(` calls are
 *     the two MODEL-PROVIDER transports (NIM chat and embeddings), which are not owner calls (they never import
 *     owner-http and never name an owner route).
 *  2. OWNER-HTTP IMPORTERS ⊆ `sources/**`, `tools/owner-command-port.ts`, `retrieval/content-delivery-client.ts`, plus ONE
 *     recorded composition carve-out: `orchestration/context-builder.ts` (W10-A1's file, outside A2's ownership) imports
 *     exactly `createOwnerHttpClient` to construct the owner clients and sends no request itself.
 *  3. OUTBOUND ROUTES ⊆ the seven routes of the brief: progress / exams `ai-context`, planner today, settings user,
 *     read-api AI learner context (through the contract constant), content manifest and content artifacts. Outside
 *     `routes/**` (the inbound routes):
 *      a. every `/v1/...` path spelled in code must be one of them;
 *      b. a route constant is imported from `@kpss/contracts` only when allowlisted (`AI_LEARNER_CONTEXT_ROUTE_PATH`):
 *         any other `*_PATH*` / `*_ROUTE*` named import (aliased or not), and any namespace, default, dynamic or
 *         star import of the package (which cannot be checked by name), fails;
 *      c. every request call (`.get|post|put|patch|delete|request({ path: X`) must name an allowed route: an allowed
 *         literal, the allowlisted contract constant imported under its own name, or a constant declared in the same
 *         file as an allowed literal (a template only as `${PREFIX}…` over an allowed prefix route). Anything else (a
 *         variable, a member access, a constant from elsewhere) fails. `sources/owner-http.ts` (the transport) and
 *         `tools/owner-command-port.ts` (its paths are the tool registry's, constrained there to `/v1/internal/…`)
 *         are out of scope of (c).
 *  4. POST is sent only by `tools/owner-command-port.ts` (through owner-http); no other non-route file calls `.post(`.
 *  5. No BFF alias (`@/`), no `drizzle-orm`, no `*_DATABASE_URL` except `AI_DATABASE_URL` / `TEST_AI_DATABASE_URL`.
 *  6. ENV is read only in `config.ts` (D-W10-6). The env reads that pre-date Wave 10 are pinned key for key in
 *     {@link LEGACY_ENV_READS} (no new key, no new file); the one dynamic read is the governed catalog lookup in
 *     `domain/models.ts` (`dynamicEnvAccessExceptions`, C13).
 */

import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { beforeAll, describe, expect, it } from "vitest";
import { AI_LEARNER_CONTEXT_ROUTE_PATH } from "@kpss/contracts";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.resolve(HERE, "..");

// ---------------------------------------------------------------------------------------------------------------------
// The rules
// ---------------------------------------------------------------------------------------------------------------------

const OWNER_HTTP = "sources/owner-http.ts";
const MODEL_PROVIDER_TRANSPORTS: ReadonlySet<string> = new Set(["providers/nvidia-chat-client.ts", "providers/nvidia-embedding-provider.ts"]);
const OWNER_HTTP_IMPORTER_FILES: ReadonlySet<string> = new Set(["tools/owner-command-port.ts", "retrieval/content-delivery-client.ts"]);
const COMPOSITION_CARVE_OUT = "orchestration/context-builder.ts";
const COMPOSITION_CARVE_OUT_IMPORT = 'import { createOwnerHttpClient } from "../sources/owner-http.js";';
const POST_SENDER = "tools/owner-command-port.ts";

/** The outbound routes of WAVE10 §4 W10-A2 item 5 (`:artifactKey` is spelled as its prefix in code). */
export const ALLOWED_OUTBOUND_ROUTES: readonly string[] = [
  "/v1/internal/progress/ai-context",
  "/v1/internal/exams/ai-context",
  "/v1/planner/today",
  "/v1/internal/settings/user",
  AI_LEARNER_CONTEXT_ROUTE_PATH,
  "/v1/content/manifest",
  "/v1/content/artifacts/",
];

/** Env reads that pre-date Wave 10, pinned exactly (file → keys). Anything else outside `config.ts` fails. */
export const LEGACY_ENV_READS: Readonly<Record<string, readonly string[]>> = {
  "index.ts": ["NODE_ENV"],
  "db/migrate.ts": ["AI_DATABASE_URL", "NODE_ENV", "TEST_AI_DATABASE_URL"],
  "providers/nvidia-chat-client.ts": ["NVIDIA_NIM_API_KEY"],
  "providers/nvidia-nim-provider.ts": ["NVIDIA_NIM_API_KEY", "NVIDIA_NIM_BASE_URL"],
  "providers/nvidia-safety-provider.ts": ["NVIDIA_NIM_API_KEY", "NVIDIA_NIM_BASE_URL"],
  "providers/nvidia-vision-provider.ts": ["NVIDIA_NIM_API_KEY", "NVIDIA_NIM_BASE_URL"],
};
/** The `@kpss/contracts` route constants an outbound client may use (WAVE10 §4 W10-A2 item 5). */
export const ALLOWED_CONTRACT_ROUTE_CONSTANTS: ReadonlySet<string> = new Set(["AI_LEARNER_CONTEXT_ROUTE_PATH"]);
const DYNAMIC_ENV_READ = { file: "domain/models.ts", expression: "process.env[entry.envVar]" } as const;
const ALLOWED_DATABASE_URL_KEYS: ReadonlySet<string> = new Set(["AI_DATABASE_URL", "TEST_AI_DATABASE_URL"]);

// ---------------------------------------------------------------------------------------------------------------------
// The detectors (pure: file path relative to src/, and its text)
// ---------------------------------------------------------------------------------------------------------------------

/** Removes block comments and line comments (a `//` preceded by `:` or a quote, i.e. inside a URL string, is kept). */
export function stripComments(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split("\n")
    .map((line) => line.replace(/(^|[^:"'`\\])\/\/.*$/, "$1"))
    .join("\n");
}

const OWNER_HTTP_IMPORT_RE = /from\s+["'](?:\.\.?\/)+(?:sources\/)?owner-http\.js["']/;

export function importsOwnerHttp(code: string): boolean {
  return OWNER_HTTP_IMPORT_RE.test(code);
}

const isRouteFile = (file: string) => file.startsWith("routes/");

export function fetchViolations(file: string, code: string): string[] {
  if (!/\bfetch\s*\(/.test(code)) return [];
  if (file === OWNER_HTTP) return [];
  if (MODEL_PROVIDER_TRANSPORTS.has(file)) {
    const out: string[] = [];
    if (importsOwnerHttp(code)) out.push(`${file}: a model-provider transport imports owner-http`);
    if (/\/v1\/(internal|planner|content)\b/.test(code)) out.push(`${file}: a model-provider transport names an owner route`);
    return out;
  }
  return [`${file}: fetch( outside sources/owner-http.ts`];
}

export function ownerHttpImportViolations(file: string, code: string): string[] {
  if (!importsOwnerHttp(code) || file === OWNER_HTTP) return [];
  if (file.startsWith("sources/") || OWNER_HTTP_IMPORTER_FILES.has(file)) return [];
  if (file === COMPOSITION_CARVE_OUT) {
    const importLines = code.split("\n").filter((l) => OWNER_HTTP_IMPORT_RE.test(l));
    return importLines.length === 1 && importLines[0]!.trim() === COMPOSITION_CARVE_OUT_IMPORT
      ? []
      : [`${file}: the composition carve-out may import exactly { createOwnerHttpClient } from owner-http`];
  }
  return [`${file}: imports owner-http outside the allowed importers`];
}

export function routeViolations(file: string, code: string): string[] {
  if (isRouteFile(file)) return [];
  const out: string[] = [];
  for (const match of code.matchAll(/\/v1\/[A-Za-z0-9_\-/:.]*/g)) {
    const route = match[0];
    if (!ALLOWED_OUTBOUND_ROUTES.includes(route)) out.push(`${file}: outbound route ${route} is not in the allowed set`);
  }
  return out;
}

const CONTRACTS = `["']@kpss\\/contracts["']`;
const ROUTE_LIKE_NAME_RE = /_(?:ROUTE|PATH)/;
const NAMED_CONTRACT_IMPORT_RE = new RegExp(`\\b(?:import|export)\\s+(?:type\\s+)?\\{([^}]*)\\}\\s*from\\s*${CONTRACTS}`, "g");
const UNCHECKABLE_CONTRACT_IMPORT_RES: readonly RegExp[] = [
  new RegExp(`\\bimport\\s+(?:type\\s+)?\\*\\s*as\\s+[A-Za-z_$][\\w$]*\\s+from\\s*${CONTRACTS}`),
  new RegExp(`\\bimport\\s+[A-Za-z_$][\\w$]*\\s*(?:,\\s*\\{[^}]*\\}\\s*)?from\\s*${CONTRACTS}`),
  new RegExp(`\\bexport\\s+\\*\\s*(?:as\\s+[A-Za-z_$][\\w$]*\\s+)?from\\s*${CONTRACTS}`),
  new RegExp(`\\b(?:require|import)\\s*\\(\\s*${CONTRACTS}`),
];

/** The names a file imports from `@kpss/contracts` (`[imported, local]`), from every named import / re-export clause. */
function namedContractImports(code: string): Array<[string, string]> {
  const out: Array<[string, string]> = [];
  for (const match of code.matchAll(NAMED_CONTRACT_IMPORT_RE)) {
    for (const spec of match[1]!.split(",")) {
      const [imported, local] = spec.trim().replace(/^type\s+/, "").split(/\s+as\s+/).map((part) => part.trim());
      if (imported) out.push([imported, local ?? imported]);
    }
  }
  return out;
}

export function contractRouteImportViolations(file: string, code: string): string[] {
  if (isRouteFile(file)) return [];
  const out: string[] = [];
  if (UNCHECKABLE_CONTRACT_IMPORT_RES.some((re) => re.test(code))) {
    out.push(`${file}: a namespace, default, star or dynamic @kpss/contracts import cannot be route-checked`);
  }
  for (const [imported] of namedContractImports(code)) {
    if (ROUTE_LIKE_NAME_RE.test(imported) && !ALLOWED_CONTRACT_ROUTE_CONSTANTS.has(imported)) {
      out.push(`${file}: route constant ${imported} from @kpss/contracts is not in the allowed set`);
    }
  }
  return out;
}

/** The string a same-file `const NAME = "…"` declares (an `as const` / type annotation allowed), or undefined. */
function localLiteral(name: string, code: string): string | undefined {
  const escaped = name.replace(/\$/g, "\\$");
  const m = new RegExp(`\\bconst\\s+${escaped}\\s*(?::[^=]+)?=\\s*(["'\`])([^"'\`$]*)\\1`).exec(code);
  return m?.[2];
}

const ALLOWED_PREFIX_ROUTES = ALLOWED_OUTBOUND_ROUTES.filter((route) => route.endsWith("/"));

function isAllowedPathExpression(value: string, code: string): boolean {
  const literal = /^(["'])([^"'`]*)\1$/.exec(value);
  if (literal) return ALLOWED_OUTBOUND_ROUTES.includes(literal[2]!);
  const identifier = /^[A-Za-z_$][\w$]*$/.exec(value);
  if (identifier) {
    const name = identifier[0];
    if (ALLOWED_CONTRACT_ROUTE_CONSTANTS.has(name)) {
      return namedContractImports(code).some(([imported, local]) => imported === name && local === name);
    }
    const declared = localLiteral(name, code);
    return declared !== undefined && ALLOWED_OUTBOUND_ROUTES.includes(declared);
  }
  const template = /^`\$\{([A-Za-z_$][\w$]*)\}[^`]*`$/.exec(value);
  if (template) {
    const declared = localLiteral(template[1]!, code);
    return declared !== undefined && ALLOWED_PREFIX_ROUTES.includes(declared);
  }
  return false;
}

const REQUEST_PATH_RE = /\.(?:get|post|put|patch|delete|request)\s*\(\s*\{\s*path\s*:\s*(`[^`]*`|"[^"]*"|'[^']*'|[^,}\n]+)/g;

export function requestPathViolations(file: string, code: string): string[] {
  if (isRouteFile(file) || file === OWNER_HTTP || file === POST_SENDER) return [];
  const out: string[] = [];
  for (const match of code.matchAll(REQUEST_PATH_RE)) {
    const value = match[1]!.trim();
    if (!isAllowedPathExpression(value, code)) out.push(`${file}: request path ${value} is not an allowed outbound route`);
  }
  return out;
}

export function postViolations(file: string, code: string): string[] {
  if (isRouteFile(file) || file === POST_SENDER || file === OWNER_HTTP) return [];
  return /\.post\s*\(/.test(code) ? [`${file}: .post( outside tools/owner-command-port.ts`] : [];
}

export function importAndDatabaseViolations(file: string, code: string): string[] {
  const out: string[] = [];
  if (/(?:from\s+|require\s*\(\s*|import\s*\(\s*)["']@\//.test(code)) out.push(`${file}: BFF alias import @/`);
  if (/["']drizzle-orm/.test(code)) out.push(`${file}: drizzle-orm`);
  for (const match of code.matchAll(/\b[A-Z0-9_]*_DATABASE_URL\b/g)) {
    if (!ALLOWED_DATABASE_URL_KEYS.has(match[0])) out.push(`${file}: ${match[0]}`);
  }
  return out;
}

export function envViolations(file: string, code: string): string[] {
  if (file === "config.ts" || !/process\.env/.test(code)) return [];
  const out: string[] = [];
  let rest = code;
  if (file === DYNAMIC_ENV_READ.file) rest = rest.split(DYNAMIC_ENV_READ.expression).join("");
  const keys = new Set([...rest.matchAll(/process\.env\.([A-Za-z0-9_]+)/g)].map((m) => m[1]!));
  const allowed = new Set(LEGACY_ENV_READS[file] ?? []);
  for (const key of keys) if (!allowed.has(key)) out.push(`${file}: env read ${key} outside config.ts`);
  if (/process\.env(?!\.[A-Za-z0-9_])/.test(rest)) out.push(`${file}: a dynamic or whole-object env read outside config.ts`);
  return out;
}

function allViolations(file: string, source: string): string[] {
  const code = stripComments(source);
  return [
    ...fetchViolations(file, code),
    ...ownerHttpImportViolations(file, code),
    ...routeViolations(file, code),
    ...contractRouteImportViolations(file, code),
    ...requestPathViolations(file, code),
    ...postViolations(file, code),
    ...importAndDatabaseViolations(file, code),
    ...envViolations(file, code),
  ];
}

// ---------------------------------------------------------------------------------------------------------------------
// The real tree
// ---------------------------------------------------------------------------------------------------------------------

async function listSources(dir: string, prefix = ""): Promise<string[]> {
  const out: string[] = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      if (entry.name === "__tests__" || entry.name === "node_modules" || entry.name === "dist") continue;
      out.push(...(await listSources(path.join(dir, entry.name), rel)));
    } else if (/\.(ts|mts|cts|js|mjs)$/.test(entry.name) && !/\.(test|spec)\./.test(entry.name)) {
      out.push(rel);
    }
  }
  return out.sort();
}

let files: Map<string, string>;

beforeAll(async () => {
  files = new Map();
  for (const rel of await listSources(SRC)) files.set(rel, await readFile(path.join(SRC, rel), "utf8"));
});

describe("W10-A2 ai-api scope fence — the real tree", () => {
  it("scans the real service (not vacuous): routes, orchestration, sources, retrieval, tools, providers", () => {
    const names = [...files.keys()];
    expect(names.length).toBeGreaterThan(50);
    for (const expected of [
      "app.ts",
      "config.ts",
      OWNER_HTTP,
      "sources/read-api-ai-context-client.ts",
      "orchestration/chat-service.ts",
      "orchestration/context-source-projection.ts",
      "routes/internal-coach.ts",
      "retrieval/content-delivery-client.ts",
      "tools/owner-command-port.ts",
      ...MODEL_PROVIDER_TRANSPORTS,
    ]) {
      expect(names, expected).toContain(expected);
    }
    for (const gone of ["domain/ai-service.ts", "domain/router.ts", "domain/critic-pipeline.ts", "domain/image-input.ts"]) {
      expect(names, gone).not.toContain(gone);
    }
  });

  it("no file violates any rule", () => {
    const found = [...files].flatMap(([file, source]) => allViolations(file, source));
    expect(found).toEqual([]);
  });

  it("the one owner/content fetch is owner-http's; the importers are exactly the allowed set (incl. the recorded carve-out)", () => {
    const fetchers = [...files].filter(([, s]) => /\bfetch\s*\(/.test(stripComments(s))).map(([f]) => f).sort();
    expect(fetchers).toEqual([...MODEL_PROVIDER_TRANSPORTS, OWNER_HTTP].sort());
    const importers = [...files].filter(([f, s]) => f !== OWNER_HTTP && importsOwnerHttp(stripComments(s))).map(([f]) => f);
    expect(importers).toEqual(expect.arrayContaining([...OWNER_HTTP_IMPORTER_FILES, COMPOSITION_CARVE_OUT, "sources/read-api-ai-context-client.ts", "sources/progress-ai-context-client.ts"]));
    for (const f of importers) expect(f.startsWith("sources/") || OWNER_HTTP_IMPORTER_FILES.has(f) || f === COMPOSITION_CARVE_OUT, f).toBe(true);
  });

  it("every allowed outbound route is really spelled by its client (no stale entry); read-api goes through the contract constant", () => {
    const code = [...files].filter(([f]) => !isRouteFile(f)).map(([, s]) => stripComments(s)).join("\n");
    for (const route of ALLOWED_OUTBOUND_ROUTES.filter((r) => r !== AI_LEARNER_CONTEXT_ROUTE_PATH)) expect(code, route).toContain(`"${route}"`);
    expect(AI_LEARNER_CONTEXT_ROUTE_PATH).toBe("/v1/internal/ai-learner-context");
    const readApiClient = stripComments(files.get("sources/read-api-ai-context-client.ts")!);
    expect(readApiClient).toMatch(/path:\s*AI_LEARNER_CONTEXT_ROUTE_PATH\b/);
    expect(readApiClient).not.toMatch(/\.post\s*\(/);
  });

  it("route constants from @kpss/contracts outside routes/** are exactly the read-api client's AI_LEARNER_CONTEXT_ROUTE_PATH; every request path is checked", () => {
    const routeImports = [...files]
      .filter(([f]) => !isRouteFile(f))
      .flatMap(([f, s]) => namedContractImports(stripComments(s)).filter(([name]) => ROUTE_LIKE_NAME_RE.test(name)).map(([name]) => `${f}:${name}`));
    expect(routeImports).toEqual(["sources/read-api-ai-context-client.ts:AI_LEARNER_CONTEXT_ROUTE_PATH"]);
    // not vacuous: the detector sees the request calls of every outbound client in the real tree
    const requestFiles = [...files]
      .filter(([f]) => !isRouteFile(f) && f !== OWNER_HTTP && f !== POST_SENDER)
      .filter(([, s]) => [...stripComments(s).matchAll(REQUEST_PATH_RE)].length > 0)
      .map(([f]) => f)
      .sort();
    expect(requestFiles).toEqual([
      "retrieval/content-delivery-client.ts",
      "sources/exams-ai-context-client.ts",
      "sources/planner-today-client.ts",
      "sources/progress-ai-context-client.ts",
      "sources/read-api-ai-context-client.ts",
      "sources/settings-user-client.ts",
    ]);
  });

  it("the coach route is served only behind its flag and authorizes exactly core through requireServiceAuth(ctx, policy)", () => {
    const route = stripComments(files.get("routes/internal-coach.ts")!);
    expect(route).toContain("requireServiceAuth(ctx, policy)");
    expect(route).toContain("new Set([AI_COACH_ASK_CALLER])");
    expect(route).not.toMatch(/allowProjectionReadCaller|allowLearnerStateEvidenceCaller|allowLearningBaselineCaller/);
    const index = stripComments(files.get("routes/index.ts")!);
    expect(index).toMatch(/if \(coachService\) \{\s*registerInternalCoachRoute\(/);
    const app = stripComments(files.get("app.ts")!);
    expect(app).toMatch(/if \(config\.orchestration\.coachOrchestrationEnabled\) \{/);
  });
});

describe("W10-A2 ai-api scope fence — every detector BITES", () => {
  it("a planted fetch( outside owner-http, and an owner route or owner-http import in a model transport", () => {
    expect(allViolations("orchestration/coach-service.ts", "await fetch(url);")).toEqual(["orchestration/coach-service.ts: fetch( outside sources/owner-http.ts"]);
    expect(allViolations("sources/progress-ai-context-client.ts", "const r = await fetch (u);")).toHaveLength(1);
    expect(fetchViolations("providers/nvidia-chat-client.ts", 'await fetch(`${base}/v1/internal/progress/ai-context`);')).toHaveLength(1);
    expect(fetchViolations("providers/nvidia-chat-client.ts", 'import { x } from "../sources/owner-http.js";\nawait fetch(u);')).toHaveLength(1);
    expect(fetchViolations("providers/nvidia-chat-client.ts", "await fetch(url);")).toEqual([]);
    // a comment never counts
    expect(allViolations("orchestration/coach-service.ts", "// fetch(url) is forbidden here\n/* fetch(x) */")).toEqual([]);
  });

  it("a planted owner-http importer, and a widened composition carve-out", () => {
    expect(allViolations("orchestration/coach-service.ts", 'import { createOwnerHttpClient } from "../sources/owner-http.js";')).toEqual([
      "orchestration/coach-service.ts: imports owner-http outside the allowed importers",
    ]);
    expect(allViolations("retrieval/index.ts", 'import type { OwnerHttpClient } from "../sources/owner-http.js";')).toHaveLength(1);
    expect(allViolations(COMPOSITION_CARVE_OUT, COMPOSITION_CARVE_OUT_IMPORT)).toEqual([]);
    expect(allViolations(COMPOSITION_CARVE_OUT, 'import { createOwnerHttpClient, createPublicHttpClient } from "../sources/owner-http.js";')).toHaveLength(1);
    expect(allViolations("sources/new-owner-client.ts", 'import type { OwnerHttpClient } from "./owner-http.js";')).toEqual([]);
  });

  it("a planted outbound route (literal or template) outside the allowed set; inbound routes/** are out of scope", () => {
    expect(allViolations("sources/progress-ai-context-client.ts", 'const PATH = "/v1/internal/progress/study-sessions";')).toEqual([
      "sources/progress-ai-context-client.ts: outbound route /v1/internal/progress/study-sessions is not in the allowed set",
    ]);
    expect(allViolations("tools/registry.ts", "const p = `${base}/v1/internal/planner/tasks`;")).toHaveLength(1);
    expect(allViolations("retrieval/x.ts", 'const p = "/v1/content/secure/artifacts";')).toHaveLength(1);
    expect(allViolations("sources/x.ts", 'const p = "/v1/planner/today";')).toEqual([]);
    expect(allViolations("routes/chat.ts", 'server.post("/v1/chat", h);')).toEqual([]);
  });

  it("a planted non-allowlisted contract route constant (named, aliased, re-exported, type-mixed) or an uncheckable contracts import", () => {
    const planted = 'import { LEARNER_HOME_ROUTE_PATH } from "@kpss/contracts";\nawait http.get({ path: LEARNER_HOME_ROUTE_PATH, query: { userId } });';
    expect(allViolations("sources/progress-ai-context-client.ts", planted)).toEqual([
      "sources/progress-ai-context-client.ts: route constant LEARNER_HOME_ROUTE_PATH from @kpss/contracts is not in the allowed set",
      "sources/progress-ai-context-client.ts: request path LEARNER_HOME_ROUTE_PATH is not an allowed outbound route",
    ]);
    for (const name of ["LEARNING_BASELINE_PATH", "PLANNER_BASELINE_PATH", "AI_COACH_ASK_ROUTE_PATH", "LEGACY_LEARNER_STATE_EVIDENCE_PATHS"]) {
      expect(contractRouteImportViolations("sources/x.ts", `import { isX, ${name} } from "@kpss/contracts";`), name).toHaveLength(1);
    }
    expect(contractRouteImportViolations("sources/x.ts", 'import {\n  type generated,\n  LEARNER_HOME_ROUTE_PATH as AI_LEARNER_CONTEXT_ROUTE_PATH,\n} from "@kpss/contracts";')).toHaveLength(1);
    expect(contractRouteImportViolations("tools/x.ts", 'export { PLANNER_BASELINE_PATH } from "@kpss/contracts";')).toHaveLength(1);
    expect(contractRouteImportViolations("sources/x.ts", 'import * as contracts from "@kpss/contracts";')).toHaveLength(1);
    expect(contractRouteImportViolations("sources/x.ts", 'import contracts from "@kpss/contracts";')).toHaveLength(1);
    expect(contractRouteImportViolations("sources/x.ts", 'export * from "@kpss/contracts";')).toHaveLength(1);
    expect(contractRouteImportViolations("sources/x.ts", 'const c = await import("@kpss/contracts");')).toHaveLength(1);
    // the allowlisted constant, other contract names, and inbound routes/** pass
    expect(contractRouteImportViolations("sources/x.ts", 'import { AI_LEARNER_CONTEXT_ROUTE_PATH, isGetAiLearnerContextResponse, type generated } from "@kpss/contracts";')).toEqual([]);
    expect(contractRouteImportViolations("routes/internal-coach.ts", 'import { AI_COACH_ASK_ROUTE_PATH } from "@kpss/contracts";')).toEqual([]);
    expect(contractRouteImportViolations("sources/x.ts", 'import { createOwnerHttpClient } from "./owner-http.js";')).toEqual([]);
  });

  it("a planted request path that is not an allowed route (variable, member, foreign constant, suffixed template, shadowed allowlist name)", () => {
    expect(requestPathViolations("sources/x.ts", "await http.get({ path: somePath });")).toHaveLength(1);
    expect(requestPathViolations("sources/x.ts", "await http.get({ path: routes.home });")).toHaveLength(1);
    expect(requestPathViolations("sources/x.ts", 'import { HOME_PATH } from "./other.js";\nawait http.get({ path: HOME_PATH });')).toHaveLength(1);
    expect(requestPathViolations("sources/x.ts", 'const P = "/internal/home";\nawait http.get({ path: P });')).toHaveLength(1);
    expect(requestPathViolations("sources/x.ts", 'const P = "/v1/planner/today";\nawait http.get({ path: `${P}/extra` });')).toHaveLength(1);
    expect(requestPathViolations("sources/x.ts", 'const AI_LEARNER_CONTEXT_ROUTE_PATH = "/v1/learner/home";\nawait http.get({ path: AI_LEARNER_CONTEXT_ROUTE_PATH });')).toHaveLength(1);
    expect(requestPathViolations("retrieval/x.ts", "await http.artifact.get({\n  path: `/v1/learner/${id}`,\n});")).toHaveLength(1);
    // allowed forms pass
    expect(requestPathViolations("sources/x.ts", 'export const P = "/v1/planner/today" as const;\nawait http.get({ path: P, query: {} });')).toEqual([]);
    expect(requestPathViolations("sources/x.ts", 'import { AI_LEARNER_CONTEXT_ROUTE_PATH } from "@kpss/contracts";\nawait http.get({ path: AI_LEARNER_CONTEXT_ROUTE_PATH });')).toEqual([]);
    expect(requestPathViolations("retrieval/x.ts", 'const A = "/v1/content/artifacts/";\nawait http.artifact.get({ path: `${A}${key}` });')).toEqual([]);
    expect(requestPathViolations("sources/x.ts", 'await http.get({ path: "/v1/internal/settings/user" });')).toEqual([]);
    expect(requestPathViolations("routes/x.ts", "await http.get({ path: anything });")).toEqual([]);
  });

  it("a planted POST outside the owner Command port", () => {
    expect(postViolations("sources/settings-user-client.ts", "await http.post({ path: SETTINGS_USER_PATH, body: {} });")).toEqual([
      "sources/settings-user-client.ts: .post( outside tools/owner-command-port.ts",
    ]);
    expect(allViolations("orchestration/context-source-projection.ts", "clients.readApi.post({})")).toHaveLength(1);
    expect(postViolations(POST_SENDER, "await this.http.post({ path, body });")).toEqual([]);
  });

  it("a planted env read (new file, new key in a legacy file, a dynamic read) and the config owner exemption", () => {
    expect(allViolations("orchestration/coach-service.ts", "const x = process.env.AI_TOOLS_ENABLED;")).toEqual([
      "orchestration/coach-service.ts: env read AI_TOOLS_ENABLED outside config.ts",
    ]);
    expect(allViolations("providers/nvidia-nim-provider.ts", "const k = process.env.NVIDIA_NIM_API_KEY ?? process.env.OTHER_KEY;")).toEqual([
      "providers/nvidia-nim-provider.ts: env read OTHER_KEY outside config.ts",
    ]);
    expect(allViolations("sources/x.ts", "const all = { ...process.env };")).toHaveLength(1);
    expect(allViolations("routes/x.ts", 'const v = process.env["AI_API_PROGRESS_BASE_URL"];')).toHaveLength(1);
    expect(allViolations(DYNAMIC_ENV_READ.file, `const v = ${DYNAMIC_ENV_READ.expression};`)).toEqual([]);
    expect(allViolations("config.ts", "const v = process.env.ANYTHING;")).toEqual([]);
  });

  it("a planted @/ import, drizzle-orm, or a foreign *_DATABASE_URL", () => {
    expect(allViolations("orchestration/x.ts", 'import { db } from "@/db/client";')).toEqual(["orchestration/x.ts: BFF alias import @/"]);
    expect(allViolations("orchestration/x.ts", 'import { eq } from "drizzle-orm";')).toEqual(["orchestration/x.ts: drizzle-orm"]);
    expect(allViolations("config.ts", 'const u = env["PROGRESS_DATABASE_URL"];')).toEqual(["config.ts: PROGRESS_DATABASE_URL"]);
    expect(allViolations("db/client.ts", "const u = cfg.AI_DATABASE_URL ?? cfg.TEST_AI_DATABASE_URL;")).toEqual([]);
  });
});

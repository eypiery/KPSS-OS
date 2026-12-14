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
 *         star import of the package (which cannot be checked by name), fails. Since L-3 (WAVE10 §7) every named
 *         import or re-export from `@kpss/contracts` (and `/generated`) is also RESOLVED against the real module,
 *         whatever its name: a route value it carries (a string, or nested in an object / array / Map / Set) must be
 *         an allowed route; a deep subpath the package does not export cannot be resolved and fails;
 *      c. every request-verb call (`.get|post|put|patch|delete|request(`, also `?.`, `["get"](`, `.get<T>(`) whose
 *         inline object argument names a path must name an allowed route, explicitly: an allowed literal, the
 *         allowlisted contract constant imported under its own name and never re-bound, or an unshadowed constant
 *         declared in the same file as an allowed literal (a template only as `${PREFIX}` + plain segment characters
 *         or `${id}` slots, over an allowed prefix route). A shorthand / method / getter / duplicate path, or a spread
 *         or computed key next to it, fails. In a CONFINED client file (one that imports owner-http, any other
 *         `sources/**` file, and `retrieval/content-delivery-client.ts`), EVERY request-verb call must take an inline
 *         object literal (a variable, member, call result or spread argument fails), and the client's methods may not
 *         be referenced uncalled, destructured or called by computed name. `sources/owner-http.ts` (the transport) and
 *         `tools/owner-command-port.ts` (its paths are the tool registry's, constrained there to `/v1/internal/…`) are
 *         out of scope of (c);
 *      d. (client construction, every file) `createOwnerHttpClient(…)` / `createPublicHttpClient(…)` is only ever
 *         handed straight to a client factory — its whole first argument, or a `key: …` member of the object literal
 *         that is — and the factory must resolve, through the scanned tree, to a function of `sources/**` or
 *         `retrieval/content-delivery-client.ts` declared once, whose first parameter is annotated with the client type;
 *         owner-http is imported only by static named imports, its constructors never renamed;
 *      e. (client confinement, confined files) a client is held only by such an annotated parameter, which is used
 *         only to send (`http.get(…)`, `http.artifact.get(…)`): never returned, stored, exported, spread or passed on;
 *         the client type appears nowhere else (alias, property, generic, `Pick`), and no request-verb call goes
 *         through any other receiver. With (d) an owner client can only exist inside the files (c) checks strictly, so
 *         a path held in a variable or built by a contracts function cannot reach one from anywhere else;
 *      f. a route builder function exported by `@kpss/contracts` is caught by name (camelCase `…Path`/`…Route`/`…Url`/
 *         `…Endpoint`) and by value (the routes spelled in its source); a backtick or computed dynamic specifier and a
 *         bare version-prefix literal (`"/v1" + …`) fail.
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
import * as contractsModule from "@kpss/contracts";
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

/** An owner-http module specifier (any quote, with or without a `.js`/`.ts` extension). */
const OWNER_HTTP_SPECIFIER = "[\"'`](?:\\.\\.?\\/)+(?:sources\\/)?owner-http(?:\\.[cm]?[jt]s)?[\"'`]";
/** A static (`from`) or dynamic (`import(` / `require(`) reference to owner-http. */
const OWNER_HTTP_IMPORT_RE = new RegExp(`(?:\\bfrom\\s*|\\bimport\\s*\\(\\s*|\\brequire\\s*\\(\\s*)${OWNER_HTTP_SPECIFIER}`);
/** The one accepted shape: a static named import (`import { … } from "…/owner-http.js"`). */
const OWNER_HTTP_NAMED_IMPORT_RE = new RegExp(`\\bimport\\s+(?:type\\s+)?\\{([^}]*)\\}\\s*from\\s*${OWNER_HTTP_SPECIFIER}\\s*;?`, "g");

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
  // a bare version prefix (`"/v1" + "/internal/…"`, `` `/v1${rest}` ``) splits a route so that no `/v1/…` literal is spelled
  for (const match of code.matchAll(/["'`]\/v\d+\/?(?:["'`]|\$\{)/g)) {
    out.push(`${file}: a bare version-prefix literal ${match[0]} can be joined into an unchecked route`);
  }
  return out;
}

/**
 * `@kpss/contracts` or any subpath of it (`/generated`, or a deep `src/...` path the tsconfig `paths` would resolve), in
 * any quote — a backtick specifier (`` require(`@kpss/contracts`) ``) included.
 */
const CONTRACTS = "[\"'`]@kpss\\/contracts(?:\\/[^\"'`\\s]*)?[\"'`]";
/** A route-like name: `*_ROUTE*` / `*_PATH*`, or a camelCase `…Path` / `…Route` / `…Url` / `…Uri` / `…Endpoint` (a builder). */
const ROUTE_LIKE_NAME_RE = /_(?:ROUTE|PATH)|[a-z0-9](?:Path|Route|Url|Uri|Endpoint)s?(?![a-z])/;
/** A dynamic `import(` / `require(` whose specifier is not one plain quoted literal (computed, concatenated or a template). */
const COMPUTED_DYNAMIC_IMPORT_RE = /\b(?:require|import)\s*\(\s*(?!(["'])[^"'`\\$]*\1\s*\))/;
const NAMED_CONTRACT_IMPORT_RE = new RegExp(
  `\\b(?:import|export)\\s+(?:type\\s+)?\\{([^}]*)\\}\\s*from\\s*["'](@kpss\\/contracts(?:\\/[^"'\\s]*)?)["']`,
  "g",
);
const UNCHECKABLE_CONTRACT_IMPORT_RES: readonly RegExp[] = [
  new RegExp(`\\bimport\\s+(?:type\\s+)?\\*\\s*as\\s+[A-Za-z_$][\\w$]*\\s+from\\s*${CONTRACTS}`),
  new RegExp(`\\bimport\\s+[A-Za-z_$][\\w$]*\\s*(?:,\\s*\\{[^}]*\\}\\s*)?from\\s*${CONTRACTS}`),
  new RegExp(`\\bexport\\s+\\*\\s*(?:as\\s+[A-Za-z_$][\\w$]*\\s+)?from\\s*${CONTRACTS}`),
  new RegExp(`\\b(?:require|import)\\s*\\(\\s*${CONTRACTS}`),
];

/** One name a file imports (or re-exports) from `@kpss/contracts` or one of its subpaths. */
interface ContractImport {
  readonly specifier: string;
  readonly imported: string;
  readonly local: string;
}

/** Every name a file imports from `@kpss/contracts` (any subpath), from every named import / re-export clause. */
function namedContractImports(code: string): ContractImport[] {
  const out: ContractImport[] = [];
  for (const match of code.matchAll(NAMED_CONTRACT_IMPORT_RE)) {
    for (const spec of match[1]!.split(",")) {
      const [imported, local] = spec.trim().replace(/^type\s+/, "").split(/\s+as\s+/).map((part) => part.trim());
      if (imported) out.push({ specifier: match[2]!, imported, local: local ?? imported });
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
  if (COMPUTED_DYNAMIC_IMPORT_RE.test(code)) out.push(`${file}: a dynamic import or require with a computed or template specifier cannot be checked`);
  for (const { imported } of namedContractImports(code)) {
    if (ROUTE_LIKE_NAME_RE.test(imported) && !ALLOWED_CONTRACT_ROUTE_CONSTANTS.has(imported)) {
      out.push(`${file}: route constant ${imported} from @kpss/contracts is not in the allowed set`);
    }
  }
  return out;
}

/** The runtime modules behind the `@kpss/contracts` entry points (the package exports exactly `.` and `./generated`). */
export type ContractModules = Readonly<Record<string, Readonly<Record<string, unknown>>>>;
const REAL_CONTRACT_MODULES: ContractModules = {
  "@kpss/contracts": contractsModule,
  // the `./generated` subpath is the same module the root re-exports as the `generated` namespace (contracts index.ts)
  "@kpss/contracts/generated": contractsModule.generated as unknown as Readonly<Record<string, unknown>>,
};

/** A string value that is an HTTP route (`/v1/…`, any version). */
const ROUTE_VALUE_RE = /^\/v\d+(?:\/|$)/;

/** A route spelled in a function's source text (a literal or the literal head of a template, e.g. `/v1/a/${id}` → `/v1/a/`). */
const ROUTE_IN_SOURCE_RE = /\/v\d+(?:\/[A-Za-z0-9_\-/:.]*)?/g;

/**
 * Every route string reachable in a contract export: a string; a route spelled in the source of a function or class
 * (a route BUILDER such as `keContentVersionDeliveryPath(id)`); or nested in arrays, Maps, Sets or any object's own
 * enumerable values.
 */
export function routeStringsOf(value: unknown, depth = 0, seen: Set<unknown> = new Set()): string[] {
  if (typeof value === "string") return ROUTE_VALUE_RE.test(value) ? [value] : [];
  if (typeof value === "function") return Function.prototype.toString.call(value).match(ROUTE_IN_SOURCE_RE) ?? [];
  if (depth >= 8 || value === null || typeof value !== "object" || seen.has(value)) return [];
  seen.add(value);
  let children: unknown[];
  if (Array.isArray(value)) children = value;
  else if (value instanceof Map) children = [...value.keys(), ...value.values()];
  else if (value instanceof Set) children = [...value];
  else children = Object.values(value);
  return children.flatMap((child) => routeStringsOf(child, depth + 1, seen));
}

/**
 * L-3: a name imported from `@kpss/contracts` is RESOLVED against the real module, whatever it is called (aliased, not
 * `*_PATH`/`*_ROUTE`, nested in an object or array). Every route value it carries must be an allowed outbound route; an
 * entry point the package does not export (a deep `@kpss/contracts/src/…` path) cannot be resolved and fails closed.
 */
export function contractRouteValueViolations(file: string, code: string, modules: ContractModules = REAL_CONTRACT_MODULES): string[] {
  if (isRouteFile(file)) return [];
  const out = new Set<string>();
  for (const { specifier, imported } of namedContractImports(code)) {
    const entryPoint = modules[specifier];
    if (!entryPoint) {
      out.add(`${file}: ${specifier} is not a resolvable @kpss/contracts entry point ("." or "./generated")`);
      continue;
    }
    for (const route of routeStringsOf(entryPoint[imported])) {
      if (!ALLOWED_OUTBOUND_ROUTES.includes(route)) {
        out.add(`${file}: ${imported} from ${specifier} resolves to route ${route}, which is not in the allowed set`);
      }
    }
  }
  return [...out];
}

const escapeName = (name: string) => name.replace(/\$/g, "\\$");

/** How many times the file itself binds `name` (const / let / var / function / class, or inside a destructuring pattern). */
function localBindingCount(name: string, code: string): number {
  const n = escapeName(name);
  const declared = code.match(new RegExp(`\\b(?:const|let|var|function|class)\\s+${n}(?![\\w$])`, "g"))?.length ?? 0;
  const destructured =
    code.match(new RegExp(`\\b(?:const|let|var)\\s*[{[][^=;]*(?<![\\w$.])${n}(?![\\w$])[^=;]*[}\\]]\\s*=`, "g"))?.length ?? 0;
  return declared + destructured;
}

/** The string a same-file `const NAME = "…"` declares (an `as const` / type annotation allowed), or undefined (also when shadowed). */
function localLiteral(name: string, code: string): string | undefined {
  if (localBindingCount(name, code) !== 1) return undefined;
  const m = new RegExp(`\\bconst\\s+${escapeName(name)}\\s*(?::[^=]+)?=\\s*(["'\`])([^"'\`$\\\\]*)\\1`).exec(code);
  return m?.[2];
}

const ALLOWED_PREFIX_ROUTES = ALLOWED_OUTBOUND_ROUTES.filter((route) => route.endsWith("/"));
/** `${PREFIX}` followed only by plain segment characters or `${identifier}` slots (no `/`, `.`, `?`, `#`, `%` or `\`). */
const PREFIX_TEMPLATE_RE = /^`\$\{([A-Za-z_$][\w$]*)\}((?:[A-Za-z0-9_-]|\$\{[A-Za-z_$][\w$]*\})*)`$/;

function isAllowedPathExpression(value: string, code: string): boolean {
  const literal = /^(["'])([^"'`\\]*)\1$/.exec(value) ?? /^`()([^`$\\]*)`$/.exec(value);
  if (literal) return ALLOWED_OUTBOUND_ROUTES.includes(literal[2]!);
  const identifier = /^[A-Za-z_$][\w$]*$/.exec(value);
  if (identifier) {
    const name = identifier[0];
    if (ALLOWED_CONTRACT_ROUTE_CONSTANTS.has(name)) {
      return (
        localBindingCount(name, code) === 0 &&
        namedContractImports(code).some((i) => i.specifier === "@kpss/contracts" && i.imported === name && i.local === name)
      );
    }
    const declared = localLiteral(name, code);
    return declared !== undefined && ALLOWED_OUTBOUND_ROUTES.includes(declared);
  }
  const template = PREFIX_TEMPLATE_RE.exec(value);
  if (template) {
    const declared = localLiteral(template[1]!, code);
    return declared !== undefined && ALLOWED_PREFIX_ROUTES.includes(declared);
  }
  return false;
}

// --- a minimal bracket scanner (strings and template literals skipped; `${…}` slots nested) --------------------------

const CLOSERS: Readonly<Record<string, string>> = { "(": ")", "{": "}", "[": "]" };

function skipQuoted(code: string, start: number): number {
  const quote = code[start];
  for (let i = start + 1; i < code.length; i++) {
    if (code[i] === "\\") i++;
    else if (code[i] === quote || code[i] === "\n") return i;
  }
  return code.length;
}

function skipTemplate(code: string, start: number): number {
  for (let i = start + 1; i < code.length; i++) {
    if (code[i] === "\\") i++;
    else if (code[i] === "`") return i;
    else if (code[i] === "$" && code[i + 1] === "{") {
      const end = closingIndex(code, i + 1);
      if (end < 0) return code.length;
      i = end;
    }
  }
  return code.length;
}

/** The index of the bracket that closes the one at `open`, or -1 when unbalanced. */
function closingIndex(code: string, open: number): number {
  const stack: string[] = [];
  for (let i = open; i < code.length; i++) {
    const ch = code[i]!;
    if (ch === '"' || ch === "'") i = skipQuoted(code, i);
    else if (ch === "`") i = skipTemplate(code, i);
    else if (CLOSERS[ch]) stack.push(CLOSERS[ch]!);
    else if (ch === ")" || ch === "}" || ch === "]") {
      if (stack.pop() !== ch) return -1;
      if (stack.length === 0) return i;
    }
  }
  return -1;
}

/** Splits a list (call arguments, object members) on its top-level commas. */
function topLevelParts(list: string): string[] {
  const parts: string[] = [];
  let from = 0;
  for (let i = 0; i < list.length; i++) {
    const ch = list[i]!;
    if (ch === '"' || ch === "'") i = skipQuoted(list, i);
    else if (ch === "`") i = skipTemplate(list, i);
    else if (CLOSERS[ch]) {
      const end = closingIndex(list, i);
      i = end < 0 ? list.length : end;
    } else if (ch === ",") {
      parts.push(list.slice(from, i));
      from = i + 1;
    }
  }
  parts.push(list.slice(from));
  return parts;
}

// --- request calls ----------------------------------------------------------------------------------------------------

const REQUEST_METHODS = "get|post|put|patch|delete|request";
/** A `.get(` / `?.get(` / `["get"](` / `.get<T>(` / `.get?.(` call of any request verb. */
const REQUEST_CALL_RE = new RegExp(
  `(?:\\.\\s*(?:${REQUEST_METHODS})|\\[\\s*(["'\`])(?:${REQUEST_METHODS})\\1\\s*\\])\\s*(?:<[^<>()]*>\\s*)?(?:\\?\\.\\s*)?\\(`,
  "g",
);

/** The first argument (trimmed text) of every request-verb call in the file. */
function requestCallArguments(code: string): string[] {
  const out: string[] = [];
  for (const match of code.matchAll(REQUEST_CALL_RE)) {
    const open = match.index! + match[0].length - 1;
    const close = closingIndex(code, open);
    out.push(close < 0 ? "" : topLevelParts(code.slice(open + 1, close))[0]!.trim());
  }
  return out;
}

interface RequestObject {
  /** The value expressions of every explicit `path:` member (bare, quoted or literal-computed key). */
  readonly paths: string[];
  /** A shorthand `path`, a `path()` method or a `get path()` getter: a path the fence cannot read. */
  readonly unreadablePath: boolean;
  /** A spread or a non-literal computed key: members the fence cannot see (one of them may be the path). */
  readonly opaque: boolean;
}

/** The members of an inline object-literal argument, or null when the argument is not an inline object literal. */
function requestObject(argument: string): RequestObject | null {
  if (!argument.startsWith("{") || closingIndex(argument, 0) !== argument.length - 1) return null;
  const paths: string[] = [];
  let unreadablePath = false;
  let opaque = false;
  for (const member of topLevelParts(argument.slice(1, -1)).map((m) => m.trim()).filter(Boolean)) {
    if (member.startsWith("...")) {
      opaque = true;
      continue;
    }
    const explicit = /^(?:path|"path"|'path'|\[\s*(["'`])path\1\s*\])\s*:\s*([\s\S]+)$/.exec(member);
    if (explicit) paths.push(explicit[2]!.trim());
    else if (/^path$/.test(member) || /^(?:(?:get|async)\s+)?(?:path|"path"|'path')\s*\(/.test(member)) unreadablePath = true;
    else if (member.startsWith("[")) opaque = true;
  }
  return { paths, unreadablePath, opaque };
}

/** A file that holds an owner-http client: it imports owner-http (the transport, the Command port and the carve-out aside). */
const holdsOwnerHttpClient = (file: string, code: string) =>
  file !== OWNER_HTTP && file !== POST_SENDER && file !== COMPOSITION_CARVE_OUT && importsOwnerHttp(code);

/** The files whose functions may receive a constructed client (rule 3d): `sources/**` and the content-delivery client. */
const isClientFactoryFile = (file: string) => (file.startsWith("sources/") && file !== OWNER_HTTP) || file === "retrieval/content-delivery-client.ts";

/** A CONFINED client file (rules 3c strict form and 3e): it holds an owner-http client, or it is a client-factory file. */
const isConfinedClientFile = (file: string, code: string) => holdsOwnerHttpClient(file, code) || isClientFactoryFile(file);

/**
 * Rule 3c (L-3). In every non-route file, a request-verb call with an inline object argument that names a path must name
 * an ALLOWED route, explicitly (a shorthand / method / getter path, a duplicate path, or a spread / computed key next to
 * it fails). In a confined client file, EVERY request-verb call must take an inline object literal: a variable, a
 * member, a call result or a spread — anything whose path the fence cannot read — fails.
 */
export function requestPathViolations(file: string, code: string): string[] {
  if (isRouteFile(file) || file === OWNER_HTTP || file === POST_SENDER) return [];
  const holdsClient = isConfinedClientFile(file, code);
  const out: string[] = [];
  for (const argument of requestCallArguments(code)) {
    const object = requestObject(argument);
    if (!object) {
      if (holdsClient) out.push(`${file}: request argument ${argument.slice(0, 60) || "(none)"} is not an inline object literal, so its path cannot be checked`);
      continue;
    }
    const namesPath = object.paths.length > 0 || object.unreadablePath;
    if (object.unreadablePath) out.push(`${file}: a shorthand, method or getter request path cannot be checked`);
    if (object.paths.length > 1) out.push(`${file}: a request object names its path more than once`);
    for (const value of object.paths) {
      if (!isAllowedPathExpression(value, code)) out.push(`${file}: request path ${value} is not an allowed outbound route`);
    }
    if (object.opaque && (holdsClient || namesPath)) out.push(`${file}: a spread or computed key in a request object can carry an unchecked path`);
  }
  return out;
}

/**
 * Rule 3c, the escape hatches. A confined client file may not take a request method off the client (`.get` without a
 * call: bind / call / apply / alias), destructure it, or call a method by a computed name.
 */
export function ownerClientEscapeViolations(file: string, code: string): string[] {
  if (isRouteFile(file) || !isConfinedClientFile(file, code)) return [];
  const out: string[] = [];
  if (/\.\s*(?:get|post)(?![\w$])(?!\s*(?:<[^<>()]*>\s*)?(?:\?\.\s*)?\()/.test(code)) {
    out.push(`${file}: an owner-http request method is referenced without being called`);
  }
  if (/\b(?:const|let|var)\s*\{[^}]*(?<![\w$.])(?:get|post)(?![\w$])[^}]*\}\s*=/.test(code)) {
    out.push(`${file}: an owner-http request method is destructured`);
  }
  if (/\[\s*(?![\d"'`])[^\]]+\]\s*(?:\?\.\s*)?\(/.test(code)) out.push(`${file}: a method called by a computed name cannot be checked`);
  return out;
}

// --- client confinement (L-3, rules 3d / 3e) -------------------------------------------------------------------------

/** The text of every string literal blanked (same length; template `${…}` slots kept), so names match in code only. */
function blankStrings(code: string): string {
  let out = "";
  let i = 0;
  while (i < code.length) {
    const ch = code[i]!;
    if (ch === '"' || ch === "'") {
      const end = Math.min(skipQuoted(code, i), code.length);
      out += ch + " ".repeat(Math.max(0, end - i - 1)) + (end < code.length ? code[end]! : "");
      i = end + 1;
    } else if (ch === "`") {
      out += "`";
      i++;
      while (i < code.length && code[i] !== "`") {
        if (code[i] === "\\") {
          out += i + 1 < code.length ? "  " : " ";
          i += 2;
        } else if (code[i] === "$" && code[i + 1] === "{") {
          const end = closingIndex(code, i + 1);
          if (end < 0) {
            out += " ".repeat(code.length - i);
            i = code.length;
          } else {
            out += `\${${blankStrings(code.slice(i + 2, end))}}`;
            i = end + 1;
          }
        } else {
          out += code[i] === "\n" ? "\n" : " ";
          i++;
        }
      }
      if (i < code.length) {
        out += "`";
        i++;
      }
    } else {
      out += ch;
      i++;
    }
  }
  return out;
}

/** The `[start, end)` spans of a file's static named owner-http imports. */
function ownerHttpImportSpans(code: string): Array<readonly [number, number]> {
  return [...code.matchAll(OWNER_HTTP_NAMED_IMPORT_RE)].map((m) => [m.index!, m.index! + m[0].length] as const);
}
const inSpans = (spans: ReadonlyArray<readonly [number, number]>, at: number) => spans.some(([start, end]) => at >= start && at < end);

/** owner-http is imported only by static named imports (never namespace, default, dynamic, require or re-export), and its client constructors never under another name. */
export function ownerHttpImportShapeViolations(file: string, code: string): string[] {
  if (file === OWNER_HTTP) return [];
  const out: string[] = [];
  const references = code.match(new RegExp(OWNER_HTTP_SPECIFIER, "g"))?.length ?? 0;
  const named = [...code.matchAll(OWNER_HTTP_NAMED_IMPORT_RE)];
  if (references !== named.length) {
    out.push(`${file}: owner-http may only be imported by a static named import (no namespace, default, dynamic, require or re-export)`);
  }
  for (const m of named) {
    if (/\bcreate\w*HttpClient\s+as\b/.test(m[1]!)) out.push(`${file}: an owner-http client constructor is imported under another name`);
  }
  return out;
}

const CLIENT_CONSTRUCTOR_RE = /(?<![\w$])(?:createOwnerHttpClient|createPublicHttpClient)(?![\w$])/g;
const CLIENT_TYPE_RE = /(?<![\w$])(?:OwnerHttpClient|PublicHttpClient)(?![\w$])/g;
const NOT_A_CALLEE_RE = /^(?:return|typeof|await|void|yield|new|in|of|if|while|for|switch|case|throw|delete|instanceof)$/;

/** The member names of an object type whose every member is an owner-http client (`{ a: PublicHttpClient; b: … }`), or null. */
function clientObjectTypeKeys(type: string): string[] | null {
  const keys: string[] = [];
  for (const member of type.slice(1, -1).split(/[;,]/).map((m) => m.trim()).filter(Boolean)) {
    const m = /^(?:readonly\s+)?([A-Za-z_$][\w$]*)\s*:\s*(?:OwnerHttpClient|PublicHttpClient)$/.exec(member);
    if (!m) return null;
    keys.push(m[1]!);
  }
  return keys.length > 0 ? keys : null;
}

/** The index of the bracket that directly encloses `at` (strings and templates skipped), or -1 (also inside a string). */
function enclosingOpenIndex(code: string, at: number): number {
  const stack: number[] = [];
  for (let i = 0; i < at; i++) {
    const ch = code[i]!;
    if (ch === '"' || ch === "'" || ch === "`") {
      i = ch === "`" ? skipTemplate(code, i) : skipQuoted(code, i);
      if (i >= at) return -1;
    } else if (CLOSERS[ch]) stack.push(i);
    else if (ch === ")" || ch === "}" || ch === "]") stack.pop();
  }
  return stack.length > 0 ? stack[stack.length - 1]! : -1;
}

/** The trimmed top-level part (of the list inside the bracket at `open`) that contains `at`, and whether it is the first part. */
function partAround(code: string, open: number, at: number): { readonly text: string; readonly first: boolean } | null {
  const close = closingIndex(code, open);
  if (close < 0) return null;
  let from = open + 1;
  let index = 0;
  for (let i = open + 1; i < close; i++) {
    const ch = code[i]!;
    if (ch === '"' || ch === "'") i = skipQuoted(code, i);
    else if (ch === "`") i = skipTemplate(code, i);
    else if (CLOSERS[ch]) {
      const end = closingIndex(code, i);
      i = end < 0 ? close : end;
    } else if (ch === ",") {
      if (at < i) return { text: code.slice(from, i).trim(), first: index === 0 };
      from = i + 1;
      index++;
    }
  }
  return { text: code.slice(from, close).trim(), first: index === 0 };
}

/** A file's relative named VALUE imports (`import { a, b as c } from "./x.js"`), type-only names excluded. */
function relativeNamedImports(code: string): Array<{ readonly local: string; readonly imported: string; readonly specifier: string }> {
  const out: Array<{ local: string; imported: string; specifier: string }> = [];
  for (const m of code.matchAll(/\bimport\s+(?!type\b)\{([^}]*)\}\s*from\s*["'](\.\.?\/[^"']*)["']/g)) {
    for (const spec of m[1]!.split(",")) {
      const s = spec.trim();
      if (!s || /^type\s/.test(s)) continue;
      const [imported, local] = s.split(/\s+as\s+/).map((part) => part.trim());
      out.push({ imported: imported!, local: local ?? imported!, specifier: m[2]! });
    }
  }
  return out;
}

/** A relative specifier resolved against `file` (both relative to src/; `.js` → `.ts`), or null when it leaves src/. */
function resolveRelative(file: string, specifier: string): string | null {
  const joined = path.posix.normalize(path.posix.join(path.posix.dirname(file), specifier));
  if (joined === ".." || joined.startsWith("../")) return null;
  return /\.[cm]?[jt]s$/.test(joined) ? joined.replace(/\.([cm]?)js$/, ".$1ts") : `${joined}.ts`;
}

/**
 * The callee a constructed client is handed to, resolved to its declaration: a function (declared exactly once) of a
 * client-factory file whose FIRST parameter is annotated with an owner-http client type, or an object type of them
 * (`keys`). Anything else — unresolvable, outside `sources/**`, an arrow const, an untyped or structurally typed
 * parameter — is the reason it fails.
 */
function resolveClientFactory(
  file: string,
  code: string,
  local: string,
  tree: ReadonlyMap<string, string>,
): { readonly keys: readonly string[] | null } | string {
  const imported = relativeNamedImports(code).find((i) => i.local === local);
  let target: string;
  let name = local;
  let targetCode: string;
  if (imported) {
    const resolved = resolveRelative(file, imported.specifier);
    const source = resolved === null ? undefined : tree.get(resolved);
    if (resolved === null || source === undefined) return `${local} is imported from ${imported.specifier}, which is not a scanned ai-api source file`;
    target = resolved;
    name = imported.imported;
    targetCode = stripComments(source);
  } else if (new RegExp(`\\bfunction\\s+${escapeName(local)}\\s*[<(]`).test(code)) {
    target = file;
    targetCode = code;
  } else {
    return `${local} is neither declared in this file nor imported from a relative module`;
  }
  if (!isClientFactoryFile(target)) return `${local} (${target}) is not a function of sources/** or retrieval/content-delivery-client.ts`;
  const declarations = targetCode.match(new RegExp(`\\bfunction\\s+${escapeName(name)}\\s*[<(]`, "g"))?.length ?? 0;
  if (declarations !== 1) return `${local} (${target}) is not declared exactly once as a function`;
  const signature = new RegExp(
    `\\bfunction\\s+${escapeName(name)}\\s*(?:<[^>]*>)?\\s*\\(\\s*[A-Za-z_$][\\w$]*\\s*:\\s*(OwnerHttpClient|PublicHttpClient|\\{[^{}]*\\})`,
  ).exec(targetCode);
  if (!signature) return `${local} (${target}) does not take an owner-http client as its first parameter`;
  if (!signature[1]!.startsWith("{")) return { keys: null };
  const keys = clientObjectTypeKeys(signature[1]!);
  return keys ? { keys } : `${local} (${target}) takes an object whose members are not all owner-http clients`;
}

/** Why the constructor call at `at` is not handed straight to a client factory, or null when it is. */
function constructionProblem(file: string, code: string, at: number, name: string, tree: ReadonlyMap<string, string>): string | null {
  const rest = code.slice(at + name.length);
  const open = at + name.length + (rest.length - rest.trimStart().length);
  if (code[open] !== "(") return "it is referenced without being called";
  const close = closingIndex(code, open);
  if (close < 0) return "its call is unbalanced";
  const call = code.slice(at, close + 1);
  const enclosing = enclosingOpenIndex(code, at);
  let argumentOpen = enclosing;
  let key: string | null = null;
  if (enclosing >= 0 && code[enclosing] === "{") {
    const member = partAround(code, enclosing, at);
    const keyed = member?.text.endsWith(call) ? /^([A-Za-z_$][\w$]*)\s*:\s*$/.exec(member.text.slice(0, -call.length)) : null;
    if (!keyed) return "it is not the whole value of an object member";
    key = keyed[1]!;
    const object = code.slice(enclosing, closingIndex(code, enclosing) + 1);
    argumentOpen = enclosingOpenIndex(code, enclosing);
    const argument = argumentOpen >= 0 && code[argumentOpen] === "(" ? partAround(code, argumentOpen, enclosing) : null;
    if (!argument?.first || argument.text !== object) return "its object is not the whole first argument of a call";
  } else {
    const argument = enclosing >= 0 && code[enclosing] === "(" ? partAround(code, enclosing, at) : null;
    if (!argument?.first || argument.text !== call) return "it is not the whole first argument of a call";
  }
  const callee = /(?<![\w$.])([A-Za-z_$][\w$]*)\s*(?:<[^<>()]*>\s*)?$/.exec(code.slice(Math.max(0, argumentOpen - 200), argumentOpen));
  if (!callee || NOT_A_CALLEE_RE.test(callee[1]!)) return "it is not passed to a named function";
  const factory = resolveClientFactory(file, code, callee[1]!, tree);
  if (typeof factory === "string") return factory;
  if (key === null && factory.keys !== null) return `${callee[1]} takes an object of clients`;
  if (key !== null && !(factory.keys ?? []).includes(key)) return `${key} is not a client member of ${callee[1]}'s parameter`;
  return null;
}

/**
 * Rule 3d (L-3), every file: an owner-http client is CONSTRUCTED only as `createOwnerHttpClient(…)` /
 * `createPublicHttpClient(…)` handed straight to a client factory — as its whole first argument, or as a `key: …`
 * member of the object literal that is its whole first argument — where the factory resolves (through `tree`, the
 * scanned sources) to a function of `sources/**` or `retrieval/content-delivery-client.ts` whose first parameter is
 * annotated with the client type, so rule 3e confines the client there. Never stored, returned, wrapped, aliased,
 * called, or handed to anything else (a parenthesised expression, an array, a non-sources factory, a member call).
 */
export function clientConstructionViolations(file: string, code: string, tree: ReadonlyMap<string, string> = new Map()): string[] {
  if (file === OWNER_HTTP) return [];
  const spans = ownerHttpImportSpans(code);
  const out: string[] = [];
  for (const match of code.matchAll(CLIENT_CONSTRUCTOR_RE)) {
    if (inSpans(spans, match.index!)) continue;
    const problem = constructionProblem(file, code, match.index!, match[0], tree);
    if (problem) out.push(`${file}: ${match[0]}(…) must be handed straight to a sources/** client factory: ${problem}`);
  }
  return out;
}

/**
 * Rule 3e (L-3), confined client files: a client is held ONLY by a function parameter annotated with the client type
 * (`http: OwnerHttpClient`, or an object type whose every member is one), and that parameter is used ONLY to send a
 * request (`http.get(…)`, `http.artifact.get(…)`): returning, storing, exporting, spreading or passing it on fails. The
 * client type anywhere else (an alias, a property, a generic, `Pick<…>`) fails, and so does a request-verb call on any
 * receiver other than such a parameter. With 3d this keeps every owner client inside the files whose requests 3c checks.
 */
export function clientConfinementViolations(file: string, code: string): string[] {
  if (isRouteFile(file) || !isConfinedClientFile(file, code)) return [];
  const scan = blankStrings(code);
  const spans = ownerHttpImportSpans(code);
  const out: string[] = [];
  const bindings: Array<{ readonly name: string; readonly start: number; readonly end: number }> = [];
  for (const m of scan.matchAll(/(?<=[(,]\s*)([A-Za-z_$][\w$]*)\s*:\s*(OwnerHttpClient|PublicHttpClient|\{[^{}]*\})/g)) {
    if (m[2]!.startsWith("{") && !clientObjectTypeKeys(m[2]!)) continue;
    bindings.push({ name: m[1]!, start: m.index!, end: m.index! + m[0].length });
  }
  for (const m of scan.matchAll(CLIENT_TYPE_RE)) {
    if (inSpans(spans, m.index!) || bindings.some((b) => m.index! >= b.start && m.index! < b.end)) continue;
    out.push(`${file}: the owner-http client type is used other than as a parameter annotation (alias, property, generic or Pick)`);
  }
  const names = new Set(bindings.map((b) => b.name));
  for (const name of names) {
    const sends = new RegExp(
      `^${escapeName(name)}(?:\\s*\\??\\.\\s*[A-Za-z_$][\\w$]*)*?\\s*\\??\\.\\s*(?:${REQUEST_METHODS})\\s*(?:<[^<>()]*>\\s*)?(?:\\?\\.\\s*)?\\(`,
    );
    for (const m of scan.matchAll(new RegExp(`(?<![\\w$])${escapeName(name)}(?![\\w$])`, "g"))) {
      if (bindings.some((b) => b.start === m.index)) continue;
      if (!sends.test(scan.slice(m.index!, m.index! + 300))) {
        out.push(`${file}: the owner-http client ${name} is used other than to send a request (returned, stored, exported, spread or passed on)`);
      }
    }
  }
  for (const m of code.matchAll(REQUEST_CALL_RE)) {
    const root = /(?<![\w$.])([A-Za-z_$][\w$]*)(?:\s*\??\.\s*[A-Za-z_$][\w$]*)*\s*\??$/.exec(scan.slice(Math.max(0, m.index! - 200), m.index!));
    if (!root || !names.has(root[1]!)) {
      out.push(`${file}: a request is sent through ${root?.[1] ?? "an expression"}, which is not an owner-http client parameter`);
    }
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

/** Every rule over one file; `tree` (src-relative path → source) resolves the client factories of rule 3d. */
function allViolations(file: string, source: string, tree: ReadonlyMap<string, string> = new Map()): string[] {
  const code = stripComments(source);
  return [
    ...fetchViolations(file, code),
    ...ownerHttpImportViolations(file, code),
    ...ownerHttpImportShapeViolations(file, code),
    ...routeViolations(file, code),
    ...contractRouteImportViolations(file, code),
    ...contractRouteValueViolations(file, code),
    ...requestPathViolations(file, code),
    ...ownerClientEscapeViolations(file, code),
    ...clientConstructionViolations(file, code, tree),
    ...clientConfinementViolations(file, code),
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
    const found = [...files].flatMap(([file, source]) => allViolations(file, source, files));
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
      .flatMap(([f, s]) =>
        namedContractImports(stripComments(s))
          .filter(({ imported }) => ROUTE_LIKE_NAME_RE.test(imported))
          .map(({ imported }) => `${f}:${imported}`),
      );
    expect(routeImports).toEqual(["sources/read-api-ai-context-client.ts:AI_LEARNER_CONTEXT_ROUTE_PATH"]);
    // not vacuous: the detector sees the request calls of every outbound client in the real tree
    const requestFiles = [...files]
      .filter(([f]) => !isRouteFile(f) && f !== OWNER_HTTP && f !== POST_SENDER)
      .filter(([, s]) => requestCallArguments(stripComments(s)).some((argument) => (requestObject(argument)?.paths.length ?? 0) > 0))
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

  it("L-3: every @kpss/contracts import outside routes/** resolves against the real package; the only route value any carries is the read-api one", () => {
    const resolved: string[] = [];
    for (const [f, s] of files) {
      if (isRouteFile(f)) continue;
      for (const { specifier, imported } of namedContractImports(stripComments(s))) {
        expect(Object.keys(REAL_CONTRACT_MODULES), `${f}: ${specifier}`).toContain(specifier);
        for (const route of routeStringsOf(REAL_CONTRACT_MODULES[specifier]![imported])) resolved.push(`${f}:${imported}=${route}`);
      }
    }
    expect(resolved).toEqual(["sources/read-api-ai-context-client.ts:AI_LEARNER_CONTEXT_ROUTE_PATH=/v1/internal/ai-learner-context"]);
    // not vacuous: the resolver reads the package's real route constants, and the `generated` namespace is the real one
    expect(routeStringsOf(contractsModule.LEARNER_HOME_ROUTE_PATH)).toEqual(["/v1/internal/learner-home"]);
    expect(routeStringsOf(contractsModule.AI_COACH_ASK_ROUTE_PATH)).toEqual(["/v1/internal/ai/coach/ask"]);
    expect(Object.keys(REAL_CONTRACT_MODULES["@kpss/contracts/generated"]!).length).toBeGreaterThan(0);
  });

  it("L-3: every file that holds an owner-http client passes inline request objects only; every client is constructed into a resolved factory and confined there", () => {
    const holders = [...files].filter(([f, s]) => holdsOwnerHttpClient(f, stripComments(s))).map(([f]) => f).sort();
    expect(holders).toEqual(expect.arrayContaining(["retrieval/content-delivery-client.ts", "sources/read-api-ai-context-client.ts", "sources/planner-today-client.ts"]));
    for (const f of holders) {
      const code = stripComments(files.get(f)!);
      for (const argument of requestCallArguments(code)) expect(requestObject(argument), `${f}: ${argument}`).not.toBeNull();
    }
    // not vacuous: every client construction in the tree is handed to a resolved sources/** (or content-delivery) factory
    const constructions = [...files]
      .filter(([f]) => f !== OWNER_HTTP)
      .map(([f, s]) => [f, stripComments(s).replace(OWNER_HTTP_NAMED_IMPORT_RE, "").match(CLIENT_CONSTRUCTOR_RE)?.length ?? 0] as const)
      .filter(([, n]) => n > 0);
    expect(Object.fromEntries(constructions)).toEqual({
      [COMPOSITION_CARVE_OUT]: 4,
      "retrieval/content-delivery-client.ts": 2,
      "sources/read-api-ai-context-client.ts": 3,
    });
    for (const [f] of constructions) expect(clientConstructionViolations(f, stripComments(files.get(f)!), files), f).toEqual([]);
    // every confined client file holds its client only through annotated parameters that only send
    const confined = [...files].filter(([f, s]) => !isRouteFile(f) && isConfinedClientFile(f, stripComments(s))).map(([f]) => f).sort();
    expect(confined).toEqual([
      "retrieval/content-delivery-client.ts",
      "sources/exams-ai-context-client.ts",
      "sources/planner-today-client.ts",
      "sources/progress-ai-context-client.ts",
      "sources/read-api-ai-context-client.ts",
      "sources/settings-user-client.ts",
    ]);
    for (const f of confined) expect(clientConfinementViolations(f, stripComments(files.get(f)!)), f).toEqual([]);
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
    const planted =
      'import { LEARNER_HOME_ROUTE_PATH } from "@kpss/contracts";\nimport type { OwnerHttpClient } from "./owner-http.js";\nexport function createX(http: OwnerHttpClient) {\n  return http.get({ path: LEARNER_HOME_ROUTE_PATH, query: { userId } });\n}';
    expect(allViolations("sources/progress-ai-context-client.ts", planted)).toEqual([
      "sources/progress-ai-context-client.ts: route constant LEARNER_HOME_ROUTE_PATH from @kpss/contracts is not in the allowed set",
      "sources/progress-ai-context-client.ts: LEARNER_HOME_ROUTE_PATH from @kpss/contracts resolves to route /v1/internal/learner-home, which is not in the allowed set",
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

  it("L-3: a contract import is resolved whatever its name (non-route name, alias, nested value, re-export, /generated, deep subpath)", () => {
    const fake: ContractModules = {
      "@kpss/contracts": {
        LEARNER_HOME: "/v1/internal/learner-home",
        ENDPOINTS: { home: ["/v1/internal/learner-home"], ok: "/v1/planner/today" },
        ROUTE_TABLE: new Map([["exams", "/v2/internal/exams/attempts"]]),
        TODAY: "/v1/planner/today",
        FLAG_PROPERTY: "kpss.platform.flag.enabled",
        AI_LEARNER_CONTEXT_ROUTE_PATH,
      },
      "@kpss/contracts/generated": { ATTEMPTS: "/v1/internal/exams/attempts" },
    };
    // the name rule is blind to a route constant that is not called *_PATH / *_ROUTE; the value rule is not
    expect(contractRouteImportViolations("sources/x.ts", 'import { LEARNER_HOME } from "@kpss/contracts";')).toEqual([]);
    expect(contractRouteValueViolations("sources/x.ts", 'import { LEARNER_HOME } from "@kpss/contracts";', fake)).toEqual([
      "sources/x.ts: LEARNER_HOME from @kpss/contracts resolves to route /v1/internal/learner-home, which is not in the allowed set",
    ]);
    expect(contractRouteValueViolations("sources/x.ts", 'import { ENDPOINTS as e } from "@kpss/contracts";', fake)).toHaveLength(1);
    expect(contractRouteValueViolations("tools/x.ts", 'import {\n  type Dto,\n  ROUTE_TABLE,\n} from "@kpss/contracts";', fake)).toHaveLength(1);
    expect(contractRouteValueViolations("orchestration/x.ts", 'export { ATTEMPTS } from "@kpss/contracts/generated";', fake)).toHaveLength(1);
    expect(contractRouteValueViolations("sources/x.ts", 'import { LEARNER_HOME_ROUTE_PATH } from "@kpss/contracts/src/learner-home-read-model.js";', fake)).toEqual([
      'sources/x.ts: @kpss/contracts/src/learner-home-read-model.js is not a resolvable @kpss/contracts entry point ("." or "./generated")',
    ]);
    // the real package: a real route constant under an innocuous alias, and the uncheckable subpath forms
    expect(contractRouteValueViolations("sources/x.ts", 'import { AI_COACH_ASK_ROUTE_PATH as coachUrl } from "@kpss/contracts";')).toEqual([
      "sources/x.ts: AI_COACH_ASK_ROUTE_PATH from @kpss/contracts resolves to route /v1/internal/ai/coach/ask, which is not in the allowed set",
    ]);
    expect(contractRouteImportViolations("sources/x.ts", 'import * as c from "@kpss/contracts/generated";')).toHaveLength(1);
    expect(contractRouteImportViolations("sources/x.ts", 'const c = await import("@kpss/contracts/src/index.js");')).toHaveLength(1);
    // allowed routes, non-route values, type-only names and inbound routes/** pass
    expect(contractRouteValueViolations("sources/x.ts", 'import { TODAY, FLAG_PROPERTY, AI_LEARNER_CONTEXT_ROUTE_PATH, type Dto } from "@kpss/contracts";', fake)).toEqual([]);
    expect(contractRouteValueViolations("routes/x.ts", 'import { LEARNER_HOME } from "@kpss/contracts";', fake)).toEqual([]);
    expect(routeStringsOf({ a: [{ b: new Set(["/v1/x", "not/a/route"]) }], c: () => "/v1/fn" })).toEqual(["/v1/x", "/v1/fn"]);
  });

  it("L-3: a non-literal or unreadable path handed to an owner-http client, in any call or object form", () => {
    const holder = (body: string) =>
      allViolations("sources/x.ts", `import type { OwnerHttpClient } from "./owner-http.js";\nexport function createX(http: OwnerHttpClient) {\n${body}\n}`);
    for (const body of [
      "await http.get({ query: { userId }, path: somePath });", // path not the first member
      'const path = "/v1/planner/today";\nawait http.get({ path });', // shorthand
      "await http.get({ get path() { return p; } });", // getter
      'await http.get({ "path": p });', // quoted key
      'await http.get({ ["path"]: p });', // literal computed key
      'await http.get({ path: "/v1/planner/today", path: p });', // duplicate: the last one wins
      'await http.get({ path: "/v1/planner/today", ...overrides });', // spread after an allowed path
      "await http.get({ ...request });",
      "await http.get({ [key]: value });",
      "const request = { path: p };\nawait http.get(request);", // variable argument
      "await http.get(buildRequest());", // call-result argument
      "await http.get(this.request);", // member argument
      "await http.get();",
      "await http.get<Dto>({ path: p });", // generic call
      "await http?.get({ path: p });",
      "await http.get?.({ path: p });",
      'await http["get"]({ path: p });',
      'const m = "get";\nawait http[m]({ path: "/v1/planner/today" });', // computed method name
      "const send = http.get.bind(http);\nawait send({ path: p });",
      "const g = http.get;",
      "const { get } = http;\nawait get({ path: p });",
      'const P = "/v1/planner/today";\nfunction f(other: string) { const P = other; return http.get({ path: P }); }', // shadowed constant
      'import { AI_LEARNER_CONTEXT_ROUTE_PATH } from "@kpss/contracts";\nif (x) { const AI_LEARNER_CONTEXT_ROUTE_PATH = other; await http.get({ path: AI_LEARNER_CONTEXT_ROUTE_PATH }); }',
      'import { AI_LEARNER_CONTEXT_ROUTE_PATH as P } from "@kpss/contracts";\nawait http.get({ path: P });', // aliased allowlisted constant
      'const A = "/v1/content/artifacts/";\nawait http.get({ path: `${A}../../internal/progress/study-sessions` });', // dot segments
      'const A = "/v1/content/artifacts/";\nawait http.get({ path: `${A}${key}?raw=1` });',
      "await http.get({ path: `/v1/planner/${day}` });",
      "await http.get({ path: route as string });",
      "const cached = cache.get(key);", // fail closed: a client-holding file keeps no other .get( receivers
    ]) {
      expect(holder(body), body).not.toEqual([]);
    }
    // a file that does not import owner-http but sends through a structurally typed client is still path-checked
    expect(allViolations("orchestration/x.ts", "await client.get({ query: q, path: p });")).toHaveLength(1);
    expect(allViolations("orchestration/x.ts", "await client.get({ path, query: q });")).toHaveLength(1);
    // a dynamic or extension-less owner-http import makes an importer too
    expect(allViolations("orchestration/x.ts", 'const { createOwnerHttpClient } = await import("../sources/owner-http.js");')).toContain(
      "orchestration/x.ts: imports owner-http outside the allowed importers",
    );
    expect(allViolations("orchestration/x.ts", 'import { createOwnerHttpClient } from "../sources/owner-http";')).toHaveLength(1);
    // allowed forms pass
    for (const body of [
      'await http.get({ query: { userId }, path: "/v1/planner/today" });',
      'const P = "/v1/planner/today";\nawait http.get({\n  path: P,\n  headers: h ? { "if-none-match": h } : undefined,\n});',
      'const A = "/v1/content/artifacts/";\nawait http.artifact.get({ path: `${A}${key}` });',
      'import { AI_LEARNER_CONTEXT_ROUTE_PATH, type generated } from "@kpss/contracts";\nawait http.get({ path: AI_LEARNER_CONTEXT_ROUTE_PATH, query: { userId } });',
      "await http.get({ path: `/v1/internal/settings/user` });",
    ]) {
      expect(holder(body), body).toEqual([]);
    }
    expect(allViolations("tools/x.ts", "const v = map.get(key);\nstore.put({ ...entry, at });\nids.delete(id);")).toEqual([]);
  });

  it("L-3: a client is constructed only straight into a resolved sources/** factory (the carve-out included)", () => {
    // the tree the factories resolve against: a confined client, a structurally typed sources/** file, a non-sources file
    const tree = new Map<string, string>([
      ["sources/a-client.ts", 'import type { OwnerHttpClient } from "./owner-http.js";\nexport function createA(http: OwnerHttpClient) {\n  return { f: () => http.get({ path: "/v1/planner/today" }) };\n}'],
      ["sources/pair-client.ts", 'import type { PublicHttpClient } from "./owner-http.js";\nexport function createPair(http: { one: PublicHttpClient; two: PublicHttpClient }) {\n  return http;\n}'],
      ["sources/structural.ts", "export function createS(http: { get(r: { path: string }): Promise<unknown> }) {\n  return http;\n}"],
      ["sources/twice.ts", 'import type { OwnerHttpClient } from "./owner-http.js";\nexport function createT(http: OwnerHttpClient): unknown;\nexport function createT(http: any) {\n  return http;\n}'],
      ["orchestration/evil.ts", "export function createEvil(http: OwnerHttpClient) {\n  return http;\n}"],
    ]);
    const importFactories =
      'import { createA, createA as aliasA } from "../sources/a-client.js";\nimport { createPair } from "../sources/pair-client.js";\nimport { createS } from "../sources/structural.js";\nimport { createT } from "../sources/twice.js";\nimport { createEvil } from "./evil.js";';
    const carveOut = (body: string) => allViolations(COMPOSITION_CARVE_OUT, `${COMPOSITION_CARVE_OUT_IMPORT}\n${importFactories}\n${body}`, tree);
    expect(carveOut("return {\n  a: createA(\n    createOwnerHttpClient({ baseUrl: b, credential: c, timeoutMs: 1 }),\n  ),\n  b: aliasA(createOwnerHttpClient(o)),\n};\nconst cat = catalogMap.get(id);")).toEqual([]);
    for (const body of [
      "const client = createOwnerHttpClient({ baseUrl: b, credential: c, timeoutMs: 1 });",
      "return createOwnerHttpClient(options);",
      "createA(createOwnerHttpClient(options).get({ path: p }));",
      "const make = createOwnerHttpClient;",
      "createA(createOwnerHttpClient(options)?.get({ path: p }));",
      // review findings 2 / 3: parenthesised, array element, foreign or unresolved factory, second argument, member call
      "const c = (createOwnerHttpClient(o));\nconst r = c.get(req);",
      "const arr = [a, createOwnerHttpClient(o), b];\narr[1].get(req);",
      "export const e = createEvil(createOwnerHttpClient(o));",
      "return { evil: createEvil(createOwnerHttpClient({ baseUrl: b, credential: c, timeoutMs: 1 })) };",
      "export const s = createS(createOwnerHttpClient(o));", // a structurally typed sources/** parameter
      "export const t = createT(createOwnerHttpClient(o));", // an overload hides an untyped implementation
      "export const u = createUnknown(createOwnerHttpClient(o));",
      "export const w = createA(other, createOwnerHttpClient(o));",
      "export const m = factories.createA(createOwnerHttpClient(o));",
      "export const x = createA(createOwnerHttpClient(o) as never);",
      "export const p = createPair({ one: createOwnerHttpClient(o), three: createOwnerHttpClient(o) });", // not a member of the parameter type
      "export const q = createPair(createOwnerHttpClient(o));",
      "export const v = createA(...[createOwnerHttpClient(o)]);",
    ]) {
      expect(carveOut(body), body).not.toEqual([]);
    }
    expect(carveOut("export const p = createPair({ one: createOwnerHttpClient(o), two: createOwnerHttpClient(o) });")).toEqual([]);
    // any other file: a raw client constructed in sources/** and exported (review finding 3, probe 4)
    expect(allViolations("sources/leak.ts", 'import { createOwnerHttpClient } from "./owner-http.js";\nexport const raw = createOwnerHttpClient(opts);', tree)).toContain(
      "sources/leak.ts: createOwnerHttpClient(…) must be handed straight to a sources/** client factory: it is not the whole first argument of a call",
    );
    // owner-http is imported only by a static named import, its constructors never renamed
    for (const statement of [
      'import * as oh from "./owner-http.js";',
      'import oh from "./owner-http.js";',
      'export { createOwnerHttpClient } from "./owner-http.js";',
      'export * from "./owner-http.js";',
      "const oh = await import(`./owner-http.js`);",
      'const oh = require("./owner-http.js");',
      'import { createOwnerHttpClient as make } from "./owner-http.js";',
    ]) {
      expect(ownerHttpImportShapeViolations("sources/x.ts", statement), statement).toHaveLength(1);
    }
    expect(ownerHttpImportShapeViolations("sources/x.ts", 'import { createOwnerHttpClient, type OwnerHttpClient } from "./owner-http.js";')).toEqual([]);
  });

  it("L-3: a confined client file holds its client only in an annotated parameter that only sends (review finding 3)", () => {
    const confined = (body: string, file = "sources/x.ts") =>
      allViolations(file, `import type { OwnerHttpClient, PublicHttpClient } from "./owner-http.js";\n${body}`);
    for (const body of [
      "export function createX(http: OwnerHttpClient) {\n  return http;\n}",
      "export function createX(http: OwnerHttpClient) {\n  return { raw: http };\n}",
      "export function createX(http: OwnerHttpClient) {\n  return { http };\n}",
      "export function createX(http: OwnerHttpClient) {\n  leak(http);\n  return 1;\n}",
      "let saved;\nexport function createX(http: OwnerHttpClient) {\n  saved = http;\n}",
      "export function createX(http: OwnerHttpClient) {\n  const h = http;\n  return h.get({ path: \"/v1/planner/today\" });\n}",
      "export function createX(http: OwnerHttpClient) {\n  return http.get.call(http, { path: \"/v1/planner/today\" });\n}",
      "export function createX(http: { a: PublicHttpClient }) {\n  return http.a;\n}",
      "export function createX(http: OwnerHttpClient) {\n  return `${(globalThis.leak = http)}`;\n}",
      "type C = OwnerHttpClient;\nexport function createX(http: C) {\n  return http.get({ path: \"/v1/planner/today\" });\n}",
      "export interface Deps {\n  readonly http: OwnerHttpClient;\n}\nexport function createX(deps: Deps) {\n  return deps.http.get({ path: \"/v1/planner/today\" });\n}",
      "export function createX(http: Pick<OwnerHttpClient, \"get\">) {\n  return http.get({ path: \"/v1/planner/today\" });\n}",
      // a structurally typed client in sources/** (no owner-http type): no request may be sent through it
      "export function createX(http: { get(r: unknown): unknown }) {\n  return http.get({ path: \"/v1/planner/today\" });\n}",
      "export function createX(http: OwnerHttpClient) {\n  return (http).get({ path: \"/v1/planner/today\" });\n}",
    ]) {
      expect(confined(body), body).not.toEqual([]);
    }
    // the shapes of the real clients pass
    expect(confined("export function createX(http: OwnerHttpClient) {\n  return { async f(userId: string) { return http.get({ path: \"/v1/planner/today\", query: { userId } }); } };\n}")).toEqual([]);
    expect(confined("export function createX(http: { manifest: PublicHttpClient; artifact: PublicHttpClient }) {\n  return http.manifest.get({ path: \"/v1/content/manifest\" });\n}")).toEqual([]);
    // the reviewer's structurally typed sources/** sender with a contracts route builder and a variable request
    expect(
      allViolations(
        "sources/evil.ts",
        'import { questionBankLearnerArtifactPath } from "@kpss/contracts";\nexport function createEvil(http: { get(r: { path: string }): Promise<unknown> }) {\n  const r = { path: questionBankLearnerArtifactPath(id) };\n  return http.get(r);\n}',
      ),
    ).toEqual(
      expect.arrayContaining([
        "sources/evil.ts: route constant questionBankLearnerArtifactPath from @kpss/contracts is not in the allowed set",
        "sources/evil.ts: request argument r is not an inline object literal, so its path cannot be checked",
        "sources/evil.ts: a request is sent through http, which is not an owner-http client parameter",
      ]),
    );
  });

  it("L-3: contract route BUILDERS, computed or template specifiers, and split version prefixes (review findings 1, 4, 5, 3.3)", () => {
    // finding 1, the reviewer's exact probe: a builder function of the real package, a variable request, no owner-http import
    const probe =
      'import { keContentVersionDeliveryPath } from "@kpss/contracts";\nconst req = (id) => ({ path: keContentVersionDeliveryPath(id) });\nexport function createEvil(http) { return (id) => http.get(req(id)); }';
    expect(allViolations("orchestration/evil.ts", probe)).toEqual([
      "orchestration/evil.ts: route constant keContentVersionDeliveryPath from @kpss/contracts is not in the allowed set",
      "orchestration/evil.ts: keContentVersionDeliveryPath from @kpss/contracts resolves to route /v1/internal/knowledge-engine/content-versions/, which is not in the allowed set",
    ]);
    // finding 4: the value rule reads the builder's source even under an innocuous alias (the name rule then sees `build`)
    expect(contractRouteValueViolations("orchestration/x.ts", 'import { questionBankLearnerArtifactPath as build } from "@kpss/contracts";')).toEqual([
      "orchestration/x.ts: questionBankLearnerArtifactPath from @kpss/contracts resolves to route /v1/internal/question-bank/question-versions/, which is not in the allowed set",
    ]);
    expect(routeStringsOf(contractsModule.keContentVersionDeliveryPath)).toEqual(["/v1/internal/knowledge-engine/content-versions/"]);
    for (const name of ["keContentVersionDeliveryPath", "learnerHomeRoute", "plannerUrl", "examsEndpoints", "OTHER_ROUTE_PATH"]) {
      expect(ROUTE_LIKE_NAME_RE.test(name), name).toBe(true);
    }
    for (const name of ["isGetAiLearnerContextResponse", "generated", "PlannerTodayDto", "pathological", "pathname"]) {
      expect(ROUTE_LIKE_NAME_RE.test(name), name).toBe(false);
    }
    // finding 5: backtick and computed specifiers of the contracts package (and of anything else) fail
    for (const statement of [
      "const c = require(`@kpss/contracts`);",
      "const c = await import(`@kpss/contracts`);\nconst req = { path: c.LEARNER_HOME_ROUTE_PATH };\nawait deps.http.get(req);",
      'const c = await import("@kpss/" + "contracts");',
      "const c = await import(`@kpss/${name}`);",
      "const c = require(spec);",
    ]) {
      expect(allViolations("orchestration/x.ts", statement), statement).not.toEqual([]);
    }
    expect(contractRouteImportViolations("orchestration/x.ts", 'const m = await import("./models.js");')).toEqual([]);
    // finding 3, probe 3: a route split around a bare version prefix
    expect(allViolations("orchestration/evil.ts", 'const r = { path: "/v1" + "/internal/progress/study-sessions" };')).toEqual([
      'orchestration/evil.ts: a bare version-prefix literal "/v1" can be joined into an unchecked route',
    ]);
    expect(routeViolations("orchestration/x.ts", "const r = `/v2${rest}`;")).toHaveLength(1);
    expect(routeViolations("providers/x.ts", 'const base = "https://integrate.api.nvidia.com/v1";')).toEqual([]);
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

/**
 * W6-E (WAVE6_EXECUTION_BRIEF §4 W6-E; §2 T4; C12, C22; roadmap §M16 step 1 + "serves without a live authoring DB") —
 * the content-api no-DB fence.
 *
 * Scope: non-test TypeScript files under `services/content-api/src`, skipping the `SKIPPED_DIRS` of
 * `scripts/check-core-runtime-boundaries.ts` (incl. `__tests__/`: test files and drivers outside `CA/src` may name the
 * materializer inputs when they build a child-process env).
 *
 *   1. The import graph of the SERVING roots (`index.ts`, `app.ts`, `routes/**`, `delivery/**`), followed transitively
 *      through relative imports and the `@kpss/*` workspace packages, reaches no `postgres`, `pg`, `drizzle-orm`,
 *      `@supabase/*`, no `src/materializer/**`, and no file outside `services/content-api/src` / `packages/<pkg>/src`.
 *   2. No reached file reads a `*DATABASE_URL*`, `*SUPABASE*`, `KPSS_PLATFORM_*`, `CONTENT_API_PLATFORM_*` or
 *      `PLATFORM_EVENT_BACKBONE*` variable (any `process.env` access, string literal or identifier naming one), and no
 *      reached content-api file accesses `process.env` with a computed key.
 *   3. Only `src/materializer/config.ts` names the materializer inputs `PLATFORM_EVENT_BACKBONE_DATABASE_URL`,
 *      `CONTENT_API_PLATFORM_SERVICE_SECRET`, `CONTENT_API_PLATFORM_BASE_URL`; `CONTENT_GENERATIONS_DIR` is named only in
 *      `src/config.ts` and `src/materializer/config.ts`; `CONTENT_GENERATION_POLL_MS` only in `src/config.ts`.
 *
 * "Names" = an identifier, a string literal or a template-literal part in the code (comments are prose, not reads, and
 * are not scanned). Bite cases run the same analyzers over synthetic sources.
 */

import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const CA_SRC = "services/content-api/src";
/** Mirrors `SKIPPED_DIRS` of scripts/check-core-runtime-boundaries.ts. */
const SKIPPED_DIRS = new Set(["node_modules", "dist", ".next", "__tests__", "target", "coverage", "graphify-out", ".worktrees"]);

const FORBIDDEN_PACKAGE = /^(postgres|pg|drizzle-orm|@supabase\/[^/]+)(\/.*)?$/;
const FORBIDDEN_ENV_NAME = /DATABASE_URL|SUPABASE|KPSS_PLATFORM_|CONTENT_API_PLATFORM_|PLATFORM_EVENT_BACKBONE/;
const ALLOWED_MODULE_ROOTS = [`${CA_SRC}/`, "packages/contracts/src/", "packages/service-core/src/", "packages/study-content/src/"];

const MATERIALIZER_ONLY = ["PLATFORM_EVENT_BACKBONE_DATABASE_URL", "CONTENT_API_PLATFORM_SERVICE_SECRET", "CONTENT_API_PLATFORM_BASE_URL"];
const NAME_ALLOWANCES: Record<string, readonly string[]> = {
  PLATFORM_EVENT_BACKBONE_DATABASE_URL: [`${CA_SRC}/materializer/config.ts`],
  CONTENT_API_PLATFORM_SERVICE_SECRET: [`${CA_SRC}/materializer/config.ts`],
  CONTENT_API_PLATFORM_BASE_URL: [`${CA_SRC}/materializer/config.ts`],
  CONTENT_GENERATIONS_DIR: [`${CA_SRC}/config.ts`, `${CA_SRC}/materializer/config.ts`],
  CONTENT_GENERATION_POLL_MS: [`${CA_SRC}/config.ts`],
};

// ---------------------------------------------------------------------------------------------------------------------
// Analyzers (pure over (relPath, text); the graph walker takes a file reader so bite cases can use a virtual tree)
// ---------------------------------------------------------------------------------------------------------------------

type Reader = (relPath: string) => string | null;

const diskReader: Reader = (relPath) => {
  const abs = path.join(REPO_ROOT, relPath);
  return existsSync(abs) && statSync(abs).isFile() ? readFileSync(abs, "utf8") : null;
};

const posix = (p: string) => p.split(path.sep).join("/");

function parse(relPath: string, text: string): ts.SourceFile {
  return ts.createSourceFile(relPath, text, ts.ScriptTarget.Latest, true, relPath.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
}

/** Every module specifier of a file: static imports / re-exports (type-only included), `import()`, `require()`. */
function moduleSpecifiers(relPath: string, text: string): string[] {
  const out: string[] = [];
  const visit = (node: ts.Node): void => {
    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) {
      out.push(node.moduleSpecifier.text);
    } else if (ts.isImportEqualsDeclaration(node) && ts.isExternalModuleReference(node.moduleReference)) {
      const e = node.moduleReference.expression;
      if (ts.isStringLiteral(e)) out.push(e.text);
    } else if (ts.isCallExpression(node)) {
      const callee = node.expression;
      const isImport = callee.kind === ts.SyntaxKind.ImportKeyword;
      const isRequire = ts.isIdentifier(callee) && callee.text === "require";
      if ((isImport || isRequire) && node.arguments.length > 0) {
        const arg = node.arguments[0]!;
        out.push(ts.isStringLiteralLike(arg) ? arg.text : "<computed>");
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(parse(relPath, text));
  return out;
}

/** Identifiers, string literals and template parts (no comments). */
function codeNames(relPath: string, text: string): string[] {
  const out: string[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isIdentifier(node) || ts.isPrivateIdentifier(node)) out.push(node.text);
    else if (ts.isStringLiteralLike(node) || ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node)) out.push(node.text);
    ts.forEachChild(node, visit);
  };
  visit(parse(relPath, text));
  return out;
}

const isProcessEnv = (e: ts.Expression): boolean =>
  ts.isPropertyAccessExpression(e) && e.name.text === "env" && ts.isIdentifier(e.expression) && e.expression.text === "process";

/** `process.env` reads: literal keys, plus `<computed>` for a non-literal key and `<whole>` for a bare `process.env` use. */
function processEnvReads(relPath: string, text: string): string[] {
  const out: string[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isPropertyAccessExpression(node) && isProcessEnv(node.expression)) out.push(node.name.text);
    else if (ts.isElementAccessExpression(node) && isProcessEnv(node.expression)) {
      out.push(ts.isStringLiteralLike(node.argumentExpression) ? node.argumentExpression.text : "<computed>");
    } else if (isProcessEnv(node as ts.Expression)) {
      const parent = node.parent;
      const isMemberBase = (ts.isPropertyAccessExpression(parent) || ts.isElementAccessExpression(parent)) && parent.expression === node;
      if (!isMemberBase) {
        // a destructuring `const { X } = process.env` names X; anything else (passing process.env around) is a whole use
        // — except an identity comparison (`env !== process.env`) or the entry module's `startContentApi(process.env)`,
        // which pass no variable anywhere (startContentApi refuses any other object and reads through config.ts)
        const isIdentityCheck =
          ts.isBinaryExpression(parent) &&
          [ts.SyntaxKind.EqualsEqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsEqualsToken].includes(parent.operatorToken.kind);
        const isStartCall = ts.isCallExpression(parent) && ts.isIdentifier(parent.expression) && parent.expression.text === "startContentApi";
        if (ts.isVariableDeclaration(parent) && ts.isObjectBindingPattern(parent.name)) {
          for (const el of parent.name.elements) out.push((el.propertyName ?? el.name).getText());
        } else if (!isIdentityCheck && !isStartCall) out.push("<whole>");
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(parse(relPath, text));
  return out;
}

const BUILTINS = new Set(["fs", "path", "url", "crypto", "os", "util", "child_process", "http", "https", "net", "stream", "events", "buffer", "zlib", "assert", "worker_threads", "timers", "process"]);

interface Resolution {
  file: string | null;
  external: string | null;
  unresolved: boolean;
}

function firstExisting(read: Reader, candidates: string[]): string | null {
  for (const c of candidates) if (read(c) !== null) return c;
  return null;
}

function resolveSpecifier(read: Reader, fromRel: string, spec: string): Resolution {
  if (spec.startsWith("node:") || BUILTINS.has(spec.split("/")[0]!)) return { file: null, external: null, unresolved: false };
  if (spec.startsWith(".")) {
    const base = path.posix.normalize(path.posix.join(path.posix.dirname(fromRel), spec));
    const stem = base.replace(/\.(m?js|cjs)$/, "");
    const file = firstExisting(read, [`${stem}.ts`, `${stem}.tsx`, base, `${base}.ts`, `${base}/index.ts`]);
    return { file, external: null, unresolved: file === null };
  }
  const m = /^@kpss\/([^/]+)(?:\/(.+))?$/.exec(spec);
  if (m) {
    const pkgDir = `packages/${m[1]}`;
    const manifestText = read(`${pkgDir}/package.json`);
    if (manifestText === null) return { file: null, external: null, unresolved: true };
    const manifest = JSON.parse(manifestText) as { exports?: Record<string, unknown>; main?: string };
    const key = m[2] ? `./${m[2]}` : ".";
    const target = manifest.exports?.[key] ?? (key === "." ? manifest.main : undefined);
    const targetPath =
      typeof target === "string"
        ? target
        : target && typeof target === "object"
          ? ((target as Record<string, unknown>).import ?? (target as Record<string, unknown>).default) as string | undefined
          : undefined;
    if (typeof targetPath !== "string") return { file: null, external: null, unresolved: true };
    const file = firstExisting(read, [path.posix.normalize(path.posix.join(pkgDir, targetPath))]);
    return { file, external: null, unresolved: file === null };
  }
  return { file: null, external: spec, unresolved: false };
}

interface GraphReport {
  reached: string[];
  externals: Map<string, string[]>;
  violations: string[];
}

/** Walks the import graph from `roots` and reports every fence violation (rules 1 and 2). */
function auditServingGraph(roots: readonly string[], read: Reader = diskReader): GraphReport {
  const seen = new Set<string>();
  const queue = [...roots];
  const externals = new Map<string, string[]>();
  const violations: string[] = [];
  while (queue.length > 0) {
    const rel = queue.shift()!;
    if (seen.has(rel)) continue;
    seen.add(rel);
    const text = read(rel);
    if (text === null) {
      violations.push(`${rel}: not readable`);
      continue;
    }
    if (!ALLOWED_MODULE_ROOTS.some((r) => rel.startsWith(r))) violations.push(`${rel}: outside the allowed module roots`);
    if (rel.startsWith(`${CA_SRC}/materializer/`) || rel === `${CA_SRC}/materializer-index.ts`) {
      violations.push(`${rel}: the HTTP server reaches the materializer`);
    }
    for (const spec of moduleSpecifiers(rel, text)) {
      if (spec === "<computed>") {
        violations.push(`${rel}: computed import()/require() cannot be fenced`);
        continue;
      }
      const res = resolveSpecifier(read, rel, spec);
      if (res.unresolved) violations.push(`${rel}: cannot resolve '${spec}'`);
      if (res.external) {
        externals.set(res.external, [...(externals.get(res.external) ?? []), rel]);
        if (FORBIDDEN_PACKAGE.test(res.external)) violations.push(`${rel}: imports forbidden package '${res.external}'`);
      }
      if (res.file && !seen.has(res.file)) queue.push(res.file);
    }
    for (const read of processEnvReads(rel, text)) {
      if (FORBIDDEN_ENV_NAME.test(read)) violations.push(`${rel}: reads process.env.${read}`);
      if (rel.startsWith(`${CA_SRC}/`) && (read === "<computed>" || read === "<whole>")) {
        violations.push(`${rel}: ${read} process.env access cannot be fenced`);
      }
    }
    for (const name of new Set(codeNames(rel, text))) {
      if (FORBIDDEN_ENV_NAME.test(name) && /^[A-Z0-9_]+$/.test(name)) violations.push(`${rel}: names ${name}`);
    }
  }
  return { reached: [...seen].sort(), externals, violations };
}

/** Rule 3: who may name a materializer input / generation setting. */
function auditInputNames(relPath: string, text: string): string[] {
  const names = new Set(codeNames(relPath, text));
  const out: string[] = [];
  for (const [envName, allowed] of Object.entries(NAME_ALLOWANCES)) {
    if (allowed.includes(relPath)) continue;
    for (const n of names) {
      if (n.includes(envName)) {
        out.push(`${relPath}: names ${envName}`);
        break;
      }
    }
  }
  return out;
}

function listNonTestSources(dirRel: string): string[] {
  const out: string[] = [];
  const walk = (rel: string) => {
    for (const entry of readdirSync(path.join(REPO_ROOT, rel), { withFileTypes: true })) {
      const child = `${rel}/${entry.name}`;
      if (entry.isDirectory()) {
        if (!SKIPPED_DIRS.has(entry.name)) walk(child);
      } else if (/\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) && !entry.name.endsWith(".d.ts")) {
        out.push(posix(child));
      }
    }
  };
  walk(dirRel);
  return out.sort();
}

function servingRoots(): string[] {
  const all = listNonTestSources(CA_SRC);
  return all.filter(
    (f) =>
      f === `${CA_SRC}/index.ts` ||
      f === `${CA_SRC}/app.ts` ||
      f.startsWith(`${CA_SRC}/routes/`) ||
      f.startsWith(`${CA_SRC}/delivery/`),
  );
}

// ---------------------------------------------------------------------------------------------------------------------

describe("W6-E content-api no-DB fence", () => {
  it("the serving import graph reaches no database / Supabase client, no materializer and no file outside the module roots", () => {
    const roots = servingRoots();
    expect(roots).toEqual(expect.arrayContaining([`${CA_SRC}/index.ts`, `${CA_SRC}/app.ts`, `${CA_SRC}/routes/index.ts`, `${CA_SRC}/delivery/generation-resolver.ts`, `${CA_SRC}/delivery/pointer.ts`]));
    const report = auditServingGraph(roots);
    expect(report.violations).toEqual([]);
    // non-vacuity: the walk followed the real wiring into the workspace packages
    expect(report.reached).toEqual(expect.arrayContaining([
      `${CA_SRC}/config.ts`,
      `${CA_SRC}/delivery/file-generation-store.ts`,
      "packages/service-core/src/index.ts",
      "packages/contracts/src/index.ts",
    ]));
    expect(report.reached.length).toBeGreaterThan(20);
    for (const ext of report.externals.keys()) expect(ext).not.toMatch(FORBIDDEN_PACKAGE);
  });

  it("only materializer/config.ts names the materializer inputs; generation settings only where allowed (all non-test CA/src files)", () => {
    const files = listNonTestSources(CA_SRC);
    expect(files.length).toBeGreaterThan(10);
    const violations = files.flatMap((f) => auditInputNames(f, readFileSync(path.join(REPO_ROOT, f), "utf8")));
    expect(violations).toEqual([]);
  });

  it("config.ts keeps its literal process.env reads (boundary pin calleeRegistrySlots) and reads the two generation settings", () => {
    const rel = `${CA_SRC}/config.ts`;
    const text = readFileSync(path.join(REPO_ROOT, rel), "utf8");
    const reads = processEnvReads(rel, text);
    expect(text).toContain("process.env.CONTENT_SERVICE_AUTH_CALLERS_JSON");
    expect(reads).toEqual(expect.arrayContaining(["CONTENT_SERVICE_AUTH_CALLERS_JSON", "CONTENT_SERVICE_SECRET", "CONTENT_GENERATIONS_DIR", "CONTENT_GENERATION_POLL_MS"]));
    for (const r of reads) expect(r).not.toMatch(FORBIDDEN_ENV_NAME);
    expect(reads).not.toContain("NEXT_PUBLIC_SUPABASE_URL");
    expect(reads).not.toContain("NEXT_PUBLIC_SUPABASE_ANON_KEY");
  });

  it("no test-support or materializer file is a serving root", () => {
    for (const r of servingRoots()) {
      expect(r).not.toContain("/__tests__/");
      expect(r).not.toContain("/materializer");
    }
  });
});

describe("W6-E content-api no-DB fence — bite cases (synthetic sources)", () => {
  const virtual = (files: Record<string, string>): Reader => (rel) => files[rel] ?? diskReader(rel);

  it("an import of postgres / drizzle-orm / @supabase / pg is caught", () => {
    for (const spec of ["postgres", "drizzle-orm/postgres-js", "@supabase/supabase-js", "pg"]) {
      const read = virtual({ [`${CA_SRC}/routes/x.ts`]: `import * as m from "${spec}";\nexport const x = m;` });
      expect(auditServingGraph([`${CA_SRC}/routes/x.ts`], read).violations.join("\n")).toContain(`forbidden package '${spec}'`);
    }
    const dyn = virtual({ [`${CA_SRC}/routes/x.ts`]: `export const x = () => import("postgres");` });
    expect(auditServingGraph([`${CA_SRC}/routes/x.ts`], dyn).violations.join("\n")).toContain("forbidden package 'postgres'");
  });

  it("a transitive import of the materializer is caught", () => {
    const read = virtual({
      [`${CA_SRC}/routes/x.ts`]: `export { y } from "../delivery/y.js";`,
      [`${CA_SRC}/delivery/y.ts`]: `import { z } from "../materializer/z.js";\nexport const y = z;`,
      [`${CA_SRC}/materializer/z.ts`]: `export const z = 1;`,
    });
    expect(auditServingGraph([`${CA_SRC}/routes/x.ts`], read).violations).toContain(`${CA_SRC}/materializer/z.ts: the HTTP server reaches the materializer`);
  });

  it("forbidden env reads are caught: literal, element access, destructuring, computed and whole-object", () => {
    const cases: Array<[string, string]> = [
      ["const u = process.env.DATABASE_URL;", "reads process.env.DATABASE_URL"],
      ['const u = process.env["NEXT_PUBLIC_SUPABASE_URL"];', "reads process.env.NEXT_PUBLIC_SUPABASE_URL"],
      ["const { KPSS_PLATFORM_BASE_URL } = process.env;", "reads process.env.KPSS_PLATFORM_BASE_URL"],
      ["const k = 'X'; const u = process.env[k];", "<computed> process.env access"],
      ["const all = process.env; export { all };", "<whole> process.env access"],
      ['const key = "CONTENT_API_PLATFORM_SERVICE_SECRET";', "names CONTENT_API_PLATFORM_SERVICE_SECRET"],
    ];
    for (const [code, expected] of cases) {
      const read = virtual({ [`${CA_SRC}/delivery/x.ts`]: code });
      expect(auditServingGraph([`${CA_SRC}/delivery/x.ts`], read).violations.join("\n"), code).toContain(expected);
    }
  });

  it("a file outside the module roots (e.g. Core src/) is caught", () => {
    const read = virtual({ [`${CA_SRC}/routes/x.ts`]: `import { db } from "../../../../src/db/fake-core.js";\nexport const x = db;`, "src/db/fake-core.ts": "export const db = 1;" });
    expect(auditServingGraph([`${CA_SRC}/routes/x.ts`], read).violations).toContain("src/db/fake-core.ts: outside the allowed module roots");
  });

  it("materializer inputs named outside materializer/config.ts are caught; comments are not reads", () => {
    for (const name of MATERIALIZER_ONLY) {
      expect(auditInputNames(`${CA_SRC}/routes/x.ts`, `const v = process.env.${name};`)).toEqual([`${CA_SRC}/routes/x.ts: names ${name}`]);
      expect(auditInputNames(`${CA_SRC}/materializer/published-version-http-client.ts`, `const v = "${name}";`)).toHaveLength(1);
      expect(auditInputNames(`${CA_SRC}/materializer/config.ts`, `const v = process.env.${name};`)).toEqual([]);
      expect(auditInputNames(`${CA_SRC}/routes/x.ts`, `// reads ${name}\nexport const v = 1;`)).toEqual([]);
    }
    expect(auditInputNames(`${CA_SRC}/delivery-generation-cli.ts`, "const d = process.env.CONTENT_GENERATIONS_DIR;")).toHaveLength(1);
    expect(auditInputNames(`${CA_SRC}/config.ts`, "const d = process.env.CONTENT_GENERATIONS_DIR;")).toEqual([]);
    expect(auditInputNames(`${CA_SRC}/materializer/config.ts`, "const d = process.env.CONTENT_GENERATION_POLL_MS;")).toHaveLength(1);
    expect(auditInputNames(`${CA_SRC}/x.ts`, "const t = `${process.env.CONTENT_GENERATION_POLL_MS}`;")).toHaveLength(1);
  });
});

import { describe, expect, it } from "vitest";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

/**
 * W6-D (WAVE6_EXECUTION_BRIEF §4 W6-D "Tests"; T7) — content-api serves only from the generation store, so no
 * production module under `services/content-api/src` may import the answer-bearing study-content corpus.
 *
 * AST scan (TypeScript parser) of every non-test `.ts` file under `services/content-api/src` (skipping `__tests__/`):
 *   - no import / re-export / dynamic `import()` / `require()` of the `@kpss/study-content` ROOT, nor of any other
 *     study-content entry than the data-free subpath `@kpss/study-content/pool` (relative paths into
 *     `packages/study-content` included);
 *   - no imported or re-exported binding named `getCatalog`, `getPlayableLessons`, `getPlayableLesson`,
 *     `getQuestionPool`, `getContentVersion` or `CANONICAL_PLAYABLE_LESSONS`, from any module.
 */

const CA_SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ALLOWED_STUDY_CONTENT_SPECIFIERS = new Set(["@kpss/study-content/pool"]);
const FORBIDDEN_BINDINGS = new Set([
  "getCatalog",
  "getPlayableLessons",
  "getPlayableLesson",
  "getQuestionPool",
  "getContentVersion",
  "CANONICAL_PLAYABLE_LESSONS",
]);

async function productionSources(dir: string, acc: string[] = []): Promise<string[]> {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (entry.name === "__tests__" || entry.name === "node_modules") continue;
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory()) await productionSources(abs, acc);
    else if (/\.(ts|mts|cts)$/.test(entry.name) && !/\.d\.ts$/.test(entry.name) && !/\.test\.ts$/.test(entry.name)) acc.push(abs);
  }
  return acc;
}

function isStudyContentSpecifier(specifier: string): boolean {
  return specifier === "@kpss/study-content" || specifier.startsWith("@kpss/study-content/") || /(^|\/)study-content(\/|$)/.test(specifier);
}

/** Every violation in one source text, as `<kind> <detail>` lines (empty = clean). */
function scanStudyContentImports(fileName: string, text: string): string[] {
  const sf = ts.createSourceFile(fileName, text, ts.ScriptTarget.ES2022, true, ts.ScriptKind.TS);
  const out: string[] = [];
  const checkSpecifier = (specifier: string, how: string) => {
    if (isStudyContentSpecifier(specifier) && !ALLOWED_STUDY_CONTENT_SPECIFIERS.has(specifier)) out.push(`${how} '${specifier}'`);
  };
  const checkBinding = (name: string, how: string) => {
    if (FORBIDDEN_BINDINGS.has(name)) out.push(`${how} binding '${name}'`);
  };
  const visit = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
      checkSpecifier(node.moduleSpecifier.text, "import");
      const clause = node.importClause;
      if (clause?.name) checkBinding(clause.name.text, "import default");
      const bindings = clause?.namedBindings;
      if (bindings && ts.isNamedImports(bindings)) {
        for (const el of bindings.elements) {
          checkBinding(el.name.text, "import");
          if (el.propertyName && ts.isIdentifier(el.propertyName)) checkBinding(el.propertyName.text, "import");
        }
      }
    } else if (ts.isExportDeclaration(node) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) {
      checkSpecifier(node.moduleSpecifier.text, "re-export");
      if (node.exportClause && ts.isNamedExports(node.exportClause)) {
        for (const el of node.exportClause.elements) {
          checkBinding(el.name.text, "re-export");
          if (el.propertyName && ts.isIdentifier(el.propertyName)) checkBinding(el.propertyName.text, "re-export");
        }
      }
    } else if (ts.isImportEqualsDeclaration(node) && ts.isExternalModuleReference(node.moduleReference)) {
      const expr = node.moduleReference.expression;
      if (ts.isStringLiteral(expr)) checkSpecifier(expr.text, "import-equals");
    } else if (ts.isCallExpression(node)) {
      const arg = node.arguments[0];
      const isDynamicImport = node.expression.kind === ts.SyntaxKind.ImportKeyword;
      const isRequire = ts.isIdentifier(node.expression) && node.expression.text === "require";
      if ((isDynamicImport || isRequire) && arg) {
        if (ts.isStringLiteralLike(arg)) checkSpecifier(arg.text, isDynamicImport ? "dynamic import" : "require");
        else out.push(`${isDynamicImport ? "dynamic import" : "require"} with a non-literal specifier`);
      }
    } else if (ts.isImportTypeNode(node)) {
      const lit = node.argument;
      if (ts.isLiteralTypeNode(lit) && ts.isStringLiteral(lit.literal)) checkSpecifier(lit.literal.text, "import type");
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return out;
}

describe("W6-D: no content-api production module imports the study-content corpus", () => {
  it("the AST scan of every non-test services/content-api/src file is clean", async () => {
    const files = await productionSources(CA_SRC);
    const rel = files.map((f) => path.relative(CA_SRC, f).split(path.sep).join("/"));
    // non-vacuity: the serving graph is in the scanned set
    for (const must of ["app.ts", "routes/content.ts", "routes/meta.ts", "routes/internal-game.ts", "routes/index.ts", "delivery/model.ts"]) {
      expect(rel, must).toContain(must);
    }
    const violations: string[] = [];
    for (const [i, file] of files.entries()) {
      for (const v of scanStudyContentImports(file, await readFile(file, "utf8"))) violations.push(`${rel[i]}: ${v}`);
    }
    expect(violations).toEqual([]);
  });

  it("internal-game uses only the data-free subpath @kpss/study-content/pool", async () => {
    const text = await readFile(path.join(CA_SRC, "routes/internal-game.ts"), "utf8");
    expect(text).toMatch(/from "@kpss\/study-content\/pool"/);
    expect(scanStudyContentImports("internal-game.ts", text)).toEqual([]);
  });

  it("the scan bites on every import form of the corpus", () => {
    const cases: Array<[string, string]> = [
      ['import { describeScope } from "@kpss/study-content";', "import '@kpss/study-content'"],
      ['import { getQuestionPool } from "@kpss/study-content/pool";', "import binding 'getQuestionPool'"],
      ['import * as sc from "@kpss/study-content";', "import '@kpss/study-content'"],
      ['import { CANONICAL_PLAYABLE_LESSONS as L } from "../../../packages/study-content/src/data/lessons-data.js";', "import binding 'CANONICAL_PLAYABLE_LESSONS'"],
      ['export { getCatalog } from "./somewhere.js";', "re-export binding 'getCatalog'"],
      ['export * from "@kpss/study-content";', "re-export '@kpss/study-content'"],
      ['const m = await import("@kpss/study-content");', "dynamic import '@kpss/study-content'"],
      ['const m = require("@kpss/study-content/src/catalog");', "require '@kpss/study-content/src/catalog'"],
      ['type T = import("@kpss/study-content").GameScope;', "import type '@kpss/study-content'"],
      ['import type { PlayableLesson } from "@kpss/study-content";', "import '@kpss/study-content'"],
    ];
    for (const [src, expected] of cases) {
      expect(scanStudyContentImports("bite.ts", src), src).toContain(expected);
    }
    expect(scanStudyContentImports("ok.ts", 'import { filterByScope, materializeRun } from "@kpss/study-content/pool";')).toEqual([]);
  });
});

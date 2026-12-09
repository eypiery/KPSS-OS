/**
 * W11-CD (WAVE11_EXECUTION_BRIEF §4 "W11-CD", test 2; D-W11-8) — the Core `docs/content` filesystem fence.
 *
 * Core's `/notlar` pages read `docs/content` from the filesystem, outside the Content Delivery published plane
 * (`docs/architecture/CONTENT_DELIVERY_PUBLISHED_PLANE.md` §8). Wave 11 fences that path instead of moving it
 * (`W11-OWN-6`). Explicit detection rule over Core runtime files = `src/**\/*.{ts,tsx}` excluding `**\/__tests__/**`,
 * `**\/*.test.{ts,tsx}`, `src/test/**` and `src/db/seed/**`:
 *
 *   - READERS = files that import `fs`, `node:fs`, `fs/promises` or `node:fs/promises` in any form (import declaration
 *     incl. type-only / side-effect, re-export, `import x = require(...)`, `require(...)`, dynamic `import(...)`) AND
 *     hold the path segment pair `docs`/`content` in a string literal (`"docs/content"`, any separator; template text
 *     included) or as adjacent string arguments of a `join` / `resolve` call (`path.join(..., "docs", "content")`).
 *     Comments never count: the check walks the TypeScript AST (built by the TypeScript scanner), which holds no
 *     comment text. Pinned set: exactly `{src/lib/study-notes.ts}`.
 *   - DELIVERY CONSUMERS = files importing `@/lib/study-notes` or a relative path resolving to `src/lib/study-notes`
 *     (same import forms). Pinned set: exactly the three `/notlar` data modules.
 *
 * Bite cases on in-memory fixtures: a new file reading `docs/content` with `node:fs` fails; a comment-only mention
 * passes; a fourth importer fails. Read-only: the fence reads files; it writes nothing.
 */

import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

const PINNED_READERS = ["src/lib/study-notes.ts"] as const;
const PINNED_CONSUMERS = [
  "src/app/(app)/notlar/[ders]/[konu]/data.ts",
  "src/app/(app)/notlar/[ders]/data.ts",
  "src/app/(app)/notlar/data.ts",
] as const;

const FS_SPECIFIERS = new Set(["fs", "node:fs", "fs/promises", "node:fs/promises"]);
const STUDY_NOTES_MODULE = "src/lib/study-notes";

interface SourceFileInput {
  /** Repo-relative POSIX path. */
  path: string;
  text: string;
}

// ---------------------------------------------------------------------------------------------------------------------
// Detection rule
// ---------------------------------------------------------------------------------------------------------------------

/** Core runtime file = `src/**\/*.{ts,tsx}` minus tests, `src/test/**` and `src/db/seed/**`. */
function isCoreRuntimeFile(rel: string): boolean {
  if (!rel.startsWith("src/")) return false;
  if (!/\.(ts|tsx)$/.test(rel)) return false;
  if (rel.split("/").includes("__tests__")) return false;
  if (/\.test\.(ts|tsx)$/.test(rel)) return false;
  if (rel.startsWith("src/test/") || rel.startsWith("src/db/seed/")) return false;
  return true;
}

function parse(file: SourceFileInput): ts.SourceFile {
  const kind = file.path.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  return ts.createSourceFile(file.path, file.text, ts.ScriptTarget.Latest, true, kind);
}

function walk(node: ts.Node, visit: (n: ts.Node) => void): void {
  visit(node);
  ts.forEachChild(node, (child) => walk(child, visit));
}

/** Every module specifier the file names, in any import form. */
function moduleSpecifiers(sf: ts.SourceFile): string[] {
  const out: string[] = [];
  walk(sf, (node) => {
    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier && ts.isStringLiteralLike(node.moduleSpecifier)) {
      out.push(node.moduleSpecifier.text);
    } else if (
      ts.isImportEqualsDeclaration(node) &&
      ts.isExternalModuleReference(node.moduleReference) &&
      ts.isStringLiteralLike(node.moduleReference.expression)
    ) {
      out.push(node.moduleReference.expression.text);
    } else if (ts.isCallExpression(node) && node.arguments.length > 0 && ts.isStringLiteralLike(node.arguments[0]!)) {
      const isDynamicImport = node.expression.kind === ts.SyntaxKind.ImportKeyword;
      const isRequire = ts.isIdentifier(node.expression) && node.expression.text === "require";
      if (isDynamicImport || isRequire) out.push((node.arguments[0] as ts.StringLiteralLike).text);
    } else if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument) && ts.isStringLiteralLike(node.argument.literal)) {
      out.push(node.argument.literal.text);
    }
  });
  return out;
}

const segmentsOf = (text: string) => text.split(/[\\/]+/).filter((s) => s.length > 0);

function hasDocsContentPair(segments: string[]): boolean {
  for (let i = 0; i + 1 < segments.length; i += 1) {
    if (segments[i] === "docs" && segments[i + 1] === "content") return true;
  }
  return false;
}

function stringTextOf(node: ts.Node): string | null {
  if (ts.isStringLiteralLike(node)) return node.text;
  if (ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node)) return node.text;
  return null;
}

function isJoinOrResolveCall(node: ts.CallExpression): boolean {
  const callee = node.expression;
  const name = ts.isPropertyAccessExpression(callee) ? callee.name.text : ts.isIdentifier(callee) ? callee.text : null;
  return name === "join" || name === "resolve";
}

/** A `docs`/`content` segment pair in a string literal, or as adjacent string arguments of `join` / `resolve`. */
function mentionsDocsContent(sf: ts.SourceFile): boolean {
  let found = false;
  walk(sf, (node) => {
    if (found) return;
    const text = stringTextOf(node);
    if (text !== null && hasDocsContentPair(segmentsOf(text))) {
      found = true;
      return;
    }
    if (ts.isCallExpression(node) && isJoinOrResolveCall(node)) {
      const args = node.arguments;
      for (let i = 0; i + 1 < args.length; i += 1) {
        const a = args[i]!;
        const b = args[i + 1]!;
        if (!ts.isStringLiteralLike(a) || !ts.isStringLiteralLike(b)) continue;
        const left = segmentsOf(a.text);
        const right = segmentsOf(b.text);
        if (left[left.length - 1] === "docs" && right[0] === "content") {
          found = true;
          return;
        }
      }
    }
  });
  return found;
}

/** The repo-relative module a specifier names (`@/` alias or relative), extension and `/index` stripped; else null. */
function resolveLocal(fromRel: string, spec: string): string | null {
  let target: string;
  if (spec.startsWith("@/")) target = `src/${spec.slice(2)}`;
  else if (spec.startsWith("./") || spec.startsWith("../")) target = path.posix.normalize(path.posix.join(path.posix.dirname(fromRel), spec));
  else return null;
  return target.replace(/\.(ts|tsx|js|jsx|mjs|cjs)$/, "").replace(/\/index$/, "");
}

interface FenceScan {
  scanned: number;
  readers: string[];
  consumers: string[];
}

function scanFence(files: readonly SourceFileInput[]): FenceScan {
  const readers: string[] = [];
  const consumers: string[] = [];
  let scanned = 0;
  for (const file of files) {
    if (!isCoreRuntimeFile(file.path)) continue;
    scanned += 1;
    const sf = parse(file);
    const specs = moduleSpecifiers(sf);
    if (specs.some((s) => FS_SPECIFIERS.has(s)) && mentionsDocsContent(sf)) readers.push(file.path);
    if (specs.some((s) => resolveLocal(file.path, s) === STUDY_NOTES_MODULE)) consumers.push(file.path);
  }
  return { scanned, readers: readers.sort(), consumers: consumers.sort() };
}

/** The violations of a scan against the pinned sets (empty = fence holds). */
function fenceViolations(scan: FenceScan): string[] {
  const out: string[] = [];
  const diff = (label: string, actual: readonly string[], pinned: readonly string[]) => {
    for (const f of actual) if (!pinned.includes(f)) out.push(`unexpected ${label}: ${f}`);
    for (const f of pinned) if (!actual.includes(f)) out.push(`missing ${label}: ${f}`);
  };
  diff("docs/content reader", scan.readers, PINNED_READERS);
  diff("study-notes consumer", scan.consumers, PINNED_CONSUMERS);
  return out;
}

// ---------------------------------------------------------------------------------------------------------------------
// The real tree
// ---------------------------------------------------------------------------------------------------------------------

function listSourceFiles(): SourceFileInput[] {
  const out: SourceFileInput[] = [];
  const visit = (absDir: string) => {
    for (const entry of readdirSync(absDir, { withFileTypes: true })) {
      if (entry.name === "node_modules") continue;
      const abs = path.join(absDir, entry.name);
      if (entry.isDirectory()) visit(abs);
      else if (entry.isFile() && /\.(ts|tsx)$/.test(entry.name)) {
        const rel = path.relative(REPO_ROOT, abs).split(path.sep).join("/");
        out.push({ path: rel, text: readFileSync(abs, "utf8") });
      }
    }
  };
  visit(path.join(REPO_ROOT, "src"));
  return out;
}

describe("W11-CD Core docs/content filesystem fence (real tree)", () => {
  const scan = scanFence(listSourceFiles());

  it("scans the Core runtime files (non-vacuous)", () => {
    expect(scan.scanned).toBeGreaterThan(100);
  });

  it("readers of docs/content via fs are exactly {src/lib/study-notes.ts}", () => {
    expect(scan.readers).toEqual([...PINNED_READERS]);
  });

  it("delivery consumers of @/lib/study-notes are exactly the three /notlar data modules", () => {
    expect(scan.consumers).toEqual([...PINNED_CONSUMERS].sort());
  });

  it("the fence reports no violation", () => {
    expect(fenceViolations(scan)).toEqual([]);
  });
});

// ---------------------------------------------------------------------------------------------------------------------
// Bite cases (in-memory fixtures)
// ---------------------------------------------------------------------------------------------------------------------

const STUDY_NOTES_FIXTURE: SourceFileInput = {
  path: "src/lib/study-notes.ts",
  text: `import "server-only";\nimport fs from "node:fs";\nimport path from "node:path";\nconst ROOT = path.join(process.cwd(), "docs", "content");\nexport function listTopicSlugs() { return fs.readdirSync(ROOT); }\n`,
};
const CONSUMER_FIXTURES: SourceFileInput[] = [
  { path: "src/app/(app)/notlar/data.ts", text: `import { listSubjectSlugs } from "@/lib/study-notes";\n` },
  { path: "src/app/(app)/notlar/[ders]/data.ts", text: `import { listTopicSlugs } from "@/lib/study-notes";\n` },
  { path: "src/app/(app)/notlar/[ders]/[konu]/data.ts", text: `import { readTopicMarkdown } from "@/lib/study-notes";\n` },
];
const BASELINE: SourceFileInput[] = [STUDY_NOTES_FIXTURE, ...CONSUMER_FIXTURES];

const readersOf = (extra: SourceFileInput) => scanFence([...BASELINE, extra]).readers;
const consumersOf = (extra: SourceFileInput) => scanFence([...BASELINE, extra]).consumers;

describe("W11-CD Core docs/content filesystem fence (bite cases)", () => {
  it("the baseline fixtures pass", () => {
    expect(fenceViolations(scanFence(BASELINE))).toEqual([]);
  });

  it("a new file reading docs/content with node:fs fails", () => {
    const planted: SourceFileInput = {
      path: "src/lib/new-content-reader.ts",
      text: `import { readFileSync } from "node:fs";\nexport const read = (f: string) => readFileSync(\`docs/content/\${f}\`, "utf8");\n`,
    };
    const scan = scanFence([...BASELINE, planted]);
    expect(scan.readers).toContain(planted.path);
    expect(fenceViolations(scan)).toEqual([`unexpected docs/content reader: ${planted.path}`]);
  });

  it("every fs import form and both literal forms are detected", () => {
    const cases: Array<[string, string]> = [
      ["default import + literal", `import fs from "fs";\nfs.readFileSync("docs/content/a.md");`],
      ["namespace fs/promises + adjacent join args", `import * as fsp from "fs/promises";\nimport path from "node:path";\nfsp.readFile(path.join(process.cwd(), "docs", "content", "a.md"));`],
      ["node:fs/promises + adjacent resolve args", `import { readdir } from "node:fs/promises";\nimport { resolve } from "node:path";\nreaddir(resolve("docs", "content"));`],
      ["require + windows separator", `const fs = require("fs");\nfs.readdirSync("docs\\\\content");`],
      ["import = require", `import fs = require("node:fs");\nfs.readdirSync("./docs/content/");`],
      ["dynamic import + template head", `const dir = "x";\nexport async function f() { const fs = await import("node:fs"); return fs.readdirSync(\`docs/content/\${dir}\`); }`],
      ["re-export + literal", `export { readFileSync } from "node:fs";\nexport const ROOT = "docs/content";`],
    ];
    for (const [name, text] of cases) {
      expect(readersOf({ path: "src/lib/planted.ts", text }), name).toContain("src/lib/planted.ts");
    }
  });

  it("a comment-only mention passes (line, block and JSDoc comments; fs imported)", () => {
    const text = [
      `import fs from "node:fs";`,
      `// reads "docs/content" — path.join(process.cwd(), "docs", "content")`,
      `/* const ROOT = "docs/content"; */`,
      `/** Source of Truth: docs/content/turkce/TRK-03-paragraf.md */`,
      `export const exists = (p: string) => fs.existsSync(p);`,
    ].join("\n");
    expect(readersOf({ path: "src/lib/comment-only.ts", text })).not.toContain("src/lib/comment-only.ts");
    expect(fenceViolations(scanFence([...BASELINE, { path: "src/lib/comment-only.ts", text }]))).toEqual([]);
  });

  it("controls: a docs/content string without an fs import, non-adjacent segments, and excluded paths are not readers", () => {
    expect(readersOf({ path: "src/features/x/source.ts", text: `export const SOURCE = "Eğitim doğruluk kaynağı: docs/content/cografya/COG-01.md";` })).not.toContain(
      "src/features/x/source.ts",
    );
    expect(
      readersOf({ path: "src/lib/other.ts", text: `import fs from "fs";\nimport path from "path";\nfs.readdirSync(path.join("docs", "x", "content"));\nfs.readdirSync("content/docs");` }),
    ).not.toContain("src/lib/other.ts");
    const reading = `import fs from "node:fs";\nfs.readFileSync("docs/content/a.md");`;
    for (const excluded of ["src/lib/__tests__/x.ts", "src/lib/x.test.ts", "src/app/x.test.tsx", "src/test/x.ts", "src/db/seed/x.ts", "services/x/src/y.ts"]) {
      expect(readersOf({ path: excluded, text: reading }), excluded).not.toContain(excluded);
    }
    expect(readersOf({ path: "src/app/page.tsx", text: `import fs from "node:fs";\nexport default function P() { return <div>{fs.readdirSync("docs/content").length}</div>; }` })).toContain(
      "src/app/page.tsx",
    );
  });

  it("a fourth importer fails (alias, relative, re-export, dynamic and type-only forms)", () => {
    const forms: Array<[string, string]> = [
      ["src/app/(app)/x/data.ts", `import { extractTitle } from "@/lib/study-notes";`],
      ["src/lib/notes-proxy.ts", `export * from "./study-notes";`],
      ["src/app/(app)/notlar/extra.ts", `import { listTopicSlugs } from "../../../lib/study-notes.ts";`],
      ["src/features/y/load.ts", `export const load = () => import("@/lib/study-notes");`],
      ["src/features/z/types.ts", `import type { TopicFile } from "../../lib/study-notes";`],
    ];
    for (const [file, text] of forms) {
      const scan = scanFence([...BASELINE, { path: file, text }]);
      expect(scan.consumers, file).toContain(file);
      expect(scan.consumers.length, file).toBe(4);
      expect(fenceViolations(scan), file).toEqual([`unexpected study-notes consumer: ${file}`]);
    }
  });

  it("controls: a similarly named module and a test importer are not consumers; a removed consumer is reported", () => {
    expect(consumersOf({ path: "src/lib/a.ts", text: `import { x } from "@/lib/study-notes-extra";` })).not.toContain("src/lib/a.ts");
    expect(consumersOf({ path: "src/lib/__tests__/study-notes.test.ts", text: `import { x } from "../study-notes";` })).toHaveLength(3);
    const withoutOne = scanFence([STUDY_NOTES_FIXTURE, ...CONSUMER_FIXTURES.slice(1)]);
    expect(fenceViolations(withoutOne)).toEqual([`missing study-notes consumer: ${CONSUMER_FIXTURES[0]!.path}`]);
  });
});

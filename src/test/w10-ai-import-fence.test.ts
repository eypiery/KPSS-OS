/**
 * W10-E (WAVE10_EXECUTION_BRIEF §4 "W10-E") — the AI import fence, the PRIMARY outage-isolation guard.
 *
 * An AI outage can only block a Learning, Planner, Assessment, Settings or content flow if that flow's code reaches AI.
 * This static fence pins who may reach it:
 *
 *  1. Scope: the NON-test source files under `src/`, `services/<name>/src` (every service except `ai-api`) and
 *     `packages/<name>/src`. Test files (`__tests__/`, `__mocks__/`, `*.test.*`, `*.spec.*`) and the root test tree
 *     `src/test/**` are out of scope.
 *  2. The files that import the AI trees — `@/application/ai/*`, `@/lib/ai/*`, `@/lib/api-edge/ai-client`, by the `@/`
 *     alias OR by any relative path that resolves into them (static, side-effect, re-export, dynamic or `require`) — are,
 *     outside the AI trees themselves, EXACTLY the allowlist captured at the G0-R1 base (b021419): the two AI entry points
 *     (`src/app/api/ai-coach/ask/route.ts`, `src/actions/ai-coach.ts`) and the coach page files under `src/app/(app)/koc/`.
 *     Files inside the AI trees may import each other. A new importer, or a removed one, fails until this list is
 *     re-captured on purpose.
 *  3. No non-AI service (`services/<name>/src`, not `ai-api`) names `AI_API_BASE_URL` or any other `AI_API_*` key, the
 *     compose host `ai-api:`, the AI port `:3002`, or imports `@kpss/ai-api` / `services/ai-api` (comments included).
 *  4. Every check bites: planted imports (alias, relative from a service, side-effect, re-export, dynamic) and planted
 *     variables are each reported, while the controls (an AI-tree-internal import, a test file, the ai-api tree) are not.
 *  5. W10-B's later flag branch lands in `route.ts` / `ai-coach.ts` (already allowlisted) and `ai-client.ts` (an AI-tree
 *     file), so it adds no importer file.
 *
 * Read-only: the fence reads files; it writes nothing.
 */

import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

// ---------------------------------------------------------------------------------------------------------------------
// The scanner (pure functions over { path, text } so every rule can be proven to bite on planted inputs)
// ---------------------------------------------------------------------------------------------------------------------

interface SourceFile {
  /** Repo-relative, forward slashes. */
  readonly path: string;
  readonly text: string;
}

const SOURCE_EXTENSIONS = [".ts", ".tsx", ".mts", ".cts", ".js", ".jsx", ".mjs", ".cjs"] as const;
const SKIPPED_DIRS = new Set(["node_modules", "dist", "build", ".next", "coverage", ".turbo", "out"]);

/** The AI trees (repo-relative, no extension): a directory prefix or one exact module. */
const AI_TREE_DIRS = ["src/application/ai", "src/lib/ai"] as const;
const AI_TREE_MODULES = ["src/lib/api-edge/ai-client"] as const;

/**
 * The exact importer allowlist captured at the G0-R1 base (b021419), outside the AI trees. Sorted.
 * Re-capture only on purpose (a new AI entry point is a reviewed change, never a drive-by import).
 */
const ALLOWED_AI_IMPORTERS = [
  "src/actions/ai-coach.ts",
  "src/app/(app)/koc/components/chat-stream.tsx",
  "src/app/(app)/koc/components/thread-list.tsx",
  "src/app/(app)/koc/data.ts",
  "src/app/(app)/koc/koc-client.tsx",
  "src/app/api/ai-coach/ask/route.ts",
] as const;

/** W10-B's flag-branch files (WAVE10 §3.5 W10-B): each must already be an allowed importer or an AI-tree file. */
const W10_B_FLAG_BRANCH_FILES = [
  "src/app/api/ai-coach/ask/route.ts",
  "src/actions/ai-coach.ts",
  "src/lib/api-edge/ai-client.ts",
] as const;

/** Tokens no non-AI service may contain (§4 W10-E bullet 3). */
const AI_NAMING_RULES: ReadonlyArray<{ readonly id: string; readonly pattern: RegExp }> = [
  { id: "AI_API_* key", pattern: /\bAI_API_[A-Z0-9_]+/ },
  { id: "ai-api: host", pattern: /\bai-api:/ },
  { id: ":3002 port", pattern: /:3002(?!\d)/ },
  { id: "@kpss/ai-api import", pattern: /@kpss\/ai-api\b/ },
  { id: "services/ai-api path", pattern: /services[\\/]+ai-api\b/ },
];

function toPosix(p: string): string {
  return p.split(path.sep).join("/");
}

function hasSourceExtension(p: string): boolean {
  return SOURCE_EXTENSIONS.some((ext) => p.endsWith(ext));
}

function isTestPath(p: string): boolean {
  return (
    p.startsWith("src/test/") ||
    /(^|\/)__tests__\//.test(p) ||
    /(^|\/)__mocks__\//.test(p) ||
    /\.(test|spec)\.[cm]?[jt]sx?$/.test(p)
  );
}

function isInAiTree(p: string): boolean {
  const bare = stripModuleSuffix(p);
  return (
    AI_TREE_DIRS.some((dir) => bare === dir || bare.startsWith(`${dir}/`)) ||
    AI_TREE_MODULES.some((mod) => bare === mod)
  );
}

function isNonAiServicePath(p: string): boolean {
  const m = /^services\/([^/]+)\/src\//.exec(p);
  return m !== null && m[1] !== "ai-api";
}

/** Drops a source extension and a trailing `/index`, so `x/index.ts`, `x.js` and `x` compare equal. */
function stripModuleSuffix(p: string): string {
  let out = p;
  for (const ext of SOURCE_EXTENSIONS) {
    if (out.endsWith(ext)) {
      out = out.slice(0, -ext.length);
      break;
    }
  }
  if (out.endsWith("/index")) out = out.slice(0, -"/index".length);
  return out;
}

/** Every module specifier a file references: `from "x"`, `import "x"`, `import("x")`, `require("x")`. */
function extractSpecifiers(text: string): string[] {
  const specs: string[] = [];
  const patterns = [
    /\bfrom\s*["']([^"'\n]+)["']/g,
    /\bimport\s*["']([^"'\n]+)["']/g,
    /\bimport\s*\(\s*["']([^"'\n]+)["']\s*\)/g,
    /\brequire\s*\(\s*["']([^"'\n]+)["']\s*\)/g,
  ];
  for (const re of patterns) {
    for (const m of text.matchAll(re)) specs.push(m[1]);
  }
  return specs;
}

/** Resolves a specifier to a repo-relative module path (no extension), or null for a package import. */
function resolveSpecifier(fromPath: string, spec: string): string | null {
  if (spec.startsWith("@/")) return stripModuleSuffix(path.posix.normalize(`src/${spec.slice(2)}`));
  if (spec.startsWith("./") || spec.startsWith("../")) {
    return stripModuleSuffix(path.posix.normalize(path.posix.join(path.posix.dirname(fromPath), spec)));
  }
  return null;
}

/** Files OUTSIDE the AI trees (and outside tests) that import an AI-tree module. Sorted, unique. */
function findAiImporters(files: readonly SourceFile[]): string[] {
  const importers = new Set<string>();
  for (const file of files) {
    if (isTestPath(file.path) || isInAiTree(file.path)) continue;
    for (const spec of extractSpecifiers(file.text)) {
      const resolved = resolveSpecifier(file.path, spec);
      if (resolved !== null && isInAiTree(resolved)) {
        importers.add(file.path);
        break;
      }
    }
  }
  return [...importers].sort();
}

/** `{ path, rule }` for every AI naming rule a non-test, non-AI service file breaks. Sorted. */
function findAiNamingViolations(files: readonly SourceFile[]): string[] {
  const violations: string[] = [];
  for (const file of files) {
    if (isTestPath(file.path) || !isNonAiServicePath(file.path)) continue;
    for (const rule of AI_NAMING_RULES) {
      if (rule.pattern.test(file.text)) violations.push(`${file.path} :: ${rule.id}`);
    }
  }
  return violations.sort();
}

function walk(relDir: string, out: SourceFile[]): void {
  const absDir = path.join(REPO_ROOT, relDir);
  let entries: string[];
  try {
    entries = readdirSync(absDir);
  } catch {
    return;
  }
  for (const name of entries) {
    if (SKIPPED_DIRS.has(name)) continue;
    const rel = relDir ? `${relDir}/${name}` : name;
    const abs = path.join(absDir, name);
    const st = statSync(abs);
    if (st.isDirectory()) walk(rel, out);
    else if (st.isFile() && hasSourceExtension(name)) out.push({ path: toPosix(rel), text: readFileSync(abs, "utf8") });
  }
}

/** The fence scope: `src/`, `services/<name>/src` (not ai-api), `packages/<name>/src`. Test files are filtered later. */
function loadScopedFiles(): SourceFile[] {
  const files: SourceFile[] = [];
  walk("src", files);
  for (const service of readdirSync(path.join(REPO_ROOT, "services"))) {
    if (service === "ai-api") continue;
    walk(`services/${service}/src`, files);
  }
  for (const pkg of readdirSync(path.join(REPO_ROOT, "packages"))) {
    walk(`packages/${pkg}/src`, files);
  }
  return files;
}

// ---------------------------------------------------------------------------------------------------------------------
// The fence over the repository
// ---------------------------------------------------------------------------------------------------------------------

describe("W10-E AI import fence (repository)", () => {
  const files = loadScopedFiles();
  const nonTest = files.filter((f) => !isTestPath(f.path));

  it("walks the real scope (src, every non-AI service, every package) and never the ai-api tree", () => {
    const paths = new Set(files.map((f) => f.path));
    expect(nonTest.length).toBeGreaterThan(300);
    for (const known of [
      "src/app/api/ai-coach/ask/route.ts",
      "src/application/ai/coach.ts",
      "services/progress-api/src/app.ts",
      "services/planner-api/src/app.ts",
      "services/exams-api/src/app.ts",
      "services/settings-api/src/app.ts",
      "services/content-api/src/app.ts",
      "packages/service-core/src/index.ts",
    ]) {
      expect(paths.has(known), known).toBe(true);
    }
    expect(files.some((f) => f.path.startsWith("services/ai-api/"))).toBe(false);
  });

  it("the AI-tree importers outside the AI trees equal the exact G0-R1 allowlist", () => {
    expect(findAiImporters(files)).toEqual([...ALLOWED_AI_IMPORTERS]);
  });

  it("no non-AI service names an AI_API_* key, ai-api:, :3002, @kpss/ai-api or services/ai-api", () => {
    expect(findAiNamingViolations(files)).toEqual([]);
  });

  it("W10-B's flag-branch files add no importer file (each is allowlisted or an AI-tree file)", () => {
    const allowed = new Set<string>(ALLOWED_AI_IMPORTERS);
    for (const file of W10_B_FLAG_BRANCH_FILES) {
      expect(allowed.has(file) || isInAiTree(file), file).toBe(true);
    }
  });
});

// ---------------------------------------------------------------------------------------------------------------------
// Bites: each rule reports a planted violation and leaves its controls alone
// ---------------------------------------------------------------------------------------------------------------------

describe("W10-E AI import fence (bites)", () => {
  const baseline: SourceFile[] = ALLOWED_AI_IMPORTERS.map((p) => ({ path: p, text: `import { x } from "@/application/ai/coach";\n` }));

  const plantedImports: ReadonlyArray<SourceFile> = [
    { path: "src/lib/planted-alias.ts", text: `import { askAiCoachCore } from "@/application/ai/coach";\n` },
    { path: "src/app/(app)/dashboard/planted-provider.ts", text: `import { getEmbeddingProvider } from "@/lib/ai/provider-factory";\n` },
    { path: "src/lib/api-edge/planted-client-user.ts", text: `import { AiServiceClient } from "./ai-client";\n` },
    {
      path: "services/progress-api/src/planted-relative.ts",
      text: `import { askAiCoachCore } from "../../../src/application/ai/coach.js";\n`,
    },
    { path: "packages/service-core/src/planted-side-effect.ts", text: `import "../../../src/lib/ai/nvidia-nim-provider";\n` },
    { path: "src/lib/planted-reexport.ts", text: `export * from "@/lib/api-edge/ai-client";\n` },
    { path: "src/lib/planted-dynamic.ts", text: `const m = await import("@/application/ai");\n` },
    { path: "services/planner-api/src/planted-require.cjs", text: `const ai = require("../../../src/lib/ai/fake-ai-provider");\n` },
    {
      path: "src/actions/planted-multiline.ts",
      text: `import {\n  askAiCoachCore,\n  type AskAiCoachInput,\n} from "@/application/ai/coach";\n`,
    },
  ];

  it("each planted import is reported as a new importer", () => {
    for (const planted of plantedImports) {
      const found = findAiImporters([...baseline, planted]);
      expect(found, planted.path).toContain(planted.path);
      expect(found, planted.path).not.toEqual([...ALLOWED_AI_IMPORTERS]);
    }
  });

  it("a removed allowlisted importer also breaks the exact equality", () => {
    expect(findAiImporters(baseline.slice(1))).not.toEqual([...ALLOWED_AI_IMPORTERS]);
  });

  it("controls stay silent: AI-tree-internal imports, test files, look-alike paths and package imports", () => {
    const controls: SourceFile[] = [
      { path: "src/application/ai/planted-internal.ts", text: `import { x } from "./coach";\nimport { y } from "@/lib/ai/provider-factory";\n` },
      { path: "src/lib/ai/planted-internal.ts", text: `import { z } from "@/lib/api-edge/ai-client";\n` },
      { path: "src/lib/api-edge/ai-client.ts", text: `import { p } from "@/lib/ai/provider-factory";\n` },
      { path: "src/lib/__tests__/planted.test.ts", text: `import { x } from "@/application/ai/coach";\n` },
      { path: "services/progress-api/src/__tests__/helper.ts", text: `import { x } from "../../../../src/lib/ai/fake-ai-provider";\n` },
      { path: "src/test/support/planted.ts", text: `import { x } from "@/application/ai/coach";\n` },
      { path: "src/lib/planted-lookalike.ts", text: `import { x } from "@/lib/ai-coach-settings";\nimport { y } from "@/application/aid";\n` },
      { path: "src/lib/planted-package.ts", text: `import { z } from "zod";\nimport { c } from "@kpss/contracts";\n` },
    ];
    expect(findAiImporters([...baseline, ...controls])).toEqual([...ALLOWED_AI_IMPORTERS]);
  });

  const plantedNames: ReadonlyArray<{ readonly text: string; readonly rule: string }> = [
    { text: `const base = process.env.AI_API_BASE_URL;\n`, rule: "AI_API_* key" },
    { text: `const secret = env.AI_API_PROGRESS_SERVICE_SECRET ?? "";\n`, rule: "AI_API_* key" },
    { text: `const url = "http://ai-api:3002/v1/chat";\n`, rule: "ai-api: host" },
    { text: `const url = "http://127.0.0.1:3002";\n`, rule: ":3002 port" },
    { text: `import { createAiApp } from "@kpss/ai-api";\n`, rule: "@kpss/ai-api import" },
    { text: `import { createAiApp } from "../../ai-api/src/app.js"; // services/ai-api\n`, rule: "services/ai-api path" },
  ];

  it("each planted AI variable or reference in a non-AI service is reported", () => {
    for (const planted of plantedNames) {
      const file: SourceFile = { path: "services/planner-api/src/planted-ai.ts", text: planted.text };
      expect(findAiNamingViolations([file]), planted.text).toContain(`services/planner-api/src/planted-ai.ts :: ${planted.rule}`);
    }
  });

  it("naming controls stay silent: ai-api itself, test files, Core, and look-alike names", () => {
    const controls: SourceFile[] = [
      { path: "services/ai-api/src/config.ts", text: `process.env.AI_API_PROGRESS_BASE_URL; "http://ai-api:3002"\n` },
      { path: "services/progress-api/src/__tests__/x.test.ts", text: `PROGRESS_API_BASE_URL: "http://127.0.0.1:3002"\n` },
      { path: "src/lib/api-edge/ai-client.ts", text: `process.env.AI_API_BASE_URL ?? "http://localhost:3002"\n` },
      { path: "services/read-api/src/config.ts", text: `READ_API_AI_LEARNER_CONTEXT_ENABLED; OPENAI_API_KEY; ":30021"; "ai-api"\n` },
    ];
    expect(findAiNamingViolations(controls)).toEqual([]);
  });
});

/**
 * W13-C1 (`WAVE13_EXECUTION_BRIEF.md` §2 D-W13-3, §4 W13-C1) — Legacy import-edge ratchet.
 *
 * Statically walks the import graph from runtime entry points:
 *   - Next app routes & pages (`src/app/**\/*.{ts,tsx}`)
 *   - Server actions (`src/actions/**\/*.{ts,tsx}`)
 *   - Every `services/*\/src/index.ts`
 *
 * Records every edge `(from -> to)` whose target `to` lies inside `allowedLegacyFiles`
 * EXCEPT `src/db/` (live Core DB module), as `{ from, to, names, typeOnly }`.
 *
 * Baseline ratchet:
 *   - New edge -> FAIL `NEW_LEGACY_EDGE`
 *   - New value import name (or type-only -> value upgrade, or new imported name on an existing edge) -> FAIL
 *   - Removed edge -> PASS and prints `SHRINK <from> -> <to>`
 */

import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
import { allowedLegacyFiles } from "../check-core-runtime-boundaries";

export const DEFAULT_REPO_ROOT = path.resolve(__dirname, "../..");
export const DEFAULT_EDGE_BASELINE_PATH = path.resolve(__dirname, "legacy-import-edges.baseline.json");

export interface LegacyImportEdge {
  readonly from: string;
  readonly to: string;
  readonly names: readonly string[];
  readonly typeOnly: boolean;
}

export interface LegacyImportEdgesBaseline {
  readonly version: 1;
  readonly edges: readonly LegacyImportEdge[];
}

export interface LegacyEdgeViolation {
  readonly code: "NEW_LEGACY_EDGE" | "NEW_LEGACY_IMPORT_NAME" | "LEGACY_TYPE_TO_VALUE_UPGRADE";
  readonly from: string;
  readonly to: string;
  readonly detail: string;
}

export interface LegacyEdgeComparisonResult {
  readonly ok: boolean;
  readonly violations: readonly LegacyEdgeViolation[];
  readonly shrinks: readonly string[];
}

const SKIPPED_DIRS = new Set(["__tests__", "node_modules", "dist", ".next", "target", "coverage"]);
const SOURCE_EXTENSIONS = [".ts", ".tsx"] as const;

function toPosix(p: string): string {
  return p.replace(/\\/g, "/").replace(/^\.\/+/, "");
}

function isTestFile(relPosix: string): boolean {
  return /(^|\/)__tests__(\/|$)/.test(relPosix) || /\.test\.tsx?$/i.test(relPosix) || relPosix.startsWith("src/test/");
}

export function getLegacyAllowlistTargets(): readonly string[] {
  return allowedLegacyFiles
    .map((entry) => entry.path)
    .filter((p) => p !== "src/db/" && !p.startsWith("src/db/"));
}

export function isTrackedLegacyTarget(relPosix: string, legacyTargets: readonly string[] = getLegacyAllowlistTargets()): boolean {
  if (relPosix === "src/db" || relPosix.startsWith("src/db/")) {
    return false;
  }
  return legacyTargets.some((target) =>
    target.endsWith("/") ? relPosix.startsWith(target) : relPosix === target,
  );
}

function walkSourceFiles(rootDir: string, relSubdir: string): string[] {
  const startDir = path.join(rootDir, relSubdir);
  if (!fs.existsSync(startDir)) return [];
  const files: string[] = [];

  function walk(dir: string): void {
    const entries = fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) =>
      a.name < b.name ? -1 : a.name > b.name ? 1 : 0,
    );
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (!SKIPPED_DIRS.has(entry.name)) {
          walk(fullPath);
        }
      } else if (entry.isFile() && (entry.name.endsWith(".ts") || entry.name.endsWith(".tsx"))) {
        const relPosix = toPosix(path.relative(rootDir, fullPath));
        if (!isTestFile(relPosix)) {
          files.push(relPosix);
        }
      }
    }
  }

  walk(startDir);
  return files;
}

export function collectRuntimeEntryPoints(rootDir: string = DEFAULT_REPO_ROOT): string[] {
  const entries = new Set<string>();
  for (const file of walkSourceFiles(rootDir, "src/app")) entries.add(file);
  for (const file of walkSourceFiles(rootDir, "src/actions")) entries.add(file);

  const servicesDir = path.join(rootDir, "services");
  if (fs.existsSync(servicesDir)) {
    for (const svc of fs.readdirSync(servicesDir, { withFileTypes: true })) {
      if (!svc.isDirectory() || SKIPPED_DIRS.has(svc.name)) continue;
      const idx = path.join(servicesDir, svc.name, "src/index.ts");
      if (fs.existsSync(idx)) {
        entries.add(toPosix(path.relative(rootDir, idx)));
      }
    }
  }

  return [...entries].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

function tryResolveCandidateFile(rootDir: string, candidatePosix: string): string | null {
  const normalized = toPosix(path.posix.normalize(candidatePosix));
  const strippedJs = normalized.replace(/\.(js|jsx|mjs|cjs)$/i, "");
  const probes: string[] = [];

  if (/\.(ts|tsx)$/i.test(normalized)) {
    probes.push(normalized);
  } else {
    for (const ext of SOURCE_EXTENSIONS) {
      probes.push(`${strippedJs}${ext}`);
    }
    for (const ext of SOURCE_EXTENSIONS) {
      probes.push(`${strippedJs}/index${ext}`);
    }
  }

  for (const probe of probes) {
    const abs = path.join(rootDir, probe);
    if (fs.existsSync(abs) && fs.statSync(abs).isFile()) {
      return probe;
    }
  }
  return null;
}

export function resolveModuleSpecifier(
  rootDir: string,
  fromRelPosix: string,
  specifier: string,
): string | null {
  if (specifier.startsWith("@/")) {
    return tryResolveCandidateFile(rootDir, `src/${specifier.slice(2)}`);
  }
  if (specifier.startsWith("@kpss/")) {
    const rest = specifier.slice("@kpss/".length);
    const slash = rest.indexOf("/");
    if (slash === -1) {
      return tryResolveCandidateFile(rootDir, `packages/${rest}/src/index.ts`);
    }
    const pkg = rest.slice(0, slash);
    const sub = rest.slice(slash + 1);
    return tryResolveCandidateFile(rootDir, `packages/${pkg}/src/${sub}`);
  }
  if (specifier.startsWith(".")) {
    const baseDir = path.posix.dirname(fromRelPosix);
    return tryResolveCandidateFile(rootDir, path.posix.join(baseDir, specifier));
  }
  return null;
}

interface ParsedModuleImport {
  readonly specifier: string;
  readonly names: readonly string[];
  readonly typeOnly: boolean;
}

function extractModuleImports(filePath: string, sourceText: string): ParsedModuleImport[] {
  const sourceFile = ts.createSourceFile(filePath, sourceText, ts.ScriptTarget.Latest, true);
  const imports: ParsedModuleImport[] = [];

  function visit(node: ts.Node): void {
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
      const specifier = node.moduleSpecifier.text;
      const clause = node.importClause;
      if (!clause) {
        imports.push({ specifier, names: ["*side-effect*"], typeOnly: false });
      } else {
        const names: string[] = [];
        let hasValueBinding = false;
        if (clause.name) {
          names.push("default");
          if (!clause.isTypeOnly) hasValueBinding = true;
        }
        if (clause.namedBindings) {
          if (ts.isNamespaceImport(clause.namedBindings)) {
            names.push("*");
            if (!clause.isTypeOnly) hasValueBinding = true;
          } else if (ts.isNamedImports(clause.namedBindings)) {
            for (const el of clause.namedBindings.elements) {
              const exportedName = el.propertyName ? el.propertyName.text : el.name.text;
              names.push(exportedName);
              if (!clause.isTypeOnly && !el.isTypeOnly) {
                hasValueBinding = true;
              }
            }
          }
        }
        if (names.length === 0) {
          names.push("*side-effect*");
          if (!clause.isTypeOnly) hasValueBinding = true;
        }
        imports.push({ specifier, names, typeOnly: !hasValueBinding });
      }
    } else if (ts.isExportDeclaration(node) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) {
      const specifier = node.moduleSpecifier.text;
      const names: string[] = [];
      let hasValueBinding = false;
      if (!node.exportClause) {
        names.push("*");
        if (!node.isTypeOnly) hasValueBinding = true;
      } else if (ts.isNamespaceExport(node.exportClause)) {
        names.push(`* as ${node.exportClause.name.text}`);
        if (!node.isTypeOnly) hasValueBinding = true;
      } else if (ts.isNamedExports(node.exportClause)) {
        for (const el of node.exportClause.elements) {
          const exportedName = el.propertyName ? el.propertyName.text : el.name.text;
          names.push(exportedName);
          if (!node.isTypeOnly && !el.isTypeOnly) {
            hasValueBinding = true;
          }
        }
      }
      imports.push({ specifier, names, typeOnly: !hasValueBinding });
    } else if (ts.isCallExpression(node) && node.arguments.length > 0) {
      const first = node.arguments[0];
      if (ts.isStringLiteral(first) || ts.isNoSubstitutionTemplateLiteral(first)) {
        if (node.expression.kind === ts.SyntaxKind.ImportKeyword || (ts.isIdentifier(node.expression) && node.expression.text === "require")) {
          imports.push({ specifier: first.text, names: ["*dynamic*"], typeOnly: false });
        }
      }
    }

    ts.forEachChild(node, visit);
  }

  visit(sourceFile);
  return imports;
}

export function collectLegacyImportEdges(
  rootDir: string = DEFAULT_REPO_ROOT,
  legacyTargets: readonly string[] = getLegacyAllowlistTargets(),
): LegacyImportEdge[] {
  const entryPoints = collectRuntimeEntryPoints(rootDir);
  const visited = new Set<string>();
  const queue = [...entryPoints];

  const edgeAgg = new Map<string, { from: string; to: string; names: Set<string>; typeOnly: boolean }>();

  while (queue.length > 0) {
    const current = queue.shift()!;
    if (visited.has(current)) continue;
    visited.add(current);

    const absCurrent = path.join(rootDir, current);
    if (!fs.existsSync(absCurrent)) continue;
    const content = fs.readFileSync(absCurrent, "utf-8");
    const parsedImports = extractModuleImports(current, content);

    for (const imp of parsedImports) {
      const target = resolveModuleSpecifier(rootDir, current, imp.specifier);
      if (!target || isTestFile(target)) continue;

      if (isTrackedLegacyTarget(target, legacyTargets)) {
        const key = `${current}::${target}`;
        const existing = edgeAgg.get(key);
        if (existing) {
          for (const n of imp.names) existing.names.add(n);
          if (!imp.typeOnly) existing.typeOnly = false;
        } else {
          edgeAgg.set(key, {
            from: current,
            to: target,
            names: new Set(imp.names),
            typeOnly: imp.typeOnly,
          });
        }
      }

      // Traverse runtime (value) imports to cover transitive runtime callers
      if (!imp.typeOnly && !visited.has(target)) {
        queue.push(target);
      }
    }
  }

  return [...edgeAgg.values()]
    .map((entry) => ({
      from: entry.from,
      to: entry.to,
      names: [...entry.names].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)),
      typeOnly: entry.typeOnly,
    }))
    .sort((a, b) => (a.from !== b.from ? (a.from < b.from ? -1 : 1) : a.to < b.to ? -1 : a.to > b.to ? 1 : 0));
}

export function compareLegacyImportEdges(
  currentEdges: readonly LegacyImportEdge[],
  baseline: LegacyImportEdgesBaseline,
  logShrink: (line: string) => void = (line) => console.info(line),
): LegacyEdgeComparisonResult {
  const baselineMap = new Map<string, LegacyImportEdge>();
  for (const edge of baseline.edges) {
    baselineMap.set(`${edge.from}::${edge.to}`, edge);
  }

  const currentMap = new Map<string, LegacyImportEdge>();
  const violations: LegacyEdgeViolation[] = [];

  for (const edge of currentEdges) {
    const key = `${edge.from}::${edge.to}`;
    currentMap.set(key, edge);

    const base = baselineMap.get(key);
    if (!base) {
      violations.push({
        code: "NEW_LEGACY_EDGE",
        from: edge.from,
        to: edge.to,
        detail: `NEW_LEGACY_EDGE: ${edge.from} -> ${edge.to} (${edge.names.join(", ")})`,
      });
      continue;
    }

    if (base.typeOnly && !edge.typeOnly) {
      violations.push({
        code: "LEGACY_TYPE_TO_VALUE_UPGRADE",
        from: edge.from,
        to: edge.to,
        detail: `LEGACY_TYPE_TO_VALUE_UPGRADE: ${edge.from} -> ${edge.to} changed from typeOnly=true to typeOnly=false`,
      });
    }

    const baseNames = new Set(base.names);
    const addedNames = edge.names.filter((n) => !baseNames.has(n));
    if (addedNames.length > 0 && (!edge.typeOnly || addedNames.length > 0)) {
      violations.push({
        code: "NEW_LEGACY_IMPORT_NAME",
        from: edge.from,
        to: edge.to,
        detail: `NEW_LEGACY_IMPORT_NAME: ${edge.from} -> ${edge.to} added [${addedNames.join(", ")}]`,
      });
    }
  }

  const shrinks: string[] = [];
  for (const base of baseline.edges) {
    const key = `${base.from}::${base.to}`;
    const cur = currentMap.get(key);
    if (!cur) {
      const msg = `SHRINK ${base.from} -> ${base.to}`;
      shrinks.push(msg);
      logShrink(msg);
    } else {
      const curNames = new Set(cur.names);
      const removed = base.names.filter((n) => !curNames.has(n));
      if (removed.length > 0) {
        const msg = `SHRINK ${base.from} -> ${base.to} [-${removed.join(",")}]`;
        shrinks.push(msg);
        logShrink(msg);
      }
    }
  }

  return {
    ok: violations.length === 0,
    violations,
    shrinks,
  };
}

function parseCliArgs(argv: readonly string[]): {
  json: boolean;
  rootDir: string;
  baselinePath: string | undefined;
} {
  let json = false;
  let rootDir = DEFAULT_REPO_ROOT;
  let baselinePath: string | undefined;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--json") {
      json = true;
    } else if (arg === "--root" && i + 1 < argv.length) {
      rootDir = path.resolve(argv[i + 1]);
      i += 1;
    } else if (arg.startsWith("--root=")) {
      rootDir = path.resolve(arg.slice("--root=".length));
    } else if (arg === "--baseline" && i + 1 < argv.length) {
      baselinePath = path.resolve(argv[i + 1]);
      i += 1;
    } else if (arg.startsWith("--baseline=")) {
      baselinePath = path.resolve(arg.slice("--baseline=".length));
    }
  }

  return { json, rootDir, baselinePath };
}

function main(): void {
  const cli = parseCliArgs(process.argv.slice(2));
  const edges = collectLegacyImportEdges(cli.rootDir);

  if (cli.baselinePath) {
    const baseline = JSON.parse(fs.readFileSync(cli.baselinePath, "utf-8")) as LegacyImportEdgesBaseline;
    const comparison = compareLegacyImportEdges(edges, baseline, (line) => process.stderr.write(`${line}\n`));
    if (cli.json) {
      process.stdout.write(`${JSON.stringify({ edges, comparison }, null, 2)}\n`);
    }
    if (!comparison.ok) {
      for (const v of comparison.violations) {
        process.stderr.write(`${v.detail}\n`);
      }
      process.exit(1);
    }
    return;
  }

  const output: LegacyImportEdgesBaseline = { version: 1, edges };
  process.stdout.write(`${JSON.stringify(output, null, 2)}\n`);
}

const isDirectEntry =
  typeof process.argv[1] === "string" &&
  path.resolve(process.argv[1]).replace(/\\/g, "/").endsWith("/scripts/w13/legacy-import-edges.ts");

if (isDirectEntry) {
  main();
}

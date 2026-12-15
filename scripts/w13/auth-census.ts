/**
 * W13-C1 (`WAVE13_EXECUTION_BRIEF.md` §4 W13-C1) — Auth census runner & ratchet CLI.
 *
 * Walks non-test `.ts` files under `services/`, `src/`, `packages/`, and `scripts/`.
 * Excludes: `__tests__/`, `*.test.ts`, `src/test/**`, `scripts/w13/**`, `dist/`, `target/`,
 * `node_modules/`, `contracts/generated/**`, `packages/contracts/src/generated/**`.
 *
 * Usage:
 *   npx tsx scripts/w13/auth-census.ts --json [--root <dir>] [--baseline <path>]
 */

import fs from "node:fs";
import path from "node:path";
import {
  buildAuthCensusJson,
  compareAuthCensusAgainstBaseline,
  scanFileForAuthCensus,
  type AuthCensusBaseline,
  type AuthCensusComparisonResult,
  type AuthCensusJson,
  type FileAuthScanResult,
} from "./auth-census-rules";

export const DEFAULT_REPO_ROOT = path.resolve(__dirname, "../..");
export const CENSUS_SCAN_ROOTS = ["services", "src", "packages", "scripts"] as const;

const EXCLUDED_DIR_NAMES = new Set(["__tests__", "dist", "target", "node_modules", ".next", "coverage"]);
const EXCLUDED_REL_PREFIXES = [
  "src/test/",
  "scripts/w13/",
  "contracts/generated/",
  "packages/contracts/src/generated/",
];

function toPosix(p: string): string {
  return p.replace(/\\/g, "/").replace(/^\.\/+/, "");
}

function isExcludedRelativePath(relPosix: string): boolean {
  if (EXCLUDED_REL_PREFIXES.some((prefix) => relPosix === prefix.slice(0, -1) || relPosix.startsWith(prefix))) {
    return true;
  }
  const segments = relPosix.split("/");
  if (segments.some((seg) => EXCLUDED_DIR_NAMES.has(seg))) {
    return true;
  }
  if (/\.test\.ts$/i.test(relPosix)) {
    return true;
  }
  return false;
}

export function collectAuthCensusFiles(rootDir: string = DEFAULT_REPO_ROOT): string[] {
  const results: string[] = [];

  function walk(absDir: string): void {
    if (!fs.existsSync(absDir)) return;
    const entries = fs.readdirSync(absDir, { withFileTypes: true }).sort((a, b) =>
      a.name < b.name ? -1 : a.name > b.name ? 1 : 0,
    );
    for (const entry of entries) {
      const fullPath = path.join(absDir, entry.name);
      const relPosix = toPosix(path.relative(rootDir, fullPath));
      if (entry.isDirectory()) {
        if (EXCLUDED_DIR_NAMES.has(entry.name) || isExcludedRelativePath(`${relPosix}/`)) {
          continue;
        }
        walk(fullPath);
      } else if (entry.isFile() && entry.name.endsWith(".ts")) {
        if (!isExcludedRelativePath(relPosix)) {
          results.push(relPosix);
        }
      }
    }
  }

  for (const scanRoot of CENSUS_SCAN_ROOTS) {
    walk(path.join(rootDir, scanRoot));
  }

  return results.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

export function runAuthCensus(rootDir: string = DEFAULT_REPO_ROOT): AuthCensusJson {
  const files = collectAuthCensusFiles(rootDir);
  const scanResults: FileAuthScanResult[] = [];

  for (const relPath of files) {
    const absPath = path.join(rootDir, relPath);
    const content = fs.readFileSync(absPath, "utf-8");
    scanResults.push(scanFileForAuthCensus(relPath, content));
  }

  return buildAuthCensusJson(scanResults);
}

export function runAuthCensusWithBaseline(
  rootDir: string,
  baseline: AuthCensusBaseline,
  logShrink: (line: string) => void = (line) => console.info(line),
): { census: AuthCensusJson; comparison: AuthCensusComparisonResult } {
  const census = runAuthCensus(rootDir);
  const comparison = compareAuthCensusAgainstBaseline(census, baseline);
  for (const line of comparison.shrinks) {
    logShrink(line);
  }
  return { census, comparison };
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
  const census = runAuthCensus(cli.rootDir);

  if (cli.baselinePath) {
    const baseline = JSON.parse(fs.readFileSync(cli.baselinePath, "utf-8")) as AuthCensusBaseline;
    const comparison = compareAuthCensusAgainstBaseline(census, baseline);
    for (const shrink of comparison.shrinks) {
      process.stderr.write(`${shrink}\n`);
    }
    if (cli.json) {
      process.stdout.write(`${JSON.stringify({ census, comparison }, null, 2)}\n`);
    }
    if (!comparison.ok) {
      for (const v of comparison.violations) {
        process.stderr.write(`${v.message}\n`);
      }
      process.exit(1);
    }
    return;
  }

  if (cli.json) {
    process.stdout.write(`${JSON.stringify(census, null, 2)}\n`);
  } else {
    process.stdout.write(`${JSON.stringify(census.summary, null, 2)}\n`);
  }
}

const isDirectEntry =
  typeof process.argv[1] === "string" &&
  path.resolve(process.argv[1]).replace(/\\/g, "/").endsWith("/scripts/w13/auth-census.ts");

if (isDirectEntry) {
  main();
}

/**
 * W11-I — boundary scan (WAVE11_EXECUTION_BRIEF §4 "W11-I", test (7)): `packages/external-integrations/src` imports
 * nothing from `services/` or `src/`. Stricter: every runtime import is `node:*` or a relative path that stays inside
 * the package (no npm dependency, no `@/` alias, no `@kpss/*`), and the package declares no dependencies.
 */

import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const PKG_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const SRC_ROOT = path.join(PKG_ROOT, "src");

function listTs(dir: string, includeTests: boolean): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "__tests__" && !includeTests) continue;
      out.push(...listTs(full, includeTests));
    } else if (/\.tsx?$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

/** Module specifiers of static imports, re-exports, dynamic imports and require calls. */
function importSpecifiers(code: string): string[] {
  const specs: string[] = [];
  const patterns = [
    /\bimport\s+(?:type\s+)?(?:[\w*{}\s,]+\s+from\s+)?["']([^"']+)["']/g,
    /\bexport\s+(?:type\s+)?(?:\*|\{[^}]*\})\s*(?:as\s+\w+\s+)?from\s+["']([^"']+)["']/g,
    /\bimport\(\s*["']([^"']+)["']\s*\)/g,
    /\brequire\(\s*["']([^"']+)["']\s*\)/g,
  ];
  for (const re of patterns) {
    for (const m of code.matchAll(re)) specs.push(m[1]);
  }
  return specs;
}

/** null when allowed; otherwise why the specifier crosses the package boundary. */
function violation(file: string, spec: string): string | null {
  if (spec.startsWith("node:")) return null;
  if (spec.startsWith("./") || spec.startsWith("../")) {
    const target = path.resolve(path.dirname(file), spec);
    return target.startsWith(SRC_ROOT + path.sep) ? null : `${spec} escapes the package (reaches ${path.relative(PKG_ROOT, target)})`;
  }
  return `${spec} is not node:* or package-relative`;
}

describe("W11-I (7) boundary scan", () => {
  it("runtime sources import only node:* and package-relative modules (nothing from services/ or src/)", () => {
    const files = listTs(SRC_ROOT, false);
    expect(files.map((f) => path.basename(f)).sort()).toEqual([
      "credential-envelope.ts",
      "index.ts",
      "ip-policy.ts",
      "mock-provider.ts",
      "oauth-state.ts",
      "provider-adapter.ts",
      "ssrf-safe-fetch.ts",
      "webhook-verifier.ts",
    ]);
    const problems: string[] = [];
    let total = 0;
    for (const file of files) {
      for (const spec of importSpecifiers(readFileSync(file, "utf-8"))) {
        total++;
        const v = violation(file, spec);
        if (v) problems.push(`${path.relative(PKG_ROOT, file)}: ${v}`);
      }
    }
    expect(total).toBeGreaterThan(10);
    expect(problems).toEqual([]);
  });

  it("tests import only node:*, vitest and package-relative modules", () => {
    const problems: string[] = [];
    // This file is excluded: its bite-case fixtures are import statements inside string literals.
    const testFiles = listTs(path.join(SRC_ROOT, "__tests__"), true).filter((f) => path.basename(f) !== "boundary-scan.test.ts");
    expect(testFiles.length).toBe(5);
    for (const file of testFiles) {
      for (const spec of importSpecifiers(readFileSync(file, "utf-8"))) {
        if (spec === "vitest") continue;
        const v = violation(file, spec);
        if (v) problems.push(`${path.relative(PKG_ROOT, file)}: ${v}`);
      }
    }
    expect(problems).toEqual([]);
  });

  it("bite cases: the rule flags imports from services/, src/, the @/ alias and npm packages", () => {
    const file = path.join(SRC_ROOT, "index.ts");
    expect(violation(file, "../../../services/game-api/src/app.js")).not.toBeNull();
    expect(violation(file, "../../../src/lib/auth/oauth.js")).not.toBeNull();
    expect(violation(file, "@/lib/auth/oauth")).not.toBeNull();
    expect(violation(file, "@kpss/contracts")).not.toBeNull();
    expect(violation(file, "undici")).not.toBeNull();
    expect(violation(file, "node:crypto")).toBeNull();
    expect(violation(file, "./ip-policy.js")).toBeNull();
    const sample = ['import { x } from "a";', 'export * from "./b.js";', 'const y = await import("c");', 'import type { T } from "d";'].join("\n");
    expect(importSpecifiers(sample).sort()).toEqual(["./b.js", "a", "c", "d"]);
  });

  it("the package declares no dependencies of any kind", () => {
    const pkg = JSON.parse(readFileSync(path.join(PKG_ROOT, "package.json"), "utf-8")) as Record<string, unknown>;
    expect(pkg.name).toBe("@kpss/external-integrations");
    for (const field of ["dependencies", "devDependencies", "peerDependencies", "optionalDependencies"]) {
      expect(pkg[field], field).toBeUndefined();
    }
  });
});

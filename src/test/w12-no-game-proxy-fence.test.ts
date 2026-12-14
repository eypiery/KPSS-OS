/**
 * @fileoverview W12-F — No game WebSocket proxy / no Go-tree import fence
 * (WAVE12_EXECUTION_BRIEF §4 "W12-F" bullet 2; PLATFORM_ARCHITECTURE §RT5, §FTA25).
 *
 * Enforces:
 *  1. No TS/JS file under `services/**` or `src/**` (outside tests) registers an upgrade handler, a `/realtime-game`
 *     route, or imports from `services/realtime-game`.
 *  2. `src/test/w12-realtime/go-cross/**` may spawn the Go binary by path, but MUST NOT import from
 *     `services/realtime-game`, register an upgrade handler, or mount `/realtime-game`.
 *  3. Bites on real planted fixtures under `src/test/w12-realtime-fence-fixtures/proxy-bites/`.
 */

import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const FIXTURES_DIR = path.join(REPO_ROOT, "src/test/w12-realtime-fence-fixtures/proxy-bites");

export interface ProxyScanFile {
  /** Repo-relative posix path. */
  readonly path: string;
  readonly text: string;
}

export interface ProxyViolation {
  readonly file: string;
  readonly rule: string;
  readonly detail: string;
}

const SOURCE_EXT_RE = /\.(ts|tsx|mts|cts|js|jsx|mjs|cjs)$/;

const PROXY_RULES: ReadonlyArray<{ readonly rule: string; readonly pattern: RegExp }> = [
  {
    rule: "no-upgrade-handler",
    pattern: /\.on\s*\(\s*["'`]upgrade["'`]|\bWebSocketServer\b|\bnew\s+(?:ws\.)?Server\b/,
  },
  {
    rule: "no-realtime-game-route",
    pattern: /["'`]\/(?:v1\/)?realtime-game(?:\/|["'`])/,
  },
  {
    rule: "no-realtime-game-import",
    pattern: /\b(?:from|import|require)\s*(?:\(\s*)?["'][^"']*services\/realtime-game\b/,
  },
];

/** Scans TS/JS files for WebSocket upgrade handlers, `/realtime-game` routes, or imports from `services/realtime-game`. */
export function scanNoGameProxy(files: readonly ProxyScanFile[]): ProxyViolation[] {
  const violations: ProxyViolation[] = [];
  for (const file of files) {
    for (const { rule, pattern } of PROXY_RULES) {
      if (pattern.test(file.text)) {
        violations.push({
          file: file.path,
          rule,
          detail: `Matched ${rule} in ${file.path}`,
        });
      }
    }
  }
  return violations;
}

function walkFiles(dir: string, accept: (abs: string) => boolean, acc: string[] = []): string[] {
  if (!existsSync(dir)) return acc;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (
      entry.name === "node_modules" ||
      entry.name === "dist" ||
      entry.name === "build" ||
      entry.name === ".next" ||
      entry.name === "coverage" ||
      entry.name === "target"
    ) {
      continue;
    }
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory()) walkFiles(abs, accept, acc);
    else if (accept(abs)) acc.push(abs);
  }
  return acc;
}

const toPosixRel = (abs: string) => path.relative(REPO_ROOT, abs).split(path.sep).join("/");

function isTestFile(rel: string): boolean {
  return (
    rel.startsWith("src/test/") ||
    /(^|\/)__tests__\//.test(rel) ||
    /(^|\/)__mocks__\//.test(rel) ||
    /\.(test|spec)\.[cm]?[jt]sx?$/.test(rel)
  );
}

describe("W12-F — Node never proxies realtime game packets (§RT5, §FTA25)", () => {
  it("sees real services/** and src/** production files (scan is non-vacuous) and finds zero proxy violations", () => {
    const files: ProxyScanFile[] = [];
    for (const root of [path.join(REPO_ROOT, "services"), path.join(REPO_ROOT, "src")]) {
      for (const abs of walkFiles(root, (f) => SOURCE_EXT_RE.test(f))) {
        const rel = toPosixRel(abs);
        if (rel.startsWith("services/spring-platform/")) continue;
        if (isTestFile(rel)) continue;
        files.push({ path: rel, text: readFileSync(abs, "utf8") });
      }
    }
    expect(files.length).toBeGreaterThan(200);
    expect(scanNoGameProxy(files)).toEqual([]);
  });

  it("src/test/w12-realtime/go-cross/** (if present) never imports services/realtime-game or registers a proxy", () => {
    const goCrossDir = path.join(REPO_ROOT, "src/test/w12-realtime/go-cross");
    if (!existsSync(goCrossDir)) {
      expect(existsSync(goCrossDir)).toBe(false);
      return;
    }
    const files: ProxyScanFile[] = walkFiles(goCrossDir, (f) => SOURCE_EXT_RE.test(f)).map((abs) => ({
      path: toPosixRel(abs),
      text: readFileSync(abs, "utf8"),
    }));
    expect(scanNoGameProxy(files)).toEqual([]);
  });

  describe("BITE proofs on planted fixtures under src/test/w12-realtime-fence-fixtures/proxy-bites/", () => {
    const loadBite = (name: string) => readFileSync(path.join(FIXTURES_DIR, name), "utf8");

    it.each([
      ["bad-upgrade-handler.ts.fixture", "services/game-api/src/ws-proxy.ts", "no-upgrade-handler"],
      ["bad-ws-server.ts.fixture", "src/app/api/ws/route.ts", "no-upgrade-handler"],
      ["bad-route-prefix.ts.fixture", "services/game-api/src/routes/proxy.ts", "no-realtime-game-route"],
      ["bad-import-go-tree.ts.fixture", "src/lib/game-proxy.ts", "no-realtime-game-import"],
      ["bad-import-go-tree.ts.fixture", "src/test/w12-realtime/go-cross/cross.test.ts", "no-realtime-game-import"],
    ] as const)("flags %s at %s (%s)", (fixtureFile, simulatedPath, expectedRule) => {
      const violations = scanNoGameProxy([{ path: simulatedPath, text: loadBite(fixtureFile) }]);
      expect(violations.map((v) => v.rule)).toContain(expectedRule);
    });

    it("allows T12/go-cross binary spawning by path and ordinary Node game-api routes", () => {
      expect(
        scanNoGameProxy([
          { path: "src/test/w12-realtime/go-cross/spawn.ts", text: loadBite("good-gocross-spawn.ts.fixture") },
          { path: "services/game-api/src/routes/internal-reserve.ts", text: loadBite("good-node-service.ts.fixture") },
        ]),
      ).toEqual([]);
    });
  });
});

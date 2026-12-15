/**
 * W13-RA (`WAVE13_EXECUTION_BRIEF.md` §2 D-W13-9, §4 W13-RA) — F5 start-script path verification.
 *
 * Verifies:
 *  1. Root `content:start` and `services/content-api` workspace `start` resolve to the same file as
 *     `services/content-api/Dockerfile` `CMD`.
 *  2. That file equals the path derived from `services/content-api/tsconfig.json` (`rootDir`, `outDir`, `src/index.ts`).
 *  3. Reports the other `*:start` scripts and `services/content-api` `main` with their tsconfig-derived paths,
 *     asserting nothing about them (D-W13-9).
 */

import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const REPO_ROOT = path.resolve(__dirname, "../..");
const CA_DIR = path.join(REPO_ROOT, "services/content-api");

interface PackageJsonShape {
  main?: string;
  scripts?: Record<string, string>;
}

function readJson<T>(filePath: string): T {
  return JSON.parse(fs.readFileSync(filePath, "utf-8")) as T;
}

function parseNodeScriptTarget(command: string, baseDir: string, label: string): string {
  const match = command.trim().match(/^node\s+([^\s]+)$/);
  if (!match) {
    throw new Error(`${label} is not a 'node <entry>' command: ${command}`);
  }
  return path.resolve(baseDir, match[1]!);
}

function parseDockerfileCmdTarget(dockerfileText: string): string {
  const match = dockerfileText.match(/^CMD\s+\[\s*"node"\s*,\s*"([^"]+)"\s*\]/m);
  if (!match) {
    throw new Error("services/content-api/Dockerfile does not declare CMD [\"node\", \"...\"]");
  }
  return path.resolve(REPO_ROOT, match[1]!);
}

function deriveEntryEmitFromTsconfig(serviceDir: string): {
  emittedEntryPath: string;
  rootDirMode: "explicit" | "inferred-monorepo" | "default-src";
} {
  const tsconfigPath = path.join(serviceDir, "tsconfig.json");
  const read = ts.readConfigFile(tsconfigPath, (p) => fs.readFileSync(p, "utf-8"));
  if (read.error) {
    throw new Error(`Failed to read ${tsconfigPath}: ${String(read.error.messageText)}`);
  }

  const compilerOptions = (read.config?.compilerOptions ?? {}) as {
    rootDir?: string;
    outDir?: string;
    paths?: Record<string, string[]>;
  };

  const outDir = path.resolve(serviceDir, compilerOptions.outDir ?? "./dist");
  const entryTs = path.join(serviceDir, "src/index.ts");

  if (typeof compilerOptions.rootDir === "string") {
    const rootDir = path.resolve(serviceDir, compilerOptions.rootDir);
    const rel = path.relative(rootDir, entryTs).replace(/\.ts$/, ".js");
    return { emittedEntryPath: path.resolve(outDir, rel), rootDirMode: "explicit" };
  }

  // When rootDir is omitted and `paths` pull in `../../packages/*`, tsc computes the common ancestor (repo root).
  const pathTargets = Object.values(compilerOptions.paths ?? {}).flat();
  const pullsWorkspaceSources = pathTargets.some((target) => target.startsWith("../../"));
  if (pullsWorkspaceSources) {
    const rel = path.relative(REPO_ROOT, entryTs).replace(/\.ts$/, ".js");
    return { emittedEntryPath: path.resolve(outDir, rel), rootDirMode: "inferred-monorepo" };
  }

  const defaultSrcRoot = path.join(serviceDir, "src");
  const rel = path.relative(defaultSrcRoot, entryTs).replace(/\.ts$/, ".js");
  return { emittedEntryPath: path.resolve(outDir, rel), rootDirMode: "default-src" };
}

describe("W13-RA F5: content-api start script paths", () => {
  it("1. root content:start and CA workspace start resolve to the same file as the CA Dockerfile CMD", () => {
    const rootPkg = readJson<PackageJsonShape>(path.join(REPO_ROOT, "package.json"));
    const caPkg = readJson<PackageJsonShape>(path.join(CA_DIR, "package.json"));
    const dockerfile = fs.readFileSync(path.join(CA_DIR, "Dockerfile"), "utf-8");

    const rootContentStart = rootPkg.scripts?.["content:start"];
    const caStart = caPkg.scripts?.["start"];

    expect(rootContentStart).toBeDefined();
    expect(caStart).toBeDefined();

    const rootResolved = parseNodeScriptTarget(rootContentStart!, REPO_ROOT, "root scripts.content:start");
    const caResolved = parseNodeScriptTarget(caStart!, CA_DIR, "content-api scripts.start");
    const dockerResolved = parseDockerfileCmdTarget(dockerfile);

    expect(rootResolved).toBe(dockerResolved);
    expect(caResolved).toBe(dockerResolved);
  });

  it("2. that file equals the path derived from CA tsconfig.json (rootDir, outDir, src/index.ts)", () => {
    const rootPkg = readJson<PackageJsonShape>(path.join(REPO_ROOT, "package.json"));
    const caPkg = readJson<PackageJsonShape>(path.join(CA_DIR, "package.json"));

    const rootResolved = parseNodeScriptTarget(
      rootPkg.scripts!["content:start"]!,
      REPO_ROOT,
      "root scripts.content:start",
    );
    const caResolved = parseNodeScriptTarget(
      caPkg.scripts!["start"]!,
      CA_DIR,
      "content-api scripts.start",
    );
    const { emittedEntryPath, rootDirMode } = deriveEntryEmitFromTsconfig(CA_DIR);

    expect(rootDirMode).toBe("explicit");
    expect(rootResolved).toBe(emittedEntryPath);
    expect(caResolved).toBe(emittedEntryPath);
  });

  it("3. reports other *:start scripts and CA main with their tsconfig-derived paths (report-only)", () => {
    const rootPkg = readJson<PackageJsonShape>(path.join(REPO_ROOT, "package.json"));
    const caPkg = readJson<PackageJsonShape>(path.join(CA_DIR, "package.json"));

    const report: Array<{
      label: string;
      configured: string;
      tsconfigDerived: string;
      rootDirMode: string;
    }> = [];

    for (const [scriptName, command] of Object.entries(rootPkg.scripts ?? {}).sort(([a], [b]) =>
      a.localeCompare(b),
    )) {
      if (!scriptName.endsWith(":start") || scriptName === "content:start") continue;
      const targetMatch = command.trim().match(/^node\s+(services\/([^/]+)\/[^\s]+)$/);
      if (!targetMatch) continue;
      const serviceDir = path.join(REPO_ROOT, "services", targetMatch[2]!);
      if (!fs.existsSync(path.join(serviceDir, "tsconfig.json"))) continue;
      const derived = deriveEntryEmitFromTsconfig(serviceDir);
      report.push({
        label: `root:${scriptName}`,
        configured: targetMatch[1]!,
        tsconfigDerived: path.relative(REPO_ROOT, derived.emittedEntryPath).replace(/\\/g, "/"),
        rootDirMode: derived.rootDirMode,
      });
    }

    const caDerived = deriveEntryEmitFromTsconfig(CA_DIR);
    report.push({
      label: "content-api:main",
      configured: caPkg.main ?? "(unset)",
      tsconfigDerived: path.relative(CA_DIR, caDerived.emittedEntryPath).replace(/\\/g, "/"),
      rootDirMode: caDerived.rootDirMode,
    });

    console.info(`[w13-start-script-paths] report-only inventory:\n${JSON.stringify(report, null, 2)}`);
    expect(Array.isArray(report)).toBe(true);
  });
});

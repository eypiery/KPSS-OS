/**
 * @fileoverview FP-P: Publish readiness, environment manifest, `.env.example`,
 * `README.md`, `PUBLISH_READINESS.md`, and `GO_NO_GO.md` verification suite.
 *
 * Enforces `docs/architecture/FINAL_PHASE_BRIEF.md` §4 (FP-P) & §6:
 *  1. All non-test env reads across Core (`src/**`), Node services (`services/*\/src/**`),
 *     packages (`packages/*\/src/**`), Spring (`application*.yml`), Go (`realtime-game`),
 *     Docker Compose, and GitHub Workflows are documented in `docs/release/ENV_MANIFEST.md`
 *     (including a `manual` section for indirect `env[key]` / helper loaders).
 *  2. Every manifest variable name exists in code, yml, Go, compose, or workflows (no invented names).
 *  3. `.env.example` covers Core required + edge variables without leaking secret value patterns
 *     or forbidden `NEXT_PUBLIC_*` names.
 *  4. `README.md` fixes C9 (no dead `docs/architecture/KPSS_OS_Architecture_v2.0.md` link,
 *     no closed-registration claim, documents Core-only & composed stack + `final:stack` & `test:final:*`).
 *  5. `docs/release/PUBLISH_READINESS.md` & `GO_NO_GO.md` cleanly distinguish `LOCAL_READY` vs `NO_GO`,
 *     list all `OA-1`..`OA-12` items, and cover `FP-EXT-*` gates and `§O37`/`§M36`/`§O42`/ledger §7.
 */

import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const REPO_ROOT = path.resolve(__dirname, "../../..");

const SKIPPED_DIRS = new Set([
  "node_modules",
  "dist",
  ".next",
  "target",
  "coverage",
  "graphify-out",
  ".worktrees",
  "__tests__",
  ".git",
]);

function walk(relDir: string, filterFn: (relPath: string) => boolean, out: string[] = []): string[] {
  const abs = path.join(REPO_ROOT, relDir);
  if (!fs.existsSync(abs)) return out;
  for (const entry of fs.readdirSync(abs, { withFileTypes: true })) {
    const childRel = path.posix.join(relDir.replace(/\\/g, "/"), entry.name);
    if (entry.isDirectory()) {
      if (SKIPPED_DIRS.has(entry.name)) continue;
      walk(childRel, filterFn, out);
    } else if (entry.isFile() && filterFn(childRel)) {
      out.push(childRel);
    }
  }
  return out;
}

function isNonTestCoreTs(relPath: string): boolean {
  if (relPath === "src/test" || relPath.startsWith("src/test/")) return false;
  if (/\/__tests__\//.test(relPath)) return false;
  if (/\.(test|spec)\.(ts|tsx|mts|cts)$/i.test(relPath)) return false;
  return /\.(ts|tsx|mts|cts)$/i.test(relPath);
}

function isNonTestServiceOrPackageTs(relPath: string): boolean {
  if (/\/__tests__\//.test(relPath)) return false;
  if (/\.(test|spec)\.(ts|tsx|mts|cts|js|mjs)$/i.test(relPath)) return false;
  return /\.(ts|tsx|mts|cts|js|mjs)$/i.test(relPath);
}

/**
 * Strips line (`//`) and block (`/* ... *\/`) comments while preserving line count
 * and string literals so line numbers stay accurate and comment examples are ignored.
 */
function stripCommentsPreserveLines(source: string): string {
  let out = "";
  let i = 0;
  let state: "code" | "single" | "double" | "template" | "line_comment" | "block_comment" = "code";

  while (i < source.length) {
    const ch = source[i]!;
    const next = source[i + 1];

    if (state === "code") {
      if (ch === "/" && next === "/") {
        state = "line_comment";
        out += "  ";
        i += 2;
        continue;
      }
      if (ch === "/" && next === "*") {
        state = "block_comment";
        out += "  ";
        i += 2;
        continue;
      }
      if (ch === "'") state = "single";
      else if (ch === '"') state = "double";
      else if (ch === "`") state = "template";
      out += ch;
      i += 1;
      continue;
    }

    if (state === "line_comment") {
      if (ch === "\n") {
        state = "code";
        out += "\n";
      } else if (ch === "\r") {
        out += "\r";
      } else {
        out += " ";
      }
      i += 1;
      continue;
    }

    if (state === "block_comment") {
      if (ch === "*" && next === "/") {
        state = "code";
        out += "  ";
        i += 2;
        continue;
      }
      out += ch === "\n" || ch === "\r" ? ch : " ";
      i += 1;
      continue;
    }

    // String literals
    if (ch === "\\") {
      out += ch + (next ?? "");
      i += 2;
      continue;
    }
    if ((state === "single" && ch === "'") || (state === "double" && ch === '"') || (state === "template" && ch === "`")) {
      state = "code";
    }
    out += ch;
    i += 1;
  }

  return out;
}

function getAllNonTestTsFiles(): string[] {
  const coreFiles = walk("src", isNonTestCoreTs);
  const serviceDirs = fs.readdirSync(path.join(REPO_ROOT, "services"), { withFileTypes: true });
  const serviceFiles = serviceDirs.flatMap((d) => {
    if (!d.isDirectory() || d.name === "spring-platform" || d.name === "realtime-game") return [];
    return walk(`services/${d.name}/src`, isNonTestServiceOrPackageTs);
  });
  const packageDirs = fs.readdirSync(path.join(REPO_ROOT, "packages"), { withFileTypes: true });
  const packageFiles = packageDirs.flatMap((d) =>
    d.isDirectory() ? walk(`packages/${d.name}/src`, isNonTestServiceOrPackageTs) : [],
  );
  return [...coreFiles, ...serviceFiles, ...packageFiles];
}

function collectTsEnvReads(files: readonly string[]): {
  directNames: Map<string, Set<string>>;
  indirectLocations: Set<string>;
} {
  const directNames = new Map<string, Set<string>>();
  const indirectLocations = new Set<string>();

  const record = (name: string, file: string) => {
    if (!directNames.has(name)) directNames.set(name, new Set());
    directNames.get(name)!.add(file);
  };

  for (const rel of files) {
    const raw = fs.readFileSync(path.join(REPO_ROOT, rel), "utf8");
    const stripped = stripCommentsPreserveLines(raw);

    for (const m of stripped.matchAll(/\bprocess\.env\.([A-Z][A-Z0-9_]*)\b/g)) {
      record(m[1]!, rel);
    }
    for (const m of stripped.matchAll(/\bprocess\.env\[["']([A-Z][A-Z0-9_]*)["']\]/g)) {
      record(m[1]!, rel);
    }
    for (const m of stripped.matchAll(/const\s*\{([^}]+)\}\s*=\s*process\.env\b/g)) {
      for (const part of m[1]!.split(",")) {
        const key = part.trim().split(/[:=]/)[0]?.trim() ?? "";
        if (/^[A-Z][A-Z0-9_]*$/.test(key)) {
          record(key, rel);
        }
      }
    }
    for (const m of stripped.matchAll(/\benv\.([A-Z][A-Z0-9_]{2,})\b/g)) {
      record(m[1]!, rel);
    }

    const lines = stripped.split(/\r?\n/);
    lines.forEach((line, idx) => {
      if (/\b(?:process\.)?env\[/.test(line) && !/\bprocess\.env\[["'][A-Z][A-Z0-9_]*["']\]/.test(line)) {
        indirectLocations.add(`${rel}:${idx + 1}`);
      }
    });
  }

  // Include Zod-validated Core envSchema keys from src/lib/env.ts
  const envTs = stripCommentsPreserveLines(fs.readFileSync(path.join(REPO_ROOT, "src/lib/env.ts"), "utf8"));
  for (const m of envTs.matchAll(/^\s*([A-Z][A-Z0-9_]+)\s*:/gm)) {
    record(m[1]!, "src/lib/env.ts");
  }

  return { directNames, indirectLocations };
}

function collectSpringYamlEnvs(): Set<string> {
  const ymlFiles = walk("services/spring-platform", (rel) =>
    /\/src\/main\/resources\/application[^/]*\.yml$/i.test(rel),
  );
  const names = new Set<string>();
  for (const rel of ymlFiles) {
    const content = fs.readFileSync(path.join(REPO_ROOT, rel), "utf8");
    for (const m of content.matchAll(/\$\{([A-Z][A-Z0-9_]*)/g)) {
      names.add(m[1]!);
    }
  }
  return names;
}

function collectGoEnvs(): Set<string> {
  const goFiles = walk(
    "services/realtime-game",
    (rel) => rel.endsWith(".go") && !rel.endsWith("_test.go"),
  );
  const names = new Set<string>();
  for (const rel of goFiles) {
    const content = fs.readFileSync(path.join(REPO_ROOT, rel), "utf8");
    for (const m of content.matchAll(
      /(?:os\.(?:Getenv|LookupEnv)|lookup(?:NonEmpty|Int|DurationMs))\([^)]*"([A-Z][A-Z0-9_]*)"\s*\)/g,
    )) {
      names.add(m[1]!);
    }
  }
  return names;
}

function collectComposeEnvs(): Set<string> {
  const names = new Set<string>();
  for (const rel of ["docker-compose.services.yml", "docker-compose.final.yml"]) {
    const abs = path.join(REPO_ROOT, rel);
    if (!fs.existsSync(abs)) continue;
    const content = fs.readFileSync(abs, "utf8");
    for (const m of content.matchAll(/\$\{([A-Z][A-Z0-9_]*)/g)) {
      names.add(m[1]!);
    }
    for (const m of content.matchAll(/^\s*-?\s*([A-Z][A-Z0-9_]*)\s*[=:]/gm)) {
      names.add(m[1]!);
    }
  }
  return names;
}

function collectWorkflowEnvs(): Set<string> {
  const wfFiles = walk(".github/workflows", (rel) => /\.ya?ml$/i.test(rel));
  const names = new Set<string>();
  for (const rel of wfFiles) {
    const content = fs.readFileSync(path.join(REPO_ROOT, rel), "utf8");
    for (const m of content.matchAll(/secrets\.([A-Z][A-Z0-9_]*)/g)) {
      names.add(m[1]!);
    }
    for (const m of content.matchAll(/^\s+([A-Z][A-Z0-9_]+):\s/gm)) {
      names.add(m[1]!);
    }
  }
  return names;
}

function readManifest(): string {
  return fs.readFileSync(path.join(REPO_ROOT, "docs/release/ENV_MANIFEST.md"), "utf8");
}

function parseManifestTableVars(manifestText: string): Set<string> {
  const manualIdx = manifestText.indexOf("## 6. Manual / Indirect Env Reads");
  const mainSection = manualIdx >= 0 ? manifestText.slice(0, manualIdx) : manifestText;
  const vars = new Set<string>();
  for (const m of mainSection.matchAll(/^\|\s*`([A-Z][A-Z0-9_]+)`\s*\|/gm)) {
    vars.add(m[1]!);
  }
  return vars;
}

interface ManualManifestRow {
  declFile: string;
  declLine: number;
  envVar: string;
  callSiteFile: string;
  callSiteLine: number;
}

function parseManualSectionRows(manifestText: string): ManualManifestRow[] {
  const manualIdx = manifestText.indexOf("## 6. Manual / Indirect Env Reads");
  if (manualIdx < 0) return [];
  const manualSection = manifestText.slice(manualIdx);
  const rows: ManualManifestRow[] = [];

  for (const line of manualSection.split(/\r?\n/)) {
    const m = /^\|\s*`([^:`]+):(\d+)`\s*\|\s*`([A-Z][A-Z0-9_]+)`\s*\|\s*`([^:`]+):(\d+)`\s*\|/.exec(line);
    if (!m) continue;
    rows.push({
      declFile: m[1]!,
      declLine: Number.parseInt(m[2]!, 10),
      envVar: m[3]!,
      callSiteFile: m[4]!,
      callSiteLine: Number.parseInt(m[5]!, 10),
    });
  }
  return rows;
}

describe("FP-P: Publish readiness, env manifest & release checklist", () => {
  it("1. covers all non-test env reads in Core, Node services, packages, Spring, Go, Compose & Workflows in ENV_MANIFEST.md", () => {
    const manifest = readManifest();
    const manifestVars = parseManifestTableVars(manifest);
    expect(manifestVars.size).toBeGreaterThan(100);

    const tsFiles = getAllNonTestTsFiles();
    const { directNames } = collectTsEnvReads(tsFiles);
    const springEnvs = collectSpringYamlEnvs();
    const goEnvs = collectGoEnvs();
    const composeEnvs = collectComposeEnvs();
    const workflowEnvs = collectWorkflowEnvs();

    expect(springEnvs.size).toBe(35);
    expect(goEnvs.size).toBe(19);

    const allDiscovered = new Set<string>([
      ...directNames.keys(),
      ...springEnvs,
      ...goEnvs,
      ...composeEnvs,
      ...workflowEnvs,
    ]);

    const missing = [...allDiscovered].filter((name) => !manifestVars.has(name)).sort();
    expect(missing).toEqual([]);
  });

  it("2. documents every indirect env[key] / helper read in ENV_MANIFEST.md manual section with valid file:line citations", () => {
    const manifest = readManifest();
    const manifestVars = parseManifestTableVars(manifest);
    const manualRows = parseManualSectionRows(manifest);
    expect(manualRows.length).toBeGreaterThan(20);

    const tsFiles = getAllNonTestTsFiles();
    const { indirectLocations } = collectTsEnvReads(tsFiles);
    const citedCallSites = new Set(manualRows.map((r) => `${r.callSiteFile}:${r.callSiteLine}`));

    // Every indirect env[...] site in non-test TS code must be accounted for in the manual section
    const uncoveredIndirect = [...indirectLocations].filter((loc) => !citedCallSites.has(loc)).sort();
    expect(uncoveredIndirect).toEqual([]);

    // Every cited file:line in the manual section must exist and still contain the documented variable name
    for (const row of manualRows) {
      expect(manifestVars.has(row.envVar), `${row.envVar} must appear in main manifest tables`).toBe(true);

      const declAbs = path.join(REPO_ROOT, row.declFile);
      expect(fs.existsSync(declAbs), `missing file ${row.declFile}`).toBe(true);
      const declLines = fs.readFileSync(declAbs, "utf8").split(/\r?\n/);
      const declText = declLines[row.declLine - 1];
      expect(declText, `${row.declFile}:${row.declLine} out of range`).toBeDefined();
      expect(declText, `${row.declFile}:${row.declLine} no longer contains ${row.envVar}`).toContain(row.envVar);

      const callAbs = path.join(REPO_ROOT, row.callSiteFile);
      expect(fs.existsSync(callAbs), `missing callSite file ${row.callSiteFile}`).toBe(true);
      const callLines = fs.readFileSync(callAbs, "utf8").split(/\r?\n/);
      const callText = callLines[row.callSiteLine - 1];
      expect(callText, `${row.callSiteFile}:${row.callSiteLine} out of range`).toBeDefined();
    }
  });

  it("3. ensures ENV_MANIFEST.md contains zero invented variable names", () => {
    const manifest = readManifest();
    const manifestVars = parseManifestTableVars(manifest);

    const searchableSources = [
      ...getAllNonTestTsFiles(),
      ...walk("services/spring-platform", (rel) => /\/src\/main\/resources\/application[^/]*\.yml$/i.test(rel)),
      ...walk("services/realtime-game", (rel) => rel.endsWith(".go") && !rel.endsWith("_test.go")),
      "docker-compose.services.yml",
      "docker-compose.final.yml",
      ...walk(".github/workflows", (rel) => /\.ya?ml$/i.test(rel)),
    ];

    const corpus = searchableSources
      .filter((rel) => fs.existsSync(path.join(REPO_ROOT, rel)))
      .map((rel) => fs.readFileSync(path.join(REPO_ROOT, rel), "utf8"))
      .join("\n");

    const invented = [...manifestVars].filter((name) => !new RegExp(`\\b${name}\\b`).test(corpus)).sort();
    expect(invented).toEqual([]);
  });

  it("4. validates .env.example covers Core required + edge variables without secrets or forbidden NEXT_PUBLIC_* names", () => {
    const envExamplePath = path.join(REPO_ROOT, ".env.example");
    expect(fs.existsSync(envExamplePath)).toBe(true);
    const content = fs.readFileSync(envExamplePath, "utf8");

    // Extract keys required/declared in src/lib/env.ts
    const envTs = stripCommentsPreserveLines(fs.readFileSync(path.join(REPO_ROOT, "src/lib/env.ts"), "utf8"));
    const coreSchemaKeys = [...envTs.matchAll(/^\s*([A-Z][A-Z0-9_]+)\s*:/gm)].map((m) => m[1]!);
    expect(coreSchemaKeys.length).toBeGreaterThanOrEqual(8);

    const requiredAndEdgeKeys = [
      ...coreSchemaKeys,
      "NEXT_PUBLIC_MAPTILER_API_KEY",
      "CAUSAL_HIGHWATER_SECRET",
      "LEARNER_HOME_COMPARE",
      "LEARNER_HOME_TILES",
      "AI_API_BASE_URL",
      "AI_SERVICE_SECRET",
      "AI_COACH_ORCHESTRATION_IN_AI_API",
      "NVIDIA_NIM_API_KEY",
      "NVIDIA_NIM_BASE_URL",
      "ANALYTICS_API_BASE_URL",
      "ANALYTICS_SERVICE_SECRET",
      "CONTENT_API_BASE_URL",
      "CONTENT_SERVICE_SECRET",
      "EXAMS_API_BASE_URL",
      "EXAMS_SERVICE_SECRET",
      "GAME_API_BASE_URL",
      "PLANNER_API_BASE_URL",
      "PLANNER_SERVICE_SECRET",
      "PROGRESS_API_BASE_URL",
      "PROGRESS_SERVICE_SECRET",
      "READ_API_BASE_URL",
      "READ_API_SERVICE_SECRET",
      "SETTINGS_API_BASE_URL",
      "SETTINGS_SERVICE_SECRET",
      "SOCIAL_API_BASE_URL",
      "SELECTED_PREPARATION_ADAPTER",
      "SPRING_PLATFORM_BASE_URL",
      "SPRING_PLATFORM_CORE_SERVICE_SECRET",
      "KPSS_PLATFORM_API_BASE_URL",
      "KPSS_PLATFORM_SERVICE_SECRET",
    ];

    for (const key of requiredAndEdgeKeys) {
      expect(content, `.env.example must document ${key}`).toMatch(new RegExp(`^(?:#\\s*)?${key}=`, "m"));
    }

    // Strict value hygiene: zero real tokens/secrets or remote DB URLs
    const forbiddenValuePatterns = [
      /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/,
      /\b(sk_live_|sk_test_|sk-proj-|sk-[A-Za-z0-9]{20,}|nvapi-[A-Za-z0-9_-]{12,}|sbp_[A-Za-z0-9]{12,}|sb_secret_[A-Za-z0-9_-]{8,})\b/,
      /-----BEGIN (?:RSA |EC |OPENSSH |PGP )?PRIVATE KEY-----/,
    ];
    for (const pat of forbiddenValuePatterns) {
      expect(content).not.toMatch(pat);
    }

    for (const m of content.matchAll(/\bpostgres(?:ql)?:\/\/[^:\s]+:[^@\s]+@([a-z0-9.-]+)/gi)) {
      const host = m[1]!.toLowerCase();
      expect(["127.0.0.1", "localhost", "::1"]).toContain(host);
    }

    // Strict NEXT_PUBLIC_* allowlist
    const allowedNextPublic = new Set([
      "NEXT_PUBLIC_SUPABASE_URL",
      "NEXT_PUBLIC_SUPABASE_ANON_KEY",
      "NEXT_PUBLIC_SITE_URL",
      "NEXT_PUBLIC_MAPTILER_API_KEY",
    ]);
    for (const m of content.matchAll(/\b(NEXT_PUBLIC_[A-Z0-9_]+)\b/g)) {
      expect(allowedNextPublic.has(m[1]!), `forbidden NEXT_PUBLIC_ variable in .env.example: ${m[1]}`).toBe(true);
    }
  });

  it("5. verifies README.md fixes C9 (valid architecture links, no false closed-registration claim, composed stack & scripts)", () => {
    const readme = fs.readFileSync(path.join(REPO_ROOT, "README.md"), "utf8");

    // No dead KPSS_OS_Architecture_v2.0.md link (only archive/KPSS_OS_Architecture_v2.0.md if referenced as superseded)
    expect(readme).not.toContain("(docs/architecture/KPSS_OS_Architecture_v2.0.md)");
    expect(readme).toContain("PLATFORM_ARCHITECTURE.md");
    expect(readme).toContain("docs/architecture/README.md");

    // No false closed-registration claim
    expect(readme).not.toMatch(/kayıt akışı kasıtlı olarak kapalıdır/i);
    expect(readme).not.toMatch(/tek.*hesabı elle oluşturun/i);
    expect(readme).toContain("(auth)/kayit");
    expect(readme).toContain("OWNER_USER_ID");
    expect(readme).toContain("OA-12");

    // Documents both Core-only and composed local stack + key scripts
    expect(readme).toContain("docker-compose.services.yml");
    expect(readme).toContain("docker-compose.final.yml");
    expect(readme).toContain("scripts/final/stack.mjs");
    expect(readme).toContain("final:stack");
    expect(readme).toContain("test:final:");
    expect(readme).toContain("test:boundaries");
    expect(readme).toContain("contracts:check");
    expect(readme).toContain("curriculum:check");
  });

  it("6. verifies PUBLISH_READINESS.md and GO_NO_GO.md cleanly distinguish LOCAL_READY vs NO_GO and list OA-1..OA-12", () => {
    const publishReadiness = fs.readFileSync(path.join(REPO_ROOT, "docs/release/PUBLISH_READINESS.md"), "utf8");
    const goNoGo = fs.readFileSync(path.join(REPO_ROOT, "docs/release/GO_NO_GO.md"), "utf8");

    for (const doc of [publishReadiness, goNoGo]) {
      expect(doc).toContain("LOCAL_READY");
      expect(doc).toContain("NO_GO");
      expect(doc).toMatch(/local evidence is not external evidence/i);
      for (let i = 1; i <= 12; i += 1) {
        expect(doc, `missing OA-${i}`).toMatch(new RegExp(`\\bOA-${i}\\b`));
      }
    }

    // PUBLISH_READINESS.md covers topology, cron, backup/DR, rollback, observability, ledger §7
    expect(publishReadiness).toContain("vercel.json");
    expect(publishReadiness).toContain("§O37");
    expect(publishReadiness).toContain("§M36");
    expect(publishReadiness).toContain("§O42");
    expect(publishReadiness).toContain("DEFERRED_EXTERNAL_GATES.md");

    // GO_NO_GO.md lists all 9 FP-EXT-* gates and reflects actual globe-test removal
    const fpExtGates = [
      "FP-EXT-HOSTED-CI",
      "FP-EXT-REAL-AUTH-JOURNEYS",
      "FP-EXT-STAGING-STACK",
      "FP-EXT-PERF-SLO",
      "FP-EXT-PROVIDER-DR",
      "FP-EXT-SECURITY-REVIEW",
      "FP-EXT-LEGAL",
      "FP-EXT-DNS-TLS",
      "FP-EXT-REAL-DEVICE-A11Y",
    ];
    for (const gate of fpExtGates) {
      expect(goNoGo).toContain(gate);
    }

    expect(fs.existsSync(path.join(REPO_ROOT, "src/app/globe-test/page.tsx"))).toBe(false);
    expect(goNoGo).toContain("RESOLVED LOCALLY");
  });
});

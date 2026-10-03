/**
 * @fileoverview W4-B — STRUCTURAL scope fences. W4-B is the source-agnostic consumer-reliability
 * substrate: these tests fail loudly if anything beyond it appears in the package (a real source
 * binding, a runner, a server, a snapshot client, Preparation attribution, a new contract or a new
 * Spring migration), and pin the database-ownership / zero-fallback rules.
 */

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { resolveEventBackboneDatabaseUrl, resolveReadApiConfig, resolveReadApiDatabaseUrl } from "../index.js";

const here = dirname(fileURLToPath(import.meta.url));
const pkgRoot = resolve(here, "../..");
const srcRoot = resolve(here, "..");
const repoRoot = resolve(pkgRoot, "../..");

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name === "dist" || name === "target" || name === ".git") continue;
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}

/** Shipped (non-test) TypeScript with comments stripped, so headers may explain what is NOT done. */
function shippedSources(): Array<{ file: string; code: string }> {
  return walk(srcRoot)
    .filter((f) => f.endsWith(".ts") && !f.includes(`${join("src", "__tests__")}`))
    .map((file) => ({
      file: relative(pkgRoot, file).replace(/\\/g, "/"),
      code: readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, ""),
    }));
}

const sources = shippedSources();

/** Every shipped file whose (comment-free) code matches — a readable failure instead of a source dump. */
function offenders(re: RegExp, applies: (file: string) => boolean = () => true, transform: (code: string) => string = (c) => c): string[] {
  return sources
    .filter((s) => applies(s.file))
    .flatMap((s) => {
      const m = transform(s.code).match(re);
      return m ? [`${s.file}: ${m[0]}`] : [];
    });
}

describe("W4-B scope fence — nothing beyond the substrate", () => {
  it("sees the shipped sources (guard against a vacuous scan)", () => {
    expect(sources.length).toBeGreaterThanOrEqual(12);
    expect(sources.map((s) => s.file)).toEqual(
      expect.arrayContaining(["src/projection/apply-engine.ts", "src/backbone/consumer-batch.ts", "src/config.ts", "src/db/migrate.ts"]),
    );
  });

  it("binds NO real source: no study-session / learner-home / Progress / Preparation vocabulary in shipped code", () => {
    const banned = /study[._]session|session\.changed|LearnerHome|learner_home|preparation[_-]?id|preparationId|selectedPreparation|PreparationBaseline|progress_snapshot|ProgressSnapshot/i;
    expect(offenders(banned)).toEqual([]);
  });

  it("ships no HTTP server, route, BFF endpoint or outbound HTTP client (no snapshot client)", () => {
    const banned = /\bcreateServer\b|from\s+["'](?:node:)?https?["']|\bexpress\b|\bfastify\b|\bhono\b|\.listen\(|\bfetch\(|\baxios\b|\bundici\b|\bXMLHttpRequest\b|\bRestClient\b|\bWebClient\b/;
    expect(offenders(banned)).toEqual([]);
  });

  it("ships no worker loop, scheduler, timer or process entrypoint (consumption is a bounded function, not a worker)", () => {
    const banned = /\bsetInterval\b|\bsetTimeout\b|while\s*\(\s*true\s*\)|for\s*\(\s*;\s*;\s*\)|\bnode-cron\b|\bcron\b|process\.on\(/;
    expect(offenders(banned)).toEqual([]);
    // the ONLY process-level code is the standard DB-migration CLI guard every Node service has
    expect(offenders(/process\.exit/, (f) => f !== "src/db/migrate.ts")).toEqual([]);
    const pkg = JSON.parse(readFileSync(join(pkgRoot, "package.json"), "utf8"));
    expect(pkg.bin).toBeUndefined();
    expect(Object.keys(pkg.scripts)).not.toEqual(expect.arrayContaining(["start", "serve", "worker", "dev"]));
    for (const entry of ["main.ts", "server.ts", "worker.ts", "app.ts", "runner.ts", "cli.ts"]) {
      expect(existsSync(join(srcRoot, entry)), entry).toBe(false);
    }
  });

  it("imports nothing from another service (no progress-api / analytics-api / BFF / spring code) and only @kpss/contracts", () => {
    for (const s of sources) {
      const imports = [...s.code.matchAll(/(?:from|import)\s+["']([^"']+)["']/g)].map((m) => m[1]);
      for (const spec of imports) {
        if (spec.startsWith(".")) {
          expect(spec, `${s.file} -> ${spec}`).not.toMatch(/\.\.\/\.\.\/(?!src)/); // never leaves the package
          continue;
        }
        expect(["postgres", "@kpss/contracts"].includes(spec) || spec.startsWith("node:"), `${s.file} imports ${spec}`).toBe(true);
      }
    }
  });

  it("reaches no foreign database: no Progress / analytics / Spring / generic DATABASE_URL access in shipped code", () => {
    const banned = /PROGRESS_DATABASE_URL|ANALYTICS_DATABASE_URL|(?<![A-Z_])DATABASE_URL|SPRING_DATASOURCE|SUPABASE|LEARNING_DATABASE_URL|PLANNER_DATABASE_URL|PREPARATION_DATABASE_URL/;
    // the zero-fallback resolver's error TEXT names what it refuses; strip string literals for this check
    const noStrings = (code: string) => code.replace(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`/g, '""');
    expect(offenders(banned, () => true, noStrings)).toEqual([]);
  });

  it("reads process.env only in config.ts (everything else receives its configuration explicitly)", () => {
    // config.ts reads it as its explicit default parameter; migrate.ts only the standard NODE_ENV CLI guard
    const stripNodeEnv = (code: string) => code.replace(/process\.env\.NODE_ENV/g, "");
    expect(offenders(/process\.env/, (f) => f !== "src/config.ts", stripNodeEnv)).toEqual([]);
  });

  it("owns no contract and no schema artefact: no .sql / .json-schema file in the package", () => {
    const files = walk(pkgRoot).map((f) => relative(pkgRoot, f).replace(/\\/g, "/"));
    expect(files.filter((f) => f.endsWith(".sql") || f.endsWith(".schema.json") || f.includes("contracts/"))).toEqual([]);
  });

  it("declares exactly the two runtime dependencies it needs", () => {
    const pkg = JSON.parse(readFileSync(join(pkgRoot, "package.json"), "utf8"));
    expect(Object.keys(pkg.dependencies).sort()).toEqual(["@kpss/contracts", "postgres"]);
    expect(pkg.name).toBe("@kpss/read-api");
  });

  it("leaves the Spring Flyway chain at V001–V012 (no V013, no new Spring migration)", () => {
    const dir = join(repoRoot, "services/spring-platform/platform-foundation/src/main/resources/db/migration");
    const versions = readdirSync(dir).filter((f) => /^V\d+__.*\.sql$/.test(f)).map((f) => Number(/^V(\d+)__/.exec(f)![1])).sort((a, b) => a - b);
    expect(versions).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    // and no other Spring module ships a migration directory
    const springModules = readdirSync(join(repoRoot, "services/spring-platform")).filter((n) => statSync(join(repoRoot, "services/spring-platform", n)).isDirectory());
    for (const m of springModules) {
      if (m === "platform-foundation") continue;
      expect(existsSync(join(repoRoot, "services/spring-platform", m, "src/main/resources/db/migration")), m).toBe(false);
    }
  });

  it("no other service names the Read API database variables (single owner)", () => {
    const servicesDir = join(repoRoot, "services");
    for (const svc of readdirSync(servicesDir)) {
      if (svc === "read-api" || svc === "spring-platform") continue;
      const base = join(servicesDir, svc);
      if (!statSync(base).isDirectory()) continue;
      for (const f of walk(base)) {
        if (!/\.(ts|tsx|js|mjs|cjs|json|yml|yaml|env)$/.test(f)) continue;
        expect(readFileSync(f, "utf8"), relative(repoRoot, f)).not.toMatch(/READ_API_DATABASE_URL/);
      }
    }
  });

  it("registers read-api as the SOLE owner of its database variables in the boundary tooling", () => {
    const text = readFileSync(join(repoRoot, "scripts/check-core-runtime-boundaries.ts"), "utf8");
    expect(text).toMatch(/ownerKey:\s*"read-api"/);
    expect(text).toMatch(/envVars:\s*\["READ_API_DATABASE_URL",\s*"TEST_READ_API_DATABASE_URL"\]/);
    expect(text).toMatch(/allowedPathPrefixes:\s*\["services\/read-api\/"\]/);
    expect(text).toMatch(/"READ_API_DATABASE_URL",\s*\n\s*"TEST_READ_API_DATABASE_URL",\s*\n\];/);
  });
});

describe("W4-B configuration — zero fallback, distinct logical databases", () => {
  const l4 = "postgres://u:p@db-host:5432/read_api";
  const bb = "postgres://u:p@db-host:5432/event_backbone";

  it("READ_API_DATABASE_URL is required and has NO fallback to any other variable", () => {
    expect(() => resolveReadApiDatabaseUrl({})).toThrow(/READ_API_DATABASE_URL is required/);
    for (const other of ["DATABASE_URL", "PROGRESS_DATABASE_URL", "ANALYTICS_DATABASE_URL", "EVENT_BACKBONE_DATABASE_URL", "TEST_READ_API_DATABASE_URL"]) {
      expect(() => resolveReadApiDatabaseUrl({ [other]: l4 }), other).toThrow();
    }
    expect(resolveReadApiDatabaseUrl({ READ_API_DATABASE_URL: ` ${l4} ` })).toBe(l4);
    expect(() => resolveReadApiDatabaseUrl({ READ_API_DATABASE_URL: "   " })).toThrow();
  });

  it("EVENT_BACKBONE_DATABASE_URL is required to consume and has NO fallback", () => {
    expect(() => resolveEventBackboneDatabaseUrl({})).toThrow(/EVENT_BACKBONE_DATABASE_URL is required/);
    expect(() => resolveEventBackboneDatabaseUrl({ READ_API_DATABASE_URL: l4, DATABASE_URL: bb })).toThrow();
    expect(resolveEventBackboneDatabaseUrl({ EVENT_BACKBONE_DATABASE_URL: bb })).toBe(bb);
  });

  it("the L4 store must be a DISTINCT logical database from the backbone and from every other *_DATABASE_URL", () => {
    expect(resolveReadApiConfig({ READ_API_DATABASE_URL: l4, EVENT_BACKBONE_DATABASE_URL: bb })).toEqual({ readApiDatabaseUrl: l4, eventBackboneDatabaseUrl: bb });
    expect(() => resolveReadApiConfig({ READ_API_DATABASE_URL: l4, EVENT_BACKBONE_DATABASE_URL: l4 })).toThrow(/DISTINCT logical database from the event backbone/);
    // same database reached through different spelling (case, default port, credentials)
    expect(() => resolveReadApiConfig({ READ_API_DATABASE_URL: l4, EVENT_BACKBONE_DATABASE_URL: "postgres://x:y@DB-HOST/read_api" })).toThrow(/DISTINCT/);
    for (const other of ["PROGRESS_DATABASE_URL", "ANALYTICS_DATABASE_URL", "DATABASE_URL", "GAME_DATABASE_URL"]) {
      expect(() => resolveReadApiConfig({ READ_API_DATABASE_URL: l4, EVENT_BACKBONE_DATABASE_URL: bb, [other]: l4 }), other).toThrow(/must not resolve to the same logical database/);
    }
    // a different database elsewhere is fine
    expect(() => resolveReadApiConfig({ READ_API_DATABASE_URL: l4, EVENT_BACKBONE_DATABASE_URL: bb, PROGRESS_DATABASE_URL: "postgres://u:p@db-host:5432/progress" })).not.toThrow();
  });

  it("a missing variable in resolveReadApiConfig fails closed (never a silent default)", () => {
    expect(() => resolveReadApiConfig({ EVENT_BACKBONE_DATABASE_URL: bb })).toThrow(/READ_API_DATABASE_URL/);
    expect(() => resolveReadApiConfig({ READ_API_DATABASE_URL: l4 })).toThrow(/EVENT_BACKBONE_DATABASE_URL/);
  });
});

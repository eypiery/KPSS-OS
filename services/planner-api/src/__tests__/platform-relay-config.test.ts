/**
 * @fileoverview W8-T — the platform relay configuration and its governance allowance (WAVE8_EXECUTION_BRIEF §3.2, §4
 * W8-T; mirrors W7-T `services/progress-api/src/__tests__/platform-relay-config.test.ts`). The bite cases run
 * `checkCoreRuntimeBoundaries` on a temporary fixture root that holds
 * `services/planner-api/src/events/platform-relay-config.ts` plus the case's other file; assertions look only at the
 * fixture files' violations (findings of other checks on the sparse root are ignored).
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  PlatformRelayConfigError,
  isPlatformRelayEnabled,
  readPlatformRelayEnv,
  resolvePlatformRelayConfig,
} from "../events/platform-relay-config.js";
import { checkCoreRuntimeBoundaries, dbConnectionOwnership } from "../../../../scripts/check-core-runtime-boundaries";

const CONFIG_REL = "services/planner-api/src/events/platform-relay-config.ts";
const repoRoot = path.resolve(__dirname, "../../../..");
const PLANNER_URL = "postgres://u:p@127.0.0.1:5432/kpss_planner";
const NODE_BACKBONE_URL = "postgres://u:p@127.0.0.1:5432/kpss_event_backbone";
const PLATFORM_URL = "postgres://u:p@127.0.0.1:5432/kpss_platform_backbone";

describe("W8-T — platform relay configuration (off by default)", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("is disabled when the flag is unset, empty or false — and then reads no URL at all", () => {
    for (const enabled of [undefined, "", "  ", "false"]) {
      // a garbage URL proves the URL is never even looked at while disabled
      expect(resolvePlatformRelayConfig(PLANNER_URL, NODE_BACKBONE_URL, { enabled, platformBackboneDatabaseUrl: "::nope::" })).toEqual({
        enabled: false,
      });
    }
  });

  it("refuses any flag value other than true / false (a typo never silently flips the relay)", () => {
    for (const enabled of ["1", "TRUE", "yes", "on", "enabled", "True"]) {
      expect(() => isPlatformRelayEnabled(enabled), enabled).toThrow(PlatformRelayConfigError);
    }
    expect(isPlatformRelayEnabled("true")).toBe(true);
    expect(isPlatformRelayEnabled(" true ")).toBe(true);
  });

  it("enabled: the platform backbone URL is required, must be postgres(ql) and must name a distinct database", () => {
    const resolve = (url: string | undefined) =>
      resolvePlatformRelayConfig(PLANNER_URL, NODE_BACKBONE_URL, { enabled: "true", platformBackboneDatabaseUrl: url });
    const failure = (url: string | undefined): PlatformRelayConfigError => {
      try {
        resolve(url);
      } catch (err) {
        return err as PlatformRelayConfigError;
      }
      throw new Error(`expected ${String(url)} to be refused`);
    };
    expect(failure(undefined)).toMatchObject({ variable: "PLATFORM_EVENT_BACKBONE_DATABASE_URL", reason: "MISSING" });
    expect(failure("   ")).toMatchObject({ reason: "MISSING" });
    expect(failure("not a url")).toMatchObject({ reason: "MALFORMED" });
    expect(failure("mysql://u:p@127.0.0.1/kpss_platform_backbone")).toMatchObject({ reason: "MALFORMED" });
    expect(failure("postgres://u:p@127.0.0.1:5432")).toMatchObject({ reason: "MALFORMED" });
    expect(failure("postgres://other:secret@10.0.0.1:6543/KPSS_PLANNER")).toMatchObject({ reason: "MALFORMED" });
    expect(failure("postgresql://u:p@127.0.0.1/kpss_event_backbone")).toMatchObject({ reason: "MALFORMED" });
    // the message names the variable, never the value
    expect(failure("postgres://other:secret@10.0.0.1:6543/kpss_planner").message).not.toContain("secret");

    expect(resolve(` ${PLATFORM_URL} `)).toEqual({ enabled: true, platformBackboneDatabaseUrl: PLATFORM_URL });
    expect(resolve("postgresql://u:p@localhost/kpss_platform_backbone").enabled).toBe(true);
  });

  it("reads exactly its two variables from process.env (and nothing when they are absent)", () => {
    vi.stubEnv("PLANNER_PLATFORM_RELAY_ENABLED", "true");
    vi.stubEnv("PLATFORM_EVENT_BACKBONE_DATABASE_URL", PLATFORM_URL);
    expect(readPlatformRelayEnv()).toEqual({ enabled: "true", platformBackboneDatabaseUrl: PLATFORM_URL });
    expect(resolvePlatformRelayConfig(PLANNER_URL, NODE_BACKBONE_URL)).toEqual({ enabled: true, platformBackboneDatabaseUrl: PLATFORM_URL });
    vi.unstubAllEnvs();
    vi.stubEnv("PLANNER_PLATFORM_RELAY_ENABLED", "");
    expect(resolvePlatformRelayConfig(PLANNER_URL, NODE_BACKBONE_URL)).toEqual({ enabled: false });
  });

  it("the config file is the ONLY planner-api runtime file naming either variable", () => {
    const srcDir = path.join(repoRoot, "services/planner-api/src");
    const walk = (dir: string): string[] =>
      fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
        const full = path.join(dir, e.name);
        if (e.isDirectory()) return e.name === "__tests__" ? [] : walk(full);
        return e.name.endsWith(".ts") && !e.name.endsWith(".test.ts") ? [full] : [];
      });
    const naming = walk(srcDir)
      .filter((f) => /PLATFORM_EVENT_BACKBONE_DATABASE_URL|PLANNER_PLATFORM_RELAY_ENABLED/.test(fs.readFileSync(f, "utf8")))
      .map((f) => path.relative(repoRoot, f).replace(/\\/g, "/"));
    expect(naming).toEqual([CONFIG_REL]);
  });
});

describe("W8-T — governance: the platform-event-backbone allowance and the check-2 carve-out", () => {
  const CONFIG_CONTENT =
    "export const read = () => ({ enabled: process.env.PLANNER_PLATFORM_RELAY_ENABLED, url: process.env.PLATFORM_EVENT_BACKBONE_DATABASE_URL });\n";
  const roots: string[] = [];
  afterEach(() => {
    for (const r of roots.splice(0)) fs.rmSync(r, { recursive: true, force: true });
  });

  function fixture(files: Record<string, string>) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "kpss-w8t-gov-"));
    roots.push(root);
    for (const [rel, content] of Object.entries(files)) {
      fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
      fs.writeFileSync(path.join(root, rel), content, "utf8");
    }
    const result = checkCoreRuntimeBoundaries(root);
    const fixtureFiles = new Set(Object.keys(files));
    return result.unexpectedViolations.filter((v) => fixtureFiles.has(v.file));
  }

  it("the allowance names the exact config file (never a planner-api directory prefix)", () => {
    const owner = dbConnectionOwnership.find((entry) => entry.ownerKey === "platform-event-backbone");
    expect(owner?.allowedPathPrefixes).toContain(CONFIG_REL);
    expect(owner?.allowedPathPrefixes.filter((p) => p.startsWith("services/planner-api/"))).toEqual([CONFIG_REL]);
  });

  it("(1) the config file alone yields no violation", () => {
    expect(fixture({ [CONFIG_REL]: CONFIG_CONTENT })).toEqual([]);
  });

  it("(2) a second planner-api file naming the backbone URL yields ENV_FALLBACK (check 2) AND CROSS_CONTEXT_DB_ENV (check 6)", () => {
    const other = "services/planner-api/src/events/other.ts";
    const found = fixture({ [CONFIG_REL]: CONFIG_CONTENT, [other]: "export const u = process.env.PLATFORM_EVENT_BACKBONE_DATABASE_URL;\n" });
    expect(found.filter((v) => v.file === CONFIG_REL)).toEqual([]);
    expect(found.filter((v) => v.file === other).map((v) => v.category).sort()).toEqual(["CROSS_CONTEXT_DB_ENV", "ENV_FALLBACK"]);
  });

  it("(3) the carve-out covers that one variable only: the config file naming another service DB URL is ENV_FALLBACK", () => {
    const found = fixture({
      [CONFIG_REL]: `${CONFIG_CONTENT}export const a = process.env.ANALYTICS_DATABASE_URL;\n`,
    });
    expect(found.filter((v) => v.category === "ENV_FALLBACK").map((v) => v.file)).toEqual([CONFIG_REL]);
    expect(found.find((v) => v.category === "ENV_FALLBACK")?.detail).toContain("ANALYTICS_DATABASE_URL");
    expect(found.find((v) => v.category === "ENV_FALLBACK")?.detail).not.toContain("PLATFORM_EVENT_BACKBONE_DATABASE_URL");
  });

  it("bite: with the allowance removed, the config file itself fails both checks", () => {
    const owner = dbConnectionOwnership.find((entry) => entry.ownerKey === "platform-event-backbone")!;
    const index = owner.allowedPathPrefixes.indexOf(CONFIG_REL);
    expect(index).toBeGreaterThanOrEqual(0);
    owner.allowedPathPrefixes.splice(index, 1);
    try {
      const found = fixture({ [CONFIG_REL]: CONFIG_CONTENT });
      expect(found.map((v) => v.category).sort()).toEqual(["CROSS_CONTEXT_DB_ENV", "ENV_FALLBACK"]);
    } finally {
      owner.allowedPathPrefixes.splice(index, 0, CONFIG_REL);
    }
    expect(owner.allowedPathPrefixes).toContain(CONFIG_REL);
  });
});

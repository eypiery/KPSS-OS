/**
 * W13-C1 (`WAVE13_EXECUTION_BRIEF.md` §4 W13-C1) — Unit tests (1–6) for the auth-census
 * tooling (`scripts/w13/auth-census.ts` and `auth-census-rules.ts`) using synthetic baselines only.
 */

import path from "node:path";
import { describe, expect, it } from "vitest";
import { runAuthCensus, runAuthCensusWithBaseline } from "../../scripts/w13/auth-census";
import {
  compareAuthCensusAgainstBaseline,
  type AuthCensusBaseline,
} from "../../scripts/w13/auth-census-rules";

const FIXTURE_ROOT = path.resolve(__dirname, "w13-auth-census");

describe("W13-C1 auth-census tooling (synthetic baselines)", () => {
  it("1. fails LIT_USER_ID on a planted fixture with x-user-id and names the file and rule", () => {
    const emptyBaseline: AuthCensusBaseline = { version: 1, entries: [] };
    const { comparison } = runAuthCensusWithBaseline(
      path.join(FIXTURE_ROOT, "planted-user-id"),
      emptyBaseline,
    );

    expect(comparison.ok).toBe(false);
    expect(comparison.violations).toHaveLength(1);
    expect(comparison.violations[0]).toMatchObject({
      code: "NEW_AUTH_SURFACE",
      rule: "LIT_USER_ID",
      file: "services/fake-api/src/caller.ts",
    });
    expect(comparison.violations[0].message).toContain("LIT_USER_ID");
    expect(comparison.violations[0].message).toContain("services/fake-api/src/caller.ts");
  });

  it("2. fails SYM_SERVICE_AUTH on a helper caller with zero string literals", () => {
    const emptyBaseline: AuthCensusBaseline = { version: 1, entries: [] };
    const { census, comparison } = runAuthCensusWithBaseline(
      path.join(FIXTURE_ROOT, "helper-no-literal"),
      emptyBaseline,
    );

    expect(census.rules.LIT_SERVICE_AUTH).toEqual([]);
    expect(census.rules.SYM_SERVICE_AUTH).toEqual([
      { file: "src/lib/caller.ts", count: 2 },
    ]);
    expect(comparison.ok).toBe(false);
    expect(comparison.violations[0]).toMatchObject({
      code: "NEW_AUTH_SURFACE",
      rule: "SYM_SERVICE_AUTH",
      file: "src/lib/caller.ts",
    });
  });

  it("3. ignores comment-only x-service-auth, x-user-id, and service_role mentions", () => {
    const census = runAuthCensus(path.join(FIXTURE_ROOT, "comment-only"));

    expect(census.rules.LIT_SERVICE_AUTH).toEqual([]);
    expect(census.rules.LIT_SERVICE_ROLE).toEqual([]);
    expect(census.rules.LIT_USER_ID).toEqual([]);
    expect(census.rules.SYM_SERVICE_AUTH).toEqual([]);
  });

  it("4. fails when count grows, passes and prints SHRINK <rule> <file> when a file is removed, and never rewrites the baseline", () => {
    const dir = path.join(FIXTURE_ROOT, "shrink-and-grow");

    // 4a: baseline expects count=1 on a.ts, but census finds count=1; raising count in synthetic baseline check
    const lowerBaseline: AuthCensusBaseline = {
      version: 1,
      entries: [
        {
          rule: "LIT_SERVICE_AUTH",
          file: "services/fake-api/src/a.ts",
          count: 0,
          reason: "synthetic smaller count",
          m27Row: "R-03",
          class: "FIXTURE",
        },
      ],
    };
    const grown = runAuthCensusWithBaseline(dir, lowerBaseline);
    expect(grown.comparison.ok).toBe(false);
    expect(grown.comparison.violations[0]).toMatchObject({
      code: "AUTH_SURFACE_GREW",
      rule: "LIT_SERVICE_AUTH",
      file: "services/fake-api/src/a.ts",
    });

    // 4b: baseline contains a removed file b.ts alongside a.ts -> passes and prints SHRINK
    const shrinkBaseline: AuthCensusBaseline = {
      version: 1,
      entries: [
        {
          rule: "LIT_SERVICE_AUTH",
          file: "services/fake-api/src/a.ts",
          count: 1,
          reason: "present fixture",
          m27Row: "R-03",
          class: "FIXTURE",
        },
        {
          rule: "LIT_SERVICE_AUTH",
          file: "services/fake-api/src/removed.ts",
          count: 1,
          reason: "removed fixture",
          m27Row: "R-03",
          class: "FIXTURE",
        },
      ],
    };
    const baselineSnapshot = JSON.stringify(shrinkBaseline);
    const shrinkLogs: string[] = [];
    const shrunk = runAuthCensusWithBaseline(dir, shrinkBaseline, (line) => shrinkLogs.push(line));

    expect(shrunk.comparison.ok).toBe(true);
    expect(shrinkLogs).toEqual(["SHRINK LIT_SERVICE_AUTH services/fake-api/src/removed.ts"]);
    expect(JSON.stringify(shrinkBaseline)).toBe(baselineSnapshot);
  });

  it("5. excludes files under dist/, __tests__/, and scripts/w13/", () => {
    const census = runAuthCensus(path.join(FIXTURE_ROOT, "exclusions"));

    expect(census.rules.LIT_SERVICE_AUTH).toEqual([]);
    expect(census.rules.LIT_SERVICE_ROLE).toEqual([]);
    expect(census.rules.LIT_USER_ID).toEqual([]);
    expect(census.rules.SYM_SERVICE_AUTH).toEqual([]);

    // Also verify compareAuthCensusAgainstBaseline stays green on empty baseline
    const res = compareAuthCensusAgainstBaseline(census, { version: 1, entries: [] });
    expect(res.ok).toBe(true);
  });

  it("6. produces byte-identical JSON across two runs", () => {
    const root = path.join(FIXTURE_ROOT, "helper-no-literal");
    const run1 = JSON.stringify(runAuthCensus(root), null, 2);
    const run2 = JSON.stringify(runAuthCensus(root), null, 2);
    expect(run1).toBe(run2);
  });
});

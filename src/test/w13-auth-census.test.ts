/**
 * W13-CG (`WAVE13_EXECUTION_BRIEF.md` §4 W13-CG) — Real auth-census baseline ratchet tests.
 *
 * Tests 1, 5, 6, 7 (synthetic tests 2–4 live in `src/test/w13-auth-census-tooling.test.ts`):
 *   - Test 1: current repo auth census is a subset of `scripts/w13/auth-census.baseline.json`
 *   - Test 5: every baseline entry has a non-empty reason, a valid WAVE13_RETIREMENT_PLAN.md m27Row, and a valid class
 *   - Test 6: pins the CG HEAD per-rule file counts in the test title
 *   - Test 7: `LIT_USER_ID` (`x-user-id`) has zero RUNTIME entries (`owner-http.ts` is REDACTION_LIST)
 */

import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  DEFAULT_REPO_ROOT,
  runAuthCensusWithBaseline,
} from "../../scripts/w13/auth-census";
import {
  AUTH_CENSUS_RULES,
  validateAuthCensusBaseline,
  type AuthCensusBaseline,
} from "../../scripts/w13/auth-census-rules";
import {
  DEFAULT_RETIREMENT_PLAN_PATH,
  parsePlanPreconditions,
} from "../../scripts/w13/revocation-checklist";

const BASELINE_PATH = path.resolve(
  DEFAULT_REPO_ROOT,
  "scripts/w13/auth-census.baseline.json",
);

function loadBaseline(): AuthCensusBaseline {
  return JSON.parse(fs.readFileSync(BASELINE_PATH, "utf-8")) as AuthCensusBaseline;
}

describe("W13-CG auth-census baseline ratchet", () => {
  it("1. enforces current repo census is a subset of auth-census.baseline.json with zero unapproved additions", () => {
    const baseline = loadBaseline();
    const { comparison } = runAuthCensusWithBaseline(DEFAULT_REPO_ROOT, baseline);

    expect(comparison.violations).toEqual([]);
    expect(comparison.ok).toBe(true);
  });

  it("5. validates every baseline entry has a non-empty reason, an m27Row in WAVE13_RETIREMENT_PLAN.md, and a valid class", () => {
    const baseline = loadBaseline();
    const planMarkdown = fs.readFileSync(DEFAULT_RETIREMENT_PLAN_PATH, "utf-8");
    const planRows = parsePlanPreconditions(planMarkdown);
    const validM27RowIds = new Set(planRows.map((row) => row.id));

    expect(validM27RowIds.size).toBeGreaterThanOrEqual(33);
    expect(validateAuthCensusBaseline(baseline, validM27RowIds)).toEqual([]);
  });

  it("6. pins CG baseline counts (LIT_SERVICE_AUTH=4, LIT_SERVICE_ROLE=6, LIT_USER_ID=1, SYM_SERVICE_AUTH=41)", () => {
    const baseline = loadBaseline();
    const { census } = runAuthCensusWithBaseline(DEFAULT_REPO_ROOT, baseline);

    const baselineCounts = Object.fromEntries(
      AUTH_CENSUS_RULES.map((rule) => [
        rule,
        baseline.entries.filter((entry) => entry.rule === rule).length,
      ]),
    );

    expect(baselineCounts).toEqual({
      LIT_SERVICE_AUTH: 4,
      LIT_SERVICE_ROLE: 6,
      LIT_USER_ID: 1,
      SYM_SERVICE_AUTH: 41,
    });

    expect(census.summary.LIT_SERVICE_AUTH).toBe(4);
    expect(census.summary.LIT_SERVICE_ROLE).toBe(6);
    expect(census.summary.LIT_USER_ID).toBe(1);
    expect(census.summary.SYM_SERVICE_AUTH).toBe(41);
    // RPT_USERID_DELEGATION is report-only (never ratcheted)
    expect(Array.isArray(census.report.RPT_USERID_DELEGATION)).toBe(true);
  });

  it("7. asserts x-user-id (LIT_USER_ID) has zero RUNTIME entries and owner-http.ts is REDACTION_LIST", () => {
    const baseline = loadBaseline();
    const userIdEntries = baseline.entries.filter(
      (entry) => entry.rule === "LIT_USER_ID",
    );

    expect(userIdEntries.some((entry) => entry.class === "RUNTIME")).toBe(false);
    expect(userIdEntries).toEqual([
      expect.objectContaining({
        rule: "LIT_USER_ID",
        file: "services/ai-api/src/sources/owner-http.ts",
        class: "REDACTION_LIST",
      }),
    ]);
  });
});

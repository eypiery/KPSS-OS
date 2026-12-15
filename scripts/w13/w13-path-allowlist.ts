/**
 * W13-CG (`WAVE13_EXECUTION_BRIEF.md` §3.2, §3.5, §4 W13-CG check (b)) — Wave 13 path allowlist & destructive-scope rules.
 *
 * Holds the exact §3.5 file ownership table plus the §3.2 shared registry / docs files
 * that Wave 13 slices are permitted to touch, and defines the forbidden destructive-scope
 * path families (`DESTRUCTIVE_SCOPE`) vs non-allowlisted paths (`SCOPE_OUTSIDE_ALLOWLIST`).
 */

export const W13_SLICE_OWNERSHIP = {
  "W13-P": ["docs/architecture/WAVE13_RETIREMENT_PLAN.md"],
  "W13-DK": [
    "src/test/w13-support/w13-live-pg.ts",
    "scripts/w13/drop-plan.ts",
    "scripts/w13/drop-plan-render.ts",
    "scripts/w13/identity-map-archive.ts",
    "scripts/w13/revocation-checklist.ts",
    "scripts/w13/scratch-guard.ts",
    "src/test/w13-dry-run-tools.test.ts",
    "src/test/w13-dry-run-tools.live-pg.test.ts",
    "src/test/w13-ke-fact-jsonb-probe.live-pg.test.ts",
  ],
  "W13-C1": [
    "scripts/w13/auth-census.ts",
    "scripts/w13/auth-census-rules.ts",
    "scripts/w13/legacy-import-edges.ts",
    "scripts/w13/legacy-import-edges.baseline.json",
    "src/test/w13-auth-census-tooling.test.ts",
    "src/test/w13-legacy-import-edges.test.ts",
  ],
  "W13-J1": [
    "services/analytics-api/src/events/analytics-outbox-writer.ts",
    "services/analytics-api/src/events/postgres-event-backbone.ts",
    "services/analytics-api/src/__tests__/w13-jsonb-shape.live-pg.test.ts",
    "services/analytics-api/src/__tests__/support/w13-live-pg.ts",
  ],
  "W13-J2": [
    "services/planner-api/src/events/planner-outbox-writer.ts",
    "services/planner-api/src/events/postgres-event-backbone.ts",
    "services/planner-api/src/__tests__/w13-jsonb-shape.live-pg.test.ts",
    "services/planner-api/src/__tests__/support/w13-live-pg.ts",
  ],
  "W13-J3": [
    "services/exams-api/src/events/exams-outbox-writer.ts",
    "services/exams-api/src/events/postgres-event-backbone.ts",
    "services/exams-api/src/__tests__/w13-jsonb-shape.live-pg.test.ts",
    "services/exams-api/src/__tests__/support/w13-live-pg.ts",
  ],
  "W13-RA": [
    "scripts/check-core-runtime-boundaries.ts",
    "src/test/architecture-boundaries.test.ts",
    "package.json",
    "src/test/w13-db-connection-audit.test.ts",
    "services/content-api/package.json",
    "src/test/w13-start-script-paths.test.ts",
    "src/test/w5-ke-shadow-e2e.test.ts",
    "src/test/w5-ke-shadow-e2e/required-mode.ts",
    "src/test/w13-ke-e2e-required-mode.test.ts",
  ],
  "W13-K-fix": [
    "src/application/ke-authoring-facts.ts",
    "src/application/ke-authoring-relay.ts",
  ],
  "W13-CG": [
    "scripts/w13/auth-census.baseline.json",
    "src/test/w13-auth-census.test.ts",
    "scripts/w13/collect-evidence.ts",
    "scripts/w13/retirement-readiness-gate.ts",
    "scripts/w13/w13-path-allowlist.ts",
    "src/test/w13-retirement-readiness-gate.test.ts",
    "src/test/w13-retirement-invariants.test.ts",
  ],
  "W13-O": [
    "docs/architecture/WAVE13_CLOSURE.md",
    "docs/architecture/MIGRATION_ROADMAP.md",
    "docs/architecture/DEFERRED_EXTERNAL_GATES.md",
    "docs/architecture/CROSS_WAVE_SCHEDULE.md",
    "docs/architecture/WAVE13_EXECUTION_BRIEF.md",
  ],
} as const;

export const W13_ALLOWED_EXACT_PATHS: readonly string[] = [
  ...new Set(Object.values(W13_SLICE_OWNERSHIP).flat()),
].sort();

export const W13_ALLOWED_EXACT_PATH_SET: ReadonlySet<string> = new Set(W13_ALLOWED_EXACT_PATHS);

/** Fixture directory prefix owned by W13-C1 (§3.5: `src/test/w13-auth-census/**`). */
export const W13_ALLOWED_PATH_PREFIXES = ["src/test/w13-auth-census/"] as const;

export function normalizeAllowlistPath(filePath: string): string {
  return filePath.replace(/\\/g, "/").replace(/^\.\/+/, "");
}

export function isAllowedW13Path(filePath: string): boolean {
  const norm = normalizeAllowlistPath(filePath);
  if (W13_ALLOWED_EXACT_PATH_SET.has(norm)) {
    return true;
  }
  return W13_ALLOWED_PATH_PREFIXES.some((prefix) => norm.startsWith(prefix));
}

/**
 * Returns a destructive-scope reason if `filePath` touches a forbidden W13 target:
 *   - any migration directory or runner (D-W13-1)
 *   - `vercel.json`
 *   - `.env*`
 *   - the contract registry (`contracts/**`, `packages/contracts/**`)
 *   - the Spring registry (`services/spring-platform/**`, `services/read-api/src/__tests__/scope-fence.test.ts`)
 *
 * Returns `null` otherwise.
 */
export function classifyDestructiveScope(filePath: string): string | null {
  const norm = normalizeAllowlistPath(filePath);
  const base = norm.split("/").pop() ?? norm;

  if (
    norm.startsWith("src/db/migrations/") ||
    norm === "src/db/migrations" ||
    /^services\/[^/]+\/db\/migrations(\/|$)/.test(norm) ||
    /^services\/[^/]+\/src\/db\/migrate\.ts$/.test(norm) ||
    norm === "scripts/migrate-service-db.ts" ||
    norm === "scripts/migrate-test-db.ts" ||
    /^services\/spring-platform\/.*\/db\/migration(\/|$)/.test(norm) ||
    /\/migrations?\//i.test(norm)
  ) {
    return "touches a migration directory or runner";
  }

  if (norm === "vercel.json") {
    return "touches vercel.json";
  }

  if (base === ".env" || base.startsWith(".env.")) {
    return "touches .env* configuration";
  }

  if (norm.startsWith("contracts/") || norm.startsWith("packages/contracts/")) {
    return "touches the contract registry";
  }

  if (
    norm.startsWith("services/spring-platform/") ||
    norm === "services/read-api/src/__tests__/scope-fence.test.ts"
  ) {
    return "touches the Spring registry";
  }

  return null;
}

import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

/**
 * DAILY-METRICS-NONCRON-CUTOVER-A — static guard.
 *
 * Asserts that ALL active non-cron runtime consumers contain NO direct Core
 * `daily_metrics` reads/writes and no active `resnapshotDay` calls.
 * `src/application/cron.ts` (owned by a parallel workstream) and known
 * narrow compatibility files (`src/lib/temporary-daily-metrics-compat.ts`,
 * `src/application/legacy-resnapshot-inputs.ts`, `src/lib/import-resnapshot-inputs.ts`,
 * `src/application/daily-metrics.ts`) remain narrow compatibility shims for
 * the cron path and are governed by `src/test/architecture-boundaries.test.ts` (owned separately).
 */
describe("daily_metrics — non-cron boundary (DAILY-METRICS-NONCRON-CUTOVER-A)", () => {
  const rootDir = path.resolve(__dirname, "../../..");

  const illegalPatterns = [
    /import\s*(?:type\s*)?\{[^}]*\bdailyMetrics\b[^}]*\}\s*from\s+["'][^"']*\/db\/schema/,
    /\.from\(\s*dailyMetrics\s*\)/,
    /\.insert\(\s*dailyMetrics\s*\)/,
    /\.update\(\s*dailyMetrics\s*\)/,
    /\.delete\(\s*dailyMetrics\s*\)/,
    /\bFROM\s+daily_metrics\b/i,
    /\bJOIN\s+daily_metrics\b/i,
    /\bINSERT\s+INTO\s+daily_metrics\b/i,
    /\bUPDATE\s+daily_metrics\b/i,
    /\bDELETE\s+FROM\s+daily_metrics\b/i,
    /\bresnapshotDay\s*\(/,
  ];

  const explicitlyAuditedFiles = [
    "src/app/(app)/dashboard-data.ts",
    "src/app/(app)/layout.tsx",
    "src/app/(app)/koc/data.ts",
    "src/app/(app)/analiz/rapor/data.ts",
    "src/app/(app)/analiz/rapor/hafta/[isoHafta]/data.ts",
    "src/actions/study-sessions.ts",
    "src/actions/data-export.ts",
    "src/actions/data-import.ts",
    "src/actions/social/posts.ts",
    "src/application/cron.ts",
    "src/application/data-export.ts",
    "src/application/data-import.ts",
    "src/components/dashboard/disiplin-halkasi.tsx",
    "src/lib/derived-daily-metrics.ts",
  ];

  for (const relPath of explicitlyAuditedFiles) {
    it(`${relPath} contains no Core daily_metrics read/write and no active resnapshotDay call`, () => {
      const fullPath = path.join(rootDir, relPath);
      expect(fs.existsSync(fullPath), `Expected file to exist: ${relPath}`).toBe(true);

      const content = fs.readFileSync(fullPath, "utf-8");
      for (const pattern of illegalPatterns) {
        const matches = content.match(pattern);
        expect(
          matches,
          `File ${relPath} contains a forbidden non-cron daily_metrics pattern matching ${pattern}`,
        ).toBeNull();
      }
    });
  }

  it("src/application/daily-metrics.ts exposes computeDailyMetricsSnapshot as the shared pure formula", () => {
    const fullPath = path.join(rootDir, "src/application/daily-metrics.ts");
    const content = fs.readFileSync(fullPath, "utf-8");
    expect(content).toMatch(/export async function computeDailyMetricsSnapshot/);
  });
});

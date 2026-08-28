import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const repoRoot = process.cwd();

function read(relativePath: string): string {
  return readFileSync(join(repoRoot, relativePath), "utf8");
}

const nonCronRuntimeFiles = [
  "src/app/(app)/dashboard-data.ts",
  "src/app/(app)/layout.tsx",
  "src/app/(app)/analiz/rapor/data.ts",
  "src/app/(app)/analiz/rapor/hafta/[isoHafta]/data.ts",
  "src/actions/study-sessions.ts",
  "src/actions/data-export.ts",
  "src/actions/data-import.ts",
];

describe("daily_metrics non-cron boundary", () => {
  it("keeps non-cron runtime readers off the Core daily_metrics table", () => {
    for (const file of nonCronRuntimeFiles) {
      const source = read(file);

      expect(source, file).not.toMatch(/\bfrom\s+daily_metrics\b/i);
      expect(source, file).not.toMatch(/\bdaily_metrics\s+where\b/i);
      expect(source, file).not.toMatch(/\.from\(dailyMetrics\)/);
    }
  });

  it("keeps study-session mutations from writing Core daily_metrics", () => {
    const source = read("src/actions/study-sessions.ts");

    expect(source).not.toMatch(/resnapshotDay/);
    expect(source).not.toMatch(/insert\(dailyMetrics\)/);
  });

  it("accepts the legacy backup dailyMetrics slice without importing it as canonical state", () => {
    const source = read("src/actions/data-import.ts");

    expect(source).toMatch(/dailyMetrics:\s*z\.array/);
    expect(source).not.toMatch(/dailyMetrics,\s*\n\s*examSubjectResults/);
    expect(source).not.toMatch(/insert\(dailyMetrics\)/);
  });
});

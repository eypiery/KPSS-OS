import { describe, it, expect } from "vitest";
import path from "node:path";
import fs from "node:fs";
import os from "node:os";
import {
  checkCoreRuntimeBoundaries,
  closedDomainTables,
  allowedResidualTables,
  allowedLegacyFiles,
} from "../../scripts/check-core-runtime-boundaries";

describe("Core Runtime Boundary Checker Script (scripts/check-core-runtime-boundaries.ts)", () => {
  const rootDir = path.resolve(__dirname, "../..");

  it("should run successfully against the repository and find zero violations", () => {
    const result = checkCoreRuntimeBoundaries(rootDir);

    if (!result.passed) {
      console.error("Violations found:", result.violations);
    }

    expect(result.passed).toBe(true);
    expect(result.violations).toHaveLength(0);
    expect(result.totalFilesScanned).toBeGreaterThan(50);
  });

  it("should include all 7 required closed domains in closedDomainTables", () => {
    const domainKeys = Object.keys(closedDomainTables);
    expect(domainKeys).toContain("planner");
    expect(domainKeys).toContain("settings");
    expect(domainKeys).toContain("progress");
    expect(domainKeys).toContain("exams");
    expect(domainKeys).toContain("insights");
    expect(domainKeys).toContain("social");
    expect(domainKeys).toContain("ai");
  });

  it("should accurately list all closed domain SQL tables", () => {
    const allSqlTables = Object.values(closedDomainTables).flatMap((d) =>
      d.tables.map((t) => t.sql)
    );

    // Planner
    expect(allSqlTables).toContain("program_days");
    expect(allSqlTables).toContain("tasks");

    // Settings
    expect(allSqlTables).toContain("settings");

    // Progress
    expect(allSqlTables).toContain("study_sessions");
    expect(allSqlTables).toContain("wrong_answers");
    expect(allSqlTables).toContain("sr_items");
    expect(allSqlTables).toContain("sr_reviews");
    expect(allSqlTables).toContain("user_topic_progress");

    // Exams
    expect(allSqlTables).toContain("exams");
    expect(allSqlTables).toContain("exam_subject_results");
    expect(allSqlTables).toContain("exam_topic_results");

    // Insights
    expect(allSqlTables).toContain("insights");

    // Social
    expect(allSqlTables).toContain("social_profiles");
    expect(allSqlTables).toContain("social_follows");
    expect(allSqlTables).toContain("social_blocks");
    expect(allSqlTables).toContain("social_posts");
    expect(allSqlTables).toContain("social_post_likes");
    expect(allSqlTables).toContain("social_post_bookmarks");
    expect(allSqlTables).toContain("social_post_comments");
    expect(allSqlTables).toContain("social_notifications");
    expect(allSqlTables).toContain("social_reports");
    expect(allSqlTables).toContain("social_mentions");

    // AI
    expect(allSqlTables).toContain("ai_coach_threads");
    expect(allSqlTables).toContain("ai_coach_messages");
    expect(allSqlTables).toContain("ai_coach_usage");
    expect(allSqlTables).toContain("ai_coach_rate_limits");
  });

  it("should keep daily_metrics clearly flagged as removable in allowedResidualTables", () => {
    expect(allowedResidualTables["daily_metrics"]).toBeDefined();
    expect(allowedResidualTables["daily_metrics"].removable).toBe(true);
  });

  it("should NOT include any closed domain table in allowedResidualTables", () => {
    const allSqlTables = Object.values(closedDomainTables).flatMap((d) =>
      d.tables.map((t) => t.sql)
    );

    for (const sqlTable of allSqlTables) {
      expect(
        allowedResidualTables[sqlTable],
        `Closed table '${sqlTable}' must not be in allowedResidualTables`
      ).toBeUndefined();
    }
  });

  it("should detect a synthetic boundary violation if a file imports a closed table", () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "kpss-bound-test-"));
    try {
      const libDir = path.join(tempDir, "src/lib");
      fs.mkdirSync(libDir, { recursive: true });
      fs.writeFileSync(
        path.join(libDir, "illegal-test.ts"),
        `import { programDays } from "@/db/schema";\nexport const x = 1;\n`,
        "utf-8"
      );

      const result = checkCoreRuntimeBoundaries(tempDir);
      expect(result.passed).toBe(false);
      const violation = result.violations.find((v) => v.file.includes("illegal-test.ts"));
      expect(violation).toBeDefined();
      expect(violation?.category).toBe("SCHEMA_IMPORT");
    } finally {
      if (fs.existsSync(tempDir)) {
        fs.rmSync(tempDir, { recursive: true, force: true });
      }
    }
  });

  it("should detect a synthetic raw SQL boundary violation", () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "kpss-bound-sql-"));
    try {
      const libDir = path.join(tempDir, "src/lib");
      fs.mkdirSync(libDir, { recursive: true });
      fs.writeFileSync(
        path.join(libDir, "illegal-sql.ts"),
        `export function query() { return "SELECT * FROM program_days WHERE id = 1"; }\n`,
        "utf-8"
      );

      const result = checkCoreRuntimeBoundaries(tempDir);
      expect(result.passed).toBe(false);
      const violation = result.violations.find((v) => v.file.includes("illegal-sql.ts"));
      expect(violation).toBeDefined();
      expect(violation?.category).toBe("RAW_SQL");
    } finally {
      if (fs.existsSync(tempDir)) {
        fs.rmSync(tempDir, { recursive: true, force: true });
      }
    }
  });

  it("should detect a synthetic client secret leak in a client component", () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "kpss-bound-client-"));
    try {
      const compDir = path.join(tempDir, "src/components");
      fs.mkdirSync(compDir, { recursive: true });
      fs.writeFileSync(
        path.join(compDir, "illegal-client.tsx"),
        `"use client";\nimport { plannerServiceClient } from "@/lib/api-edge/planner-client";\nexport function C() { return null; }\n`,
        "utf-8"
      );

      const result = checkCoreRuntimeBoundaries(tempDir);
      expect(result.passed).toBe(false);
      const violation = result.violations.find((v) => v.file.includes("illegal-client.tsx"));
      expect(violation).toBeDefined();
      expect(violation?.category).toBe("CLIENT_SECRET_LEAK");
    } finally {
      if (fs.existsSync(tempDir)) {
        fs.rmSync(tempDir, { recursive: true, force: true });
      }
    }
  });
});

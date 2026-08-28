import { describe, it, expect } from "vitest";
import path from "node:path";
import fs from "node:fs";
import os from "node:os";
import {
  checkCoreRuntimeBoundaries,
  domainDefinitions,
  residualCoreTables,
  allowedLegacyFiles,
} from "../../scripts/check-core-runtime-boundaries";

describe("Core Runtime Boundary Checker Script (scripts/check-core-runtime-boundaries.ts)", () => {
  const rootDir = path.resolve(__dirname, "../..");

  it("should run successfully against the repository and find zero unexpected violations", () => {
    const result = checkCoreRuntimeBoundaries(rootDir);

    if (result.unexpectedViolations.length > 0) {
      console.error("Unexpected violations found:", result.unexpectedViolations);
    }

    expect(result.passed).toBe(true);
    expect(result.unexpectedViolations).toHaveLength(0);
    expect(result.totalFilesScanned).toBeGreaterThan(50);
  });

  it("should correctly classify sealed domains (Planner, Settings, Insights, Social)", () => {
    expect(domainDefinitions.planner.status).toBe("SEALED");
    expect(domainDefinitions.settings.status).toBe("SEALED");
    expect(domainDefinitions.insights.status).toBe("SEALED");
    expect(domainDefinitions.social.status).toBe("SEALED");
  });

  it("should honestly identify PARTIAL_RESIDUAL_GAP for Exams and Progress", () => {
    expect(domainDefinitions.exams.status).toBe("PARTIAL_RESIDUAL_GAP");
    expect(domainDefinitions.exams.knownActiveCoreFiles).toEqual([
      "src/application/data-export.ts",
      "src/application/data-import.ts",
      "src/app/(app)/dashboard-data.ts",
      "src/app/(app)/analiz/rapor/data.ts",
      "src/application/ai/context.ts",
      "src/application/cron.ts",
    ]);

    expect(domainDefinitions.progress.status).toBe("PARTIAL_RESIDUAL_GAP");
    expect(domainDefinitions.progress.knownActiveCoreFiles).toEqual([
      "src/application/workbook.ts",
      "src/application/wrong-answer-photo.ts",
    ]);
  });

  it("should honestly identify AI persistence as ACTIVE_CORE_RESIDENT", () => {
    expect(domainDefinitions.ai.status).toBe("ACTIVE_CORE_RESIDENT");
  });

  it("should keep daily_metrics clearly flagged as removable in residualCoreTables", () => {
    expect(residualCoreTables["daily_metrics"]).toBeDefined();
    expect(residualCoreTables["daily_metrics"].removable).toBe(true);
    expect(residualCoreTables["daily_metrics"].classification).toBe("ACTIVE_RESIDUAL");
  });

  it("should categorize workbook_cards and ai_coach_* as FUTURE_EXTRACTION_CANDIDATE in residualCoreTables", () => {
    expect(residualCoreTables["workbook_cards"].classification).toBe("FUTURE_EXTRACTION_CANDIDATE");
    expect(residualCoreTables["ai_coach_threads"].classification).toBe("FUTURE_EXTRACTION_CANDIDATE");
  });

  it("should detect a synthetic boundary violation if a file in a sealed domain imports a closed table", () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "kpss-bound-test-"));
    try {
      const libDir = path.join(tempDir, "src/lib");
      fs.mkdirSync(libDir, { recursive: true });
      fs.writeFileSync(
        path.join(libDir, "illegal-planner-test.ts"),
        `import { programDays } from "@/db/schema";\nexport const x = 1;\n`,
        "utf-8"
      );

      const result = checkCoreRuntimeBoundaries(tempDir);
      expect(result.passed).toBe(false);
      const violation = result.unexpectedViolations.find((v) => v.file.includes("illegal-planner-test.ts"));
      expect(violation).toBeDefined();
      expect(violation?.category).toBe("SCHEMA_IMPORT");
      expect(violation?.domain).toBe("planner");
    } finally {
      if (fs.existsSync(tempDir)) {
        fs.rmSync(tempDir, { recursive: true, force: true });
      }
    }
  });

  it("should detect a synthetic raw SQL boundary violation in a sealed domain", () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "kpss-bound-sql-"));
    try {
      const libDir = path.join(tempDir, "src/lib");
      fs.mkdirSync(libDir, { recursive: true });
      fs.writeFileSync(
        path.join(libDir, "illegal-settings-sql.ts"),
        `export function query() { return "SELECT * FROM settings WHERE id = 1"; }\n`,
        "utf-8"
      );

      const result = checkCoreRuntimeBoundaries(tempDir);
      expect(result.passed).toBe(false);
      const violation = result.unexpectedViolations.find((v) => v.file.includes("illegal-settings-sql.ts"));
      expect(violation).toBeDefined();
      expect(violation?.category).toBe("RAW_SQL");
      expect(violation?.domain).toBe("settings");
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
      const violation = result.unexpectedViolations.find((v) => v.file.includes("illegal-client.tsx"));
      expect(violation).toBeDefined();
      expect(violation?.category).toBe("CLIENT_SECRET_LEAK");
    } finally {
      if (fs.existsSync(tempDir)) {
        fs.rmSync(tempDir, { recursive: true, force: true });
      }
    }
  });
});

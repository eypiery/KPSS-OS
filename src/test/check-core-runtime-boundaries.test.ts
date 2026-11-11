import { describe, it, expect } from "vitest";
import path from "node:path";
import fs from "node:fs";
import os from "node:os";
import {
  checkCoreRuntimeBoundaries,
  domainDefinitions,
  residualCoreTables,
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
  }, 120_000); // a whole-repo scan; the 30s default is too tight under a fully parallel suite on Windows

  it("should correctly classify sealed domains (Planner, Settings, Insights, Social, Exams, Progress, AI)", () => {
    expect(domainDefinitions.planner.status).toBe("SEALED");
    expect(domainDefinitions.settings.status).toBe("SEALED");
    expect(domainDefinitions.insights.status).toBe("SEALED");
    expect(domainDefinitions.social.status).toBe("SEALED");
    expect(domainDefinitions.exams.status).toBe("SEALED");
    expect(domainDefinitions.progress.status).toBe("SEALED");
    expect(domainDefinitions.progress.knownActiveCoreFiles).toEqual([]);
    expect(domainDefinitions.ai.status).toBe("SEALED");
    expect(domainDefinitions.ai.knownActiveCoreFiles).toEqual([]);
  });

  it("should keep daily_metrics clearly flagged as removable in residualCoreTables", () => {
    expect(residualCoreTables["daily_metrics"]).toBeDefined();
    expect(residualCoreTables["daily_metrics"].removable).toBe(true);
    expect(residualCoreTables["daily_metrics"].classification).toBe("LEGACY_PHYSICAL_COMPATIBILITY");
  });

  it("should categorize workbook_cards as FUTURE_EXTRACTION_CANDIDATE in residualCoreTables", () => {
    expect(residualCoreTables["workbook_cards"].classification).toBe("FUTURE_EXTRACTION_CANDIDATE");
  });

  it("should detect a synthetic boundary violation if a file in a sealed domain imports a closed table", () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "kpss-bound-test-"));
    try {
      const libDir = path.join(tempDir, "src/lib");
      fs.mkdirSync(libDir, { recursive: true });
      fs.writeFileSync(
        path.join(libDir, "illegal-planner-test.ts"),
        `import { programDays } from "@/db/schema/legacy";\nexport const x = 1;\n`,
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

  it("W4-O/W4-P: the Read API edge client and its configuration never reach a client component", () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "kpss-bound-read-api-client-"));
    try {
      const compDir = path.join(tempDir, "src/components");
      fs.mkdirSync(compDir, { recursive: true });
      fs.writeFileSync(
        path.join(compDir, "illegal-read-api-import.tsx"),
        `"use client";\nimport { readApiServiceClient } from "@/lib/api-edge/read-api-client";\nexport function C() { return null; }\n`,
        "utf-8"
      );
      fs.writeFileSync(
        path.join(compDir, "illegal-read-api-env.tsx"),
        `"use client";\nexport const secret = process.env.READ_API_SERVICE_SECRET;\nexport const url = process.env.READ_API_BASE_URL;\n`,
        "utf-8"
      );
      fs.writeFileSync(
        path.join(compDir, "illegal-read-api-host.tsx"),
        `"use client";\nexport const host = "http://read-api:3010";\n`,
        "utf-8"
      );

      const result = checkCoreRuntimeBoundaries(tempDir);
      expect(result.passed).toBe(false);
      for (const file of ["illegal-read-api-import.tsx", "illegal-read-api-env.tsx", "illegal-read-api-host.tsx"]) {
        const violation = result.unexpectedViolations.find((v) => v.file.includes(file));
        expect(violation, file).toBeDefined();
        expect(violation?.category, file).toBe("CLIENT_SECRET_LEAK");
      }
    } finally {
      if (fs.existsSync(tempDir)) {
        fs.rmSync(tempDir, { recursive: true, force: true });
      }
    }
  });

  it("W4-R: the causal-highwater module and its signing secret never reach a client component", () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "kpss-bound-causal-highwater-"));
    try {
      const compDir = path.join(tempDir, "src/components");
      fs.mkdirSync(compDir, { recursive: true });
      fs.writeFileSync(
        path.join(compDir, "illegal-causal-import.tsx"),
        `"use client";
import { readCausalHighwater } from "@/lib/causal-highwater";
export function C() { return null; }
`,
        "utf-8"
      );
      fs.writeFileSync(
        path.join(compDir, "illegal-causal-secret.tsx"),
        `"use client";
export const secret = process.env.CAUSAL_HIGHWATER_SECRET;
`,
        "utf-8"
      );

      const result = checkCoreRuntimeBoundaries(tempDir);
      expect(result.passed).toBe(false);
      for (const file of ["illegal-causal-import.tsx", "illegal-causal-secret.tsx"]) {
        const violation = result.unexpectedViolations.find((v) => v.file.includes(file));
        expect(violation, file).toBeDefined();
        expect(violation?.category, file).toBe("CLIENT_SECRET_LEAK");
      }
    } finally {
      if (fs.existsSync(tempDir)) {
        fs.rmSync(tempDir, { recursive: true, force: true });
      }
    }
  });

  it("hard-fails direct service-auth headers and single-secret route guards", () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "kpss-bound-service-auth-"));
    try {
      const primitiveDir = path.join(tempDir, "packages/service-core/src");
      const routeDir = path.join(tempDir, "services/example-api/src/routes");
      fs.mkdirSync(primitiveDir, { recursive: true });
      fs.mkdirSync(routeDir, { recursive: true });
      fs.writeFileSync(path.join(primitiveDir, "service-auth.ts"), "export {};\n", "utf-8");
      fs.writeFileSync(
        path.join(routeDir, "internal.ts"),
        [
          'export const headers = { "x-service-auth": "unsafe" };',
          "export function route(ctx: unknown, serviceSecret: string) {",
          "  return requireServiceAuth(ctx, serviceSecret);",
          "}",
        ].join("\n"),
        "utf-8",
      );

      const result = checkCoreRuntimeBoundaries(tempDir);
      expect(result.passed).toBe(false);
      expect(result.unexpectedViolations).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ category: "SERVICE_AUTH_DIRECT_HEADER" }),
          expect.objectContaining({ category: "SERVICE_AUTH_LEGACY_GUARD" }),
        ]),
      );
    } finally {
      if (fs.existsSync(tempDir)) {
        fs.rmSync(tempDir, { recursive: true, force: true });
      }
    }
  });
});

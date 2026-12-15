/**
 * W13-RA (`WAVE13_EXECUTION_BRIEF.md` §2 D-W13-15, §3.1 item 10, §4 W13-RA) —
 * Tests for the injected-env `auditDbConnectionAccess` detector and `node-event-backbone` ownership.
 */

import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  auditDbConnectionAccess,
  dbConnectionOwnership,
  findInjectedDbEnvReads,
  getDbAuditFiles,
} from "../../scripts/check-core-runtime-boundaries";

const REPO_ROOT = path.resolve(__dirname, "../..");

describe("W13-RA: DB connection audit injected-env detector", () => {
  it("1. detects each injected-env form in a fixture string with the exact identifier", () => {
    const file = "services/analytics-api/src/fixture.ts";

    expect(
      auditDbConnectionAccess(file, "export const a = env.PROGRESS_DATABASE_URL;"),
    ).toEqual([
      expect.objectContaining({
        category: "CROSS_CONTEXT_DB_ENV",
        owner: "progress",
        identifier: "PROGRESS_DATABASE_URL",
      }),
    ]);

    expect(
      auditDbConnectionAccess(file, "export const b = deps.env.PLANNER_DATABASE_URL;"),
    ).toEqual([
      expect.objectContaining({
        category: "CROSS_CONTEXT_DB_ENV",
        owner: "planner",
        identifier: "PLANNER_DATABASE_URL",
      }),
    ]);

    expect(
      auditDbConnectionAccess(file, "export const c = configEnv.EXAMS_DATABASE_URL;"),
    ).toEqual([
      expect.objectContaining({
        category: "CROSS_CONTEXT_DB_ENV",
        owner: "exams",
        identifier: "EXAMS_DATABASE_URL",
      }),
    ]);

    expect(
      auditDbConnectionAccess(file, 'export const d = env["SETTINGS_DATABASE_URL"];'),
    ).toEqual([
      expect.objectContaining({
        category: "CROSS_CONTEXT_DB_ENV",
        owner: "settings",
        identifier: "SETTINGS_DATABASE_URL",
      }),
    ]);

    expect(
      auditDbConnectionAccess(
        file,
        "const { SOCIAL_DATABASE_URL } = env;\nexport const e = SOCIAL_DATABASE_URL;",
      ),
    ).toEqual([
      expect.objectContaining({
        category: "CROSS_CONTEXT_DB_ENV",
        owner: "social",
        identifier: "SOCIAL_DATABASE_URL",
      }),
    ]);

    expect(
      auditDbConnectionAccess(
        file,
        "const { GAME_DATABASE_URL: gameUrl } = deps.env;\nexport const f = gameUrl;",
      ),
    ).toEqual([
      expect.objectContaining({
        category: "CROSS_CONTEXT_DB_ENV",
        owner: "game",
        identifier: "GAME_DATABASE_URL",
      }),
    ]);

    expect(
      auditDbConnectionAccess(
        file,
        "let aiUrl: string | undefined;\n({ AI_DATABASE_URL: aiUrl } = configEnv);\nexport const g = aiUrl;",
      ),
    ).toEqual([
      expect.objectContaining({
        category: "CROSS_CONTEXT_DB_ENV",
        owner: "ai",
        identifier: "AI_DATABASE_URL",
      }),
    ]);
  });

  it("2. ignores comments and string-only mentions", () => {
    const file = "services/analytics-api/src/fixture-comments.ts";
    const source = `
      // env.PROGRESS_DATABASE_URL
      /* deps.env["PLANNER_DATABASE_URL"] and const { EXAMS_DATABASE_URL } = configEnv */
      export const docText = "env.PROGRESS_DATABASE_URL";
      export function isForeign(name: string) {
        return name === "PROGRESS_DATABASE_URL" || name === "EVENT_BACKBONE_DATABASE_URL";
      }
      export const dynamicLookup = (env: Record<string, string | undefined>, k: string) => env[k];
    `;

    expect(auditDbConnectionAccess(file, source)).toEqual([]);
    expect(findInjectedDbEnvReads(file, source)).toEqual([]);
  });

  it("3. across every getDbAuditFiles file at HEAD, reports exactly the Gate 0 item 10 injected-env hits and zero violations", () => {
    const files = getDbAuditFiles(REPO_ROOT);
    expect(files.length).toBeGreaterThan(0);

    const allViolations = [];
    const allInjectedHits = [];

    for (const filePath of files) {
      const relPath = path.relative(REPO_ROOT, filePath).replace(/\\/g, "/");
      const content = fs.readFileSync(filePath, "utf-8");
      allViolations.push(...auditDbConnectionAccess(relPath, content));
      allInjectedHits.push(...findInjectedDbEnvReads(relPath, content));
    }

    expect(allViolations).toEqual([]);

    const sortedHits = allInjectedHits
      .map((hit) => ({
        file: hit.file,
        line: hit.line,
        identifier: hit.identifier,
        owner: hit.owner,
      }))
      .sort(
        (a, b) =>
          a.file.localeCompare(b.file) ||
          a.line - b.line ||
          a.identifier.localeCompare(b.identifier),
      );

    expect(sortedHits).toEqual([
      {
        file: "services/analytics-api/src/events/relay-config.ts",
        line: 62,
        identifier: "EVENT_BACKBONE_DATABASE_URL",
        owner: "node-event-backbone",
      },
      {
        file: "services/exams-api/src/events/relay-config.ts",
        line: 62,
        identifier: "EVENT_BACKBONE_DATABASE_URL",
        owner: "node-event-backbone",
      },
      {
        file: "services/planner-api/src/events/relay-config.ts",
        line: 62,
        identifier: "EVENT_BACKBONE_DATABASE_URL",
        owner: "node-event-backbone",
      },
      {
        file: "services/progress-api/src/events/relay-config.ts",
        line: 63,
        identifier: "EVENT_BACKBONE_DATABASE_URL",
        owner: "node-event-backbone",
      },
      {
        file: "services/read-api/src/config.ts",
        line: 78,
        identifier: "READ_API_DATABASE_URL",
        owner: "read-api",
      },
      {
        file: "services/read-api/src/config.ts",
        line: 90,
        identifier: "EVENT_BACKBONE_DATABASE_URL",
        owner: "node-event-backbone",
      },
      {
        file: "services/social-api/src/cli/moderator.ts",
        line: 136,
        identifier: "SOCIAL_DATABASE_URL",
        owner: "social",
      },
      {
        file: "src/db/pg-client.ts",
        line: 12,
        identifier: "DATABASE_URL",
        owner: "core",
      },
      {
        file: "src/db/pg-client.ts",
        line: 23,
        identifier: "DATABASE_READ_URL",
        owner: "core",
      },
      {
        file: "src/db/pg-client.ts",
        line: 24,
        identifier: "DATABASE_READ_URL",
        owner: "core",
      },
      {
        file: "src/db/pg-client.ts",
        line: 24,
        identifier: "DATABASE_URL",
        owner: "core",
      },
    ]);
  }, 120_000);

  it("4. removing the D-W13-15 entry in a test copy of dbConnectionOwnership makes the 5 backbone reads UNKNOWN_DB_ENV", () => {
    const ownershipWithoutBackbone = dbConnectionOwnership.filter(
      (entry) => entry.ownerKey !== "node-event-backbone",
    );
    expect(ownershipWithoutBackbone).toHaveLength(dbConnectionOwnership.length - 1);

    const backboneFiles = [
      "services/analytics-api/src/events/relay-config.ts",
      "services/exams-api/src/events/relay-config.ts",
      "services/planner-api/src/events/relay-config.ts",
      "services/progress-api/src/events/relay-config.ts",
      "services/read-api/src/config.ts",
    ];

    for (const relPath of backboneFiles) {
      const content = fs.readFileSync(path.join(REPO_ROOT, relPath), "utf-8");
      const violations = auditDbConnectionAccess(relPath, content, ownershipWithoutBackbone);
      expect(violations, relPath).toEqual([
        expect.objectContaining({
          file: relPath,
          category: "UNKNOWN_DB_ENV",
          owner: "unknown",
          identifier: "EVENT_BACKBONE_DATABASE_URL",
        }),
      ]);
    }
  });

  it("5. fixture where services/analytics-api/src/x.ts reads env.PROGRESS_DATABASE_URL yields one CROSS_CONTEXT_DB_ENV", () => {
    const violations = auditDbConnectionAccess(
      "services/analytics-api/src/x.ts",
      "export function readForeign(env: Record<string, string | undefined>) { return env.PROGRESS_DATABASE_URL; }",
    );

    expect(violations).toEqual([
      expect.objectContaining({
        file: "services/analytics-api/src/x.ts",
        category: "CROSS_CONTEXT_DB_ENV",
        owner: "progress",
        identifier: "PROGRESS_DATABASE_URL",
      }),
    ]);
  });

  it("6. fixture where services/exams-api/src/routes/x.ts reads env.EVENT_BACKBONE_DATABASE_URL yields one CROSS_CONTEXT_DB_ENV", () => {
    const violations = auditDbConnectionAccess(
      "services/exams-api/src/routes/x.ts",
      "export function readBackbone(env: Record<string, string | undefined>) { return env.EVENT_BACKBONE_DATABASE_URL; }",
    );

    expect(violations).toEqual([
      expect.objectContaining({
        file: "services/exams-api/src/routes/x.ts",
        category: "CROSS_CONTEXT_DB_ENV",
        owner: "node-event-backbone",
        identifier: "EVENT_BACKBONE_DATABASE_URL",
      }),
    ]);
  });
});

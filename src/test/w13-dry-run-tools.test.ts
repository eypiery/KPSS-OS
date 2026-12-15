/**
 * W13-DK (`WAVE13_EXECUTION_BRIEF.md` §4 W13-DK) — Unit tests (1–5) for the non-destructive
 * dry-run retirement tooling under `scripts/w13/`.
 */

import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
import { describe, expect, it, vi } from "vitest";
import { allServiceDbUrls, dbConnectionOwnership } from "../../scripts/check-core-runtime-boundaries";
import {
  extractCalleeRegistrySlotsFromSource,
  generateRevocationChecklist,
  RegistryShapeError,
} from "../../scripts/w13/revocation-checklist";
import { guardAndExecute } from "../../scripts/w13/scratch-guard";

const REPO_ROOT = path.resolve(__dirname, "../..");
const SCRIPTS_W13_DIR = path.join(REPO_ROOT, "scripts/w13");

function getW13ScriptFiles(): string[] {
  if (!fs.existsSync(SCRIPTS_W13_DIR)) return [];
  return fs
    .readdirSync(SCRIPTS_W13_DIR, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith(".ts"))
    .map((entry) => entry.name)
    .sort();
}

describe("W13-DK dry-run retirement tools (unit)", () => {
  it("1. scratch-guard rejects db.example.com, 10.0.0.5, and w13x_foo with exit 2 and zero connection attempts", async () => {
    const rejectedUrls = [
      "postgres://postgres:postgres@db.example.com:5432/w13_scratch_1",
      "postgres://postgres:postgres@10.0.0.5:5432/w13_scratch_1",
      "postgres://postgres:postgres@127.0.0.1:5432/w13x_foo",
    ];

    for (const url of rejectedUrls) {
      const clientSpy = vi.fn();
      const result = await guardAndExecute(
        {
          adminUrl: url,
          clientFactory: clientSpy as never,
        },
        async () => "should-not-run",
      );

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.exitCode).toBe(2);
      }
      expect(clientSpy).not.toHaveBeenCalled();
    }
  });

  it("2. static safety: no .unsafe(, destructive SQL strings only in drop-plan-render.ts, no DB imports in drop-plan-render.ts, no *DATABASE_URL identifiers", () => {
    const files = getW13ScriptFiles();
    expect(files.length).toBeGreaterThanOrEqual(5);

    const forbiddenSqlTokens = ["DROP ", "REVOKE ", "ALTER ", "TRUNCATE ", "DELETE FROM"];
    const forbiddenDbModules = new Set(["postgres", "pg", "drizzle-orm"]);

    for (const fileName of files) {
      const fullPath = path.join(SCRIPTS_W13_DIR, fileName);
      const text = fs.readFileSync(fullPath, "utf-8");

      expect(text, `${fileName} must not contain .unsafe(`).not.toContain(".unsafe(");

      const sourceFile = ts.createSourceFile(fileName, text, ts.ScriptTarget.Latest, true);

      // Check identifiers ending in DATABASE_URL
      function checkNode(node: ts.Node): void {
        if (ts.isIdentifier(node) && node.text.endsWith("DATABASE_URL")) {
          throw new Error(`${fileName} names forbidden DATABASE_URL identifier '${node.text}'`);
        }
        if (
          fileName !== "drop-plan-render.ts" &&
          (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node))
        ) {
          for (const token of forbiddenSqlTokens) {
            expect(node.text, `${fileName} must not contain '${token}' in a string`).not.toContain(token);
          }
        }
        if (fileName === "drop-plan-render.ts" && ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
          const mod = node.moduleSpecifier.text;
          expect(forbiddenDbModules.has(mod) || mod.startsWith("drizzle-orm/"), `drop-plan-render.ts must not import ${mod}`).toBe(false);
        }
        ts.forEachChild(node, checkNode);
      }

      checkNode(sourceFile);
    }
  });

  it("3. revocation-checklist lists every allServiceDbUrls and dbConnectionOwnership env var once and every calleeRegistrySlots row (>= 8), failing exit 5 on renamed const", () => {
    const checklist = generateRevocationChecklist();
    const expectedEnvVars = new Set<string>([
      ...allServiceDbUrls,
      ...dbConnectionOwnership.flatMap((owner) => owner.envVars),
    ]);

    const section1 = checklist.split("## 2.")[0] ?? checklist;
    for (const envVar of expectedEnvVars) {
      const matches = section1.match(new RegExp(`\\b${envVar}\\b`, "g")) ?? [];
      expect(matches, `envVar ${envVar} should appear exactly once in Section 1`).toHaveLength(1);
    }

    const boundaryText = fs.readFileSync(path.join(REPO_ROOT, "scripts/check-core-runtime-boundaries.ts"), "utf-8");
    const slots = extractCalleeRegistrySlotsFromSource(boundaryText);
    expect(slots.length).toBeGreaterThanOrEqual(8);
    for (const slot of slots) {
      expect(checklist).toContain(slot.path);
      expect(checklist).toContain(slot.envVar);
    }

    const renamedSource = boundaryText.replace("const calleeRegistrySlots =", "const renamedCalleeSlots =");
    try {
      extractCalleeRegistrySlotsFromSource(renamedSource);
      throw new Error("Expected RegistryShapeError");
    } catch (err) {
      expect(err).toBeInstanceOf(RegistryShapeError);
      expect((err as RegistryShapeError).exitCode).toBe(5);
      expect((err as RegistryShapeError).code).toBe("REGISTRY_SHAPE");
    }
  });

  it("4. revocation-checklist never echoes live PROGRESS_DATABASE_URL secret values", () => {
    const prev = process.env.PROGRESS_DATABASE_URL;
    process.env.PROGRESS_DATABASE_URL = "postgres://u:SECRET@h/d";
    try {
      const checklist = generateRevocationChecklist();
      expect(checklist).not.toContain("SECRET");
      expect(checklist).not.toContain("postgres://u:SECRET@h/d");
    } finally {
      if (prev === undefined) delete process.env.PROGRESS_DATABASE_URL;
      else process.env.PROGRESS_DATABASE_URL = prev;
    }
  });

  it("5. revocation-checklist produces byte-identical output across two runs", () => {
    const first = generateRevocationChecklist();
    const second = generateRevocationChecklist();
    expect(first).toBe(second);
  });
});

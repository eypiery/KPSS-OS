/**
 * W8-L (WAVE8_EXECUTION_BRIEF §4 "W8-L", D-W8-7) — the Planner caller inventory, by static scan.
 *
 * The cron and the BFF are CALLERS of planner-api, never writers (C1, C9); at cutover they are re-pointed
 * (`W8-EXT-CRON-MOVE`, `W8-EXT-CUTOVER`). This file pins today's call surface so a new caller or a new system call
 * cannot appear unnoticed before then:
 *   - the exact set of `plannerServiceClient.system*` methods the nightly cron (`src/application/cron.ts`) calls, and a
 *     lower bound on its call sites;
 *   - the exact set of production modules that import `src/lib/api-edge/planner-client.ts`, and a lower bound on the
 *     test modules that do.
 * Read-only: it parses source text and imports nothing it scans.
 */

import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const CRON = "src/application/cron.ts";
const PLANNER_CLIENT = "src/lib/api-edge/planner-client";

const toRepo = (abs: string) => path.relative(REPO_ROOT, abs).split(path.sep).join("/");
const read = (rel: string) => readFileSync(path.join(REPO_ROOT, rel), "utf8");

function walk(dir: string, into: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "node_modules" || entry.name === ".next") continue;
      walk(full, into);
    } else if (/\.(ts|tsx)$/.test(entry.name)) {
      into.push(full);
    }
  }
  return into;
}

const isTestFile = (rel: string) => /(^|\/)__tests__\//.test(rel) || /\.test\.tsx?$/.test(rel) || rel.startsWith("src/test/");

/** Module specifiers of static imports, re-exports, dynamic imports and `vi.mock` calls. */
function specifiers(source: string): string[] {
  const out: string[] = [];
  const re = /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+|\bvi\.mock\(\s*)["']([^"']+)["']/g;
  for (let m = re.exec(source); m !== null; m = re.exec(source)) out.push(m[1]);
  return out;
}

function resolvesToPlannerClient(importer: string, spec: string): boolean {
  let target: string;
  if (spec.startsWith("@/")) target = `src/${spec.slice(2)}`;
  else if (spec.startsWith(".")) target = path.posix.normalize(path.posix.join(path.posix.dirname(importer), spec));
  else return false;
  return target.replace(/\.(ts|tsx|js)$/, "") === PLANNER_CLIENT;
}

function plannerClientImporters(): { production: string[]; tests: string[] } {
  const production: string[] = [];
  const tests: string[] = [];
  for (const abs of walk(path.join(REPO_ROOT, "src"))) {
    const rel = toRepo(abs);
    if (rel === `${PLANNER_CLIENT}.ts`) continue;
    if (!specifiers(readFileSync(abs, "utf8")).some((s) => resolvesToPlannerClient(rel, s))) continue;
    (isTestFile(rel) ? tests : production).push(rel);
  }
  return { production: production.sort(), tests: tests.sort() };
}

/** Every `plannerServiceClient.<member>` access in the cron (whitespace and line breaks around the dot allowed). */
function cronMemberAccesses(): string[] {
  const source = read(CRON);
  const out: string[] = [];
  const re = /\bplannerServiceClient\s*\.\s*([A-Za-z_$][\w$]*)/g;
  for (let m = re.exec(source); m !== null; m = re.exec(source)) out.push(m[1]);
  return out;
}

describe("W8-L planner call inventory — cron.ts", () => {
  it("calls exactly this set of plannerServiceClient.system* methods", () => {
    const methods = [...new Set(cronMemberAccesses())].sort();
    expect(methods).toEqual([
      "systemAppendTask",
      "systemCarryover",
      "systemGetCarryBlockedTasks",
      "systemGetPendingClosures",
      "systemGetProgramOverview",
      "systemGetRangeSummary",
      "systemGetToday",
      "systemSeal",
    ]);
  });

  it("every access is a system* call, with at least the ten known call sites", () => {
    const accesses = cronMemberAccesses();
    expect(accesses.every((m) => /^system[A-Z]/.test(m))).toBe(true);
    expect(accesses.length).toBeGreaterThanOrEqual(10);
    expect(accesses.filter((m) => m === "systemGetProgramOverview").length).toBeGreaterThanOrEqual(3);
  });

  it("each called method is defined on the planner client", () => {
    const client = read(`${PLANNER_CLIENT}.ts`);
    for (const m of new Set(cronMemberAccesses())) {
      expect(client, m).toMatch(new RegExp(`\\b${m}\\s*\\(`));
    }
  });

  it("imports the client through the one api-edge module", () => {
    expect(specifiers(read(CRON)).filter((s) => resolvesToPlannerClient(CRON, s))).toEqual(["@/lib/api-edge/planner-client"]);
  });
});

describe("W8-L planner call inventory — importers of planner-client.ts", () => {
  it("the production importers are exactly this set", () => {
    expect(plannerClientImporters().production).toEqual([
      "src/actions/exams.ts",
      "src/actions/program.ts",
      "src/actions/tasks.ts",
      "src/app/(app)/analiz/rapor/data.ts",
      "src/app/(app)/analiz/rapor/faz/[faz]/data.ts",
      "src/app/(app)/analiz/rapor/hafta/[isoHafta]/data.ts",
      "src/app/(app)/dashboard-data.ts",
      "src/app/(app)/gunluk/data.ts",
      "src/app/(app)/koc/data.ts",
      "src/app/(app)/layout.tsx",
      "src/app/(app)/program/data.ts",
      "src/application/ai/context.ts",
      "src/application/cron.ts",
      "src/application/data-export.ts",
      "src/application/data-import.ts",
      "src/lib/import-resnapshot-inputs.ts",
      "src/lib/provisioning-orchestration.ts",
      "src/lib/resnapshot-inputs.ts",
      "src/lib/temporary-progress-planner-reconcile.ts",
    ]);
  });

  it("test modules that import or mock it number at least the known ones", () => {
    // 12 at ce87bfd (cron / cutover / export-import integration suites, edge-lineage, W3-N7, W4-PQ, W4-R, …).
    expect(plannerClientImporters().tests.length).toBeGreaterThanOrEqual(12);
  });
});

/**
 * W13-DK (`WAVE13_EXECUTION_BRIEF.md` §4 W13-DK) — Pure credential-revocation checklist generator.
 *
 * - Imports `allServiceDbUrls` and `dbConnectionOwnership` from `../check-core-runtime-boundaries`.
 * - Reads `calleeRegistrySlots` by parsing `scripts/check-core-runtime-boundaries.ts` with the
 *   TypeScript compiler API (`const calleeRegistrySlots = [ ... ] as const`).
 * - Fails closed (exit 5 `REGISTRY_SHAPE`) on zero or >1 matches, or any non-literal tuple element.
 * - Reads precondition gate IDs from `docs/architecture/WAVE13_RETIREMENT_PLAN.md`.
 * - Pure: NEVER reads env var values, NEVER connects to a DB, deterministic output.
 */

import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
import { allServiceDbUrls, dbConnectionOwnership } from "../check-core-runtime-boundaries";

export const DEFAULT_BOUNDARY_SCRIPT_PATH = path.resolve(
  __dirname,
  "../check-core-runtime-boundaries.ts",
);
export const DEFAULT_RETIREMENT_PLAN_PATH = path.resolve(
  __dirname,
  "../../docs/architecture/WAVE13_RETIREMENT_PLAN.md",
);

export class RegistryShapeError extends Error {
  readonly exitCode = 5 as const;
  readonly code = "REGISTRY_SHAPE" as const;

  constructor(message: string) {
    super(`REGISTRY_SHAPE: ${message}`);
    this.name = "RegistryShapeError";
  }
}

export interface CalleeRegistrySlot {
  readonly path: string;
  readonly envVar: string;
}

export interface PlanContextPreconditions {
  readonly id: string;
  readonly target: string;
  readonly contexts: string;
  readonly preconditionGateIds: readonly string[];
}

function readStringLiteral(node: ts.Expression): string | null {
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
    return node.text;
  }
  return null;
}

/**
 * Extracts the unique `const calleeRegistrySlots = [ ... ] as const` declaration
 * using the TypeScript compiler API. Throws {@link RegistryShapeError} (exit 5) on
 * 0 matches, >1 matches, or any non-literal tuple element.
 */
export function extractCalleeRegistrySlotsFromSource(
  sourceText: string,
  fileName = "check-core-runtime-boundaries.ts",
): CalleeRegistrySlot[] {
  const sourceFile = ts.createSourceFile(fileName, sourceText, ts.ScriptTarget.Latest, true);
  const matches: ts.ArrayLiteralExpression[] = [];

  function visit(node: ts.Node): void {
    if (
      ts.isVariableDeclaration(node) &&
      ts.isIdentifier(node.name) &&
      node.name.text === "calleeRegistrySlots" &&
      node.parent &&
      ts.isVariableDeclarationList(node.parent) &&
      (node.parent.flags & ts.NodeFlags.Const) !== 0 &&
      node.initializer
    ) {
      let expr: ts.Expression = node.initializer;
      let isAsConst = false;
      if (ts.isAsExpression(expr) && ts.isTypeReferenceNode(expr.type) && ts.isIdentifier(expr.type.typeName) && expr.type.typeName.text === "const") {
        isAsConst = true;
        expr = expr.expression;
      }
      if (!isAsConst || !ts.isArrayLiteralExpression(expr)) {
        throw new RegistryShapeError("calleeRegistrySlots must be initialized with an `[ ... ] as const` array literal.");
      }
      matches.push(expr);
    }
    ts.forEachChild(node, visit);
  }

  visit(sourceFile);

  if (matches.length !== 1) {
    throw new RegistryShapeError(
      `Expected exactly 1 'const calleeRegistrySlots = [ ... ] as const' declaration, found ${matches.length}.`,
    );
  }

  const arrayLit = matches[0];
  const slots: CalleeRegistrySlot[] = [];

  for (const element of arrayLit.elements) {
    if (!ts.isArrayLiteralExpression(element) || element.elements.length !== 2) {
      throw new RegistryShapeError("Each calleeRegistrySlots entry must be a 2-element string tuple.");
    }
    const relPath = readStringLiteral(element.elements[0]);
    const envVar = readStringLiteral(element.elements[1]);
    if (relPath === null || envVar === null) {
      throw new RegistryShapeError("Each calleeRegistrySlots tuple element must be a string literal.");
    }
    slots.push({ path: relPath, envVar });
  }

  return slots;
}

/**
 * Parses precondition gate IDs (`W*-EXT-*`) from Section 1 of `WAVE13_RETIREMENT_PLAN.md`.
 */
export function parsePlanPreconditions(planMarkdown: string): PlanContextPreconditions[] {
  const rows: PlanContextPreconditions[] = [];
  for (const rawLine of planMarkdown.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line.startsWith("| `R-")) continue;
    const cells = line
      .split("|")
      .slice(1, -1)
      .map((cell) => cell.trim());
    if (cells.length < 10) continue;
    const id = cells[0].replace(/`/g, "");
    const target = cells[1];
    const contexts = cells[3];
    const gateCell = cells[4];
    const gateMatches = gateCell.match(/W[0-9]+-EXT-[A-Z0-9-]+/g) ?? [];
    rows.push({
      id,
      target,
      contexts,
      preconditionGateIds: [...new Set(gateMatches)].sort(),
    });
  }
  return rows;
}

export interface RevocationChecklistOptions {
  readonly boundarySourceText?: string;
  readonly boundaryScriptPath?: string;
  readonly planMarkdown?: string;
  readonly retirementPlanPath?: string;
}

export function generateRevocationChecklist(options: RevocationChecklistOptions = {}): string {
  const boundarySourceText =
    options.boundarySourceText ??
    fs.readFileSync(options.boundaryScriptPath ?? DEFAULT_BOUNDARY_SCRIPT_PATH, "utf-8");
  const planMarkdown =
    options.planMarkdown ??
    fs.readFileSync(options.retirementPlanPath ?? DEFAULT_RETIREMENT_PLAN_PATH, "utf-8");

  const slots = extractCalleeRegistrySlotsFromSource(boundarySourceText);
  const planRows = parsePlanPreconditions(planMarkdown);

  // Deduplicate env vars across dbConnectionOwnership and allServiceDbUrls so every env var appears exactly once.
  const seenEnvVars = new Set<string>();
  const ownersSorted = [...dbConnectionOwnership].sort((a, b) =>
    a.ownerKey < b.ownerKey ? -1 : a.ownerKey > b.ownerKey ? 1 : 0,
  );

  const credentialGateIds =
    planRows.find((r) => r.id === "R-02")?.preconditionGateIds ?? [
      "W13-EXT-CREDENTIAL-REVOCATION",
      "W13-EXT-PROD-BACKUP-BEFORE-RETIRE",
    ];
  const migrationCredGateIds =
    planRows.find((r) => r.id === "R-11")?.preconditionGateIds ?? [
      "W13-EXT-CREDENTIAL-REVOCATION",
      "W13-EXT-PREREQ-CUTOVERS",
    ];
  const serviceIdentityGateIds =
    planRows.find((r) => r.id === "R-03")?.preconditionGateIds ?? [
      "W13-EXT-WORKLOAD-IDENTITY-STAGE4",
    ];

  const lines: string[] = [
    "# Wave 13 — Credential Revocation Checklist (Dry-Run)",
    "",
    "> Generated by `scripts/w13/revocation-checklist.ts` (pure, non-destructive, zero secret values).",
    "> Precondition source: `docs/architecture/WAVE13_RETIREMENT_PLAN.md` (§M27 steps 2, 6, 7).",
    "",
    "## 1. Service & Context DB Connection Env Variables (Owned Registry)",
    "",
    `- Preconditions (R-02 old service write roles): ${credentialGateIds.join(", ")}`,
    `- Preconditions (R-11 migration credentials): ${migrationCredGateIds.join(", ")}`,
    "",
  ];

  for (const owner of ownersSorted) {
    const uniqueVars = [...owner.envVars].filter((v) => {
      if (seenEnvVars.has(v)) return false;
      seenEnvVars.add(v);
      return true;
    }).sort();
    lines.push(`### Context Owner: \`${owner.ownerKey}\` (${owner.label})`);
    lines.push(`- [ ] Revoke legacy DB write role (keep SELECT for read-only adapter window) — paths: ${owner.allowedPathPrefixes.join(", ")}`);
    for (const envVar of uniqueVars) {
      lines.push(`- [ ] \`${envVar}\``);
    }
    lines.push("");
  }

  const unownedUrls = [...allServiceDbUrls].filter((v) => !seenEnvVars.has(v)).sort();
  if (unownedUrls.length > 0) {
    lines.push("### Unowned Service DB Env Variables");
    for (const envVar of unownedUrls) {
      seenEnvVars.add(envVar);
      lines.push(`- [ ] \`${envVar}\``);
    }
    lines.push("");
  }

  lines.push("## 2. Stage-1 Callee Caller-Registry Slots (`calleeRegistrySlots`)");
  lines.push("");
  lines.push(`- Preconditions (R-03 shared-secret retirement): ${serviceIdentityGateIds.join(", ")}`);
  lines.push("");

  const sortedSlots = [...slots].sort((a, b) => (a.envVar < b.envVar ? -1 : a.envVar > b.envVar ? 1 : 0));
  for (const slot of sortedSlots) {
    lines.push(`- [ ] \`${slot.envVar}\` (\`${slot.path}\`)`);
  }
  lines.push("");

  lines.push("## 3. Retirement Plan Precondition Gate Matrix");
  lines.push("");
  for (const row of planRows) {
    const gates = row.preconditionGateIds.length > 0 ? row.preconditionGateIds.join(", ") : "LOCAL_DONE_IN_W13";
    lines.push(`- [ ] **${row.id}** — ${row.target}: ${gates}`);
  }
  lines.push("");

  return lines.join("\n");
}

function parseCliArgs(argv: readonly string[]): { outPath: string | undefined } {
  let outPath: string | undefined;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--out" && i + 1 < argv.length) {
      outPath = argv[i + 1];
      i += 1;
    } else if (arg.startsWith("--out=")) {
      outPath = arg.slice("--out=".length);
    }
  }
  return { outPath };
}

function main(): void {
  const cli = parseCliArgs(process.argv.slice(2));
  const markdown = generateRevocationChecklist();
  if (cli.outPath) {
    const resolved = path.resolve(cli.outPath);
    fs.mkdirSync(path.dirname(resolved), { recursive: true });
    fs.writeFileSync(resolved, markdown, "utf-8");
  } else {
    process.stdout.write(markdown);
  }
}

const isDirectEntry =
  typeof process.argv[1] === "string" &&
  path.resolve(process.argv[1]).replace(/\\/g, "/").endsWith("/scripts/w13/revocation-checklist.ts");

if (isDirectEntry) {
  try {
    main();
  } catch (err: unknown) {
    if (err instanceof RegistryShapeError) {
      process.stderr.write(`${err.message}\n`);
      process.exit(err.exitCode);
    }
    process.stderr.write(`${err instanceof Error ? err.message : String(err)}\n`);
    process.exit(1);
  }
}

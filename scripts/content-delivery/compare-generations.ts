/**
 * W6-A (WAVE6_EXECUTION_BRIEF §4 "W6-A") — diff two sealed generations per `(artifactKind, logicalKey)`.
 *
 * Thin CLI over `compareGenerationViews` (services/content-api/src/delivery/generation-store.ts): both generations are
 * loaded and FULLY verified first (`loadGeneration`), so a corrupt generation is an error, never a silent diff.
 *
 * Usage:
 *   npx tsx scripts/content-delivery/compare-generations.ts --root <generationsRoot> --from <seq> --to <seq>
 *       [--to-root <otherRoot>] [--known <known-differences.json>]
 *
 * `--known` names a JSON array of `{ artifactKind, logicalKey?, type?, reason }` rules (KnownGenerationDifference);
 * matched differences are reported under `known` and do not fail the run.
 * Output: one deterministic JSON report on stdout. Exit 0 = no unexpected difference, 1 = differences, 2 = usage /
 * integrity error.
 */

import { readFile } from "node:fs/promises";
import { loadGeneration } from "../../services/content-api/src/delivery/file-generation-store";
import { compareGenerationViews, type KnownGenerationDifference } from "../../services/content-api/src/delivery/generation-store";

function arg(argv: readonly string[], name: string): string | undefined {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : undefined;
}

function sequence(value: string | undefined, name: string): number {
  if (value === undefined || !/^\d{1,6}$/.test(value)) throw new Error(`${name} must be a generation sequence`);
  return Number(value);
}

async function main(argv: readonly string[]): Promise<number> {
  const root = arg(argv, "--root");
  if (!root) throw new Error("--root is required");
  const toRoot = arg(argv, "--to-root") ?? root;
  const from = await loadGeneration(root, sequence(arg(argv, "--from"), "--from"));
  const to = await loadGeneration(toRoot, sequence(arg(argv, "--to"), "--to"));
  const knownPath = arg(argv, "--known");
  const known = knownPath ? (JSON.parse(await readFile(knownPath, "utf8")) as KnownGenerationDifference[]) : [];
  if (!Array.isArray(known)) throw new Error("--known must name a JSON array");
  const report = compareGenerationViews(from, to, known);
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  return report.differences.length === 0 ? 0 : 1;
}

if (process.argv[1]?.replace(/\\/g, "/").endsWith("scripts/content-delivery/compare-generations.ts")) {
  main(process.argv.slice(2)).then(
    (code) => {
      process.exitCode = code;
    },
    (err: unknown) => {
      process.stderr.write(`compare-generations: ${err instanceof Error ? err.message : String(err)}\n`);
      process.exitCode = 2;
    },
  );
}

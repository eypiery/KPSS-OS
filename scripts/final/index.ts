/**
 * @fileoverview FP-EV — Final Phase Evidence Index & Verdict Gate Entrypoint
 * (`docs/architecture/FINAL_PHASE_BRIEF.md` §4 FP-EV, §5).
 *
 * Consumes all Final Phase lane reports via `collectEvidenceFromDisk()`, writes
 * `test-results/final/evidence-index.json` (and optionally
 * `docs/architecture/FINAL_PHASE_EVIDENCE_INDEX.md`), and enforces the §5
 * `DEV_READY(F)` verdict gate (including D-FP-1 Rule 3: stub-mode journeys
 * never satisfy E3 or turn `DEV_READY(F)` into `PASS_LOCAL`).
 *
 * D-FP-17 compliance:
 * - Zero identifiers, property names, or string literals ending in a DB URL env suffix.
 * - Zero auth-census header or role literals.
 */

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import {
  DEFAULT_INDEX_JSON_REL,
  DEFAULT_INDEX_MD_REL,
  DEV_READY_EXIT_IDS,
  EXIT_FAILED,
  EXIT_OK,
  EXIT_REFUSED,
  FP_J3_SPEC_FILES,
  FinalCollectEvidenceRefusedError,
  M37_CANONICAL_LAYERS,
  M44_CANONICAL_ITEMS,
  O36_CANONICAL_ROWS,
  REPO_ROOT,
  collectEvidenceFromDisk,
  computeRerunPlan,
  renderEvidenceIndexMarkdown,
  verifyJ3SpecCoverage,
  type DevReadyExitId,
  type EvidenceRow,
  type FinalEvidenceIndex,
  type IndexVerificationResult,
  type MatrixStatus,
} from "./collect-evidence";
import { CRITICAL_JOURNEYS } from "../../src/test/migration/e2e/journey-registry";

export type GateVerdict = "PASS" | "PARTIAL" | "BLOCKED" | "REFUSED";

export interface VerdictGateEvaluation {
  readonly gateVerdict: GateVerdict;
  readonly exitCode: number;
  readonly devReadyStatus: MatrixStatus;
  readonly oa1Open: boolean;
  readonly verified: boolean;
  readonly blockingReasons: readonly string[];
  readonly partialReasons: readonly string[];
  readonly summary: string;
}

const STRICT_EXIT_IDS: readonly DevReadyExitId[] = [
  "E1",
  "E3",
  "E4",
  "E5",
  "E6",
  "E8",
  "E9",
  "E10",
  "E11",
  "E12",
];

/**
 * Evaluates the §5 `DEV_READY(F)` verdict gate over a built `FinalEvidenceIndex`
 * and its structural/hash `IndexVerificationResult`.
 */
export function evaluateVerdictGate(
  index: FinalEvidenceIndex,
  verification: IndexVerificationResult,
  options?: { readonly requireDevReadyPass?: boolean },
): VerdictGateEvaluation {
  const exitById = new Map<string, EvidenceRow>(
    index.rows.filter((r) => r.category === "exit_item").map((r) => [r.refId, r]),
  );

  const blockingReasons: string[] = [];
  const partialReasons: string[] = [];

  if (!verification.ok) {
    for (const err of verification.errors) {
      blockingReasons.push(`verification: ${err}`);
    }
  }

  for (const id of DEV_READY_EXIT_IDS) {
    const row = exitById.get(id);
    if (!row) {
      blockingReasons.push(`${id}: missing exit row`);
      continue;
    }

    if (id === "E2" || id === "E7") {
      if (row.verdict === "BLOCKED" || row.verdict === "NOT_EXECUTED") {
        blockingReasons.push(`${id}: ${row.verdict} (${row.reason})`);
      } else if (row.verdict === "PARTIAL_LOCAL") {
        partialReasons.push(`${id}: PARTIAL_LOCAL (${row.reason})`);
      }
      continue;
    }

    if (id === "E3" && index.oa1Open) {
      partialReasons.push(
        "E3: BLOCKED (OA-1 hosted Supabase TEST project open; FP-J3 stub results never satisfy E3)",
      );
      continue;
    }

    if (row.verdict !== "PASS_LOCAL") {
      blockingReasons.push(`${id}: ${row.verdict} (${row.reason})`);
    }
  }

  let gateVerdict: GateVerdict;
  if (blockingReasons.length > 0) {
    gateVerdict = "BLOCKED";
  } else if (index.oa1Open || partialReasons.length > 0) {
    gateVerdict = "PARTIAL";
  } else if (
    STRICT_EXIT_IDS.every((id) => exitById.get(id)?.verdict === "PASS_LOCAL") &&
    index.devReadyStatus === "PASS_LOCAL"
  ) {
    gateVerdict = "PASS";
  } else {
    gateVerdict = "PARTIAL";
  }

  const requirePass = options?.requireDevReadyPass ?? false;
  let exitCode: number;
  if (gateVerdict === "BLOCKED") {
    exitCode = EXIT_FAILED;
  } else if (gateVerdict === "PARTIAL" && requirePass) {
    exitCode = EXIT_FAILED;
  } else {
    exitCode = EXIT_OK;
  }

  const summary =
    gateVerdict === "PASS"
      ? `DEV_READY(F) = PASS (commit=${index.evidenceCommit})`
      : gateVerdict === "PARTIAL"
        ? `DEV_READY(F) = PARTIAL (${partialReasons.join("; ") || index.devReadySummary})`
        : `DEV_READY(F) = BLOCKED (${blockingReasons.join("; ")})`;

  return {
    gateVerdict,
    exitCode,
    devReadyStatus: index.devReadyStatus,
    oa1Open: index.oa1Open,
    verified: verification.ok,
    blockingReasons,
    partialReasons,
    summary,
  };
}

function parseArgValue(argv: readonly string[], flag: string): string | undefined {
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === flag && i + 1 < argv.length) return argv[i + 1];
    if (argv[i]!.startsWith(`${flag}=`)) return argv[i]!.slice(flag.length + 1);
  }
  return undefined;
}

export function runEvidenceIndexCli(argv: readonly string[]): number {
  const args = new Set(argv);
  if (args.has("--plan")) {
    const plan = {
      m37Layers: M37_CANONICAL_LAYERS.length,
      m38Journeys: CRITICAL_JOURNEYS.length,
      o36Rows: O36_CANONICAL_ROWS.length,
      exitItems: DEV_READY_EXIT_IDS.length,
      m44Items: M44_CANONICAL_ITEMS.length,
      j3Specs: Object.keys(FP_J3_SPEC_FILES).length,
      j3Coverage: verifyJ3SpecCoverage(REPO_ROOT),
    };
    process.stdout.write(`${JSON.stringify(plan, null, 2)}\n`);
    return plan.j3Coverage.ok ? EXIT_OK : EXIT_FAILED;
  }

  const allowDirty = args.has("--allow-dirty");
  const jsonOnly = args.has("--json");
  const noWrite = args.has("--no-write");
  const writeMd = args.has("--write") || args.has("--write-md");
  const requirePass = args.has("--require-pass");
  const rerunSince = parseArgValue(argv, "--rerun-since");

  try {
    const { index, verification } = collectEvidenceFromDisk({
      requireCleanPorcelain: !allowDirty,
    });
    const gate = evaluateVerdictGate(index, verification, {
      requireDevReadyPass: requirePass,
    });

    if (!noWrite) {
      const jsonOut = path.join(REPO_ROOT, DEFAULT_INDEX_JSON_REL);
      fs.mkdirSync(path.dirname(jsonOut), { recursive: true });
      fs.writeFileSync(jsonOut, `${JSON.stringify({ ...index, gate }, null, 2)}\n`, "utf8");
    }

    if (writeMd && !noWrite) {
      const mdOut = path.join(REPO_ROOT, DEFAULT_INDEX_MD_REL);
      fs.mkdirSync(path.dirname(mdOut), { recursive: true });
      fs.writeFileSync(mdOut, renderEvidenceIndexMarkdown(index), "utf8");
    }

    const rerunPlan = rerunSince
      ? computeRerunPlan({
          evidenceCommit: rerunSince,
          fixCommit: index.evidenceCommit,
          changedFiles: execFileSync("git", ["diff", "--name-only", rerunSince, index.evidenceCommit], {
            cwd: REPO_ROOT,
            encoding: "utf8",
          })
            .split(/\r?\n/)
            .filter((l) => l.trim().length > 0),
          rows: index.rows,
        })
      : null;

    if (jsonOnly) {
      process.stdout.write(
        `${JSON.stringify({ index, verification, gate, ...(rerunPlan ? { rerunPlan } : {}) }, null, 2)}\n`,
      );
    } else {
      process.stdout.write(
        `[final:index] verdict=${gate.gateVerdict} devReady=${gate.devReadyStatus} ` +
          `commit=${index.evidenceCommit} rows=${index.rows.length} artifacts=${index.artifacts.length} verified=${gate.verified}\n`,
      );
      for (const reason of gate.partialReasons) {
        process.stdout.write(`  [partial] ${reason}\n`);
      }
      for (const reason of gate.blockingReasons) {
        process.stderr.write(`  [block] ${reason}\n`);
      }
    }

    return gate.exitCode;
  } catch (err) {
    if (err instanceof FinalCollectEvidenceRefusedError) {
      process.stderr.write(`[final:index] REFUSED: ${err.message}\n`);
      return EXIT_REFUSED;
    }
    process.stderr.write(
      `[final:index] ERROR: ${err instanceof Error ? err.message : String(err)}\n`,
    );
    return EXIT_FAILED;
  }
}

const isEntrypoint =
  typeof process !== "undefined" &&
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isEntrypoint) {
  process.exitCode = runEvidenceIndexCli(process.argv.slice(2));
}

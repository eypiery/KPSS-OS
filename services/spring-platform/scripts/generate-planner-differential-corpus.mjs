// Wave 8 W8-Q (WAVE8_EXECUTION_BRIEF §4 "W8-Q", D-W8-4) — generates the Planner differential corpus and the
// canonical 82-day program resource consumed by the Java legacy ports of W8-D (`LegacyCarryDecision`,
// `LegacyDayCapacity`, `LegacyRestDayMove`, `ProgramSliceV1`).
//
// The oracle is the REAL TypeScript code, unchanged and imported read-only:
//   - services/planner-api/src/domain/carryover.ts        (`decideTaskCarry`, `shouldMoveForRestDay`)
//   - services/planner-api/src/domain/day-task-capacity.ts (`remainingDayTaskCapacity`, `exceedsDayTaskLimit`)
//   - packages/planner-program                             (`getMasterProgram`, `getProgramSlice`)
// Every case's `expected` is exactly what that code returns. The Java ports must agree on every case.
//
// Pattern: services/spring-platform/scripts/generate-ke-differential-corpus.mjs. No PRNG: every input domain is a
// closed cartesian product or a closed range, so the corpus is complete for its inputs and engine independent.
//
// Outputs (all three are covered by --check, byte for byte):
//   platform-planner/src/main/resources/planner/canonical-program-v1.json  canonical JSON of getMasterProgram()
//                                                                          (canonical-json.ts rules: keys sorted,
//                                                                          compact, no trailing newline)
//   platform-planner/src/test/resources/w8q/planner-differential-corpus.json
//   platform-planner/src/test/resources/w8q/README.md                      holds the resource's sha256
// The `platform-planner/` directory holds no pom.xml and no .java file until W8-A registers the module.
//
// Usage (repo root):
//   npx tsx services/spring-platform/scripts/generate-planner-differential-corpus.mjs           # write
//   npx tsx services/spring-platform/scripts/generate-planner-differential-corpus.mjs --check   # verify
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { decideTaskCarry, shouldMoveForRestDay } from "../../planner-api/src/domain/carryover";
import {
  PLANNER_DAY_TASK_LIMIT,
  exceedsDayTaskLimit,
  remainingDayTaskCapacity,
} from "../../planner-api/src/domain/day-task-capacity";
import { canonicalJsonStringify } from "../../planner-api/src/events/canonical-json";
import { PLANNER_TASK_STATUSES, PLANNER_TASK_TYPES } from "../../../packages/contracts/src/planner-day-changed-events";
import {
  EXAM_DATE,
  PROGRAM_FIRST_DATE,
  TOTAL_PROGRAM_DAYS,
  TOTAL_PROGRAM_TASKS,
  getMasterProgram,
  getProgramSlice,
} from "../../../packages/planner-program/src/index";

const PLANNER_MODULE_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "platform-planner");

export const CANONICAL_PROGRAM_PATH = join(PLANNER_MODULE_DIR, "src", "main", "resources", "planner", "canonical-program-v1.json");
export const CORPUS_PATH = join(PLANNER_MODULE_DIR, "src", "test", "resources", "w8q", "planner-differential-corpus.json");
export const README_PATH = join(PLANNER_MODULE_DIR, "src", "test", "resources", "w8q", "README.md");

/** The closed input domains (WAVE8 §4 W8-Q). The status / type lists are the contract's closed sets. */
export const DOMAINS = Object.freeze({
  status: Object.freeze([...PLANNER_TASK_STATUSES]),
  type: Object.freeze([...PLANNER_TASK_TYPES]),
  carryCount: Object.freeze([0, 1, 2, 3]),
  targetQuestions: Object.freeze([null, 0, 5, 40]),
  completedQuestions: Object.freeze([0, 4, 5, 41]),
  capacityTaskCount: Object.freeze({ from: 0, to: 101 }),
  sliceStartDate: Object.freeze({ from: "2026-07-01", to: "2026-10-10" }),
});

/** Number of `decideTaskCarry` cases: the full product of the five domains. */
export const DECIDE_TASK_CARRY_CASE_COUNT =
  DOMAINS.status.length *
  DOMAINS.type.length *
  DOMAINS.carryCount.length *
  DOMAINS.targetQuestions.length *
  DOMAINS.completedQuestions.length;

/** Every ISO calendar date from `from` to `to` inclusive (UTC arithmetic; no wall clock). */
export function isoDateRange(from, to) {
  const out = [];
  const end = Date.parse(`${to}T00:00:00Z`);
  for (let t = Date.parse(`${from}T00:00:00Z`); t <= end; t += 86_400_000) {
    out.push(new Date(t).toISOString().slice(0, 10));
  }
  return out;
}

function intRange(from, to) {
  const out = [];
  for (let n = from; n <= to; n++) out.push(n);
  return out;
}

/** The canonical program resource text: canonical JSON of `getMasterProgram()`, no trailing newline. */
export function renderCanonicalProgram() {
  return canonicalJsonStringify(getMasterProgram());
}

export function sha256Hex(text) {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

/** The corpus object. Deterministic: closed domains in a fixed order, no randomness, no engine provenance. */
export function buildCorpus() {
  const canonicalProgram = renderCanonicalProgram();
  const cases = [];

  for (const status of DOMAINS.status) {
    for (const type of DOMAINS.type) {
      for (const carryCount of DOMAINS.carryCount) {
        for (const targetQuestions of DOMAINS.targetQuestions) {
          for (const completedQuestions of DOMAINS.completedQuestions) {
            const args = { status, type, carryCount, targetQuestions, completedQuestions };
            cases.push({ fn: "decideTaskCarry", args, expected: decideTaskCarry(args) });
          }
        }
      }
    }
  }

  for (const status of DOMAINS.status) {
    cases.push({ fn: "shouldMoveForRestDay", args: { status }, expected: shouldMoveForRestDay(status) });
  }

  const taskCounts = intRange(DOMAINS.capacityTaskCount.from, DOMAINS.capacityTaskCount.to);
  for (const currentTaskCount of taskCounts) {
    cases.push({
      fn: "remainingDayTaskCapacity",
      args: { currentTaskCount },
      expected: remainingDayTaskCapacity(currentTaskCount),
    });
  }
  for (const taskCount of taskCounts) {
    cases.push({ fn: "exceedsDayTaskLimit", args: { taskCount }, expected: exceedsDayTaskLimit(taskCount) });
  }

  for (const startDate of isoDateRange(DOMAINS.sliceStartDate.from, DOMAINS.sliceStartDate.to)) {
    const slice = getProgramSlice(startDate);
    cases.push({
      fn: "getProgramSlice",
      args: { startDate },
      expected: { dayNumbers: slice.map((d) => d.dayNumber), count: slice.length },
    });
  }

  const counts = {};
  for (const c of cases) counts[c.fn] = (counts[c.fn] ?? 0) + 1;

  return {
    generatedBy: "planner-differential-corpus (planner-api domain + @kpss/planner-program, read-only)",
    program: {
      resource: "planner/canonical-program-v1.json",
      sha256: sha256Hex(canonicalProgram),
      firstDate: PROGRAM_FIRST_DATE,
      examDate: EXAM_DATE,
      totalDays: TOTAL_PROGRAM_DAYS,
      totalTasks: TOTAL_PROGRAM_TASKS,
    },
    dayTaskLimit: PLANNER_DAY_TASK_LIMIT,
    domains: DOMAINS,
    counts,
    count: cases.length,
    cases,
  };
}

/** The exact corpus file content: compact JSON, no trailing newline. */
export function renderCorpus(corpus) {
  return JSON.stringify(corpus, null, 0);
}

/** The exact README content; it carries the canonical resource's sha256 (W8-Q test asserts it). */
export function renderReadme(canonicalProgramText, corpus) {
  return [
    "# W8-Q planner differential corpus",
    "",
    "Generated by `services/spring-platform/scripts/generate-planner-differential-corpus.mjs`; never edit by hand.",
    "",
    "- `planner-differential-corpus.json`: cases computed by the real TypeScript functions",
    "  `decideTaskCarry`, `shouldMoveForRestDay`, `remainingDayTaskCapacity`, `exceedsDayTaskLimit` (planner-api",
    "  domain) and `getProgramSlice` (`@kpss/planner-program`). The W8-D Java ports must agree on every case.",
    "- `../../../main/resources/planner/canonical-program-v1.json`: canonical JSON (keys sorted, compact, no",
    "  trailing newline) of `getMasterProgram()`.",
    "",
    `canonical-program-v1.json sha256: ${sha256Hex(canonicalProgramText)}`,
    "",
    `case counts: ${Object.entries(corpus.counts)
      .map(([fn, n]) => `${fn}=${n}`)
      .join(", ")}; total=${corpus.count}`,
    "",
  ].join("\n");
}

/** Every output file with its exact expected content. */
export function renderOutputs() {
  const canonicalProgram = renderCanonicalProgram();
  const corpus = buildCorpus();
  return [
    { path: CANONICAL_PROGRAM_PATH, content: canonicalProgram },
    { path: CORPUS_PATH, content: renderCorpus(corpus) },
    { path: README_PATH, content: renderReadme(canonicalProgram, corpus) },
  ];
}

/** CLI entry. Returns the process exit code. */
export function runCli(argv) {
  const outputs = renderOutputs();
  if (argv.includes("--check")) {
    const stale = [];
    for (const { path, content } of outputs) {
      let committed = null;
      try {
        committed = readFileSync(path, "utf8");
      } catch {
        committed = null;
      }
      if (committed !== content) stale.push(path);
    }
    if (stale.length > 0) {
      for (const path of stale) console.error(`planner-differential-corpus is stale: regenerate ${path}`);
      return 1;
    }
    console.log("planner-differential-corpus is up to date");
    return 0;
  }
  for (const { path, content } of outputs) {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, content, "utf8");
    console.log(`wrote ${path}`);
  }
  return 0;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  process.exit(runCli(process.argv.slice(2)));
}

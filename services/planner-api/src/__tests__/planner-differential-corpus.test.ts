/**
 * Wave 8 W8-Q (WAVE8_EXECUTION_BRIEF §4 "W8-Q", D-W8-4) — freshness, determinism and shape of the Planner differential
 * corpus and of the canonical 82-day program resource that the W8-D Java ports replay.
 *
 * The generator (`services/spring-platform/scripts/generate-planner-differential-corpus.mjs`) computes every case with
 * the REAL planner-api domain functions and `@kpss/planner-program`; this file proves the committed files are exactly
 * what that code produces now, so a legacy rule change cannot leave the Java ports silently behind. Regenerate with:
 *   npx tsx services/spring-platform/scripts/generate-planner-differential-corpus.mjs
 */

import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { getMasterProgram, getProgramSlice } from "@kpss/planner-program";
import { decideTaskCarry } from "../domain/carryover.js";
import { canonicalJsonStringify } from "../events/canonical-json.js";
import {
  CANONICAL_PROGRAM_PATH,
  CORPUS_PATH,
  DECIDE_TASK_CARRY_CASE_COUNT,
  DOMAINS,
  README_PATH,
  buildCorpus,
  isoDateRange,
  renderCanonicalProgram,
  renderCorpus,
  renderOutputs,
  renderReadme,
  runCli,
  sha256Hex,
} from "../../../spring-platform/scripts/generate-planner-differential-corpus.mjs";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const GENERATOR = path.join(REPO_ROOT, "services/spring-platform/scripts/generate-planner-differential-corpus.mjs");

interface CorpusCase {
  fn: string;
  args: Record<string, unknown>;
  expected: unknown;
}

const committedProgramText = readFileSync(CANONICAL_PROGRAM_PATH, "utf8");
const committedCorpusText = readFileSync(CORPUS_PATH, "utf8");
const committedReadme = readFileSync(README_PATH, "utf8");
const committed = JSON.parse(committedCorpusText) as Omit<ReturnType<typeof buildCorpus>, "cases"> & { cases: CorpusCase[] };

describe("W8-Q planner differential corpus — freshness", () => {
  it("`--check` exits 0 in-process", () => {
    expect(runCli(["--check"])).toBe(0);
  });

  it("`--check` exits 0 as a CLI (the gates2.sh invocation)", () => {
    const res = spawnSync(process.execPath, ["--import", "tsx", GENERATOR, "--check"], {
      cwd: REPO_ROOT,
      encoding: "utf8",
      timeout: 120_000,
    });
    expect(res.stderr).not.toMatch(/stale/);
    expect(res.status).toBe(0);
    expect(res.stdout).toContain("planner-differential-corpus is up to date");
  }, 150_000);

  it("a regeneration is byte-identical to every committed output", () => {
    for (const { path: file, content } of renderOutputs()) {
      expect(readFileSync(file, "utf8"), file).toBe(content);
    }
    expect(committedCorpusText).toBe(renderCorpus(buildCorpus()));
    expect(renderCorpus(buildCorpus())).toBe(renderCorpus(buildCorpus()));
  });

  it("the outputs are compact JSON without a trailing newline", () => {
    expect(committedCorpusText.endsWith("\n")).toBe(false);
    expect(committedCorpusText).toBe(JSON.stringify(committed, null, 0));
    expect(committedProgramText.endsWith("\n")).toBe(false);
  });
});

describe("W8-Q canonical program resource", () => {
  it("is the canonical JSON of getMasterProgram() (canonical-json.ts rules)", () => {
    expect(committedProgramText).toBe(canonicalJsonStringify(getMasterProgram()));
    expect(JSON.parse(committedProgramText)).toEqual(getMasterProgram());
    const program = JSON.parse(committedProgramText) as ReturnType<typeof getMasterProgram>;
    expect(program.days).toHaveLength(82);
    expect(program.days.reduce((n, d) => n + d.tasks.length, 0)).toBe(399);
  });

  it("its sha256 is recorded in the README and in the corpus header", () => {
    const sha = sha256Hex(committedProgramText);
    expect(committedReadme).toContain(`canonical-program-v1.json sha256: ${sha}`);
    expect(committed.program.sha256).toBe(sha);
    expect(committedReadme).toBe(renderReadme(renderCanonicalProgram(), buildCorpus()));
  });
});

describe("W8-Q corpus shape", () => {
  it("the decideTaskCarry case count equals the product of its five domains", () => {
    expect(DECIDE_TASK_CARRY_CASE_COUNT).toBe(4 * 6 * 4 * 4 * 4);
    const carry = committed.cases.filter((c) => c.fn === "decideTaskCarry");
    expect(carry).toHaveLength(DECIDE_TASK_CARRY_CASE_COUNT);
    const keys = new Set(carry.map((c) => JSON.stringify(c.args)));
    expect(keys.size).toBe(DECIDE_TASK_CARRY_CASE_COUNT);
    expect(DOMAINS.status).toEqual(["bekliyor", "tamamlandi", "devredildi", "iptal"]);
    expect(DOMAINS.type).toEqual(["konu_calisma", "soru_cozumu", "tekrar", "deneme", "deneme_analizi", "yanlis_analizi"]);
    expect(DOMAINS.carryCount).toEqual([0, 1, 2, 3]);
    expect(DOMAINS.targetQuestions).toEqual([null, 0, 5, 40]);
    expect(DOMAINS.completedQuestions).toEqual([0, 4, 5, 41]);
  });

  it("covers the other functions over their closed ranges", () => {
    const byFn = (fn: string) => committed.cases.filter((c) => c.fn === fn);
    expect(byFn("shouldMoveForRestDay")).toHaveLength(4);
    expect(byFn("remainingDayTaskCapacity").map((c) => c.args.currentTaskCount)).toEqual(
      Array.from({ length: 102 }, (_, n) => n),
    );
    expect(byFn("exceedsDayTaskLimit").map((c) => c.args.taskCount)).toEqual(Array.from({ length: 102 }, (_, n) => n));
    const slices = byFn("getProgramSlice");
    expect(slices.map((c) => c.args.startDate)).toEqual(isoDateRange("2026-07-01", "2026-10-10"));
    expect(slices).toHaveLength(102);
    expect(committed.count).toBe(committed.cases.length);
    expect(committed.counts).toEqual({
      decideTaskCarry: 1536,
      shouldMoveForRestDay: 4,
      remainingDayTaskCapacity: 102,
      exceedsDayTaskLimit: 102,
      getProgramSlice: 102,
    });
  });

  it("getProgramSlice(\"2026-10-05\") is [] (expired calendar, C4) and the corpus says so", () => {
    expect(getProgramSlice("2026-10-05")).toEqual([]);
    const c = committed.cases.find((x) => x.fn === "getProgramSlice" && x.args.startDate === "2026-10-05");
    expect(c?.expected).toEqual({ dayNumbers: [], count: 0 });
    const first = committed.cases.find((x) => x.fn === "getProgramSlice" && x.args.startDate === "2026-07-01");
    expect(first?.expected).toEqual({ dayNumbers: Array.from({ length: 82 }, (_, i) => i + 1), count: 82 });
    const last = committed.cases.find((x) => x.fn === "getProgramSlice" && x.args.startDate === "2026-10-04");
    expect(last?.expected).toEqual({ dayNumbers: [82], count: 1 });
  });

  it("spot cases equal a direct call of the real function (the oracle is live code, not a copy)", () => {
    const spot = committed.cases.filter((c) => c.fn === "decideTaskCarry").filter((_, i) => i % 97 === 0);
    expect(spot.length).toBeGreaterThan(10);
    for (const c of spot) {
      expect(c.expected).toEqual(decideTaskCarry(c.args as Parameters<typeof decideTaskCarry>[0]));
    }
    const blocked = committed.cases.find(
      (c) =>
        c.fn === "decideTaskCarry" &&
        c.args.status === "bekliyor" &&
        c.args.type === "soru_cozumu" &&
        c.args.carryCount === 2 &&
        c.args.targetQuestions === 40 &&
        c.args.completedQuestions === 5,
    );
    expect(blocked?.expected).toEqual({ action: "carry_blocked" });
  });
});

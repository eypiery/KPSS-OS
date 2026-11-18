/**
 * W7-D1 (WAVE7_EXECUTION_BRIEF §2 T10, §3.4a item 4, §4 W7-D1) — freshness, determinism and oracle pins of the Learning
 * legacy-formula differential corpus that the Spring `LearningDomainDifferentialParityTest` replays.
 *
 * The generator (`services/spring-platform/scripts/generate-learning-differential-corpus.mjs`) computes every case with the
 * authoritative progress-api TypeScript (imported read-only); this file proves the committed corpus is exactly what that
 * code produces now, so a legacy rule change cannot leave the Java ports silently behind. The two oracles that are inline
 * code in `postgres-progress-repository.ts` (the cron accuracy expression, the wrong-answer counter UPDATE) are text-pinned
 * here, so the generator's transcription / in-memory twin cannot drift from the SQL path unnoticed. Regenerate with:
 *   npx tsx services/spring-platform/scripts/generate-learning-differential-corpus.mjs
 */
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { transitionSrItem } from "../domain/sr-ladder.js";
import {
  CORPUS_PATH,
  README_PATH,
  SEED,
  buildCorpus,
  legacyAccuracyPct,
  monthBoundaryDates,
  renderCorpus,
  renderOutputs,
  renderReadme,
  runCli,
} from "../../../spring-platform/scripts/generate-learning-differential-corpus.mjs";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const GENERATOR = path.join(REPO_ROOT, "services/spring-platform/scripts/generate-learning-differential-corpus.mjs");
const read = (rel: string) => readFileSync(path.join(REPO_ROOT, rel), "utf8");

interface CorpusCase {
  fn: string;
  args: Record<string, unknown>;
  expected: { ok?: unknown; throws?: true };
}

const committedText = readFileSync(CORPUS_PATH, "utf8");
const committed = JSON.parse(committedText) as { seed: number; count: number; counts: Record<string, number>; cases: CorpusCase[] };

describe("W7-D1 learning differential corpus — freshness", () => {
  it("`--check` exits 0 in-process", async () => {
    expect(await runCli(["--check"])).toBe(0);
  }, 60_000);

  it("`--check` exits 0 as a CLI (the gates2.sh invocation)", () => {
    const res = spawnSync(process.execPath, ["--import", "tsx", GENERATOR, "--check"], {
      cwd: REPO_ROOT,
      encoding: "utf8",
      timeout: 120_000,
    });
    expect(res.stderr).not.toMatch(/stale/);
    expect(res.status).toBe(0);
    expect(res.stdout).toContain("learning-differential-corpus is up to date");
  }, 150_000);

  it("a regeneration is byte-identical to the committed outputs (deterministic)", async () => {
    for (const { path: file, content } of await renderOutputs()) {
      expect(readFileSync(file, "utf8"), file).toBe(content);
    }
    const a = renderCorpus(await buildCorpus());
    const b = renderCorpus(await buildCorpus());
    expect(a).toBe(b);
    expect(committedText).toBe(a);
    expect(readFileSync(README_PATH, "utf8")).toBe(renderReadme(committed as never));
  }, 60_000);

  it("the corpus is compact JSON without a trailing newline and carries its seed and counts", () => {
    expect(committedText.endsWith("\n")).toBe(false);
    expect(committed.seed).toBe(SEED);
    expect(committed.count).toBe(committed.cases.length);
    const counts: Record<string, number> = {};
    for (const c of committed.cases) counts[c.fn] = (counts[c.fn] ?? 0) + 1;
    expect(counts).toEqual(committed.counts);
  });
});

describe("W7-D1 learning differential corpus — coverage", () => {
  it("every step × result × UTC month boundary of 2023–2025 is a transition case", () => {
    const keys = new Set(
      committed.cases
        .filter((c) => c.fn === "LegacySrLadder.transition")
        .map((c) => `${c.args.currentStep}|${c.args.today}|${c.args.result}`),
    );
    const boundaries = monthBoundaryDates();
    expect(boundaries).toHaveLength(72);
    expect(boundaries).toContain("2024-02-29");
    expect(boundaries).toContain("2025-12-31");
    for (const today of boundaries) {
      for (const step of [1, 3, 7, 14, 30]) {
        for (const result of ["unuttum", "kismen", "hatirladim"]) {
          expect(keys.has(`${step}|${today}|${result}`), `${step}|${today}|${result}`).toBe(true);
        }
      }
    }
  });

  it("holds 500 seeded mastery inputs and the T22 / range edges", () => {
    expect(committed.counts["LegacyMasteryModel.calculate"]).toBe(500);
    const transitions = committed.cases.filter((c) => c.fn === "LegacySrLadder.transition");
    expect(transitions.some((c) => c.args.today === "UNREPRESENTABLE" && c.expected.throws === true)).toBe(true);
    expect(transitions.some((c) => c.args.today === "9999-12-31" && c.expected.ok !== undefined)).toBe(true);
    expect(transitions.some((c) => c.args.currentStep === -5 && c.expected.ok !== undefined)).toBe(true);
    expect(committed.counts["WrongAnswerResolution.afterReview"]).toBeGreaterThanOrEqual(1000);
  });

  it("a spot check replays against the live TS (the corpus is not a stale copy)", () => {
    for (const c of committed.cases.filter((x) => x.fn === "LegacySrLadder.transition").slice(0, 200)) {
      const args = c.args as { currentStep: 1; today: string; result: "unuttum" };
      let actual: unknown;
      try {
        actual = { ok: transitionSrItem(args) };
      } catch {
        actual = { throws: true };
      }
      expect(actual).toEqual(c.expected);
    }
  });
});

describe("W7-D1 learning differential corpus — oracle pins on the SQL path", () => {
  const repository = read("services/progress-api/src/adapters/postgres-progress-repository.ts");
  const inMemory = read("services/progress-api/src/adapters/in-memory-progress-repository.ts");

  it("the cron accuracy expression the generator evaluates is the repository's, verbatim", () => {
    expect(repository).toContain(
      "const last50AccuracyPct = totalQuestions > 0 ? Math.round((totalCorrect / totalQuestions) * 100) : 0;",
    );
    expect(legacyAccuracyPct(1, 8)).toBe(13);
  });

  it("the cron window and newest-item queries are the ones LegacyMasteryRecompute reproduces", () => {
    expect(repository).toMatch(/ORDER BY date DESC, created_at DESC\s+LIMIT 50/);
    expect(repository).toMatch(/WHERE user_id = \$\{userId\}::uuid AND ref_type = 'konu' AND topic_id = \$\{topicId\}\s+ORDER BY updated_at DESC\s+LIMIT 1/);
    expect(repository).toContain("examNormPerf: null,");
  });

  it("the wrong-answer counter UPDATE (SQL) and its in-memory twin (the corpus oracle) agree on the rule", () => {
    expect(repository).toContain("if (item.refType === \"yanlis\" && item.wrongAnswerId) {");
    expect(repository).toContain(
      "status = CASE WHEN wrong_answers.consecutive_correct + 1 >= 2 THEN 'cozuldu' ELSE wrong_answers.status END,",
    );
    expect(repository).toMatch(/consecutive_correct = 0,\s+status = 'acik',/);
    expect(inMemory).toContain("if (item.refType === \"yanlis\" && item.wrongAnswerId) {");
    expect(inMemory).toContain('const status = nextConsecutive >= 2 ? "cozuldu" : wa.status;');
    expect(inMemory).toMatch(/consecutiveCorrect: 0,\s+status: "acik",/);
    expect(repository).toMatch(/consecutive_correct SMALLINT NOT NULL|consecutive_correct = wrong_answers\.consecutive_correct \+ 1/);
  });
});

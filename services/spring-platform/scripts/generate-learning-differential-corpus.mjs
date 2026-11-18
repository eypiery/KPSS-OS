// Wave 7 W7-D1 (WAVE7_EXECUTION_BRIEF §2 T10, §4 W7-D1) — generates the Learning legacy-formula differential corpus
// consumed by LearningDomainDifferentialParityTest
// (platform-learning/src/test/resources/w7d1/learning-differential-corpus.json).
//
// The oracle is the AUTHORITATIVE progress-api TypeScript, unchanged and imported read-only (never the Core copies):
//   - services/progress-api/src/domain/sr-ladder.ts            (`transitionSrItem`, `addDaysToDate`, `srStepToLevelScore`)
//   - services/progress-api/src/domain/mastery-calculator.ts   (`calculateMasteryScore`)
//   - services/progress-api/src/adapters/in-memory-progress-repository.ts (`InMemoryProgressRepository`: `importBackup`
//     + `recordReview` + `getWrongAnswer`, the TS twin of the wrong-answer counter UPDATE in
//     `postgres-progress-repository.ts` `recordReview`; the SMALLINT overflow of the SQL path is outside this corpus and
//     pinned by WrongAnswerResolutionTest)
//   - the inline accuracy expression of `postgres-progress-repository.ts` `runCronMastery`
//     (`totalQuestions > 0 ? Math.round((totalCorrect / totalQuestions) * 100) : 0`), evaluated here with the same JS
//     arithmetic; PA/__tests__/learning-differential-corpus.test.ts text-pins that expression in the repository source.
// Every case's `expected` is { ok: <value> } or { throws: true } when that code throws. The Java ports in
// `dev.kpssos.platform.learning.domain.legacy` must agree on every case.
//
// Inputs: closed products (every ladder step incl. off-ladder SMALLINT values × every result incl. unknown strings × every
// UTC month-start / month-end date of 2023–2025 plus adversarial dates: leap days, the JS date-range ends, extended years,
// V8's lenient day-31 parsing, the T22 `UNREPRESENTABLE` token) plus seeded mulberry32 groups (500 mastery inputs,
// large-sum accuracy pairs). Deterministic: no wall clock, no engine provenance in the output.
//
// Usage (repo root):
//   npx tsx services/spring-platform/scripts/generate-learning-differential-corpus.mjs           # write
//   npx tsx services/spring-platform/scripts/generate-learning-differential-corpus.mjs --check   # verify
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { addDaysToDate, srStepToLevelScore, transitionSrItem } from "../../progress-api/src/domain/sr-ladder";
import { calculateMasteryScore } from "../../progress-api/src/domain/mastery-calculator";
import { InMemoryProgressRepository } from "../../progress-api/src/adapters/in-memory-progress-repository";

const LEARNING_MODULE_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "platform-learning");

export const CORPUS_PATH = join(LEARNING_MODULE_DIR, "src", "test", "resources", "w7d1", "learning-differential-corpus.json");
export const README_PATH = join(LEARNING_MODULE_DIR, "src", "test", "resources", "w7d1", "README.md");

export const SEED = 0x7d1c0de;

/** Every SMALLINT step the domain must handle: the ladder plus off-ladder values (T22 b: no CHECK range assumed). */
export const STEPS = Object.freeze([1, 3, 7, 14, 30, 0, 2, -5, 31, 32767, -32768]);
/** The documented results plus unknown raw `LegacyCode24` strings (the TS ladder sends every non-documented value down the `hatirladim` branch). */
export const RESULTS = Object.freeze(["unuttum", "kismen", "hatirladim", "", "Hatirladim", "bogus"]);
export const STATUSES = Object.freeze(["aktif", "kalici", "donduruldu", "", "KALICI", "bogus"]);
export const ADD_DAYS = Object.freeze([0, 1, 2, 3, 7, 14, 30, -1]);

/** Adversarial `today` / date strings (see header). */
export const SPECIAL_DATES = Object.freeze([
  "0001-01-01",
  "0001-12-31",
  "1969-12-31",
  "1970-01-01",
  "2000-02-28",
  "2000-02-29",
  "2100-02-28",
  "2026-08-10",
  "2026-12-15",
  "2026-12-31",
  "9999-12-01",
  "9999-12-17",
  "9999-12-30",
  "9999-12-31",
  "0000-01-01",
  "+002026-01-01",
  "-000001-12-31",
  "+275760-09-12",
  "+275760-09-13",
  "-271821-04-20",
  "2026-02-30",
  "2026-02-31",
  "2026-04-31",
  "2026-02-00",
  "2026-04-32",
  "2026-13-01",
  "2026-00-10",
  "2026-1-01",
  "-000000-01-01",
  "2026-08-10T00",
  " 2026-08-10",
  "UNREPRESENTABLE",
  "",
]);

/** Seeded mulberry32 — deterministic across runs and engines (W5-B convention). */
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The first and the last UTC calendar day of every month of 2023–2025 (month / year-end boundaries, one leap year). */
export function monthBoundaryDates() {
  const out = [];
  for (let year = 2023; year <= 2025; year++) {
    for (let month = 1; month <= 12; month++) {
      const mm = String(month).padStart(2, "0");
      const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
      out.push(`${year}-${mm}-01`, `${year}-${mm}-${String(last).padStart(2, "0")}`);
    }
  }
  return out;
}

function attempt(fn) {
  try {
    return { ok: fn() };
  } catch {
    return { throws: true };
  }
}

/** The inline accuracy expression of `runCronMastery` (text-pinned by the vitest). */
export function legacyAccuracyPct(totalCorrect, totalQuestions) {
  return totalQuestions > 0 ? Math.round((totalCorrect / totalQuestions) * 100) : 0;
}

const WA_USER = "00000000-0000-4000-8000-0000000000a1";
const WA_ID = "00000000-0000-4000-8000-0000000000b1";
const ITEM_ID = "00000000-0000-4000-8000-0000000000c1";

/** Drives the real InMemoryProgressRepository through one review and reports the wrong answer's state after it. */
async function wrongAnswerAfterReview({ refType, linked, consecutiveCorrect, status, result }) {
  const repo = new InMemoryProgressRepository();
  await repo.importBackup(WA_USER, {
    wrongAnswers: [
      {
        id: WA_ID,
        userId: WA_USER,
        subjectId: "turkce",
        topicId: "sozcukte-anlam",
        difficulty: "orta",
        mistakeReason: "dikkat",
        correctReasoning: "-",
        tags: [],
        status,
        consecutiveCorrect,
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
      },
    ],
    srItems: [
      {
        id: ITEM_ID,
        userId: WA_USER,
        refType,
        topicId: null,
        wrongAnswerId: linked ? WA_ID : null,
        currentStep: 1,
        nextReviewDate: "2026-01-02",
        status: "aktif",
        lapseCount: 0,
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
      },
    ],
  });
  await repo.recordReview(WA_USER, ITEM_ID, result, "2026-01-02");
  const after = await repo.getWrongAnswer(WA_USER, WA_ID);
  return {
    updated: after.updatedAt !== "2026-01-01T00:00:00.000Z",
    consecutiveCorrect: after.consecutiveCorrect,
    status: after.status,
  };
}

/** The corpus object. Deterministic: closed domains in a fixed order plus seeded groups. */
export async function buildCorpus() {
  const rand = mulberry32(SEED);
  const cases = [];
  const dates = [...monthBoundaryDates(), ...SPECIAL_DATES];

  for (const today of dates) {
    for (const currentStep of STEPS) {
      for (const result of RESULTS) {
        const args = { currentStep, today, result };
        cases.push({ fn: "LegacySrLadder.transition", args, expected: attempt(() => transitionSrItem(args)) });
      }
    }
  }

  for (const date of dates) {
    for (const days of ADD_DAYS) {
      cases.push({ fn: "LegacySrLadder.addDaysToDate", args: { date, days }, expected: attempt(() => addDaysToDate(date, days)) });
    }
  }

  for (const step of STEPS) {
    for (const status of STATUSES) {
      cases.push({ fn: "LegacySrLadder.levelScore", args: { step, status }, expected: attempt(() => srStepToLevelScore(step, status)) });
    }
  }

  // 500 seeded mastery inputs: 250 cron-realistic (integer accuracy, ladder level, no exam), 150 with arbitrary doubles,
  // 100 with an exam component (integers and doubles).
  const LEVELS = [0, 20, 40, 60, 80, 100];
  for (let i = 0; i < 500; i++) {
    let args;
    if (i < 250) {
      args = { last50AccuracyPct: Math.floor(rand() * 101), srLevelScore: LEVELS[Math.floor(rand() * 6)], examNormPerf: null };
    } else if (i < 400) {
      args = { last50AccuracyPct: rand() * 100, srLevelScore: rand() * 100, examNormPerf: null };
    } else if (i < 450) {
      args = { last50AccuracyPct: Math.floor(rand() * 101), srLevelScore: LEVELS[Math.floor(rand() * 6)], examNormPerf: Math.floor(rand() * 101) };
    } else {
      args = { last50AccuracyPct: rand() * 100, srLevelScore: rand() * 100, examNormPerf: rand() * 100 };
    }
    cases.push({ fn: "LegacyMasteryModel.calculate", args, expected: attempt(() => calculateMasteryScore(args)) });
  }

  // accuracy: every (correct, questions) with questions 0..60, plus pre-CHECK negatives and seeded 50-session sums.
  for (let q = 0; q <= 60; q++) {
    for (let c = 0; c <= q; c++) {
      cases.push({ fn: "LegacyMasteryRecompute.accuracyPct", args: { totalCorrect: c, totalQuestions: q }, expected: { ok: legacyAccuracyPct(c, q) } });
    }
  }
  for (const [c, q] of [[-3, 7], [5, -2], [0, -1], [-1, 0], [7, 3], [32767 * 50, 32767 * 50], [1, 32767 * 50]]) {
    cases.push({ fn: "LegacyMasteryRecompute.accuracyPct", args: { totalCorrect: c, totalQuestions: q }, expected: { ok: legacyAccuracyPct(c, q) } });
  }
  for (let i = 0; i < 300; i++) {
    const q = 1 + Math.floor(rand() * 32767 * 50);
    const c = Math.floor(rand() * (q + 1));
    cases.push({ fn: "LegacyMasteryRecompute.accuracyPct", args: { totalCorrect: c, totalQuestions: q }, expected: { ok: legacyAccuracyPct(c, q) } });
  }

  for (const refType of ["yanlis", "konu", ""]) {
    for (const linked of [true, false]) {
      for (const consecutiveCorrect of [-32768, -1, 0, 1, 2, 3, 32766]) {
        for (const status of ["acik", "cozuldu", "arsiv", "", "bogus"]) {
          for (const result of ["unuttum", "kismen", "hatirladim", "", "bogus"]) {
            const args = { refType, linked, consecutiveCorrect, status, result };
            let expected;
            try {
              expected = { ok: await wrongAnswerAfterReview(args) };
            } catch {
              expected = { throws: true };
            }
            cases.push({ fn: "WrongAnswerResolution.afterReview", args, expected });
          }
        }
      }
    }
  }

  const counts = {};
  for (const c of cases) counts[c.fn] = (counts[c.fn] ?? 0) + 1;

  return {
    generatedBy: "learning-differential-corpus (progress-api domain + InMemoryProgressRepository, read-only)",
    seed: SEED,
    domains: { steps: STEPS, results: RESULTS, statuses: STATUSES, addDays: ADD_DAYS, specialDates: SPECIAL_DATES },
    counts,
    count: cases.length,
    cases,
  };
}

/** The exact corpus file content: compact JSON, no trailing newline. */
export function renderCorpus(corpus) {
  return JSON.stringify(corpus, null, 0);
}

export function renderReadme(corpus) {
  return [
    "# W7-D1 learning differential corpus",
    "",
    "Generated by `services/spring-platform/scripts/generate-learning-differential-corpus.mjs`; never edit by hand.",
    "",
    "- `learning-differential-corpus.json`: cases computed by the authoritative progress-api TypeScript",
    "  (`transitionSrItem`, `addDaysToDate`, `srStepToLevelScore`, `calculateMasteryScore`, the `runCronMastery`",
    "  accuracy expression, and `InMemoryProgressRepository` for the wrong-answer counter). The W7-D1 Java ports",
    "  (`LegacySrLadder`, `LegacyMasteryModel`, `LegacyMasteryRecompute`, `WrongAnswerResolution`) must agree on every",
    "  case (`LearningDomainDifferentialParityTest`).",
    "- The W0 fixtures (`src/test/migration/fixtures/sr.fixture.json`, `mastery.fixture.json`) are read in place by",
    "  `LegacySrLadderFixtureParityTest` / `LegacyMasteryFixtureParityTest`; they are not copied here.",
    "",
    `seed: ${corpus.seed}`,
    "",
    `case counts: ${Object.entries(corpus.counts)
      .map(([fn, n]) => `${fn}=${n}`)
      .join(", ")}; total=${corpus.count}`,
    "",
  ].join("\n");
}

export async function renderOutputs() {
  const corpus = await buildCorpus();
  return [
    { path: CORPUS_PATH, content: renderCorpus(corpus) },
    { path: README_PATH, content: renderReadme(corpus) },
  ];
}

/** CLI entry. Resolves to the process exit code. */
export async function runCli(argv) {
  const outputs = await renderOutputs();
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
      for (const path of stale) console.error(`learning-differential-corpus is stale: regenerate ${path}`);
      return 1;
    }
    console.log("learning-differential-corpus is up to date");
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
  process.exit(await runCli(process.argv.slice(2)));
}

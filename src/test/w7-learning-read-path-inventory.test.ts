/**
 * W7-B — static inventory of the Core BFF's Progress read/write surface (WAVE7_EXECUTION_BRIEF §4 W7-B scope (3); C1).
 *
 * `src/lib/api-edge/progress-client.ts` is the only Core path into the Learning datasets of progress-api. Wave 7 shadows
 * those datasets in Spring and later waves re-key and cut them over, so every BFF method and every call site is pinned
 * here: adding or removing a client method, or a call site of one, fails this test until the inventory below (and the
 * Learning cutover plan it feeds, §M17 / journeys `CJ-LEARN-*`) is updated on purpose. Read-only static analysis; no
 * network, no database.
 */

import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const REPO = path.resolve(__dirname, "..", "..");
const CLIENT = "src/lib/api-edge/progress-client.ts";

/** method → { call-site file → number of call expressions }. Non-test files under `src/` only. */
const PINNED_INVENTORY: Readonly<Record<string, Readonly<Record<string, number>>>> = {
  createStudySession: { "src/actions/study-sessions.ts": 1 },
  createWrongAnswer: { "src/actions/wrong-answers.ts": 1 },
  deleteStudySession: { "src/actions/study-sessions.ts": 1 },
  deleteWrongAnswer: { "src/actions/wrong-answers.ts": 1 },
  exportProgress: { "src/application/data-export.ts": 1 },
  getActiveReviewTopicIds: { "src/actions/workbook.ts": 1 },
  getBatchTaskQuestionCounts: { "src/app/(app)/gunluk/data.ts": 1 },
  getDailyActivity: {
    "src/app/(app)/analiz/rapor/hafta/[isoHafta]/data.ts": 1,
    "src/app/(app)/dashboard-data.ts": 1,
    "src/lib/resnapshot-inputs.ts": 1,
  },
  getDaySessionTotals: { "src/lib/resnapshot-inputs.ts": 1 },
  getDueReviews: {
    "src/app/(app)/dashboard-data.ts": 2,
    "src/app/(app)/gunluk/data.ts": 1,
    "src/app/(app)/koc/data.ts": 1,
    "src/app/(app)/tekrarlar/data.ts": 2,
  },
  getMeta: {},
  getProgressOverview: {},
  getTaskQuestionCount: {},
  getTopicProgress: {},
  getWrongAnswer: { "src/actions/workbook.ts": 1, "src/actions/wrong-answer-photo.ts": 1 },
  importProgress: { "src/application/data-import.ts": 1 },
  listStudySessions: { "src/app/(app)/gunluk/data.ts": 1 },
  listTopicProgress: {},
  listWrongAnswers: { "src/app/(app)/yanlislar/data.ts": 1 },
  listWrongAnswersByIds: { "src/actions/workbook.ts": 1 },
  setTopicCompleted: { "src/actions/topics.ts": 1 },
  setWrongAnswerPhoto: { "src/actions/wrong-answer-photo.ts": 2 },
  submitReview: { "src/actions/sr.ts": 1 },
  systemGetAiContext: { "src/app/(app)/koc/data.ts": 1, "src/application/ai/context.ts": 2 },
  systemGetBatchTaskQuestionCounts: {},
  systemGetCronInsightInputs: { "src/application/cron.ts": 1 },
  systemGetDailyActivity: { "src/lib/resnapshot-inputs.ts": 1 },
  systemGetDaySessionTotals: { "src/lib/resnapshot-inputs.ts": 1 },
  systemGetPriorityCandidates: { "src/application/cron.ts": 1 },
  systemGetSrDebt: { "src/application/cron.ts": 2 },
  systemRunCronMastery: { "src/application/cron.ts": 1 },
  updateStudySession: { "src/actions/study-sessions.ts": 1 },
  updateWrongAnswer: { "src/actions/wrong-answers.ts": 1 },
};

/** Every non-test module that imports the client module. */
const PINNED_IMPORTERS: readonly string[] = [
  "src/actions/sr.ts",
  "src/actions/study-sessions.ts",
  "src/actions/topics.ts",
  "src/actions/workbook.ts",
  "src/actions/wrong-answer-photo.ts",
  "src/actions/wrong-answers.ts",
  "src/app/(app)/analiz/rapor/hafta/[isoHafta]/data.ts",
  "src/app/(app)/dashboard-data.ts",
  "src/app/(app)/gunluk/data.ts",
  "src/app/(app)/koc/data.ts",
  "src/app/(app)/tekrarlar/data.ts",
  "src/app/(app)/yanlislar/data.ts",
  "src/application/ai/context.ts",
  "src/application/cron.ts",
  "src/application/data-export.ts",
  "src/application/data-import.ts",
  "src/lib/resnapshot-inputs.ts",
];

const norm = (p: string) => p.split(path.sep).join("/");

function sourceFiles(): string[] {
  const out: string[] = [];
  const walk = (dir: string): void => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const abs = path.join(dir, entry.name);
      const rel = norm(path.relative(REPO, abs));
      if (entry.isDirectory()) {
        if (entry.name === "__tests__" || entry.name === "node_modules" || rel === "src/test") continue;
        walk(abs);
      } else if (/\.(ts|tsx)$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name)) {
        out.push(rel);
      }
    }
  };
  walk(path.join(REPO, "src"));
  return out.sort();
}

function clientMethods(): string[] {
  const text = fs.readFileSync(path.join(REPO, CLIENT), "utf8");
  return [...text.matchAll(/^ {2}public async ([a-zA-Z]+)\s*[<(]/gm)].map((m) => m[1]).sort();
}

function inventory(files: readonly string[]): Record<string, Record<string, number>> {
  const inv: Record<string, Record<string, number>> = {};
  for (const m of clientMethods()) inv[m] = {};
  for (const file of files) {
    if (file === CLIENT) continue;
    const text = fs.readFileSync(path.join(REPO, file), "utf8");
    for (const m of text.matchAll(/progressServiceClient\s*\.\s*([a-zA-Z]+)\s*\(/g)) {
      inv[m[1]] ??= {};
      inv[m[1]][file] = (inv[m[1]][file] ?? 0) + 1;
    }
  }
  return inv;
}

describe("W7-B — Learning read-path inventory (Core BFF → progress-api)", () => {
  const files = sourceFiles();

  it("the client's public methods are exactly the pinned 33", () => {
    expect(clientMethods()).toEqual(Object.keys(PINNED_INVENTORY).sort());
    expect(clientMethods()).toHaveLength(33);
  });

  it("every call site of every client method is exactly the pinned one (fails on an added or removed call)", () => {
    expect(inventory(files)).toEqual(PINNED_INVENTORY);
  });

  it("the modules importing the client are exactly the pinned ones", () => {
    const importers = files.filter((f) => f !== CLIENT && /from\s+["'][^"']*\/progress-client(\.js)?["']/.test(fs.readFileSync(path.join(REPO, f), "utf8")));
    expect(importers).toEqual([...PINNED_IMPORTERS]);
  });

  it("no call escapes the inventory: every `progressServiceClient` reference is an import or a pinned method call", () => {
    const escapes: string[] = [];
    for (const file of PINNED_IMPORTERS) {
      const text = fs.readFileSync(path.join(REPO, file), "utf8");
      for (const m of text.matchAll(/progressServiceClient(?!\s*\.\s*[a-zA-Z]+\s*\()/g)) {
        const line = text.slice(text.lastIndexOf("\n", m.index) + 1, text.indexOf("\n", m.index));
        if (!/^\s*import\b|^\s*\}\s*from\b|^\s*progressServiceClient,?\s*$/.test(line) && !/import\s*\{[^}]*progressServiceClient/.test(line)) escapes.push(`${file}: ${line.trim()}`);
      }
    }
    expect(escapes).toEqual([]);
    // nobody builds a second client
    const constructors = files.filter((f) => /new\s+ProgressServiceClient\s*\(/.test(fs.readFileSync(path.join(REPO, f), "utf8")));
    expect(constructors).toEqual([CLIENT]);
  });

  it("bites: an extra call site or a dropped one changes the computed inventory", () => {
    const computed = inventory(files);
    const plusOne = structuredClone(computed);
    plusOne.getMeta["src/actions/sr.ts"] = 1;
    expect(plusOne).not.toEqual(PINNED_INVENTORY);
    const minusOne = structuredClone(computed);
    delete minusOne.submitReview["src/actions/sr.ts"];
    expect(minusOne).not.toEqual(PINNED_INVENTORY);
  });
});

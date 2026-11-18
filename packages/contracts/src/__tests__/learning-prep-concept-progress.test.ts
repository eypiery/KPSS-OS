/**
 * W7-D1 (WAVE7_EXECUTION_BRIEF §1 C37, §2 T2 item 5, T11, §4 W7-D1, D-W7-29) — the TypeScript half of the concept-level
 * progress rule `prep-concept-progress-v1`:
 *   - every vector of `contracts/conformance/learning.prep-concept-progress.v1.golden.json` (verified independently by the
 *     Spring `PrepConceptProgressRuleGoldenTest`) yields exactly its golden result or rejection, as canonical JSON;
 *   - the golden holds the brief's ≥ 8 cases (1:1 completed / not completed, 1:N, N:1 all / one open / one untouched,
 *     absent, permutation determinism);
 *   - 200 permutations per vector give byte-identical canonical JSON; a row is never completed while a fan-in topic is
 *     open or untouched (the property D-W7-29 chose the rule for);
 *   - the rule id and the rejection vocabulary are the Spring ones (text pins on the Java source).
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { learningRuleCanonicalJson } from "../learning-glk-baseline.js";
import {
  LEARNING_PREP_CONCEPT_PROGRESS_RULE_ID,
  PREP_CONCEPT_PROGRESS_REJECTIONS,
  PrepConceptProgressInputError,
  applyPrepConceptProgressRuleV1,
  type PrepConceptProgressInput,
} from "../learning-prep-concept-progress.js";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const read = (rel: string) => readFileSync(path.join(REPO_ROOT, rel), "utf8");
const GOLDEN_PATH = "contracts/conformance/learning.prep-concept-progress.v1.golden.json";
const JAVA_RULE =
  "services/spring-platform/platform-learning/src/main/java/dev/kpssos/platform/learning/domain/progress/PrepConceptProgressRuleV1.java";

interface GoldenCase {
  id: string;
  description: string;
  input: PrepConceptProgressInput;
  expected: unknown;
}
const GOLDEN = JSON.parse(read(GOLDEN_PATH)) as { ruleId: string; status: string; cases: GoldenCase[] };

function outcome(input: PrepConceptProgressInput): unknown {
  try {
    return applyPrepConceptProgressRuleV1(input);
  } catch (e) {
    if (e instanceof PrepConceptProgressInputError) return { rejected: e.code };
    throw e;
  }
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle<T>(items: readonly T[], rand: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function permute(input: PrepConceptProgressInput, rand: () => number): PrepConceptProgressInput {
  const fanIn: Record<string, string[]> = {};
  for (const conceptId of shuffle(Object.keys(input.fanIn), rand)) fanIn[conceptId] = shuffle(input.fanIn[conceptId], rand);
  return { ...input, fanIn, topics: shuffle(input.topics, rand) };
}

describe("W7-D1 prep-concept-progress-v1 — golden vectors (TS half)", () => {
  it("every golden vector yields exactly its expected result or rejection (canonical JSON)", () => {
    for (const c of GOLDEN.cases) {
      expect(learningRuleCanonicalJson(outcome(c.input)), c.id).toBe(learningRuleCanonicalJson(c.expected));
    }
  });

  it("holds the brief's ≥ 8 cases", () => {
    const results = GOLDEN.cases.filter((c) => !("rejected" in (c.expected as object)));
    expect(results.length).toBeGreaterThanOrEqual(8);
    const ids = new Set(GOLDEN.cases.map((c) => c.id));
    for (const required of [
      "one_to_one_completed",
      "one_to_one_not_completed",
      "one_to_many_completed",
      "many_to_one_all_completed",
      "many_to_one_one_not_completed",
      "many_to_one_untouched_topic",
      "no_touched_topic_absent",
      "mixed_permuted_input",
      "mixed_sign_id_order",
    ]) {
      expect(ids.has(required), required).toBe(true);
    }
    expect(ids.size).toBe(GOLDEN.cases.length);
  });

  it("pins the brief's outcomes: 1:N replicates, an untouched fan-in topic counts as not completed and is listed", () => {
    const rows = (id: string) =>
      (GOLDEN.cases.find((c) => c.id === id)?.expected as { rows: Array<{ conceptId: string; isCompleted: boolean; contributingTopicIds: string[] }> })
        .rows;
    expect(rows("one_to_many_completed").map((r) => r.isCompleted)).toEqual([true, true]);
    const untouched = rows("many_to_one_untouched_topic");
    expect(untouched).toHaveLength(1);
    expect(untouched[0].isCompleted).toBe(false);
    expect(untouched[0].contributingTopicIds).toHaveLength(3);
    expect(rows("no_touched_topic_absent")).toHaveLength(1);
    // lowercase UUID text order (PostgreSQL uuid order) across the signed-long boundary, for rows and topic lists
    const mixed = rows("mixed_sign_id_order");
    expect(mixed.map((r) => r.conceptId)).toEqual(["0c000000-0000-4000-8000-000000000001", "fc000000-0000-4000-8000-000000000001"]);
    expect(mixed[0].contributingTopicIds).toEqual(["07000000-0000-4000-8000-000000000001", "f7000000-0000-4000-8000-000000000001"]);
  });

  it("is order independent: 200 permutations of every vector give byte-identical canonical JSON", () => {
    const rand = mulberry32(0x9c9);
    for (const c of GOLDEN.cases) {
      const reference = learningRuleCanonicalJson(outcome(c.input));
      for (let i = 0; i < 200; i++) {
        expect(learningRuleCanonicalJson(outcome(permute(c.input, rand))), `${c.id} permutation ${i}`).toBe(reference);
      }
    }
  });

  it("never overstates progress: over 500 seeded random inputs a completed row has every fan-in topic completed", () => {
    const rand = mulberry32(0x5e7);
    const id = (prefix: string, n: number) => `${prefix}-0000-4000-8000-${String(n).padStart(12, "0")}`;
    for (let i = 0; i < 500; i++) {
      const fanIn: Record<string, string[]> = {};
      const conceptCount = 1 + Math.floor(rand() * 4);
      for (let c = 0; c < conceptCount; c++) {
        const topics = new Set<string>();
        const size = 1 + Math.floor(rand() * 4);
        while (topics.size < size) topics.add(id("70000000", Math.floor(rand() * 8)));
        fanIn[id("c0000000", c)] = [...topics];
      }
      const topics = [];
      for (let t = 0; t < 8; t++) if (rand() < 0.6) topics.push({ curriculumTopicId: id("70000000", t), isCompleted: rand() < 0.6 });
      const done = new Map(topics.map((t) => [t.curriculumTopicId, t.isCompleted]));
      const result = applyPrepConceptProgressRuleV1({ mappingId: id("a1000000", 1), fanIn, topics });
      for (const [conceptId, fan] of Object.entries(fanIn)) {
        const row = result.rows.find((r) => r.conceptId === conceptId);
        expect(row === undefined, conceptId).toBe(!fan.some((t) => done.has(t)));
        if (row) expect(row.isCompleted).toBe(fan.every((t) => done.get(t) === true));
      }
    }
  });

  it("every row carries the rule id; the golden is the NEEDS_HUMAN sign-off fixture", () => {
    expect(GOLDEN.ruleId).toBe(LEARNING_PREP_CONCEPT_PROGRESS_RULE_ID);
    expect(GOLDEN.status).toContain("W7-HUM-PREP-CONCEPT-RULE-SIGNOFF");
    for (const c of GOLDEN.cases) {
      for (const row of (outcome(c.input) as { rows?: Array<{ ruleId: string }> }).rows ?? []) {
        expect(row.ruleId).toBe("prep-concept-progress-v1");
      }
    }
  });
});

describe("W7-D1 prep-concept-progress-v1 — Spring vocabulary pins", () => {
  const java = read(JAVA_RULE);

  it("the Java rule id is the TS one", () => {
    expect(java).toContain(`RULE_ID = "${LEARNING_PREP_CONCEPT_PROGRESS_RULE_ID}"`);
  });

  it("the Java rejection enum lists the TS rejection codes in the same order", () => {
    const body = /enum Rejection \{([^}]*)\}/.exec(java)?.[1] ?? "";
    const names = body
      .split(/[,;]/)
      .map((s) => s.trim())
      .filter((s) => /^[A-Z_]+$/.test(s));
    expect(names).toEqual([...PREP_CONCEPT_PROGRESS_REJECTIONS]);
  });
});

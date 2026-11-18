/**
 * W7-D1 (WAVE7_EXECUTION_BRIEF §2 T2 item 3, T11, §4 W7-D1, D-W7-10) — the TypeScript half of the GLK baseline rule
 * `glk-baseline-v1`:
 *   - every vector of `contracts/conformance/learning.glk-baseline.v1.golden.json` (whose outcomes the Spring
 *     `GlkBaselineRuleGoldenTest` verifies independently) yields exactly its golden result or rejection, as canonical JSON;
 *   - the golden holds the brief's ≥ 12 result cases (1:1 computed / uncomputed, computed 0, N:1 with an uncomputed
 *     contributor, 1:N, each unmapped outcome, a non-canonical key) with their contributor lists;
 *   - 200 input permutations per vector give byte-identical canonical JSON; N:1 scores stay within [min, max];
 *   - the rule id, the outcome vocabulary and the rejection vocabulary are the Spring ones (text pins on the Java source).
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import {
  GLK_BASELINE_REJECTIONS,
  GlkBaselineInputError,
  LEARNING_CONCEPT_RESOLUTION_OUTCOMES,
  LEARNING_GLK_BASELINE_RULE_ID,
  applyGlkBaselineRuleV1,
  learningRuleCanonicalJson,
  type GlkBaselineInput,
  type GlkTopicInput,
} from "../learning-glk-baseline.js";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const read = (rel: string) => readFileSync(path.join(REPO_ROOT, rel), "utf8");
const GOLDEN_PATH = "contracts/conformance/learning.glk-baseline.v1.golden.json";
const JAVA_RULE =
  "services/spring-platform/platform-learning/src/main/java/dev/kpssos/platform/learning/domain/glk/GlkBaselineRuleV1.java";

interface GoldenCase {
  id: string;
  description: string;
  input: GlkBaselineInput;
  expected: unknown;
}
const GOLDEN = JSON.parse(read(GOLDEN_PATH)) as { ruleId: string; status: string; cases: GoldenCase[] };

/** Runs the rule; a rejection becomes `{ rejected: code }` (the golden form). */
function outcome(input: GlkBaselineInput): unknown {
  try {
    return applyGlkBaselineRuleV1(input);
  } catch (e) {
    if (e instanceof GlkBaselineInputError) return { rejected: e.code };
    throw e;
  }
}

/** Seeded mulberry32 — deterministic across runs and engines. */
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

/** A permutation of every order the rule must not depend on: topics, fan-in key order, fan-in lists, concept ids. */
function permute(input: GlkBaselineInput, rand: () => number): GlkBaselineInput {
  const fanIn: Record<string, string[]> = {};
  for (const conceptId of shuffle(Object.keys(input.fanIn), rand)) fanIn[conceptId] = shuffle(input.fanIn[conceptId], rand);
  const topics = shuffle(input.topics, rand).map((t) => ({ ...t, conceptIds: shuffle(t.conceptIds, rand) }));
  return { ...input, fanIn, topics };
}

describe("W7-D1 glk-baseline-v1 — golden vectors (TS half)", () => {
  it("every golden vector yields exactly its expected result or rejection (canonical JSON)", () => {
    expect(GOLDEN.cases.length).toBeGreaterThanOrEqual(12);
    for (const c of GOLDEN.cases) {
      expect(learningRuleCanonicalJson(outcome(c.input)), c.id).toBe(learningRuleCanonicalJson(c.expected));
    }
  });

  it("holds the brief's ≥ 12 result cases, including every unmapped outcome", () => {
    const results = GOLDEN.cases.filter((c) => !("rejected" in (c.expected as object)));
    expect(results.length).toBeGreaterThanOrEqual(12);
    const ids = new Set(GOLDEN.cases.map((c) => c.id));
    for (const required of [
      "one_to_one_computed",
      "one_to_one_uncomputed",
      "one_to_one_computed_zero",
      "many_to_one_one_uncomputed",
      "one_to_many",
      "non_canonical_legacy_uuid_key",
      "mixed_sign_id_order",
      "rejected_duplicate_curriculum_topic",
      ...LEARNING_CONCEPT_RESOLUTION_OUTCOMES.filter((o) => o !== "MAPPED").map((o) => `unmapped_${o.toLowerCase()}`),
    ]) {
      expect(ids.has(required), required).toBe(true);
    }
    expect(new Set(GOLDEN.cases.map((c) => c.id)).size).toBe(GOLDEN.cases.length);
  });

  it("pins the contributor lists the brief requires (1:1, N:1, 1:N)", () => {
    const rows = (id: string) => (GOLDEN.cases.find((c) => c.id === id)?.expected as { rows: Array<{ contributors: Array<Record<string, unknown>> }> }).rows;
    const oneToOne = rows("one_to_one_computed");
    expect(oneToOne).toHaveLength(1);
    expect(oneToOne[0].contributors).toHaveLength(1);
    expect(oneToOne[0].contributors[0].fanOut).toBe(1);

    const manyToOne = rows("many_to_one_one_uncomputed")[0].contributors;
    expect(manyToOne.map((c) => c.computed)).toEqual([true, true, false]);
    expect(manyToOne[2].contributorMasteryScore).toBeNull();

    const oneToMany = rows("one_to_many");
    expect(oneToMany).toHaveLength(2);
    for (const row of oneToMany) {
      expect(row.contributors).toHaveLength(1);
      expect(row.contributors[0].fanOut).toBe(2);
    }
    expect(rows("one_to_one_uncomputed")).toEqual([]);

    // a non-canonical (Core UUID) legacy key on a 1:1 concept: exactly one contributor, fanOut 1, the score carried
    const nonCanonical = rows("non_canonical_legacy_uuid_key");
    expect(nonCanonical).toHaveLength(1);
    expect(nonCanonical[0].contributors).toHaveLength(1);
    expect(nonCanonical[0].contributors[0].fanOut).toBe(1);
    expect(nonCanonical[0].contributors[0].contributorMasteryScore).toBe((nonCanonical[0] as unknown as { masteryScore: number }).masteryScore);

    // one contributor per fan-in topic, never one per legacy row (W7-K counts the fan-in)
    for (const c of GOLDEN.cases) {
      const expected = c.expected as { rows?: Array<{ contributors: Array<{ curriculumTopicId: string }> }> };
      for (const row of expected.rows ?? []) {
        const topics = row.contributors.map((x) => x.curriculumTopicId);
        expect(new Set(topics).size, c.id).toBe(topics.length);
      }
    }
  });

  it("orders ids by lowercase UUID text (PostgreSQL uuid order), across the signed-long boundary", () => {
    const expected = GOLDEN.cases.find((c) => c.id === "mixed_sign_id_order")?.expected as { rows: Array<{ conceptId: string }> };
    expect(expected.rows.map((r) => r.conceptId)).toEqual(["0c000000-0000-4000-8000-000000000001", "fc000000-0000-4000-8000-000000000001"]);
  });

  it("is order independent: 200 permutations of every vector give byte-identical canonical JSON", () => {
    const rand = mulberry32(0x7d1);
    for (const c of GOLDEN.cases) {
      const reference = learningRuleCanonicalJson(outcome(c.input));
      for (let i = 0; i < 200; i++) {
        expect(learningRuleCanonicalJson(outcome(permute(c.input, rand))), `${c.id} permutation ${i}`).toBe(reference);
      }
    }
  });

  it("N:1 invariant: min(computed) ≤ score ≤ max(computed) over 500 seeded random fan-ins", () => {
    const rand = mulberry32(0x61c);
    const id = (prefix: string, n: number) => `${prefix}-0000-4000-8000-${String(n).padStart(12, "0")}`;
    for (let i = 0; i < 500; i++) {
      const size = 1 + Math.floor(rand() * 6);
      const topics: GlkTopicInput[] = [];
      const fan: string[] = [];
      for (let t = 0; t < size; t++) {
        fan.push(id("70000000", t));
        topics.push({
          legacyTopicKey: `k${t}`,
          curriculumTopicId: id("70000000", t),
          outcome: "MAPPED",
          conceptIds: [id("c0000000", 1)],
          masteryScore: Math.floor(rand() * 201) - 50,
          masteryComputed: t === 0 || rand() < 0.7,
        });
      }
      const result = applyGlkBaselineRuleV1({ mappingId: id("a1000000", 1), curriculumVersionId: id("b1000000", 1), fanIn: { [id("c0000000", 1)]: fan }, topics });
      const computed = topics.filter((t) => t.masteryComputed).map((t) => t.masteryScore);
      expect(result.rows).toHaveLength(1);
      expect(result.rows[0].masteryScore).toBeGreaterThanOrEqual(Math.min(...computed));
      expect(result.rows[0].masteryScore).toBeLessThanOrEqual(Math.max(...computed));
      expect(result.rows[0].contributors).toHaveLength(size);
    }
  });

  it("every row carries the baseline provenance and the rule id; the golden is the NEEDS_HUMAN sign-off fixture", () => {
    expect(GOLDEN.ruleId).toBe(LEARNING_GLK_BASELINE_RULE_ID);
    expect(GOLDEN.status).toContain("W7-HUM-GLK-RULE-SIGNOFF");
    for (const c of GOLDEN.cases) {
      const result = outcome(c.input) as { rows?: Array<Record<string, unknown>> };
      for (const row of result.rows ?? []) {
        expect(row).toMatchObject({
          origin: "MIGRATION_BASELINE",
          provenance: "imported_aggregate",
          confidence: "migration_estimate",
          ruleId: "glk-baseline-v1",
        });
      }
    }
  });
});

describe("W7-D1 glk-baseline-v1 — Spring vocabulary pins", () => {
  const java = read(JAVA_RULE);

  it("the Java rule id is the TS one", () => {
    expect(java).toContain(`RULE_ID = "${LEARNING_GLK_BASELINE_RULE_ID}"`);
  });

  it("the Java rejection enum lists the TS rejection codes in the same order", () => {
    const body = /enum Rejection \{([^}]*)\}/.exec(java)?.[1] ?? "";
    const names = body
      .split(/[,;]/)
      .map((s) => s.trim())
      .filter((s) => /^[A-Z_]+$/.test(s));
    expect(names).toEqual([...GLK_BASELINE_REJECTIONS]);
  });
});

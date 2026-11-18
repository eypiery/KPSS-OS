/**
 * W7-D2 — TS mirror of SR merge policy `sr-merge-v1-earliest-due-anchor` (WAVE7_EXECUTION_BRIEF §2 T11, §4 W7-D2):
 *   - every vector of `contracts/conformance/learning.global-sr-merge.v1.golden.json` (verified independently by the
 *     Spring `SrMergeGoldenTest`) yields exactly its golden states, audits and unmapped entries;
 *   - the golden covers the ≥ 18 cases the brief lists, every audit contributor and unmapped entry carries its item's raw
 *     `refType`, and no audit lacks a concept (V019 `sr_merge_audit.concept_id NOT NULL`);
 *   - the result is independent of input order, keeps ≤ 1 state per (user, concept), names every item either in the
 *     audit of each concept it routes to or in exactly one unmapped entry (partition anchor + folded + historical +
 *     unrepresentable + unmapped), and its due set equals the mapped projection of the representable aktif legacy due
 *     set for any date D.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import {
  SR_MERGE_V1_POLICY_ID,
  isRepresentableSrDate,
  mergeSrV1,
  type SrMergeInput,
  type SrMergeLegacyItem,
  type SrMergeResult,
  type SrMergeTopicResolution,
} from "../learning-sr-merge.js";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const GOLDEN_PATH = "contracts/conformance/learning.global-sr-merge.v1.golden.json";

interface GoldenCase {
  name: string;
  covers: string;
  input: SrMergeInput;
  expected: SrMergeResult;
}
const GOLDEN: { policyId: string; cases: GoldenCase[] } = JSON.parse(
  readFileSync(path.join(REPO_ROOT, GOLDEN_PATH), "utf8"),
);

const REQUIRED_CASES = [
  "unknown-status",
  "empty-and-unknown-ref-type",
  "single-aktif-konu",
  "kalici-plus-new-aktif-konu",
  "konu-plus-two-yanlis",
  "two-topics-one-concept",
  "one-topic-two-concepts",
  "only-kalici",
  "only-donduruldu",
  "kalici-plus-aktif",
  "due-tie-lower-step",
  "due-and-step-tie-lowest-id",
  "unrepresentable-date",
  "off-ladder-step",
  "yanlis-on-needs-concept-topic",
  "unknown-key",
  "lapse-max",
  "empty",
];

/** Seeded PRNG (mulberry32) so failures reproduce. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle<T>(xs: readonly T[], next: () => number): T[] {
  const out = [...xs];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function permuted(input: SrMergeInput, next: () => number): SrMergeInput {
  const entries = shuffle(Object.entries(input.topicResolutions), next).map(
    ([k, r]) => [k, { ...r, conceptIds: shuffle(r.conceptIds, next) }] as const,
  );
  return {
    items: shuffle(input.items, next),
    wrongAnswers: shuffle(input.wrongAnswers, next),
    topicResolutions: Object.fromEntries(entries),
  };
}

const uuid = (prefix: string, n: number) => `${prefix}-0000-4000-8000-${String(n).padStart(12, "0")}`;
const LADDER = [1, 3, 7, 14, 30];
const STATUSES = ["aktif", "aktif", "aktif", "kalici", "donduruldu", "pausado", ""];

function randomInput(next: () => number): SrMergeInput {
  const users = [uuid("11111111", 1), uuid("22222222", 2)];
  const concepts = Array.from({ length: 6 }, (_, i) => uuid("c0000000", i + 1));
  const topicResolutions: Record<string, SrMergeTopicResolution> = {};
  for (let t = 0; t < 8; t++) {
    const fan = 1 + Math.floor(next() * 2);
    const ids = new Set<string>();
    while (ids.size < fan) ids.add(concepts[Math.floor(next() * concepts.length)]);
    topicResolutions[`topic-${t}`] = { subjectKey: "matematik", outcome: "MAPPED", conceptIds: [...ids].sort() };
  }
  topicResolutions["topic-blocked"] = { subjectKey: "guncel", outcome: "NEEDS_CONCEPT", conceptIds: [] };
  const topicKeys = [...Object.keys(topicResolutions), "topic-unknown"];
  const wrongAnswers = users.flatMap((userId, u) =>
    Array.from({ length: 4 }, (_, i) => ({
      userId,
      wrongAnswerId: uuid("b0000000", u * 10 + i),
      subjectId: "matematik",
      topicId: topicKeys[Math.floor(next() * topicKeys.length)],
    })),
  );
  const n = Math.floor(next() * 14);
  const items: SrMergeLegacyItem[] = [];
  for (let i = 0; i < n; i++) {
    const u = Math.floor(next() * users.length);
    const kind = next();
    const day = 1 + Math.floor(next() * 28);
    items.push({
      userId: users[u],
      reviewItemId: uuid("a0000000", i),
      refType: kind < 0.55 ? "konu" : kind < 0.95 ? "yanlis" : "",
      topicId: next() < 0.05 ? null : topicKeys[Math.floor(next() * topicKeys.length)],
      wrongAnswerId: uuid("b0000000", u * 10 + Math.floor(next() * 5)),
      currentStep: next() < 0.05 ? 5 : LADDER[Math.floor(next() * LADDER.length)],
      nextReviewDate: next() < 0.05 ? "UNREPRESENTABLE" : `2026-${next() < 0.5 ? "11" : "12"}-${String(day).padStart(2, "0")}`,
      status: STATUSES[Math.floor(next() * STATUSES.length)],
      lapseCount: Math.floor(next() * 6) - 1,
    });
  }
  return { items, wrongAnswers, topicResolutions };
}

/** The concepts a representable aktif item routes to (the mirror's routing, restated independently). */
function mappedConceptsOf(item: SrMergeLegacyItem, input: SrMergeInput): string[] {
  let topic: string | null = null;
  if (item.refType === "konu") topic = item.topicId;
  else if (item.refType === "yanlis") {
    const wa = input.wrongAnswers.find((w) => w.userId === item.userId && w.wrongAnswerId === item.wrongAnswerId);
    topic = wa ? wa.topicId : null;
  }
  if (topic === null) return [];
  const r = input.topicResolutions[topic];
  return r && r.outcome === "MAPPED" ? r.conceptIds : [];
}

describe("W7-D2 SR merge v1 — TS mirror on the cross-runtime golden", () => {
  it("the golden is the v1 policy and covers the ≥ 18 cases of §4 W7-D2", () => {
    expect(GOLDEN.policyId).toBe(SR_MERGE_V1_POLICY_ID);
    expect(GOLDEN.cases.length).toBeGreaterThanOrEqual(18);
    const names = GOLDEN.cases.map((c) => c.name);
    expect(new Set(names).size).toBe(names.length);
    for (const required of REQUIRED_CASES) expect(names).toContain(required);
  });

  it("every golden vector yields exactly its golden states, audits and unmapped entries", () => {
    for (const c of GOLDEN.cases) {
      expect(mergeSrV1(c.input), c.name).toEqual(c.expected);
    }
  });

  it("every audit contributor and unmapped entry carries its item's raw refType; every audit names a concept", () => {
    for (const c of GOLDEN.cases) {
      const refTypeOf = new Map(c.input.items.map((i) => [`${i.userId}|${i.reviewItemId}`, i.refType]));
      for (const audit of c.expected.audits) {
        expect(typeof audit.conceptId, `${c.name}: every audit names a concept`).toBe("string");
        for (const k of audit.contributors) {
          expect(k.refType, `${c.name} ${k.reviewItemId}`).toBe(refTypeOf.get(`${audit.userId}|${k.reviewItemId}`));
        }
      }
      for (const u of c.expected.unmapped) {
        expect(u.refType, `${c.name} ${u.reviewItemId}`).toBe(refTypeOf.get(`${u.userId}|${u.reviewItemId}`));
      }
    }
    const unknown = GOLDEN.cases.find((c) => c.name === "empty-and-unknown-ref-type") as GoldenCase;
    expect(unknown.expected.unmapped.map((u) => [u.refType, u.reason])).toEqual([
      ["", "UNKNOWN_REF_TYPE"],
      ["topic", "UNKNOWN_REF_TYPE"],
      ["KONU", "UNKNOWN_REF_TYPE"],
    ]);
    expect(unknown.expected.audits.map((a) => [a.outcome, a.contributors.map((k) => k.refType)])).toEqual([["ACTIVE", ["konu"]]]);
  });

  it("200 permutations of every golden input give byte-identical canonical JSON", () => {
    const next = rng(7);
    for (const c of GOLDEN.cases) {
      const expected = JSON.stringify(c.expected);
      for (let p = 0; p < 200; p++) expect(JSON.stringify(mergeSrV1(permuted(c.input, next))), c.name).toBe(expected);
    }
  });

  it("random inputs: ≤ 1 state per (user, concept), one audit per (user, concept), every item named once-or-per-concept, partition identity", () => {
    const next = rng(42);
    for (let run = 0; run < 1000; run++) {
      const input = randomInput(next);
      const result = mergeSrV1(input);
      const stateKeys = result.states.map((s) => `${s.userId}|${s.conceptId}`);
      expect(new Set(stateKeys).size).toBe(stateKeys.length);
      const auditKeys = result.audits.map((a) => `${a.userId}|${a.conceptId}`);
      expect(new Set(auditKeys).size).toBe(auditKeys.length);
      for (const k of stateKeys) expect(auditKeys).toContain(k);
      const named = new Set<string>();
      for (const a of result.audits) {
        const by = (d: string) => a.contributors.filter((k) => k.disposition === d).length;
        expect(by("ANCHOR") + by("FOLDED") + by("HISTORICAL") + by("UNREPRESENTABLE")).toBe(a.contributors.length);
        expect(typeof a.conceptId).toBe("string");
        expect(by("ANCHOR")).toBe(a.outcome === "ACTIVE" || a.outcome === "GRADUATED" ? 1 : 0);
        for (const k of a.contributors) named.add(`${a.userId}|${k.reviewItemId}`);
      }
      const unmappedKeys = result.unmapped.map((u) => `${u.userId}|${u.reviewItemId}`);
      expect(new Set(unmappedKeys).size).toBe(unmappedKeys.length);
      for (const item of input.items) {
        const key = `${item.userId}|${item.reviewItemId}`;
        const routes = mappedConceptsOf(item, input).length;
        const inAudits = result.audits.filter((a) => a.userId === item.userId && a.contributors.some((k) => k.reviewItemId === item.reviewItemId)).length;
        expect(inAudits, key).toBe(routes);
        expect(unmappedKeys.includes(key), key).toBe(routes === 0);
      }
      expect(new Set([...named, ...unmappedKeys])).toEqual(new Set(input.items.map((i) => `${i.userId}|${i.reviewItemId}`)));
      expect(JSON.stringify(mergeSrV1(permuted(input, next)))).toBe(JSON.stringify(result));
    }
  });

  it("random inputs: {concepts due ≤ D} = mapped projection of {representable aktif legacy items due ≤ D}", () => {
    const next = rng(99);
    for (let run = 0; run < 1000; run++) {
      const input = randomInput(next);
      const result = mergeSrV1(input);
      const d = `2026-${next() < 0.5 ? "11" : "12"}-${String(1 + Math.floor(next() * 28)).padStart(2, "0")}`;
      const due = new Set(
        result.states.filter((s) => s.scheduleStatus === "ACTIVE" && (s.nextReviewDate as string) <= d).map((s) => `${s.userId}|${s.conceptId}`),
      );
      const projected = new Set<string>();
      for (const item of input.items) {
        const representable = LADDER.includes(item.currentStep) && isRepresentableSrDate(item.nextReviewDate);
        if (item.status !== "aktif" || !representable || (item.nextReviewDate as string) > d) continue;
        for (const conceptId of mappedConceptsOf(item, input)) projected.add(`${item.userId}|${conceptId}`);
      }
      expect(due).toEqual(projected);
    }
  });

  it("date tokens: only fixed-width calendar dates with year 0001..9999 are representable", () => {
    for (const ok of ["2026-11-18", "0001-01-01", "9999-12-31", "2024-02-29", "2000-02-29"]) expect(isRepresentableSrDate(ok)).toBe(true);
    for (const bad of ["UNREPRESENTABLE", "0000-01-01", "2026-02-29", "1900-02-29", "2026-13-01", "2026-11-31", "2026-1-01", " 2026-11-18", "infinity", null]) {
      expect(isRepresentableSrDate(bad)).toBe(false);
    }
  });

  it("a malformed resolution or a duplicate item is a caller bug and throws", () => {
    const base: SrMergeInput = {
      items: [
        { userId: uuid("11111111", 1), reviewItemId: uuid("a0000000", 1), refType: "konu", topicId: "t", wrongAnswerId: null, currentStep: 1, nextReviewDate: "2026-11-20", status: "aktif", lapseCount: 0 },
      ],
      wrongAnswers: [],
      topicResolutions: { t: { subjectKey: null, outcome: "MAPPED", conceptIds: [] } },
    };
    expect(() => mergeSrV1(base)).toThrow(/non-empty iff outcome is MAPPED/);
    expect(() =>
      mergeSrV1({ ...base, items: [base.items[0], base.items[0]], topicResolutions: { t: { subjectKey: null, outcome: "MAPPED", conceptIds: [uuid("c0000000", 1)] } } }),
    ).toThrow(/listed twice/);
  });
});

/**
 * @fileoverview W0-C4 — source/target comparison, invariants, deterministic report.
 *
 * Exercised against Gemini's representative W0 sanitized dataset
 * (`src/test/migration/test-data`) — read only, never modified.
 */

import { describe, expect, it } from "vitest";
import {
  compareRowSets,
  evaluateInvariants,
  makeNoResurrectionInvariant,
  reconcile,
  summarizeReport,
  type ReconcilableRow,
} from "../index";
import { syntheticLearners } from "@/test/migration/test-data";

/** Flatten every learner's topic-progress rows from the W0 dataset. */
function w0TopicProgressRows(): ReconcilableRow[] {
  return syntheticLearners.flatMap((learner) =>
    learner.topicProgress.map((row) => ({ ...row } as unknown as ReconcilableRow)),
  );
}

const IDENTITY = ["userId", "topicId"] as const;

describe("compareRowSets — classification", () => {
  const source = w0TopicProgressRows();

  it("A. identical row-sets reconcile cleanly", () => {
    const target = source.map((row) => ({ ...row }));
    const result = compareRowSets(source, target, { identity: IDENTITY });
    expect(result.mismatches).toEqual([]);
    expect(result.checksums.match).toBe(true);
    expect(result.counts.matchedRows).toBe(source.length);
  });

  it("B. reordered target rows (and reordered keys) still reconcile cleanly", () => {
    const target = [...source]
      .reverse()
      .map((row) => Object.fromEntries(Object.entries(row).reverse()) as ReconcilableRow);
    const result = compareRowSets(source, target, { identity: IDENTITY });
    expect(result.mismatches).toEqual([]);
  });

  it("C. one changed field -> deterministic ROW_HASH_MISMATCH naming the field", () => {
    const target = source.map((row) => ({ ...row }));
    target[0] = { ...target[0], masteryScore: Number(target[0].masteryScore) + 1 };
    const result = compareRowSets(source, target, { identity: IDENTITY });
    const hashMismatches = result.mismatches.filter((m) => m.kind === "ROW_HASH_MISMATCH");
    expect(hashMismatches).toHaveLength(1);
    expect(hashMismatches[0].differingFields).toEqual(["masteryScore"]);
    // no raw values leaked by default — detail carries only opaque hashes
    expect(Object.keys(hashMismatches[0].detail ?? {}).sort()).toEqual(["sourceHash", "targetHash"]);
    expect(hashMismatches[0].detail?.sourceHash).toMatch(/^[0-9a-f]{64}$/);
  });

  it("D. a row missing from the source is ROW_MISSING_SOURCE", () => {
    const target = [...source.map((r) => ({ ...r })), { userId: "ghost", topicId: "t-x", masteryScore: 0 }];
    const result = compareRowSets(source, target, { identity: IDENTITY });
    expect(result.mismatches.some((m) => m.kind === "ROW_MISSING_SOURCE" && m.side === "target")).toBe(true);
  });

  it("E. a row missing from the target is ROW_MISSING_TARGET", () => {
    const target = source.slice(1).map((r) => ({ ...r }));
    const result = compareRowSets(source, target, { identity: IDENTITY });
    expect(result.mismatches.some((m) => m.kind === "ROW_MISSING_TARGET" && m.side === "source")).toBe(true);
  });

  it("F. differing row counts surface COUNT_MISMATCH", () => {
    const target = source.slice(0, -2).map((r) => ({ ...r }));
    const result = compareRowSets(source, target, { identity: IDENTITY });
    const count = result.mismatches.find((m) => m.kind === "COUNT_MISMATCH");
    expect(count?.detail).toEqual({ source: source.length, target: source.length - 2 });
  });

  it("G. content drift surfaces CHECKSUM_MISMATCH", () => {
    const target = source.map((r) => ({ ...r }));
    target[2] = { ...target[2], isCompleted: !target[2].isCompleted };
    const result = compareRowSets(source, target, { identity: IDENTITY });
    expect(result.mismatches.some((m) => m.kind === "CHECKSUM_MISMATCH")).toBe(true);
    expect(result.checksums.match).toBe(false);
  });

  it("flags a logical DUPLICATE_ROW_KEY within a set", () => {
    const withDup = [...source.map((r) => ({ ...r })), { ...source[0] }];
    const result = compareRowSets(withDup, withDup, { identity: IDENTITY });
    expect(result.mismatches.some((m) => m.kind === "DUPLICATE_ROW_KEY")).toBe(true);
  });

  it("includeValues opt-in adds safe scalar values to a hash mismatch", () => {
    const target = source.map((r) => ({ ...r }));
    target[0] = { ...target[0], masteryScore: 999 };
    const result = compareRowSets(source, target, { identity: IDENTITY, includeValues: true });
    const m = result.mismatches.find((x) => x.kind === "ROW_HASH_MISMATCH");
    expect(m?.detail?.["target.masteryScore"]).toBe(999);
  });
});

describe("evaluateInvariants — H. invariant failures are separate", () => {
  it("represents a deletion-resurrection style violation distinctly", () => {
    const check = makeNoResurrectionInvariant("no_resurrection", {
      deletedKeys: ["u1:t1", "u1:t2"],
      liveKeys: ["u1:t2", "u1:t3"],
    });
    const [result] = evaluateInvariants([check], {});
    expect(result.satisfied).toBe(false);
    expect(result.offendingKeys).toEqual(["u1:t2"]);
  });

  it("sorts results by name and rejects duplicate invariant names", () => {
    const ok = { name: "b_ok", description: "d", evaluate: () => ({ satisfied: true }) };
    const bad = { name: "a_bad", description: "d", evaluate: () => ({ satisfied: false }) };
    expect(evaluateInvariants([ok, bad], {}).map((r) => r.name)).toEqual(["a_bad", "b_ok"]);
    expect(() => evaluateInvariants([ok, ok], {})).toThrow(/Duplicate invariant/);
  });

  it("a passing invariant does not create a mismatch in the report", () => {
    const source = w0TopicProgressRows();
    const report = reconcile({
      scope: "user_topic_progress",
      source,
      target: source.map((r) => ({ ...r })),
      compare: { identity: IDENTITY },
      invariants: [{ name: "always_true", description: "d", evaluate: () => ({ satisfied: true }) }],
    });
    expect(report.status).toBe("CLEAN");
    expect(report.summary.INVARIANT_VIOLATION).toBe(0);
  });

  it("mixes a data mismatch and an invariant violation into status MIXED", () => {
    const source = w0TopicProgressRows();
    const target = source.slice(1).map((r) => ({ ...r }));
    const report = reconcile({
      scope: "user_topic_progress",
      source,
      target,
      compare: { identity: IDENTITY },
      invariants: [{ name: "fails", description: "d", evaluate: () => ({ satisfied: false, detail: "boom" }) }],
    });
    expect(report.status).toBe("MIXED");
    expect(report.summary.INVARIANT_VIOLATION).toBe(1);
    expect(report.mismatches.some((m) => m.kind === "INVARIANT_VIOLATION" && m.key === "fails")).toBe(true);
  });
});

describe("reconcile — I. deterministic, machine-readable report", () => {
  const source = w0TopicProgressRows();

  it("produces a byte-identical report across repeated runs", () => {
    const target = source.map((r) => ({ ...r }));
    target[0] = { ...target[0], masteryScore: 1 };
    target.splice(3, 1);

    const run = () =>
      JSON.stringify(
        reconcile({ scope: "user_topic_progress", source, target, compare: { identity: IDENTITY } }),
      );

    expect(run()).toBe(run());
  });

  it("has a fixed-key summary and no timestamp field", () => {
    const report = reconcile({
      scope: "user_topic_progress",
      source,
      target: source.map((r) => ({ ...r })),
      compare: { identity: IDENTITY },
    });
    expect(Object.keys(report.summary).sort()).toEqual(
      [
        "CHECKSUM_MISMATCH",
        "COUNT_MISMATCH",
        "DUPLICATE_ROW_KEY",
        "INVARIANT_VIOLATION",
        "ROW_HASH_MISMATCH",
        "ROW_MISSING_SOURCE",
        "ROW_MISSING_TARGET",
        "invariantViolations",
      ].sort(),
    );
    expect(JSON.stringify(report)).not.toMatch(/"(generatedAt|timestamp|createdAt|ranAt)"/);
    expect(report.status).toBe("CLEAN");
  });

  it("sorts mismatches deterministically by (kind, key)", () => {
    const target = source.map((r) => ({ ...r }));
    target[0] = { ...target[0], masteryScore: 5 };
    target[1] = { ...target[1], isCompleted: !target[1].isCompleted };
    const kinds = reconcile({
      scope: "s",
      source,
      target,
      compare: { identity: IDENTITY },
    }).mismatches.map((m) => m.kind);
    // set-level kinds first, row-level after
    expect(kinds.indexOf("CHECKSUM_MISMATCH")).toBeLessThan(kinds.lastIndexOf("ROW_HASH_MISMATCH"));
  });

  it("summarizeReport returns only safe metadata", () => {
    const summary = summarizeReport(
      reconcile({
        scope: "user_topic_progress",
        source,
        target: source.map((r) => ({ ...r })),
        compare: { identity: IDENTITY },
      }),
    );
    expect(summary).toMatchObject({ scope: "user_topic_progress", status: "CLEAN", mode: "FULL" });
  });

  it("records SAMPLED mode + sample metadata without sampling itself", () => {
    const sample = source.slice(0, 3);
    const report = reconcile({
      scope: "user_topic_progress",
      source: sample,
      target: sample.map((r) => ({ ...r })),
      compare: { identity: IDENTITY },
      mode: "SAMPLED",
      sampled: { totalSource: source.length, totalTarget: source.length, comparedKeys: 3, strategy: "first-n" },
    });
    expect(report.mode).toBe("SAMPLED");
    expect(report.sampled?.strategy).toBe("first-n");
  });
});

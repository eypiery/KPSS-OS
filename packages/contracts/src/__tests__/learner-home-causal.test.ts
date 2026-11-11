/**
 * @fileoverview W4-R — the causal read-your-writes surface of `@kpss/contracts` (`learner-home-causal.ts`;
 * docs/architecture/W4O_TO_W4T_READ_PATH.md "W4-R"; PLATFORM_ARCHITECTURE §R6).
 *
 * The owner-side recorder (last stream wins, same stream keeps the max, invalid input ignored, nothing recorded → no
 * field), the token predicate, the highwater algebra (canonical order, per source the max), the strict wire form
 * (round trip, every malformed shape refused), the read-api coverage rule and the BFF's fail-safe reconciliation and
 * per-tile "behind" rule over the contract's tile → source map.
 */

import { describe, expect, it } from "vitest";
import {
  LEARNER_HOME_CAUSAL_PARAM_MAX_LENGTH,
  LEARNER_HOME_SOURCE_NAMES,
  LEARNER_HOME_TILE_NAMES,
  LEARNER_HOME_TILE_SOURCES,
  causalWriteOf,
  computeLearnerHomeCausalCoverage,
  createCausalWriteRecorder,
  formatLearnerHomeCausalHighwater,
  isCausalWriteToken,
  isLearnerHomeTileBehind,
  mergeCausalHighwater,
  normalizeCausalHighwater,
  parseLearnerHomeCausalHighwater,
  reconcileLearnerHomeCausalCoverage,
  withCausalWrite,
  type LearnerHomeSourceFreshness,
} from "../index.js";

describe("W4-R — the per-command recorder", () => {
  it("records nothing until an event is recorded; withCausalWrite then leaves the body untouched", () => {
    const r = createCausalWriteRecorder();
    expect(r.token()).toBeUndefined();
    const body = { ok: true };
    expect(withCausalWrite(body, r)).toBe(body);
    expect(withCausalWrite(body, undefined)).toBe(body);
    r.recordEvents("planner.days", []);
    expect(r.token()).toBeUndefined();
  });

  it("keeps the max of one stream, and the LAST stream recorded when several are", () => {
    const r = createCausalWriteRecorder();
    r.recordEvents("planner.days", [{ aggregateVersion: 4 }, { aggregateVersion: 6 }, { aggregateVersion: 5 }]);
    expect(r.token()).toEqual({ stream: "planner.days", streamSequence: 6 });
    r.record("planner.days", 3);
    expect(r.token()).toEqual({ stream: "planner.days", streamSequence: 6 });
    r.record("assessment.exams", 2);
    expect(r.token()).toEqual({ stream: "assessment.exams", streamSequence: 2 });
    expect(withCausalWrite({ success: true }, r)).toEqual({ success: true, causal: { stream: "assessment.exams", streamSequence: 2 } });
  });

  it("ignores events without a producer sequence and invalid positions", () => {
    const r = createCausalWriteRecorder();
    r.recordEvents("planner.days", [{ aggregateVersion: undefined }, { aggregateVersion: 0 }, { aggregateVersion: "7" }, { aggregateVersion: 1.5 }, {}]);
    r.record("not.a.source" as never, 3);
    r.record("planner.days", Number.MAX_SAFE_INTEGER + 1);
    expect(r.token()).toBeUndefined();
  });

  it("hands out a copy: mutating a token never changes the recorder", () => {
    const r = createCausalWriteRecorder();
    r.record("progress.review_items", 9);
    const t = r.token()!;
    t.streamSequence = 1;
    expect(r.token()).toEqual({ stream: "progress.review_items", streamSequence: 9 });
  });
});

describe("W4-R — the token predicate (BFF side: never trust an unvalidated body)", () => {
  it("accepts exactly a known source and a safe sequence >= 1", () => {
    expect(isCausalWriteToken({ stream: "planner.days", streamSequence: 1 })).toBe(true);
    expect(isCausalWriteToken({ stream: "planner.days", streamSequence: 1, extra: "tolerated" })).toBe(true);
    for (const bad of [null, [], "planner.days:1", { stream: "planner.days" }, { stream: "planner", streamSequence: 1 }, { stream: "planner.days", streamSequence: 0 }, { stream: "planner.days", streamSequence: "1" }, { stream: "planner.days", streamSequence: 2 ** 53 }]) {
      expect(isCausalWriteToken(bad), JSON.stringify(bad)).toBe(false);
    }
  });

  it("causalWriteOf reads only a valid `causal` field, as a fresh object", () => {
    expect(causalWriteOf({ ok: true, causal: { stream: "analytics.insights", streamSequence: 3, x: 1 } })).toEqual({ stream: "analytics.insights", streamSequence: 3 });
    for (const body of [null, undefined, "x", { ok: true }, { causal: null }, { causal: { stream: "x", streamSequence: 1 } }]) {
      expect(causalWriteOf(body), JSON.stringify(body)).toBeUndefined();
    }
  });
});

describe("W4-R — the highwater and its wire form", () => {
  it("normalizes to one token per source (the max) in the contract's source order, dropping invalid tokens", () => {
    expect(
      normalizeCausalHighwater([
        { stream: "analytics.insights", streamSequence: 2 },
        { stream: "planner.days", streamSequence: 5 },
        { stream: "planner.days", streamSequence: 9 },
        { stream: "bogus", streamSequence: 1 },
        { stream: "progress.study_sessions", streamSequence: 0 },
      ]),
    ).toEqual([
      { stream: "planner.days", streamSequence: 9 },
      { stream: "analytics.insights", streamSequence: 2 },
    ]);
    expect(mergeCausalHighwater([{ stream: "planner.days", streamSequence: 9 }], { stream: "planner.days", streamSequence: 3 })).toEqual([{ stream: "planner.days", streamSequence: 9 }]);
    expect(mergeCausalHighwater([], undefined)).toEqual([]);
  });

  it("formats canonically and parses back; the largest highwater stays within the parameter bound", () => {
    const hw = [
      { stream: "progress.review_items", streamSequence: 4 },
      { stream: "planner.days", streamSequence: 12 },
    ] as const;
    expect(formatLearnerHomeCausalHighwater(hw)).toBe("planner.days:12,progress.review_items:4");
    expect(parseLearnerHomeCausalHighwater("progress.review_items:4,planner.days:12")).toEqual(normalizeCausalHighwater(hw));
    expect(formatLearnerHomeCausalHighwater([])).toBe("");
    const largest = LEARNER_HOME_SOURCE_NAMES.map((stream) => ({ stream, streamSequence: Number.MAX_SAFE_INTEGER }));
    const wire = formatLearnerHomeCausalHighwater(largest);
    expect(wire.length).toBeLessThanOrEqual(LEARNER_HOME_CAUSAL_PARAM_MAX_LENGTH);
    expect(parseLearnerHomeCausalHighwater(wire)).toEqual(largest);
  });

  it("refuses every malformed wire form", () => {
    for (const bad of [
      undefined,
      "",
      "planner.days",
      "planner.days:",
      ":1",
      "planner.days:0",
      "planner.days:01",
      "planner.days:-1",
      "planner.days:1.0",
      "planner.days:9007199254740992",
      "planner.days:1,planner.days:2",
      "Planner.Days:1",
      "unknown.source:1",
      "planner.days:1,",
      ",planner.days:1",
      "planner.days:1 ",
      "planner.days:1;assessment.exams:1",
      `${LEARNER_HOME_SOURCE_NAMES.map((s) => `${s}:1`).join(",")},planner.days:2`,
      `planner.days:1${",".repeat(LEARNER_HOME_CAUSAL_PARAM_MAX_LENGTH)}`,
    ]) {
      expect(parseLearnerHomeCausalHighwater(bad), String(bad)).toBeNull();
    }
  });
});

describe("W4-R — coverage (read-api) and the behind rule (BFF)", () => {
  const sources: LearnerHomeSourceFreshness[] = [
    { source: "progress.study_sessions", watermark: 7, streamState: "LIVE" },
    { source: "planner.days", watermark: 12, streamState: "GAP" },
    { source: "assessment.exams", watermark: 0, streamState: "WARMING" },
    { source: "progress.review_items", watermark: 5, streamState: "QUARANTINED" },
  ];

  it("covered iff the applied watermark is at or past the highwater; a missing source is never covered", () => {
    expect(
      computeLearnerHomeCausalCoverage(sources, [
        { stream: "analytics.insights", streamSequence: 1 },
        { stream: "planner.days", streamSequence: 12 },
        { stream: "progress.study_sessions", streamSequence: 8 },
        { stream: "assessment.exams", streamSequence: 1 },
        { stream: "progress.review_items", streamSequence: 2 },
      ]),
    ).toEqual([
      { source: "progress.study_sessions", highwater: 8, covered: false },
      { source: "planner.days", highwater: 12, covered: true },
      { source: "assessment.exams", highwater: 1, covered: false },
      { source: "progress.review_items", highwater: 2, covered: true },
      { source: "analytics.insights", highwater: 1, covered: false },
    ]);
    expect(computeLearnerHomeCausalCoverage(sources, [])).toEqual([]);
  });

  it("reconciliation fails safe and ignores sources outside the highwater", () => {
    const hw = [{ stream: "planner.days", streamSequence: 10 }, { stream: "assessment.exams", streamSequence: 3 }] as const;
    expect(reconcileLearnerHomeCausalCoverage("garbage", hw)).toEqual([
      { source: "planner.days", highwater: 10, covered: false },
      { source: "assessment.exams", highwater: 3, covered: false },
    ]);
    expect(
      reconcileLearnerHomeCausalCoverage(
        [
          { source: "planner.days", highwater: 11, covered: true }, // a higher reported highwater covers ours
          { source: "assessment.exams", highwater: 3, covered: true },
          { source: "analytics.insights", highwater: 1, covered: false }, // not asked for: ignored
        ],
        hw,
      ),
    ).toEqual([
      { source: "planner.days", highwater: 10, covered: true },
      { source: "assessment.exams", highwater: 3, covered: true },
    ]);
  });

  it("a tile is behind iff one of ITS sources is uncovered; no coverage means nothing is behind", () => {
    for (const source of LEARNER_HOME_SOURCE_NAMES) {
      const coverage = [{ source, highwater: 1, covered: false }];
      for (const tile of LEARNER_HOME_TILE_NAMES) {
        expect(isLearnerHomeTileBehind(tile, coverage), `${tile}/${source}`).toBe(LEARNER_HOME_TILE_SOURCES[tile].includes(source));
      }
      expect(LEARNER_HOME_TILE_NAMES.some((tile) => isLearnerHomeTileBehind(tile, [{ source, highwater: 1, covered: true }]))).toBe(false);
    }
    expect(isLearnerHomeTileBehind("streak", undefined)).toBe(false);
    expect(isLearnerHomeTileBehind("streak", [])).toBe(false);
  });
});

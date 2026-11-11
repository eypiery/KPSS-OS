/**
 * W4-P / W4-Q — the LearnerHome rollout flags: LEARNER_HOME_COMPARE (off | sample:N | on, default by NODE_ENV, fail safe)
 * and LEARNER_HOME_TILES (comma list; W4-S: unset = every tile, an explicit value — even empty — = exactly the listed
 * tiles, the rollback), plus the per-load sampling decision.
 */

import { describe, expect, it } from "vitest";
import { LEARNER_HOME_TILE_NAMES } from "@kpss/contracts";
import { parseLearnerHomeCompare, parseLearnerHomeTiles, readLearnerHomeFlags, shouldCompareThisLoad } from "../flags";

describe("LEARNER_HOME_COMPARE", () => {
  it("defaults to on in development and off everywhere else (production builds, tests, unset NODE_ENV)", () => {
    expect(parseLearnerHomeCompare(undefined, "development")).toEqual({ mode: { kind: "on" }, valid: true });
    expect(parseLearnerHomeCompare("", "development")).toEqual({ mode: { kind: "on" }, valid: true });
    expect(parseLearnerHomeCompare("   ", "development")).toEqual({ mode: { kind: "on" }, valid: true });
    expect(parseLearnerHomeCompare(undefined, "production")).toEqual({ mode: { kind: "off" }, valid: true });
    expect(parseLearnerHomeCompare(undefined, "test")).toEqual({ mode: { kind: "off" }, valid: true });
    expect(parseLearnerHomeCompare(undefined, undefined)).toEqual({ mode: { kind: "off" }, valid: true });
  });

  it("an explicit value overrides the default in both directions", () => {
    expect(parseLearnerHomeCompare("off", "development").mode).toEqual({ kind: "off" });
    expect(parseLearnerHomeCompare("on", "production").mode).toEqual({ kind: "on" });
    expect(parseLearnerHomeCompare(" ON ", "production").mode).toEqual({ kind: "on" });
  });

  it("parses sample:N and sample:N% as a percentage in 0..100", () => {
    expect(parseLearnerHomeCompare("sample:10", "production")).toEqual({ mode: { kind: "sample", percent: 10 }, valid: true });
    expect(parseLearnerHomeCompare("sample:10%", "production")).toEqual({ mode: { kind: "sample", percent: 10 }, valid: true });
    expect(parseLearnerHomeCompare("SAMPLE: 2.5 %", "production")).toEqual({ mode: { kind: "sample", percent: 2.5 }, valid: true });
    expect(parseLearnerHomeCompare("sample:0", "development")).toEqual({ mode: { kind: "off" }, valid: true });
    expect(parseLearnerHomeCompare("sample:100", "production")).toEqual({ mode: { kind: "on" }, valid: true });
  });

  it("is off (fail safe) and invalid for anything it cannot parse, even in development", () => {
    for (const raw of ["yes", "true", "1", "sample", "sample:", "sample:-5", "sample:101", "sample:abc", "sample:10x", "on,off"]) {
      expect(parseLearnerHomeCompare(raw, "development"), raw).toEqual({ mode: { kind: "off" }, valid: false });
    }
  });
});

describe("LEARNER_HOME_TILES", () => {
  it("W4-S: unset defaults to every tile, in schema order", () => {
    const flag = parseLearnerHomeTiles(undefined);
    expect([...flag.tiles]).toEqual([...LEARNER_HOME_TILE_NAMES]);
    expect(flag.tiles.size).toBe(9);
    expect(flag.unknownCount).toBe(0);
    expect(flag.defaulted).toBe(true);
  });

  it("W4-S rollback: an explicit empty (or blank) value serves no tile — the full pre-cutover fan-out", () => {
    for (const raw of ["", "   ", " , ,", ","]) {
      const flag = parseLearnerHomeTiles(raw);
      expect([...flag.tiles], JSON.stringify(raw)).toEqual([]);
      expect(flag.unknownCount, JSON.stringify(raw)).toBe(0);
      expect(flag.defaulted, JSON.stringify(raw)).toBe(false);
    }
  });

  it("W4-S rollback: an explicit list serves exactly the listed tiles, never the default", () => {
    const flag = parseLearnerHomeTiles("examTrend");
    expect([...flag.tiles]).toEqual(["examTrend"]);
    expect(flag.defaulted).toBe(false);
  });

  it("a list of only unknown names serves no tile (fail safe towards the fan-out, never the all-tiles default)", () => {
    const flag = parseLearnerHomeTiles("all,*,none");
    expect([...flag.tiles]).toEqual([]);
    expect(flag.unknownCount).toBe(3);
    expect(flag.defaulted).toBe(false);
  });

  it("the default set is a fresh copy per parse (a caller cannot mutate the next request's default)", () => {
    const first = parseLearnerHomeTiles(undefined).tiles as Set<string>;
    first.delete("streak");
    expect(parseLearnerHomeTiles(undefined).tiles.has("streak")).toBe(true);
  });

  it("parses a comma list (trimmed, case-insensitive, de-duplicated) in schema order", () => {
    const flag = parseLearnerHomeTiles(" streak ,TODAYTASKS,examTrend,streak");
    expect([...flag.tiles]).toEqual(["todayTasks", "examTrend", "streak"]);
    expect(flag.unknownCount).toBe(0);
  });

  it("accepts every tile name and ignores (but counts) unknown names", () => {
    expect([...parseLearnerHomeTiles(LEARNER_HOME_TILE_NAMES.join(",")).tiles]).toEqual([...LEARNER_HOME_TILE_NAMES]);
    const flag = parseLearnerHomeTiles("streak,streek,all,*");
    expect([...flag.tiles]).toEqual(["streak"]);
    expect(flag.unknownCount).toBe(3);
  });
});

describe("readLearnerHomeFlags", () => {
  it("reads both flags from the given environment", () => {
    const flags = readLearnerHomeFlags({ NODE_ENV: "production", LEARNER_HOME_COMPARE: "sample:25", LEARNER_HOME_TILES: "activeInsight" });
    expect(flags.compare.mode).toEqual({ kind: "sample", percent: 25 });
    expect([...flags.tiles.tiles]).toEqual(["activeInsight"]);
    expect(readLearnerHomeFlags({ NODE_ENV: "development" }).compare.mode).toEqual({ kind: "on" });
  });

  it("W4-S: an environment without LEARNER_HOME_TILES serves every tile; LEARNER_HOME_TILES= (empty) serves none", () => {
    expect([...readLearnerHomeFlags({ NODE_ENV: "production" }).tiles.tiles]).toEqual([...LEARNER_HOME_TILE_NAMES]);
    expect([...readLearnerHomeFlags({ NODE_ENV: "production", LEARNER_HOME_TILES: "" }).tiles.tiles]).toEqual([]);
    // compare mode is independent of the cutover: still off in production, on in development, explicit values honoured
    expect(readLearnerHomeFlags({ NODE_ENV: "production" }).compare.mode).toEqual({ kind: "off" });
    expect(readLearnerHomeFlags({ NODE_ENV: "development" }).compare.mode).toEqual({ kind: "on" });
    expect(readLearnerHomeFlags({ NODE_ENV: "production", LEARNER_HOME_COMPARE: "sample:5" }).compare.mode).toEqual({ kind: "sample", percent: 5 });
  });
});

describe("shouldCompareThisLoad (sampling)", () => {
  it("never for off, always for on (the random source is not even consulted)", () => {
    const random = () => {
      throw new Error("must not sample");
    };
    expect(shouldCompareThisLoad({ kind: "off" }, random)).toBe(false);
    expect(shouldCompareThisLoad({ kind: "on" }, random)).toBe(true);
  });

  it("compares a load iff random * 100 < N for sample:N", () => {
    const mode = { kind: "sample", percent: 10 } as const;
    expect(shouldCompareThisLoad(mode, () => 0)).toBe(true);
    expect(shouldCompareThisLoad(mode, () => 0.0999)).toBe(true);
    expect(shouldCompareThisLoad(mode, () => 0.1)).toBe(false);
    expect(shouldCompareThisLoad(mode, () => 0.99)).toBe(false);
  });

  it("samples about N% of loads over a deterministic sequence", () => {
    let i = 0;
    const random = () => ((i++ * 7919) % 1000) / 1000; // a full-period permutation of 0.000 … 0.999
    const compared = Array.from({ length: 1000 }, () => shouldCompareThisLoad({ kind: "sample", percent: 25 }, random)).filter(Boolean).length;
    expect(compared).toBe(250);
  });
});

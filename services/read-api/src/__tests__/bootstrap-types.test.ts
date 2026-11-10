/**
 * @fileoverview W4-J-T01 — bootstrap domain types: invariant guards, status discriminants, error contract.
 */

import { describe, expect, it } from "vitest";
import {
  BOOTSTRAP_FAILURE_CODES,
  BootstrapInvariantError,
  assertConsistentPageWatermarks,
  assertPaginatedSnapshotPage,
  assertProgressSnapshotWatermark,
  assertStudySessionSnapshotPayload,
  isAttached,
  isProgressSnapshotWatermark,
  type BootstrapOrchestrationResult,
  type LearnerAccountEligibility,
  type PaginatedSnapshotPage,
  type PreparationBaselineResult,
} from "../bootstrap/types.js";

const wm = { stream: "progress.study-session", streamSequence: 7 };
const page = (over: Partial<Record<keyof PaginatedSnapshotPage, unknown>> = {}) => ({ watermark: wm, items: [], nextCursor: null, ...over });

describe("watermark invariant", () => {
  it("accepts a named stream with a non-negative safe-integer sequence (0 included)", () => {
    expect(isProgressSnapshotWatermark(wm)).toBe(true);
    expect(isProgressSnapshotWatermark({ stream: "s", streamSequence: 0 })).toBe(true);
  });

  it("rejects an empty stream, negative / fractional / unsafe / non-numeric sequences and non-objects", () => {
    for (const bad of [
      null,
      "x",
      { stream: "", streamSequence: 1 },
      { stream: "  ", streamSequence: 1 },
      { stream: "s", streamSequence: -1 },
      { stream: "s", streamSequence: 1.5 },
      { stream: "s", streamSequence: Number.MAX_SAFE_INTEGER + 1 },
      { stream: "s", streamSequence: "1" },
      { stream: "s" },
    ]) {
      expect(isProgressSnapshotWatermark(bad), JSON.stringify(bad)).toBe(false);
      expect(() => assertProgressSnapshotWatermark(bad)).toThrow(BootstrapInvariantError);
    }
  });
});

describe("page and payload invariants", () => {
  it("accepts a last page (null cursor) and a middle page (opaque cursor)", () => {
    expect(() => assertPaginatedSnapshotPage(page())).not.toThrow();
    expect(() => assertPaginatedSnapshotPage(page({ nextCursor: "opaque==" }))).not.toThrow();
  });

  it("rejects an empty cursor, an undefined cursor, non-array items and a bad watermark", () => {
    for (const bad of [page({ nextCursor: "" }), page({ nextCursor: undefined }), page({ items: {} }), page({ watermark: { stream: "s", streamSequence: -2 } }), null]) {
      expect(() => assertPaginatedSnapshotPage(bad)).toThrow(BootstrapInvariantError);
    }
  });

  it("requires user, preparation, watermark and items on the payload", () => {
    const ok = { userId: "u", preparationId: "p", watermark: wm, items: [] };
    expect(() => assertStudySessionSnapshotPayload(ok)).not.toThrow();
    for (const bad of [{ ...ok, userId: "" }, { ...ok, preparationId: " " }, { ...ok, watermark: null }, { ...ok, items: undefined }, undefined, null]) {
      expect(() => assertStudySessionSnapshotPayload(bad)).toThrow(BootstrapInvariantError);
    }
  });

  it("pages of one snapshot must share one watermark; drift or no pages is refused", () => {
    const a = page() as PaginatedSnapshotPage;
    expect(assertConsistentPageWatermarks([a])).toEqual(wm);
    expect(assertConsistentPageWatermarks([a, { ...a, nextCursor: "c" }])).toEqual(wm);
    expect(() => assertConsistentPageWatermarks([a, { ...a, watermark: { ...wm, streamSequence: 8 } }])).toThrow(/disagree/);
    expect(() => assertConsistentPageWatermarks([a, { ...a, watermark: { ...wm, stream: "other" } }])).toThrow(/disagree/);
    expect(() => assertConsistentPageWatermarks([])).toThrow(BootstrapInvariantError);
  });
});

describe("status discriminants", () => {
  it("narrows eligibility and baseline unions on `status`", () => {
    const describeEligibility = (e: LearnerAccountEligibility): string => (e.status === "eligible" ? e.userId : e.reason);
    expect(describeEligibility({ status: "eligible", userId: "u" })).toBe("u");
    expect(describeEligibility({ status: "ineligible", userId: "u", reason: "SUSPENDED" })).toBe("SUSPENDED");
    const prep = (b: PreparationBaselineResult): string | null => (b.status === "resolved" ? b.preparationId : null);
    expect(prep({ status: "resolved", userId: "u", preparationId: "p" })).toBe("p");
    expect(prep({ status: "absent", userId: "u" })).toBeNull();
  });

  it("only the `attached` result is the L4-writing outcome", () => {
    const results: BootstrapOrchestrationResult[] = [
      { status: "attached", userId: "u", preparationId: "p", watermark: wm, itemCount: 2, streamState: "LIVE" },
      { status: "skipped_ineligible", userId: "u", reason: "r" },
      { status: "skipped_no_baseline", userId: "u" },
      { status: "skipped_fenced", userId: "u", preparationId: "p" },
      { status: "failed", userId: "u", code: "SNAPSHOT_UNAVAILABLE", message: "m" },
    ];
    expect(results.map(isAttached)).toEqual([true, false, false, false, false]);
    expect(new Set(results.map((r) => r.status)).size).toBe(5);
  });
});

describe("error contract", () => {
  it("BootstrapInvariantError is an Error with a stable code and name", () => {
    const e = new BootstrapInvariantError("boom");
    expect(e).toBeInstanceOf(Error);
    expect(e.code).toBe("BOOTSTRAP_INVARIANT_VIOLATION");
    expect(e.name).toBe("BootstrapInvariantError");
    expect(e.message).toBe("boom");
  });

  it("failure codes are a closed, unique, upper-snake set", () => {
    expect(new Set(BOOTSTRAP_FAILURE_CODES).size).toBe(BOOTSTRAP_FAILURE_CODES.length);
    expect(BOOTSTRAP_FAILURE_CODES.every((c) => /^[A-Z]+(?:_[A-Z]+)*$/.test(c))).toBe(true);
    expect(BOOTSTRAP_FAILURE_CODES).toEqual([
      "ELIGIBILITY_UNAVAILABLE",
      "BASELINE_UNAVAILABLE",
      "SNAPSHOT_UNAVAILABLE",
      "SNAPSHOT_WATERMARK_DRIFT",
      "ATTACHMENT_FAILED",
    ]);
  });
});

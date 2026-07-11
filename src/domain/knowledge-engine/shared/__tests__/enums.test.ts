import { describe, expect, it } from "vitest";
import {
  KE_STATUS_VALUES,
  KE_SUBJECT_VALUES,
  isKeStatus,
  isKeSubject,
  isConceptLifecycleOp,
  isResolutionMode,
  isReviewOutcome,
} from "../enums";

/**
 * Content Spec §17.1 — durum makinesi tam sıra: draft, review, approved,
 * published, deprecated, archived. Bu test, dondurulmuş değer kümesinin
 * sessizce değişmediğini (drift) doğrular.
 */
describe("KE_STATUS_VALUES — Content Spec §17.1", () => {
  it("tam sırayı korur", () => {
    expect(KE_STATUS_VALUES).toEqual(["draft", "review", "approved", "published", "deprecated", "archived"]);
  });

  it("isKeStatus yalnızca kayıtlı değerleri kabul eder", () => {
    expect(isKeStatus("draft")).toBe(true);
    expect(isKeStatus("in_progress")).toBe(false);
  });
});

describe("KE_SUBJECT_VALUES — Content Spec §7.3, §10.2", () => {
  it("sabit beş alanı korur", () => {
    expect(KE_SUBJECT_VALUES).toEqual(["matematik", "tarih", "cografya", "vatandaslik", "turkce"]);
  });

  it("isKeSubject kayıtlı olmayan alanı reddeder", () => {
    expect(isKeSubject("fizik")).toBe(false);
  });
});

describe("diğer sabit kümeler", () => {
  it("isResolutionMode yalnızca pinned/tracking kabul eder", () => {
    expect(isResolutionMode("pinned")).toBe(true);
    expect(isResolutionMode("cached")).toBe(false);
  });

  it("isReviewOutcome yalnızca approve/rework/reject kabul eder", () => {
    expect(isReviewOutcome("approve")).toBe(true);
    expect(isReviewOutcome("pending")).toBe(false);
  });

  it("isConceptLifecycleOp Content Spec §7.5'in altı operasyonunu kabul eder", () => {
    for (const op of ["rename", "alias", "merge", "split", "deprecate", "redirect"]) {
      expect(isConceptLifecycleOp(op)).toBe(true);
    }
    expect(isConceptLifecycleOp("delete")).toBe(false);
  });
});

/**
 * @fileoverview W4-O — the ONE shared implementation of the pure dashboard (LearnerHome) formulas
 * (`packages/contracts/src/learner-home-metrics.ts`; docs/architecture/W4O_TO_W4T_READ_PATH.md "W4-O").
 *
 * Every expected value is written by hand from the dashboard rules (`src/app/(app)/dashboard-data.ts`,
 * `src/application/daily-metrics.ts`, `src/lib/resnapshot-inputs.ts`, the owner queries it mirrors) — never derived
 * from the implementation under test. Hermetic: no clock, no I/O.
 */

import { describe, expect, it } from "vitest";

import * as contracts from "../index.js";
import {
  LEARNER_HOME_AT_RISK_LIMIT,
  LEARNER_HOME_INSIGHT_SEVERITY_RANK,
  calculateDisciplineScore,
  compareExamsNewestFirst,
  compareInsightsForStrip,
  computeLearnerHomeDisciplineScore,
  computeLearnerHomeProgramStart,
  computeStreakEndingAt,
  countDueReviewItems,
  daysBetweenIsoDates,
  deriveLearnerHomeExamTrend,
  deriveLearnerHomeWeekSummary,
  examTotalNet,
  isActiveProgramDay,
  isInLearnerHomeWeekWindow,
  isNeutralProgramDay,
  isReviewItemDue,
  learnerHomeWeekWindow,
  selectActiveInsight,
  selectAtRiskReviewItems,
  selectDueReviewItems,
  shiftIsoDate,
  type LearnerHomeInsightInput,
  type LearnerHomeReviewItemInput,
} from "../learner-home-metrics.js";

const A = "00000000-0000-4000-8000-00000000000a";
const B = "00000000-0000-4000-8000-00000000000b";
const C = "00000000-0000-4000-8000-00000000000c";
const D = "00000000-0000-4000-8000-00000000000d";

describe("W4-O metrics — the shared surface is reachable through the @kpss/contracts barrel", () => {
  it("exports the same function objects", () => {
    expect(contracts.calculateDisciplineScore).toBe(calculateDisciplineScore);
    expect(contracts.computeStreakEndingAt).toBe(computeStreakEndingAt);
    expect(contracts.deriveLearnerHomeWeekSummary).toBe(deriveLearnerHomeWeekSummary);
    expect(contracts.countDueReviewItems).toBe(countDueReviewItems);
    expect(contracts.selectActiveInsight).toBe(selectActiveInsight);
  });
});

describe("W4-O metrics — calculateDisciplineScore (Bölüm 3.4; RT2-13)", () => {
  const base = { tasksTotal: 4, tasksCompleted: 2, questionsTarget: 100, questionsActual: 50, reviewsDue: 10, reviewsDone: 5 };

  it("no planned task → null (neutral day)", () => {
    expect(calculateDisciplineScore({ ...base, tasksTotal: 0, tasksCompleted: 0 })).toBeNull();
  });

  it("0.5 × tasks + 0.3 × questions + 0.2 × reviews, rounded to an integer percentage", () => {
    expect(calculateDisciplineScore(base)).toBe(50); // 0.5*0.5 + 0.3*0.5 + 0.2*0.5
    expect(calculateDisciplineScore({ ...base, tasksCompleted: 4, questionsActual: 100, reviewsDone: 10 })).toBe(100);
    expect(calculateDisciplineScore({ ...base, tasksCompleted: 1, questionsActual: 0, reviewsDone: 0 })).toBe(13); // 12.5 → 13
    expect(calculateDisciplineScore({ ...base, tasksCompleted: 0, questionsActual: 0, reviewsDone: 0 })).toBe(0);
  });

  it("each ratio is capped at 1 (extra questions give no bonus) and a zero target counts as met", () => {
    expect(calculateDisciplineScore({ ...base, tasksCompleted: 0, questionsActual: 500, reviewsDone: 0 })).toBe(30);
    expect(calculateDisciplineScore({ ...base, tasksCompleted: 0, questionsActual: 0, questionsTarget: 0, reviewsDue: 0, reviewsDone: 0 })).toBe(50);
  });
});

describe("W4-O metrics — computeStreakEndingAt (P1-G Exit Gate #2)", () => {
  const act = { isNeutralDay: false, isActive: true };
  const idle = { isNeutralDay: false, isActive: false };
  const neutral = { isNeutralDay: true, isActive: false };

  it("counts active non-neutral days back from the last day; neutral days are transparent; an idle day breaks", () => {
    expect(computeStreakEndingAt([])).toBe(0);
    expect(computeStreakEndingAt([act, act, act])).toBe(3);
    expect(computeStreakEndingAt([act, idle, act, act])).toBe(2);
    expect(computeStreakEndingAt([act, act, neutral, act])).toBe(3);
    expect(computeStreakEndingAt([act, act, idle])).toBe(0);
    expect(computeStreakEndingAt([neutral, neutral])).toBe(0);
    expect(computeStreakEndingAt([act, { isNeutralDay: true, isActive: true }, act])).toBe(2);
  });
});

describe("W4-O metrics — day classification", () => {
  it("a buffer, rest or sinav-phase day is neutral (the Planner is_neutral expression)", () => {
    expect(isNeutralProgramDay({ isBuffer: true, isRestDay: false, phase: "temel" })).toBe(true);
    expect(isNeutralProgramDay({ isBuffer: false, isRestDay: true, phase: "temel" })).toBe(true);
    expect(isNeutralProgramDay({ isBuffer: false, isRestDay: false, phase: "sinav" })).toBe(true);
    for (const phase of ["temel", "gelisim", "deneme", "taper", null]) {
      expect(isNeutralProgramDay({ isBuffer: false, isRestDay: false, phase }), String(phase)).toBe(false);
    }
  });

  it("a day is active with a completed task or at least one answered question", () => {
    expect(isActiveProgramDay({ hasCompletedTask: true, questionsAnswered: 0 })).toBe(true);
    expect(isActiveProgramDay({ hasCompletedTask: false, questionsAnswered: 1 })).toBe(true);
    expect(isActiveProgramDay({ hasCompletedTask: false, questionsAnswered: 0 })).toBe(false);
  });

  it("today's discipline score: null on a neutral day, otherwise the formula with reviews 0/0", () => {
    const day = { isNeutralDay: false, tasksTotal: 4, tasksCompleted: 2, questionsTarget: 100, questionsActual: 50 };
    expect(computeLearnerHomeDisciplineScore(day)).toBe(60); // 0.25 + 0.15 + 0.2 (empty review queue counts as met)
    expect(computeLearnerHomeDisciplineScore({ ...day, isNeutralDay: true })).toBeNull();
    expect(computeLearnerHomeDisciplineScore({ ...day, tasksTotal: 0, tasksCompleted: 0 })).toBeNull();
  });
});

describe("W4-O metrics — calendar helpers, week window, program start", () => {
  it("shifts and diffs ISO dates across month / year / leap boundaries", () => {
    expect(shiftIsoDate("2026-03-01", -1)).toBe("2026-02-28");
    expect(shiftIsoDate("2028-03-01", -1)).toBe("2028-02-29");
    expect(shiftIsoDate("2026-12-31", 1)).toBe("2027-01-01");
    expect(daysBetweenIsoDates("2026-11-11", "2026-11-14")).toBe(3);
    expect(daysBetweenIsoDates("2026-11-14", "2026-11-11")).toBe(-3);
  });

  it("the week window is today-7 .. today-1 (inclusive); today is outside it", () => {
    const w = learnerHomeWeekWindow("2026-11-03");
    expect(w).toEqual({ from: "2026-10-27", to: "2026-11-02" });
    expect(isInLearnerHomeWeekWindow("2026-10-27", w)).toBe(true);
    expect(isInLearnerHomeWeekWindow("2026-11-02", w)).toBe(true);
    expect(isInLearnerHomeWeekWindow("2026-10-26", w)).toBe(false);
    expect(isInLearnerHomeWeekWindow("2026-11-03", w)).toBe(false);
  });

  it("the week summary is null with neither a planned task nor a questions target; reviews are 0/0", () => {
    const totals = { tasksTotal: 0, tasksCompleted: 0, tasksCarried: 0, questionsTarget: 0, questionsActual: 42 };
    expect(deriveLearnerHomeWeekSummary(totals)).toBeNull();
    expect(deriveLearnerHomeWeekSummary({ ...totals, questionsTarget: 10 })).toEqual({
      tasksCompleted: 0,
      tasksTotal: 0,
      tasksCarried: 0,
      questionsActual: 42,
      questionsTarget: 10,
      reviewsDone: 0,
      reviewsDue: 0,
    });
    expect(deriveLearnerHomeWeekSummary({ ...totals, tasksTotal: 3, tasksCompleted: 2, tasksCarried: 1 })).toEqual({
      tasksCompleted: 2,
      tasksTotal: 3,
      tasksCarried: 1,
      questionsActual: 42,
      questionsTarget: 0,
      reviewsDone: 0,
      reviewsDue: 0,
    });
  });

  it("the program-start notice exists only while the first day is in the future", () => {
    expect(computeLearnerHomeProgramStart(null, "2026-11-11")).toBeNull();
    expect(computeLearnerHomeProgramStart("2026-11-11", "2026-11-11")).toBeNull();
    expect(computeLearnerHomeProgramStart("2026-11-01", "2026-11-11")).toBeNull();
    expect(computeLearnerHomeProgramStart("2026-11-12", "2026-11-11")).toEqual({ startsInDays: 1, startDate: "2026-11-12" });
    expect(computeLearnerHomeProgramStart("2026-12-01", "2026-11-11")).toEqual({ startsInDays: 20, startDate: "2026-12-01" });
  });
});

describe("W4-O metrics — due review items (Progress due query; counted once)", () => {
  const items: LearnerHomeReviewItemInput[] = [
    { id: D, status: "aktif", nextReviewDate: "2026-11-11" },
    { id: B, status: "aktif", nextReviewDate: "2026-11-09" },
    { id: C, status: "aktif", nextReviewDate: "2026-11-12" },
    { id: A, status: "aktif", nextReviewDate: "2026-11-11" },
    { id: "00000000-0000-4000-8000-0000000000e1", status: "tamamlandi", nextReviewDate: "2026-11-01" },
    { id: "00000000-0000-4000-8000-0000000000e2", status: "aktif", nextReviewDate: "2026-11-10" },
  ];

  it("due = aktif AND nextReviewDate <= today", () => {
    expect(isReviewItemDue({ id: A, status: "aktif", nextReviewDate: "2026-11-11" }, "2026-11-11")).toBe(true);
    expect(isReviewItemDue({ id: A, status: "aktif", nextReviewDate: "2026-11-12" }, "2026-11-11")).toBe(false);
    expect(isReviewItemDue({ id: A, status: "tamamlandi", nextReviewDate: "2026-11-01" }, "2026-11-11")).toBe(false);
  });

  it("the review queue count counts each due item ONCE (4 here; the fan-out's dueToday + overdue would say 6)", () => {
    expect(countDueReviewItems(items, "2026-11-11")).toBe(4);
    expect(countDueReviewItems([], "2026-11-11")).toBe(0);
  });

  it("due items are earliest first, equal dates by id ascending; the at-risk tile takes the first 3", () => {
    expect(selectDueReviewItems(items, "2026-11-11").map((i) => i.id)).toEqual([B, "00000000-0000-4000-8000-0000000000e2", A, D]);
    expect(LEARNER_HOME_AT_RISK_LIMIT).toBe(3);
    expect(selectAtRiskReviewItems(items, "2026-11-11").map((i) => i.id)).toEqual([B, "00000000-0000-4000-8000-0000000000e2", A]);
    expect(selectAtRiskReviewItems(items.slice(0, 1), "2026-11-11").map((i) => i.id)).toEqual([D]);
  });

  it("does not mutate its input", () => {
    const copy = items.map((i) => ({ ...i }));
    selectDueReviewItems(items, "2026-11-11");
    expect(items).toEqual(copy);
  });
});

describe("W4-O metrics — the insight strip (first aktif by severity, then recency)", () => {
  const mk = (id: string, severity: LearnerHomeInsightInput["severity"], createdAt: string, status = "aktif"): LearnerHomeInsightInput => ({
    id,
    status,
    severity,
    createdAt,
  });

  it("kritik > uyari > bilgi", () => {
    expect(LEARNER_HOME_INSIGHT_SEVERITY_RANK).toEqual({ kritik: 3, uyari: 2, bilgi: 1 });
    const picked = selectActiveInsight([mk(A, "bilgi", "2026-11-10T10:00:00Z"), mk(B, "kritik", "2026-11-01T10:00:00Z"), mk(C, "uyari", "2026-11-11T10:00:00Z")]);
    expect(picked?.id).toBe(B);
  });

  it("equal severity → most recent; fractional seconds compare by instant, not by string", () => {
    expect(selectActiveInsight([mk(A, "uyari", "2026-11-10T10:00:00Z"), mk(B, "uyari", "2026-11-10T10:00:00.5Z")])?.id).toBe(B);
    expect(selectActiveInsight([mk(A, "uyari", "2026-11-10T10:00:00.000001Z"), mk(B, "uyari", "2026-11-10T10:00:00Z")])?.id).toBe(A);
    expect(compareInsightsForStrip(mk(A, "uyari", "2026-11-10T10:00:00.1Z"), mk(B, "uyari", "2026-11-10T10:00:00.100000Z"))).toBeLessThan(0); // full tie → id
  });

  it("only aktif insights qualify; none → null", () => {
    expect(selectActiveInsight([mk(A, "kritik", "2026-11-10T10:00:00Z", "okundu"), mk(B, "bilgi", "2026-11-01T10:00:00Z")])?.id).toBe(B);
    expect(selectActiveInsight([mk(A, "kritik", "2026-11-10T10:00:00Z", "arsiv")])).toBeNull();
    expect(selectActiveInsight([])).toBeNull();
  });
});

describe("W4-O metrics — exam trend", () => {
  it("total net = sum of subject nets, rounded to two decimals, independent of the subject order", () => {
    expect(examTotalNet([])).toBe(0);
    expect(examTotalNet([0.1, 0.2])).toBe(0.3);
    expect(examTotalNet([10.25, -2.5, 30.75])).toBe(38.5);
    expect(examTotalNet([30.75, 10.25, -2.5])).toBe(examTotalNet([-2.5, 30.75, 10.25]));
  });

  it("newest first: date desc, then creation instant desc, then id asc", () => {
    const exams = [
      { id: A, date: "2026-11-01", createdAt: "2026-11-01T09:00:00Z" },
      { id: B, date: "2026-11-05", createdAt: "2026-11-05T08:00:00Z" },
      { id: C, date: "2026-11-05", createdAt: "2026-11-05T08:00:00.25Z" },
      { id: D, date: "2026-11-05", createdAt: "2026-11-05T08:00:00.25Z" },
    ];
    expect([...exams].sort(compareExamsNewestFirst).map((e) => e.id)).toEqual([C, D, B, A]);
  });

  it("latest and previous total net; one exam → previous null; none → null", () => {
    expect(deriveLearnerHomeExamTrend([])).toBeNull();
    expect(deriveLearnerHomeExamTrend([61.25])).toEqual({ latestNet: 61.25, previousNet: null });
    expect(deriveLearnerHomeExamTrend([61.25, 58, 40])).toEqual({ latestNet: 61.25, previousNet: 58 });
  });
});

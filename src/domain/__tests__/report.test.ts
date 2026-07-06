import { describe, expect, it } from "vitest";
import { deriveDailyMetrics, type DailyRawData } from "../report";

function baseInput(overrides: Partial<DailyRawData> = {}): DailyRawData {
  return {
    totalQuestions: 60,
    totalCorrect: 50,
    totalWrong: 8,
    totalBlank: 2,
    perSubject: {},
    studyMinutes: 90,
    tasksTotal: 4,
    tasksCompleted: 4,
    tasksCarried: 0,
    questionsTarget: 60,
    reviewsDue: 5,
    reviewsDone: 5,
    isNeutralDay: false,
    previousStreak: 3,
    ...overrides,
  };
}

describe("deriveDailyMetrics", () => {
  it("nötr günde discipline_score null'dur ve streak aynı kalır (RT2-13)", () => {
    const result = deriveDailyMetrics(
      baseInput({ isNeutralDay: true, tasksTotal: 0, tasksCompleted: 0, totalQuestions: 0 }),
    );
    expect(result.disciplineScore).toBeNull();
    expect(result.streak).toBe(3);
  });

  it("aktif ve verimli günde streak +1 artar", () => {
    const result = deriveDailyMetrics(baseInput());
    expect(result.disciplineScore).not.toBeNull();
    expect(result.streak).toBe(4);
  });

  it("aktif günde hiçbir şey yapılmamışsa streak sıfırlanır", () => {
    const result = deriveDailyMetrics(
      baseInput({ totalQuestions: 0, tasksCompleted: 0, reviewsDone: 0 }),
    );
    expect(result.streak).toBe(0);
  });

  it("ham veriyi olduğu gibi snapshot'a taşır (toplamlar/per-subject)", () => {
    const perSubject = { "subj-1": { questionCount: 30, correct: 25, wrong: 4, blank: 1 } };
    const result = deriveDailyMetrics(baseInput({ perSubject }));
    expect(result.perSubject).toBe(perSubject);
    expect(result.totalCorrect).toBe(50);
    expect(result.tasksCarried).toBe(0);
  });

  it("is_neutral_day bayrağını snapshot'a doğru yansıtır", () => {
    const neutral = deriveDailyMetrics(baseInput({ isNeutralDay: true }));
    const active = deriveDailyMetrics(baseInput({ isNeutralDay: false }));
    expect(neutral.isNeutralDay).toBe(true);
    expect(active.isNeutralDay).toBe(false);
  });
});

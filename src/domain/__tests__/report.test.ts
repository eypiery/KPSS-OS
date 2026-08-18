import { describe, expect, it } from "vitest";
import { computeStreakEndingAt, deriveDailyMetrics, getIsoWeekDateRange, type DailyRawData, type DayActivityState } from "../report";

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

/**
 * P1-G Exit Gate #2 — `computeStreakEndingAt` (ham `program_days` +
 * aktivite geçmişinden, geriye doğru tek geçişte) ile ESKİ forward-
 * recursive tanımın (`deriveDailyMetrics`'in `previousStreak` zincirini
 * gün gün İLERİYE doğru simüle ederek) AYNI sonucu ürettiğini kanıtlar —
 * yeni fonksiyon streak TANIMINI değiştirmiyor, yalnızca hesaplama
 * yönünü (çapraz-gün `daily_metrics` okuması gerektirmeyecek şekilde)
 * değiştiriyor.
 */
function forwardRecursiveStreak(days: DayActivityState[]): number {
  let previousStreak = 0;
  for (const day of days) {
    const result = deriveDailyMetrics({
      totalQuestions: day.isActive ? 10 : 0,
      totalCorrect: 0,
      totalWrong: 0,
      totalBlank: 0,
      perSubject: {},
      studyMinutes: 0,
      tasksTotal: 0,
      tasksCompleted: 0,
      tasksCarried: 0,
      questionsTarget: 0,
      reviewsDue: 0,
      reviewsDone: 0,
      isNeutralDay: day.isNeutralDay,
      previousStreak,
    });
    previousStreak = result.streak;
  }
  return previousStreak;
}

describe("computeStreakEndingAt — raw-source eşdeğerlik kanıtı (forward-recursive tanıma karşı)", () => {
  const active: DayActivityState = { isNeutralDay: false, isActive: true };
  const inactive: DayActivityState = { isNeutralDay: false, isActive: false };
  const neutral: DayActivityState = { isNeutralDay: true, isActive: false };

  const sequences: { name: string; days: DayActivityState[] }[] = [
    { name: "tek aktif gün", days: [active] },
    { name: "3 ardışık aktif gün", days: [active, active, active] },
    { name: "aktif → inaktif (kırılır) → aktif (yeniden 1'den)", days: [active, active, inactive, active] },
    { name: "aktif → nötr (şeffaf) → aktif (kesintisiz devam)", days: [active, active, neutral, active] },
    { name: "nötr ile başlar (previousStreak=0 taşınır)", days: [neutral, neutral, active, active] },
    { name: "uzun karışık zincir", days: [active, neutral, active, inactive, active, active, neutral, active, active, active] },
    { name: "tamamen nötr (hiç kırılma/artış yok)", days: [neutral, neutral, neutral] },
    { name: "tamamen inaktif", days: [inactive, inactive] },
  ];

  for (const { name, days } of sequences) {
    it(`"${name}" dizisinde forward-recursive ile birebir eşit sonuç üretir`, () => {
      expect(computeStreakEndingAt(days)).toBe(forwardRecursiveStreak(days));
    });
  }

  it("boş dizi için 0 döner (programın ilk gününden önceki durum)", () => {
    expect(computeStreakEndingAt([])).toBe(0);
  });
});

describe("getIsoWeekDateRange", () => {
  it("bilinen bir ISO hafta için Pazartesi–Pazar aralığını üretir", () => {
    expect(getIsoWeekDateRange("2026-W28")).toEqual({ startDate: "2026-07-06", endDate: "2026-07-12" });
  });

  it("insight-rules.ts'teki getIsoWeekString ile ters yönde tutarlıdır (round-trip)", () => {
    // 2026-07-07 -> "2026-W28" (insight-rules.test.ts'te doğrulandı); bu tarih
    // o haftanın aralığı içinde olmalı.
    const range = getIsoWeekDateRange("2026-W28");
    expect("2026-07-07" >= range.startDate && "2026-07-07" <= range.endDate).toBe(true);
  });

  it("yıl sınırındaki haftada (2026-W53) doğru aralığı üretir", () => {
    expect(getIsoWeekDateRange("2026-W53")).toEqual({ startDate: "2026-12-28", endDate: "2027-01-03" });
  });

  it("geçersiz formatta hata fırlatır", () => {
    expect(() => getIsoWeekDateRange("2026-28")).toThrow();
    expect(() => getIsoWeekDateRange("not-a-week")).toThrow();
  });
});

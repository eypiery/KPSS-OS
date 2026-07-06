import { describe, expect, it } from "vitest";
import { calculateDisciplineScore } from "../discipline";

describe("calculateDisciplineScore", () => {
  it("sıfır-payda kuralı: planlanan görev sayısı 0 ise null döner (RT2-13)", () => {
    expect(
      calculateDisciplineScore({
        tasksTotal: 0,
        tasksCompleted: 0,
        questionsTarget: 0,
        questionsActual: 0,
        reviewsDue: 0,
        reviewsDone: 0,
      }),
    ).toBeNull();
  });

  it("tüm bileşenler tam karşılandığında 100 döner", () => {
    expect(
      calculateDisciplineScore({
        tasksTotal: 5,
        tasksCompleted: 5,
        questionsTarget: 60,
        questionsActual: 60,
        reviewsDue: 10,
        reviewsDone: 10,
      }),
    ).toBe(100);
  });

  it("ağırlıklı formülü doğru uygular: 0.5×görev + 0.3×soru + 0.2×tekrar", () => {
    // görev %50, soru %100, tekrar %0 → 0.5*0.5 + 0.3*1 + 0.2*0 = 0.55 → 55
    expect(
      calculateDisciplineScore({
        tasksTotal: 4,
        tasksCompleted: 2,
        questionsTarget: 60,
        questionsActual: 60,
        reviewsDue: 10,
        reviewsDone: 0,
      }),
    ).toBe(55);
  });

  it("fazla soru çözmek bonus vermez — oran %100'de tavanlanır", () => {
    const withExtra = calculateDisciplineScore({
      tasksTotal: 4,
      tasksCompleted: 4,
      questionsTarget: 60,
      questionsActual: 200, // hedefin çok üzerinde
      reviewsDue: 10,
      reviewsDone: 10,
    });
    const withExact = calculateDisciplineScore({
      tasksTotal: 4,
      tasksCompleted: 4,
      questionsTarget: 60,
      questionsActual: 60,
      reviewsDue: 10,
      reviewsDone: 10,
    });
    expect(withExtra).toBe(100);
    expect(withExtra).toBe(withExact);
  });

  it("soru hedefi 0 ise (o gün soru_cozumu yok) bileşen cezalandırmaz", () => {
    expect(
      calculateDisciplineScore({
        tasksTotal: 2,
        tasksCompleted: 2,
        questionsTarget: 0,
        questionsActual: 0,
        reviewsDue: 5,
        reviewsDone: 5,
      }),
    ).toBe(100);
  });

  it("bekleyen tekrar yoksa (reviewsDue=0) tekrar bileşeni tam sayılır", () => {
    expect(
      calculateDisciplineScore({
        tasksTotal: 2,
        tasksCompleted: 2,
        questionsTarget: 60,
        questionsActual: 60,
        reviewsDue: 0,
        reviewsDone: 0,
      }),
    ).toBe(100);
  });

  it("hiçbir şey yapılmadığında 0 döner", () => {
    expect(
      calculateDisciplineScore({
        tasksTotal: 4,
        tasksCompleted: 0,
        questionsTarget: 60,
        questionsActual: 0,
        reviewsDue: 10,
        reviewsDone: 0,
      }),
    ).toBe(0);
  });
});

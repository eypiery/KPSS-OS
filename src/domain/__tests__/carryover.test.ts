import { describe, expect, it } from "vitest";
import { decideTaskCarry, shouldMoveForRestDay } from "../carryover";

describe("decideTaskCarry", () => {
  it("tamamlanmış görev devretmez", () => {
    expect(
      decideTaskCarry({
        status: "tamamlandi",
        type: "konu_calisma",
        carryCount: 0,
        targetQuestions: null,
        completedQuestions: 0,
      }),
    ).toEqual({ action: "no_carry" });
  });

  it("iptal edilmiş görev devretmez", () => {
    expect(
      decideTaskCarry({
        status: "iptal",
        type: "soru_cozumu",
        carryCount: 0,
        targetQuestions: 30,
        completedQuestions: 0,
      }),
    ).toEqual({ action: "no_carry" });
  });

  it("bekleyen konu_calisma görevi olduğu gibi devreder", () => {
    expect(
      decideTaskCarry({
        status: "bekliyor",
        type: "konu_calisma",
        carryCount: 0,
        targetQuestions: null,
        completedQuestions: 0,
      }),
    ).toEqual({ action: "carry", targetQuestions: null });
  });

  it("2 devir sınırına ulaşan görev bir daha devretmez (carry_blocked)", () => {
    expect(
      decideTaskCarry({
        status: "bekliyor",
        type: "konu_calisma",
        carryCount: 2,
        targetQuestions: null,
        completedQuestions: 0,
      }),
    ).toEqual({ action: "carry_blocked" });
  });

  it("soru_cozumu kısmi tamamlanmışsa yalnızca kalan miktar devreder (RT2-05)", () => {
    expect(
      decideTaskCarry({
        status: "bekliyor",
        type: "soru_cozumu",
        carryCount: 0,
        targetQuestions: 30,
        completedQuestions: 20,
      }),
    ).toEqual({ action: "carry", targetQuestions: 10 });
  });

  it("soru_cozumu hedefi SUM ile zaten karşılanmışsa devretmez (status güncellenmemiş olsa bile)", () => {
    expect(
      decideTaskCarry({
        status: "bekliyor",
        type: "soru_cozumu",
        carryCount: 0,
        targetQuestions: 30,
        completedQuestions: 30,
      }),
    ).toEqual({ action: "no_carry" });
  });

  it("soru_cozumu kısmi tamamlanmış ama 2 devir sınırına ulaşmışsa engellenir", () => {
    expect(
      decideTaskCarry({
        status: "bekliyor",
        type: "soru_cozumu",
        carryCount: 2,
        targetQuestions: 30,
        completedQuestions: 10,
      }),
    ).toEqual({ action: "carry_blocked" });
  });
});

describe("shouldMoveForRestDay", () => {
  it("bekleyen görevler taşınır", () => {
    expect(shouldMoveForRestDay("bekliyor")).toBe(true);
  });

  it("tamamlanmış/iptal/devredilmiş görevler taşınmaz", () => {
    expect(shouldMoveForRestDay("tamamlandi")).toBe(false);
    expect(shouldMoveForRestDay("iptal")).toBe(false);
    expect(shouldMoveForRestDay("devredildi")).toBe(false);
  });
});

import { describe, expect, it } from "vitest";
import {
  evaluateBehavioralRule,
  evaluateCarryBlockedRule,
  evaluateExamTrendRule,
  evaluateReviewBacklogRule,
  evaluateWeakTopicRule,
  evaluateWeightDeviationRule,
  getIsoWeekString,
} from "../insight-rules";

describe("getIsoWeekString", () => {
  it("yıl ortasında beklenen ISO hafta string'ini üretir", () => {
    // 2026-07-07 Salı — ISO takvimde 2026-W28.
    expect(getIsoWeekString(new Date("2026-07-07T00:00:00Z"))).toBe("2026-W28");
  });

  it("yıl sınırında bir sonraki takvim yılının başındaki günü doğru şekilde önceki ISO yılın son haftasına atar", () => {
    // ISO 8601: 2027-01-01 Cuma, henüz 2027-W01 başlamadığı için 2026-W53'e aittir
    // (o haftanın Perşembe'si 2026 içinde kalır — ISO 8601 kuralı).
    expect(getIsoWeekString(new Date("2027-01-01T00:00:00Z"))).toBe("2026-W53");
    expect(getIsoWeekString(new Date("2027-01-04T00:00:00Z"))).toBe("2027-W01");
  });
});

describe("evaluateWeakTopicRule (R1)", () => {
  const base = {
    subjectId: "subj-1",
    subjectName: "Matematik",
    topicId: "topic-1",
    topicName: "Türev",
    isoWeek: "2026-W28",
  };

  it("min 20 sorudan az ise tetiklenmez (veri yetersiz)", () => {
    expect(
      evaluateWeakTopicRule({ ...base, accumulatedQuestions: 19, last50AccuracyPct: 10 }),
    ).toBeNull();
  });

  it("doğruluk %60 eşiğinde veya üstündeyse tetiklenmez", () => {
    expect(
      evaluateWeakTopicRule({ ...base, accumulatedQuestions: 30, last50AccuracyPct: 60 }),
    ).toBeNull();
  });

  it("min 20 soru VE doğruluk < %60 ise 'uyari' üretir ve dedupe_key hafta bazlıdır", () => {
    const signal = evaluateWeakTopicRule({ ...base, accumulatedQuestions: 25, last50AccuracyPct: 45 });
    expect(signal).toMatchObject({
      ruleKey: "R1",
      type: "zayif_konu",
      severity: "uyari",
      subjectId: "subj-1",
      topicId: "topic-1",
      dedupeKey: "R1:topic:topic-1:2026-W28",
    });
  });
});

describe("evaluateExamTrendRule (R2/R3)", () => {
  const base = { subjectId: "subj-1", subjectName: "Türkçe", latestExamId: "exam-3" };

  it("3'ten az veri noktası varsa tetiklenmez", () => {
    expect(evaluateExamTrendRule({ ...base, lastThreeNetsChronological: [10, 8] })).toBeNull();
  });

  it("ardışık düşüşte R2 (kritik) üretir", () => {
    const signal = evaluateExamTrendRule({ ...base, lastThreeNetsChronological: [30, 25, 20] });
    expect(signal).toMatchObject({
      ruleKey: "R2",
      type: "dusus_trendi",
      severity: "kritik",
      dedupeKey: "R2:subject:subj-1:exam-3",
    });
  });

  it("ardışık yükselişte R3 (bilgi) üretir", () => {
    const signal = evaluateExamTrendRule({ ...base, lastThreeNetsChronological: [20, 25, 30] });
    expect(signal).toMatchObject({
      ruleKey: "R3",
      type: "yukselis_trendi",
      severity: "bilgi",
      dedupeKey: "R3:subject:subj-1:exam-3",
    });
  });

  it("düşüş/yükseliş yoksa (dalgalı) tetiklenmez", () => {
    expect(evaluateExamTrendRule({ ...base, lastThreeNetsChronological: [20, 30, 25] })).toBeNull();
  });

  it("düz seyirde (eşitlik) tetiklenmez — kesin ardışıklık şart", () => {
    expect(evaluateExamTrendRule({ ...base, lastThreeNetsChronological: [20, 20, 20] })).toBeNull();
  });
});

describe("evaluateReviewBacklogRule (R4)", () => {
  it("eşiğin (10) altında/eşitse tetiklenmez", () => {
    expect(evaluateReviewBacklogRule({ overdueCount: 10, isoWeek: "2026-W28" })).toBeNull();
  });

  it("eşiği aşınca 'uyari' üretir", () => {
    const signal = evaluateReviewBacklogRule({ overdueCount: 11, isoWeek: "2026-W28" });
    expect(signal).toMatchObject({
      ruleKey: "R4",
      type: "tekrar_birikimi",
      severity: "uyari",
      dedupeKey: "R4:global:2026-W28",
    });
  });
});

describe("evaluateBehavioralRule (R5)", () => {
  const base = { subjectId: "subj-1", subjectName: "Tarih", isoWeek: "2026-W28" };

  it("toplam yanlış 8'in altındaysa tetiklenmez", () => {
    expect(
      evaluateBehavioralRule({ ...base, reasonCounts: { dikkat_hatasi: 7 } }),
    ).toBeNull();
  });

  it("baskın neden payı %50'nin altındaysa tetiklenmez", () => {
    expect(
      evaluateBehavioralRule({
        ...base,
        reasonCounts: { dikkat_hatasi: 4, bilgi_eksigi: 4, yorum_hatasi: 2 },
      }),
    ).toBeNull();
  });

  it("min 8 yanlış VE baskın neden payı ≥ %50 ise 'uyari' üretir", () => {
    const signal = evaluateBehavioralRule({
      ...base,
      reasonCounts: { dikkat_hatasi: 6, bilgi_eksigi: 2 },
    });
    expect(signal).toMatchObject({
      ruleKey: "R5",
      type: "davranissal",
      severity: "uyari",
      dedupeKey: "R5:subject:subj-1:2026-W28",
    });
    expect(signal?.body).toContain("dikkat_hatasi");
  });
});

describe("evaluateWeightDeviationRule (R7, faz-farkında)", () => {
  const base = {
    subjectId: "subj-1",
    subjectName: "Coğrafya",
    isoWeek: "2026-W28",
  };

  it("sapma 6 puan veya altındaysa tetiklenmez", () => {
    expect(
      evaluateWeightDeviationRule({
        ...base,
        cumulativeTargetSharePct: 20,
        actualSharePct: 26,
        phase: "gelisim",
      }),
    ).toBeNull();
  });

  it("Temel fazda büyük sapmada bile yalnızca 'bilgi' üretir, asla 'kritik' değil", () => {
    const signal = evaluateWeightDeviationRule({
      ...base,
      cumulativeTargetSharePct: 20,
      actualSharePct: 50,
      phase: "temel",
    });
    expect(signal?.severity).toBe("bilgi");
  });

  it("Gelişim/Deneme/Taper fazlarında sapma > 6 puan ise 'uyari' üretir (asla 'kritik' değil)", () => {
    for (const phase of ["gelisim", "deneme", "taper"] as const) {
      const signal = evaluateWeightDeviationRule({
        ...base,
        cumulativeTargetSharePct: 20,
        actualSharePct: 50,
        phase,
      });
      expect(signal?.severity).toBe("uyari");
    }
  });

  it("negatif sapmada (az çalışılmış) da kümülatif hedefe göre ölçer", () => {
    const signal = evaluateWeightDeviationRule({
      ...base,
      cumulativeTargetSharePct: 30,
      actualSharePct: 10,
      phase: "gelisim",
    });
    expect(signal).toMatchObject({ ruleKey: "R7", dedupeKey: "R7:subject:subj-1:2026-W28" });
    expect(signal?.body).toContain("-20 puan");
  });
});

describe("evaluateCarryBlockedRule (R8)", () => {
  it("verilen görev için koşulsuz bir 'uyari' sinyali üretir", () => {
    const signal = evaluateCarryBlockedRule({
      taskId: "task-1",
      taskTitle: "Matematik soru seti",
      subjectId: "subj-1",
      topicId: "topic-1",
    });
    expect(signal).toMatchObject({
      ruleKey: "R8",
      type: "devir_tikanmasi",
      severity: "uyari",
      dedupeKey: "R8:task:task-1",
    });
  });
});

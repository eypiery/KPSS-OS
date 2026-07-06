import { describe, expect, it } from "vitest";
import { parseAndValidateMasterProgram } from "../parse-master-program";

/**
 * Implementation Plan Bölüm 26.1 (S1 Entegrasyon): "seed doğrulama script'i
 * (gün=82, ders kotaları v3 ile eşleşir — R-7)". Bu test, dönüştürme
 * script'inin gerçek v3 dokümanına (docs/master-program/) karşı tüm
 * sayısal doğrulamaları geçtiğini ve doğru yapılandırılmış çıktı ürettiğini
 * doğrular.
 */
describe("parseAndValidateMasterProgram", () => {
  const result = parseAndValidateMasterProgram();

  it("82 gün üretir (81 çalışma + 1 sınav, Bölüm 3.5)", () => {
    expect(result.output.days).toHaveLength(82);
  });

  it("faz gün sayıları Bölüm 3.5 ile eşleşir", () => {
    expect(result.actualPhaseCounts).toEqual({
      temel: 40,
      gelisim: 21,
      deneme: 14,
      taper: 6,
      sinav: 1,
    });
  });

  it("98 tamamlanabilir konu kapsanır (Gorev_Dagitim Karar 1)", () => {
    expect(result.completableCount).toBe(98);
  });

  it("toplam hedef soru 8027'dir (v3'ün kendi doğrulamasıyla çapraz kontrol)", () => {
    expect(result.totalStated).toBe(8027);
  });

  it("ders payları hedeften ±6 puan içinde kalır (RT2-08 toleransı)", () => {
    const target: Record<string, number> = {
      Türkçe: 25,
      Matematik: 24,
      Tarih: 22,
      Coğrafya: 15,
      Vatandaşlık: 8,
      "Güncel Bilgiler": 6,
    };
    for (const [subject, targetShare] of Object.entries(target)) {
      const actual = result.output._meta.dersPaylari[subject];
      expect(actual).toBeDefined();
      expect(Math.abs(actual - targetShare)).toBeLessThanOrEqual(6);
    }
  });

  it("buffer günlerinin görevleri boştur (Doğrulama Kancası #4)", () => {
    const bufferDays = result.output.days.filter((d) => d.isBuffer);
    expect(bufferDays.length).toBeGreaterThan(0);
    for (const day of bufferDays) {
      expect(day.tasks).toHaveLength(0);
    }
  });

  it("gerçek sınav günü (gün 82) is_exam_day=false ve görevsizdir", () => {
    const examDay = result.output.days.find((d) => d.dayNumber === 82);
    expect(examDay?.phase).toBe("sinav");
    expect(examDay?.isExamDay).toBe(false);
    expect(examDay?.tasks).toHaveLength(0);
  });

  it("yalnız soru_cozumu görevleri target_questions taşır (Doğrulama Kancası #8)", () => {
    for (const day of result.output.days) {
      for (const task of day.tasks) {
        if (task.type === "soru_cozumu") {
          expect(task.targetQuestions).not.toBeNull();
          expect(task.targetQuestions!).toBeGreaterThan(0);
        } else {
          expect(task.targetQuestions).toBeNull();
        }
      }
    }
  });

  it("aktif (buffer/sınav olmayan) her günde en az bir tekrar bloğu vardır", () => {
    for (const day of result.output.days) {
      if (day.isBuffer || day.phase === "sinav") continue;
      expect(day.tasks.some((t) => t.type === "tekrar")).toBe(true);
    }
  });
});

import { describe, expect, it } from "vitest";
import {
  buildExamConfig,
  DEFAULT_EXAM_NAME,
  DEFAULT_EXAM_TIME,
  DEFAULT_EXAM_TIME_ZONE,
  getExamRemaining,
  zonedDateTimeToUtcMs,
} from "../exam-countdown";

const target = zonedDateTimeToUtcMs("2026-10-04", DEFAULT_EXAM_TIME, DEFAULT_EXAM_TIME_ZONE);

function remainingAt(dateStr: string, timeStr: string) {
  const nowMs = zonedDateTimeToUtcMs(dateStr, timeStr, DEFAULT_EXAM_TIME_ZONE);
  return getExamRemaining(target, nowMs);
}

describe("zonedDateTimeToUtcMs", () => {
  it("2026-10-04 10:00 Europe/Istanbul'u doğru UTC anına çevirir (UTC+3, DST yok)", () => {
    expect(new Date(target).toISOString()).toBe("2026-10-04T07:00:00.000Z");
  });
});

describe("getExamRemaining — kullanıcının belirttiği 7 senaryo", () => {
  it("08 Temmuz 2026 00:00 TRT: 88 gün 10 saat kalır", () => {
    expect(remainingAt("2026-07-08", "00:00:00")).toEqual({
      days: 88,
      hours: 10,
      minutes: 0,
      seconds: 0,
      isPast: false,
    });
  });

  it("15 Temmuz 2026 00:00 TRT: 81 gün 10 saat kalır", () => {
    expect(remainingAt("2026-07-15", "00:00:00")).toEqual({
      days: 81,
      hours: 10,
      minutes: 0,
      seconds: 0,
      isPast: false,
    });
  });

  it("01 Ağustos 2026 00:00 TRT: 64 gün 10 saat kalır", () => {
    expect(remainingAt("2026-08-01", "00:00:00")).toEqual({
      days: 64,
      hours: 10,
      minutes: 0,
      seconds: 0,
      isPast: false,
    });
  });

  it("03 Ekim 2026 00:00 TRT: 1 gün 10 saat kalır", () => {
    expect(remainingAt("2026-10-03", "00:00:00")).toEqual({
      days: 1,
      hours: 10,
      minutes: 0,
      seconds: 0,
      isPast: false,
    });
  });

  it("04 Ekim 2026 09:59 TRT: sınava 1 dakika kalır, henüz başlamadı", () => {
    expect(remainingAt("2026-10-04", "09:59:00")).toEqual({
      days: 0,
      hours: 0,
      minutes: 1,
      seconds: 0,
      isPast: false,
    });
  });

  it("04 Ekim 2026 10:00 TRT: sınav tam o an başlar, kalan süre sıfır", () => {
    expect(remainingAt("2026-10-04", "10:00:00")).toEqual({
      days: 0,
      hours: 0,
      minutes: 0,
      seconds: 0,
      isPast: true,
    });
  });

  it("04 Ekim 2026 10:01 TRT: sınav başladıktan sonra da sıfırın altına inmez", () => {
    expect(remainingAt("2026-10-04", "10:01:00")).toEqual({
      days: 0,
      hours: 0,
      minutes: 0,
      seconds: 0,
      isPast: true,
    });
  });
});

describe("regresyon: eski `exam_date - app_today()` hatası artık yok", () => {
  it("aynı takvim gününün farklı saatlerinde gün sayısı sınavın saatine göre azalır (gece yarısını beklemez)", () => {
    // Eski hata: yalnızca takvim-günü farkı alındığından TRT gece yarısına
    // kadar hep aynı (fazla) gün sayısını gösteriyordu. Doğru davranış:
    // sınav saati olan 10:00'ı geçince gün sayısı hemen bir azalmalı.
    const justBeforeExamHour = remainingAt("2026-07-08", "09:59:59");
    const justAfterExamHour = remainingAt("2026-07-08", "10:00:01");
    expect(justBeforeExamHour.days).toBe(88);
    expect(justAfterExamHour.days).toBe(87);
  });
});

describe("buildExamConfig — gelecekte çoklu sınav desteğine genişletilebilirlik", () => {
  it("examDate yoksa null döner (countdown hiç gösterilmez)", () => {
    expect(buildExamConfig(null)).toBeNull();
  });

  it("examDate varsa, şemada henüz olmayan ad/saat/dilim için varsayılanları kullanır", () => {
    expect(buildExamConfig("2026-10-04")).toEqual({
      name: DEFAULT_EXAM_NAME,
      date: "2026-10-04",
      time: DEFAULT_EXAM_TIME,
      timeZone: DEFAULT_EXAM_TIME_ZONE,
    });
  });

  it("ileride şemaya exam_name/exam_time/exam_time_zone eklendiğinde override edilebilir", () => {
    // Bu, `getTopBarContext`'in tek değişeceği nokta: select'e yeni kolonları
    // ekleyip burada 2. argüman olarak geçmek. `ExamCountdown` hiç değişmez.
    expect(
      buildExamConfig("2027-05-10", {
        name: "KPSS Lisans 2027",
        time: "09:30:00",
        timeZone: "Europe/Istanbul",
      }),
    ).toEqual({
      name: "KPSS Lisans 2027",
      date: "2027-05-10",
      time: "09:30:00",
      timeZone: "Europe/Istanbul",
    });
  });
});

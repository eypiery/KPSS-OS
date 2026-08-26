import { describe, expect, it } from "vitest";
import { getSectionTheme } from "./section-theme";

describe("getSectionTheme", () => {
  it.each([
    ["/", "dashboard"],
    ["/gunluk", "daily"],
    ["/program/12", "program"],
    ["/tekrarlar", "review"],
    ["/yanlislar?ekle=1", "mistakes"],
    ["/denemeler/yeni", "exams"],
    ["/notlar", "notes"],
    ["/analiz/istatistik", "analysis"],
    ["/sosyal", "social"],
    ["/sosyal/gonderi/123", "social"],
    ["/ayarlar", "settings"],
  ] as const)("maps %s to %s", (pathname, expected) => {
    expect(getSectionTheme(pathname)).toBe(expected);
  });

  it("falls back to dashboard for an unknown route", () => {
    expect(getSectionTheme("/bilinmeyen")).toBe("dashboard");
  });
});

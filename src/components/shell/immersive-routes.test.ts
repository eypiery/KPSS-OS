import { describe, expect, it } from "vitest";
import { isImmersiveGameRoute, isImmersiveLessonRoute, isImmersiveRoute } from "./immersive-routes";

describe("immersive routes", () => {
  it("tam ekran ders rotalarını tanır", () => {
    expect(isImmersiveLessonRoute("/notlar/turkce/TRK-01-sozcukte-anlam")).toBe(true);
    expect(isImmersiveLessonRoute("/notlar/turkce/TRK-01-sozcukte-anlam/")).toBe(true);
    expect(isImmersiveLessonRoute("/notlar/tarih/TAR-01-islamiyet-oncesi-turk-tarihi")).toBe(false);
  });

  it("oyun turu tam ekrandır — dashboard kromu render edilmez", () => {
    expect(isImmersiveGameRoute("/oyun/hizli-tur")).toBe(true);
    expect(isImmersiveGameRoute("/oyun/hizli-tur/")).toBe(true);
    expect(isImmersiveGameRoute("/oyun/hizli-tur?ders=tarih")).toBe(true);
  });

  it("Oyun Merkezi normal kabuğu korur", () => {
    expect(isImmersiveGameRoute("/oyun")).toBe(false);
    expect(isImmersiveRoute("/oyun")).toBe(false);
  });

  it("birleşik kontrol her iki kaynağı da kapsar", () => {
    expect(isImmersiveRoute("/notlar/turkce/TRK-02-cumlede-anlam")).toBe(true);
    expect(isImmersiveRoute("/oyun/hizli-tur")).toBe(true);
    expect(isImmersiveRoute("/gunluk")).toBe(false);
  });
});

import { describe, expect, it } from "vitest";
import {
  bloomLevelOf,
  classifyActionVerb,
  isAllowedActionVerb,
  isBannedActionVerb,
  type BloomLevel,
} from "../bloom-verb";

describe("bloom-verb (Content Spec §5.3)", () => {
  const allowedCases: readonly [string, BloomLevel][] = [
    ["tanımlar", "hatirlama"],
    ["listeler", "hatirlama"],
    ["adlandırır", "hatirlama"],
    ["eşleştirir", "hatirlama"],
    ["açıklar", "anlama"],
    ["örneklendirir", "anlama"],
    ["sınıflandırır", "anlama"],
    ["özetler", "anlama"],
    ["hesaplar", "uygulama"],
    ["çözer", "uygulama"],
    ["uygular", "uygulama"],
    ["gösterir", "uygulama"],
    ["karşılaştırır", "analiz"],
    ["ayırt eder", "analiz"],
    ["ilişkilendirir", "analiz"],
    ["gerekçelendirir", "degerlendirme"],
    ["eleştirir", "degerlendirme"],
    ["seçer", "degerlendirme"],
  ];

  it.each(allowedCases)("izin verilen fiil '%s' -> Bloom seviyesi %s", (verb, level) => {
    expect(classifyActionVerb(verb)).toEqual({ kind: "allowed", level });
    expect(isAllowedActionVerb(verb)).toBe(true);
    expect(isBannedActionVerb(verb)).toBe(false);
    expect(bloomLevelOf(verb)).toBe(level);
  });

  const bannedCases = [
    "bilir",
    "hatırlar",
    "anlar",
    "kavrar",
    "uygulayabilir",
    "analiz eder",
    "değerlendirir",
    "anlamak",
    "bilmek",
    "öğrenmek",
    "öğrenir",
  ];

  it.each(bannedCases)("yasak fiil '%s' reddedilir", (verb) => {
    expect(classifyActionVerb(verb)).toEqual({ kind: "banned" });
    expect(isBannedActionVerb(verb)).toBe(true);
    expect(isAllowedActionVerb(verb)).toBe(false);
    expect(bloomLevelOf(verb)).toBeNull();
  });

  it("kapalı listede olmayan fiil 'unknown' döner (uydurma karar yok)", () => {
    expect(classifyActionVerb("zıplar")).toEqual({ kind: "unknown" });
    expect(isBannedActionVerb("zıplar")).toBe(false);
    expect(isAllowedActionVerb("zıplar")).toBe(false);
    expect(bloomLevelOf("zıplar")).toBeNull();
  });

  it("büyük/küçük harf ve boşluk normalize edilir (tr locale)", () => {
    expect(classifyActionVerb("  TANIMLAR ")).toEqual({ kind: "allowed", level: "hatirlama" });
    expect(isBannedActionVerb("BİLİR")).toBe(true);
  });
});

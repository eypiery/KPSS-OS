/**
 * Bloom eylem-fiili karar tablosu — Content Spec §5.3 birebir transkripsiyonu
 * (Architecture §15 domain modülü `bloom-verb.ts`, §18.1 "Bloom verb guard").
 *
 * Saf/IO'suz determinant (domain katmanı §1.2). Yeni kural İCAT ETMEZ;
 * yalnızca §5.3 tablosundaki İZİN VERİLEN/YASAK fiil kümelerini ve Bloom
 * seviyesi eşlemesini kod tarafına taşır. Kaynak yalnızca bu beş seviyenin
 * fiillerini listeler; bu listede olmayan bir fiil ne açıkça izinli ne
 * açıkça yasaktır → `classifyActionVerb` bunu `unknown` olarak döndürür
 * (uydurma bir karar ÜRETİLMEZ; §5.2 "Bloom taksonomisinden ölçülebilir
 * bir fiil olmalıdır" yargısı, kapalı listede olmayan için insan/Governance
 * kararıdır).
 */

/** Content Spec §5.3 — beş Bloom seviyesi. */
export type BloomLevel = "hatirlama" | "anlama" | "uygulama" | "analiz" | "degerlendirme";

/** §5.3 "İzin Verilen Fiiller (ölçülebilir)" sütunu, seviye seviye birebir. */
const ALLOWED_VERBS_BY_LEVEL: Readonly<Record<BloomLevel, readonly string[]>> = {
  hatirlama: ["tanımlar", "listeler", "adlandırır", "eşleştirir"],
  anlama: ["açıklar", "örneklendirir", "sınıflandırır", "özetler"],
  uygulama: ["hesaplar", "çözer", "uygular", "gösterir"],
  analiz: ["karşılaştırır", "ayırt eder", "ilişkilendirir"],
  degerlendirme: ["gerekçelendirir", "eleştirir", "seçer"],
};

/** §5.3 "Yasak Fiiller (ölçülemez)" sütunu + §5.2 metninde açıkça yasaklananlar (anlamak/bilmek/öğrenmek). */
const BANNED_VERBS: readonly string[] = [
  "bilir",
  "hatırlar",
  "anlar",
  "kavrar",
  "uygulayabilir",
  "analiz eder",
  "değerlendirir",
  // §5.2: "Anlamak", "bilmek", "öğrenmek" YASAKTIR (mastar biçimleri de reddedilir).
  "anlamak",
  "bilmek",
  "öğrenmek",
  "öğrenir",
];

function normalize(verb: string): string {
  return verb.trim().toLocaleLowerCase("tr");
}

const ALLOWED_LOOKUP: ReadonlyMap<string, BloomLevel> = new Map(
  (Object.entries(ALLOWED_VERBS_BY_LEVEL) as [BloomLevel, readonly string[]][]).flatMap(([level, verbs]) =>
    verbs.map((verb) => [normalize(verb), level] as const),
  ),
);

const BANNED_LOOKUP: ReadonlySet<string> = new Set(BANNED_VERBS.map(normalize));

export type ActionVerbClassification =
  | { readonly kind: "allowed"; readonly level: BloomLevel }
  | { readonly kind: "banned" }
  /** Kapalı §5.3 listesinde bulunmayan fiil — ölçülebilirliği insan/Governance yargısıdır (§5.2), motor uydurmaz. */
  | { readonly kind: "unknown" };

/** Bir eylem fiilini §5.3 tablosuna göre sınıflandırır. */
export function classifyActionVerb(verb: string): ActionVerbClassification {
  const normalized = normalize(verb);
  if (BANNED_LOOKUP.has(normalized)) return { kind: "banned" };
  const level = ALLOWED_LOOKUP.get(normalized);
  if (level !== undefined) return { kind: "allowed", level };
  return { kind: "unknown" };
}

/** §5.3/§5.2 — fiil açıkça yasak mı (ölçülemez). P-06 doğrudan bunu kullanır. */
export function isBannedActionVerb(verb: string): boolean {
  return BANNED_LOOKUP.has(normalize(verb));
}

/** §5.3 — fiil açıkça izinli (ölçülebilir) bir Bloom fiili mi. */
export function isAllowedActionVerb(verb: string): boolean {
  return ALLOWED_LOOKUP.has(normalize(verb));
}

/** İzinli bir fiilin Bloom seviyesi, değilse `null`. */
export function bloomLevelOf(verb: string): BloomLevel | null {
  return ALLOWED_LOOKUP.get(normalize(verb)) ?? null;
}

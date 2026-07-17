/**
 * Semver karar tablosu — Content Spec §9.3 birebir transkripsiyonu
 * (Architecture §15 domain modülü `versioning.ts`, §18.1 "semver decision
 * table").
 *
 * Saf/IO'suz determinant. Sprint 3'ün `services/.../semver.ts`'inden
 * FARKLIDIR ve onu ÇOĞALTMAZ: o modül zaten atanmış iki sürüm string'ini
 * MEKANİK karşılaştırır ("hangi segment değişti"); BU modül §9.3'ün karar
 * tablosunu uygular ("DEĞİŞİM TİPİ hangi segmenti artırmalı"). İkisi
 * tamamlayıcıdır (biri okur, biri karar verir), örtüşmez.
 *
 * Yeni kural icat edilmez; §9.3 tablosundaki üç değişim-tipi → segment
 * eşlemesi kod tarafına taşınır. Değişimin HANGİ tipte olduğu (anlam bozan
 * mı, anlam koruyan ekleme mi, biçim mi) yazar/AI/review kararıdır (§9.3
 * bunu insana bırakır); bu modül o tip verildiğinde doğru segmenti üretir.
 */

/** §9.3 tablosunun sol sütunu — üç değişim türü. */
export type ChangeType = "meaning_breaking" | "meaning_preserving_addition" | "formatting";

/** §9.3 tablosunun sağ sütunu — artırılan segment. */
export type VersionBumpPart = "major" | "minor" | "patch";

/**
 * §9.3 karar tablosu:
 *  - Olgunun/anlamın değişmesi, geriye dönük uyumu bozan değişiklik → MAJOR
 *  - Anlamı koruyan ekleme/iyileştirme → MINOR
 *  - Yazım/biçim düzeltmesi, anlamı değiştirmeyen düzeltme → PATCH
 */
const CHANGE_TYPE_TO_BUMP: Readonly<Record<ChangeType, VersionBumpPart>> = {
  meaning_breaking: "major",
  meaning_preserving_addition: "minor",
  formatting: "patch",
};

/** Değişim tipi → artırılacak semver segmenti (§9.3). */
export function bumpPartForChange(changeType: ChangeType): VersionBumpPart {
  return CHANGE_TYPE_TO_BUMP[changeType];
}

const SEMVER_PATTERN = /^(\d+)\.(\d+)\.(\d+)$/;

/** Bir semver string'ini [major, minor, patch] sayısal üçlüsüne çevirir; geçersizse hata (S-03 formatı). */
function parseSemver(version: string): readonly [number, number, number] {
  const match = SEMVER_PATTERN.exec(version.trim());
  if (!match) {
    throw new Error(`versioning: geçersiz semver "${version}" (beklenen MAJOR.MINOR.PATCH — Content Spec §9.3).`);
  }
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

/**
 * Mevcut sürüme bir değişim tipini uygulayıp sonraki sürümü üretir (§9.3
 * semantiği). MAJOR minor/patch'i, MINOR patch'i sıfırlar — standart semver
 * davranışı (§9.3 "geriye dönük uyumu bozan" MAJOR'ın anlamı).
 */
export function nextVersion(current: string, changeType: ChangeType): string {
  const [major, minor, patch] = parseSemver(current);
  switch (bumpPartForChange(changeType)) {
    case "major":
      return `${major + 1}.0.0`;
    case "minor":
      return `${major}.${minor + 1}.0`;
    case "patch":
      return `${major}.${minor}.${patch + 1}`;
  }
}

/**
 * §9.3 "Sürüm bütünlüğü": MAJOR sürüm değişimi, o Block'a referans veren
 * tüm Page'lerin gözden geçirme statüsüne alınmasını TETİKLER. Bu saf
 * yüklem, bir bump'ın böyle bir fan-out tetikleyip tetiklemediğini söyler
 * (kuyruğa alma IO'su servis/repository işidir — burada yalnızca karar).
 */
export function triggersDependentReview(bumpPart: VersionBumpPart): boolean {
  return bumpPart === "major";
}

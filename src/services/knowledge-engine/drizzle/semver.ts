/**
 * Content Spec §9.3 semver karar tablosunun birebir transkripsiyonu:
 * MAJOR/MINOR/PATCH segmentinden hangisi değiştiyse değişim o kategoridedir.
 * Hangi TİP değişikliğin hangi segmenti artıracağına yazarın/AI'ın karar
 * vermesi gerekir (bu servis o kararı vermez); burada yalnızca zaten
 * atanmış iki sürüm string'i karşılaştırılarak hangi segmentin değiştiği
 * MEKANİK olarak okunur.
 */
export type SemverBump = "major" | "minor" | "patch" | "none";

function parse(version: string): readonly [number, number, number] | null {
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(version);
  if (!match) return null;
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

export function classifyVersionBump(previous: string, next: string): SemverBump {
  const p = parse(previous);
  const n = parse(next);
  if (!p || !n) {
    throw new Error(`classifyVersionBump: geçersiz semver — previous="${previous}" next="${next}"`);
  }
  if (n[0] !== p[0]) return "major";
  if (n[1] !== p[1]) return "minor";
  if (n[2] !== p[2]) return "patch";
  return "none";
}

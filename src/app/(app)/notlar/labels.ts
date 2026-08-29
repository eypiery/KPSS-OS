/**
 * `docs/content/` klasör adları (ders slug'ı) → görüntüleme etiketi ve sıra.
 * Bölüm 3.1 ders sırasıyla aynı (Türkçe, Matematik, Tarih, Coğrafya, Vatandaşlık).
 * Yalnızca 5 bilinen klasör için etiket eşlemesi; yeni bir klasör eklenirse
 * (henüz eşlemede yoksa) listede otomatik büyük harfli hâliyle görünür —
 * uygulama crash etmez, yalnızca etiket iyileştirmesi eksik kalır.
 */
export const SUBJECT_LABELS: Record<string, string> = {
  turkce: "Türkçe",
  matematik: "Matematik",
  tarih: "Tarih",
  cografya: "Coğrafya",
  vatandaslik: "Vatandaşlık",
};

const SUBJECT_ORDER = Object.keys(SUBJECT_LABELS);

export function getSubjectLabel(slug: string): string {
  return SUBJECT_LABELS[slug] ?? slug.charAt(0).toUpperCase() + slug.slice(1);
}

export function subjectSortIndex(slug: string): number {
  const idx = SUBJECT_ORDER.indexOf(slug);
  return idx === -1 ? SUBJECT_ORDER.length : idx;
}

export type SubjectMeta = {
  description: string;
  scopeLabel: string;
};

export const SUBJECT_META: Record<string, SubjectMeta> = {
  turkce: {
    description: "Sözcükte, cümlede ve paragrafta anlam ilişkileri ile sözel mantık kurguları.",
    scopeLabel: "Anlam & Mantık",
  },
  matematik: {
    description: "Temel kavramlar, sayı basamakları, problemler ve akıl yürütme adımları.",
    scopeLabel: "Sayı & Problem",
  },
  tarih: {
    description: "Kronoloji, neden-sonuç zinciri ve dönemler arası kırılma noktaları.",
    scopeLabel: "Kronoloji & Analiz",
  },
  cografya: {
    description: "Harita okuma, coğrafi konum, yer şekilleri ve Türkiye coğrafyası katmanları.",
    scopeLabel: "Harita & Mekân",
  },
  vatandaslik: {
    description: "Hukuk düzeni, anayasal kurumlar, görev-yetki ilişkileri ve idare yapısı.",
    scopeLabel: "Anayasa & İdare",
  },
};

/**
 * Konu slug'ını istemci bileşenlerinde okunabilir bir etikete dönüştürür.
 * Örneğin `COG-01-turkiyenin-cografi-konumu` → `COG-01 · Turkiyenin cografi konumu`.
 */
export function formatTopicSlugLabel(slug: string): string {
  const match = slug.match(/^([A-Z]{2,5}-\d{2})-(.+)$/i);
  if (match) {
    const code = match[1]!.toUpperCase();
    const rest = match[2]!.replace(/-/g, " ");
    return `${code} · ${rest.charAt(0).toUpperCase()}${rest.slice(1)}`;
  }
  const readable = slug.replace(/-/g, " ");
  return readable.charAt(0).toUpperCase() + readable.slice(1);
}

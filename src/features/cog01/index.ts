/**
 * COG-01 — "Türkiye'nin Coğrafi Konumu" özel ders deneyimi.
 *
 * TEK KAYNAK. Bu deneyim iki rotada da AYNI koddan render edilir:
 *   • /ders/cografya/turkiyenin-cografi-konumu
 *   • /notlar/cografya/COG-01-turkiyenin-cografi-konumu
 *
 * Daha önce `src/app/(app)/ders/_components|_lib|_content` altında, yani tek
 * bir rotaya ait "private" klasörlerde duruyordu; ikinci rotadan kullanılabilmesi
 * için buraya taşındı. Kopya YOK — CSS, içerik, harita/animasyon mantığı ve
 * replay davranışı tek yerde.
 */

export { GeographyLessonPage as Cog01Experience } from "./_components/geography-lesson-page";
export { cog01 as cog01Content } from "./_content/cog-01-turkiyenin-cografi-konumu";
export { getLessonV2 } from "./_lib/registry";
export type { LessonContent } from "./_lib/types";

/** `/notlar` tarafındaki konu slug'ı — özel-case eşleşmesi bunun üzerinden yapılır. */
export const COG01_NOTES_SLUG = "COG-01-turkiyenin-cografi-konumu";

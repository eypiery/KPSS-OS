/**
 * Bölüm 3.2 — Net Formülü: net = doğru − (yanlış ÷ 4).
 * Boş cevap neti etkilemez. Bu, tek doğruluk kaynağıdır; veritabanında da
 * aynı ifade `generated column` olarak yaşar (exam_subject_results.net,
 * Bölüm 10.11) — burada yalnızca uygulama katmanının (ör. canlı önizleme,
 * Quick Log/Deneme formu) ihtiyaç duyduğu saf hesap tekrarlanır.
 */
export function calculateNet(correct: number, wrong: number): number {
  return correct - wrong / 4;
}

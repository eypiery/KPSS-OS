/**
 * Bölüm 12 madde 4 / RT2-14 — `{user_id}/{wrong_answer_id}.jpg` yol
 * konvansiyonuna göre `photoPath`in gerçekten `userId`ye ait olup olmadığını
 * doğrular. Storage RLS (migration 0008) zaten yalnızca `{auth.uid()}/...`
 * yoluna izin verir, ama bu kod tabanının her yerde uyguladığı "RLS ikinci
 * hat, uygulama katmanı da açıkça sahiplik doğrular" ilkesiyle (bkz.
 * `settings.ts`/`wrong-answers.ts`/`insights.ts`) tutarlı olması için burada
 * da açıkça doğrulanır — yalnızca dış sisteme (Storage) güvenilmez.
 */
export function isOwnedPhotoPath(photoPath: string, userId: string): boolean {
  return photoPath.startsWith(`${userId}/`);
}

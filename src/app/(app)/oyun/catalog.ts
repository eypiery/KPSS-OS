import "server-only";
import { contentServiceClient } from "@/lib/api-edge/content-client";
import type { GameCatalog } from "./scope";

/**
 * OYUN KATALOĞU — kapsam seçimi için ders/konu listesi ve GERÇEK sayılar.
 *
 * ══ NEDEN CONTENT API, NEDEN YEREL KOPYA DEĞİL ════════════════════════
 *
 * Katalog, Game API'nin soru aldığı AYNI otoriteden (Content API) okunur.
 * Next kendi yerel içerik kopyasından saysaydı, içerik servisi bağımsız
 * güncellendiğinde kapsam seçici ile Game API'nin gerçekte bulabildiği
 * soru sayısı sessizce ayrışırdı: kullanıcı "Tarih 105 soru" görüp
 * başlat'a basar, Game API "yeterli soru yok" derdi. Tek otorite = tek
 * gerçek.
 *
 * Servis kapalıysa `null` döner ve çağıran taraf bunu ZARİFÇE gösterir —
 * sayfa çökmez, sahte sayı uydurulmaz (bkz. `page.tsx`, `start-screen`).
 *
 * SAF kapsam yardımcıları (`describeScope`, `countScopeItems`,
 * `resolveScope`) burada DEĞİL `scope.ts`tedir: onlar istemci tarafında da
 * kullanılıyor ve bu modül `server-only`dir.
 */
export async function getGameCatalog(): Promise<GameCatalog | null> {
  return await contentServiceClient.getCatalog();
}
